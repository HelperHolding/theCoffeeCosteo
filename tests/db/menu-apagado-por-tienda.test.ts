import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { crearDbLocal } from '../../scripts/db/pglite';
import { comoUsuario, crearUsuario } from './utilidades';
import { construirMenu, construirMenuNacional } from '../../lib/sucursales/menu-rappi';
import type { RpcMenuNacional, RpcMenuRappi } from '../../lib/sucursales/menu-rappi';

// Migración 141: los productos apagados son los de cada tienda. El lector corregido marca su lote con
// `productos_de: 'tienda'`; la historia que venía del menú compartido no cuenta como cambio ni como tiempo apagado.
let db: PGlite;
let usuario: string;

const NORMAL = 'MX1930270777'; // Namóra (513)
const TURBO = 'MX1930301156';
const minuto = (ms: number) => new Date(Math.floor(ms / 60_000) * 60_000).toISOString();
const base = Date.now() - 4 * 86_400_000;
const T = (horas: number) => minuto(base + horas * 3_600_000);
const VIEJA = T(0);
const ESTRENO = T(72);
const DESPUES = T(73);
const AHORA = new Date(T(73.1));

const producto = (id: number, disponible = true, o: Record<string, unknown> = {}) => ({
  producto_id: id,
  nombre: `Producto ${id}`,
  nombre_norm: `producto ${id}`,
  categoria: 'Frappés',
  precio: 89,
  disponible,
  activo: true,
  tiene_foto: true,
  tiene_descripcion: true,
  indice: id,
  ...o,
});
const topping = (id: number, disponible = true) => ({
  topping_id: id,
  nombre: `Leche ${id}`,
  nombre_norm: `leche ${id}`,
  grupo: 'Elige tu leche',
  grupo_minimo: 1,
  disponible,
  activo: true,
  productos: [1],
});
async function importar(momento: string, tiendas: unknown[], propio: boolean) {
  await db.exec('set role service_role');
  try {
    const lote = { momento, tiendas, fallidas: [], ...(propio ? { productos_de: 'tienda' } : {}) };
    return (
      await db.query<{ r: Record<string, unknown> }>('select public.rappi_importar_menu($1) r', [
        JSON.stringify(lote),
      ])
    ).rows[0].r;
  } finally {
    await db.exec('reset role');
  }
}
const filas = async (sql: string, args: unknown[] = []) =>
  (await db.query<Record<string, unknown>>(sql, args)).rows;
const leer = async <R>(sql: string, args: unknown[] = []) =>
  comoUsuario(db, usuario, async () => (await db.query<{ r: R }>(sql, args)).rows[0].r);
const iso = (x: unknown) => (x ? new Date(x as string).toISOString() : null);

beforeAll(async () => {
  db = await crearDbLocal();
  usuario = await crearUsuario(db, 'sucursales');
  await db.query(`insert into perfil_modulos (user_id, modulo, nivel) values ($1, 'sucursales', 'lectura')`, [
    usuario,
  ]);
  await db.query('insert into perfil_sucursales (user_id, company_id) values ($1, 513)', [usuario]);
  // Lector viejo: el menú compartido dice que el 1 está apagado; la leche 5 sí es de la tienda.
  await importar(
    VIEJA,
    [
      {
        tienda: NORMAL,
        productos: [producto(1, false), producto(2), producto(3)],
        toppings: [topping(5, false)],
      },
      { tienda: TURBO, productos: [producto(1)], toppings: [] },
    ],
    false,
  );
});
afterAll(async () => db.close());

describe('productos apagados de cada tienda (migración 141)', () => {
  it('antes de la lectura propia: se avisa que son del menú compartido y no se inventa el tiempo', async () => {
    const m = construirMenu(await leer<RpcMenuRappi>('select sucursales_menu_rappi(513) r'), AHORA);
    expect(m.lectura.compartidas).toHaveLength(2);
    expect(m.revisar.find((x) => x.tipo === 'producto')).toMatchObject({ horas: null, desde: null });
    // El topping no depende de eso: tres días apagado.
    expect(m.revisar.find((x) => x.tipo === 'topping')).toMatchObject({ nivel: 'alto', previo: true });
  });

  it('la primera lectura propia arranca la historia: corrige el estado y no cuenta como «se apagó hoy»', async () => {
    const r = await importar(
      ESTRENO,
      [
        {
          tienda: NORMAL,
          productos: [
            producto(1),
            producto(2, false, { apagado_hasta: T(100), apagado_motivo: ' STOCKED_OUT ' }),
            // Rappi puede mandar la fecha aunque ya esté prendido: no se guarda.
            producto(3, true, { apagado_hasta: T(100), apagado_motivo: 'x' }),
          ],
          toppings: [topping(5, false)],
        },
      ],
      true,
    );
    expect(r).toMatchObject({ tiendas: 1, estrenan: [NORMAL], compartidas: [] });
    expect(
      (
        await filas(
          `select producto_id, disponible, apagado_hasta, apagado_motivo from rappi_menu_productos
           where rappi_tienda_id = $1 order by producto_id`,
          [NORMAL],
        )
      ).map((x) => [Number(x.producto_id), x.disponible, iso(x.apagado_hasta), x.apagado_motivo]),
    ).toEqual([
      [1, true, null, null],
      [2, false, T(100), 'STOCKED_OUT'],
      [3, true, null, null],
    ]);
    // Un tramo abierto por producto, todos desde el estreno (también el 3, que no cambió); los viejos quedan cerrados.
    const abiertos = await filas(
      `select item_id, desde from rappi_menu_tramos where rappi_tienda_id = $1 and tipo = 'producto' and hasta is null`,
      [NORMAL],
    );
    expect(abiertos.map((x) => iso(x.desde))).toEqual([ESTRENO, ESTRENO, ESTRENO]);
    // Los toppings conservan su historia.
    const [leche] = await filas(
      `select desde from rappi_menu_tramos where rappi_tienda_id = $1 and tipo = 'topping' and hasta is null`,
      [NORMAL],
    );
    expect(iso(leche.desde)).toBe(VIEJA);

    const m = construirMenu(await leer<RpcMenuRappi>('select sucursales_menu_rappi(513) r'), AHORA);
    expect(m.cambios).toEqual([]);
    const p = m.revisar.filter((x) => x.tipo === 'producto');
    expect(p.map((x) => [x.nombre, x.nivel, x.previo, iso(x.primera), iso(x.hasta)])).toEqual([
      ['Producto 2', 'medio', true, ESTRENO, T(100)],
    ]);
    // La Turbo no vino en ese lote: sigue marcada como compartida.
    expect(m.lectura.compartidas).toHaveLength(1);
    expect(iso(m.lectura.primeraProductos)).toBe(ESTRENO);
  });

  it('después, lo que cambia en la tienda sí es un cambio con su hora', async () => {
    const r = await importar(
      DESPUES,
      [
        {
          tienda: NORMAL,
          productos: [producto(1, false), producto(2), producto(3)],
          toppings: [topping(5, false)],
        },
      ],
      true,
    );
    expect(r).toMatchObject({ estrenan: [], tramos_cerrados: 2, tramos_abiertos: 2 });
    const [p2] = await filas(
      'select apagado_hasta, apagado_motivo from rappi_menu_productos where rappi_tienda_id = $1 and producto_id = 2',
      [NORMAL],
    );
    expect(p2).toEqual({ apagado_hasta: null, apagado_motivo: null });
    const m = construirMenu(await leer<RpcMenuRappi>('select sucursales_menu_rappi(513) r'), AHORA);
    expect(m.cambios.map((x) => [x.nombre, x.disponible]).sort()).toEqual([
      ['Producto 1', false],
      ['Producto 2', true],
    ]);
  });

  it('un lote del lector viejo ya no pisa a una tienda con lectura propia; la que no la tiene sigue igual', async () => {
    const r = await importar(
      T(73.05),
      [
        { tienda: NORMAL, productos: [producto(1), producto(2, false)], toppings: [] },
        { tienda: TURBO, productos: [producto(1, false)], toppings: [] },
      ],
      false,
    );
    expect(r).toMatchObject({ tiendas: 1, compartidas: [NORMAL], eliminados: 0 });
    const [p1] = await filas(
      'select disponible from rappi_menu_productos where rappi_tienda_id = $1 and producto_id = 1',
      [NORMAL],
    );
    expect(p1.disponible).toBe(false);
    const [c] = await filas(
      'select leidas, fallidas, completa, detalle from rappi_menu_corridas order by id desc limit 1',
    );
    expect(c).toMatchObject({ leidas: 1, fallidas: 1, completa: false });
    const m = construirMenu(await leer<RpcMenuRappi>('select sucursales_menu_rappi(513) r'), AHORA);
    expect(m.lectura.fallidas).toHaveLength(1);
  });

  it('nacional: desde cuándo vale cada tienda y hasta cuándo está apagado', async () => {
    await importar(
      T(73.08),
      [
        {
          tienda: NORMAL,
          productos: [producto(1, false, { apagado_hasta: T(100) }), producto(2), producto(3)],
          toppings: [topping(5, false)],
        },
      ],
      true,
    );
    const r = await leer<RpcMenuNacional>('select sucursales_menu_nacional($1) r', [[513]]);
    expect(r.tiendas.map((t) => [t.id, iso(t.productos_desde)])).toEqual([
      [NORMAL, ESTRENO],
      [TURBO, null],
    ]);
    expect(iso(r.apagados.find((a) => a.tienda === NORMAL && a.tipo === 'producto')?.apagado_hasta)).toBe(
      T(100),
    );
    const m = construirMenuNacional(
      r,
      [{ companyId: 513, nombre: 'Namóra', ciudad: 'Zapopan', rappiPortal: true }],
      AHORA,
    );
    expect(m.lectura.compartidas).toEqual(['Namóra']);
    expect(m.porCanal.normal[0].conteo).toMatchObject({ apagados: 1, toppingsApagados: 1, revisar: 1 });
  });
});
