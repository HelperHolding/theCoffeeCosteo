import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { crearDbLocal } from '../../scripts/db/pglite';
import { comoUsuario, crearUsuario, darModulo } from './utilidades';

// Migración 109: proveedores por sucursal, compras a proveedores, su recepción (cualquier rol, sin precios para la
// cuenta de baristas), entrada directa sin solicitud y recepción de pedidos de la Comercializadora por el barista.
let db: PGlite;
let gerente: string;
let tienda: string;
let gerenteOtra: string;
let ana: number;
let leche: number;
let pan: number;
const E = 514;
const OTRA = 532;
const P1 = '04598135-cfcd-428c-96f8-4f9e8627bab4';
type F = Record<string, any>;

const como = <T>(u: string, fn: () => Promise<T>) => comoUsuario(db, u, fn);
const uno = async (u: string, sql: string, p: unknown[] = []) =>
  como(u, async () => (await db.query<F>(sql, p)).rows[0]);
const filas = async (u: string, sql: string, p: unknown[] = []) =>
  como(u, async () => (await db.query<F>(sql, p)).rows);
const falla = async (u: string | null, sql: string, p: unknown[] = []) => {
  try {
    if (u) await como(u, () => db.query(sql, p));
    else await db.query(sql, p);
  } catch (e) {
    return (e as Error).message;
  }
  throw new Error(`No falló: ${sql}`);
};
const proveedor = (u: string, nombre: string, company = E) =>
  uno(u, 'select public.franq_proveedor_guardar($1,null,$2,null,null,null,null,true) id', [
    company,
    nombre,
  ]).then((r) => Number(r.id));
const crear = (u: string, prov: number, lineas: unknown[]) =>
  uno(u, 'select public.franq_compra_crear($1,$2,null,null,$3::jsonb,$4) id', [
    E,
    prov,
    JSON.stringify(lineas),
    'tablet',
  ]).then((r) => Number(r.id));
const lineasDe = async (compra: number) =>
  (
    await db.query<F>(
      'select id, cantidad::float8 c from franq_compra_lineas where compra_id = $1 order by orden',
      [compra],
    )
  ).rows;
const recibir = (
  u: string,
  compra: number,
  recibido: unknown[],
  obs: string | null,
  barista: number | null,
) =>
  uno(u, 'select public.franq_recibir_compra($1,$2,$3::jsonb,$4,$5,$6) id', [
    E,
    compra,
    JSON.stringify(recibido),
    obs,
    barista,
    'tablet',
  ]);
const entradasDe = async (company = E) =>
  (
    await db.query<F>(
      `select insumo_id, cantidad::float8 c, origen from franq_entradas where company_id = $1 and not anulada
         and not exists (select 1 from franq_entradas x where x.corrige_id = franq_entradas.id) order by id`,
      [company],
    )
  ).rows.map((x) => [Number(x.insumo_id), x.c, x.origen]);

beforeAll(async () => {
  db = await crearDbLocal();
  gerente = await crearUsuario(db, 'franquiciado');
  tienda = await crearUsuario(db, 'tienda');
  gerenteOtra = await crearUsuario(db, 'franquiciado');
  for (const u of [gerente, tienda, gerenteOtra]) await darModulo(db, u, 'franquiciatarios', 'lectura');
  await db.query(
    `insert into franq_miembros (user_id, company_id, rol) values ($1,$4,'gerente'),($2,$4,'barista'),($3,$5,'gerente')`,
    [gerente, tienda, gerenteOtra, E, OTRA],
  );
  ana = Number((await uno(gerente, `select public.franq_barista_guardar($1,null,'Ana',true) id`, [E])).id);
  leche = Number(
    (await uno(gerente, `select public.franq_insumo_guardar($1,null,'Leche entera','litro',1,true) id`, [E]))
      .id,
  );
  pan = Number(
    (await uno(gerente, `select public.franq_insumo_guardar($1,null,'Croissant','pieza',2,true) id`, [E])).id,
  );
});
afterAll(async () => db.close());

describe('migración 109 · proveedores', () => {
  it('solo la gerencia los da de alta y los ve; la cuenta de baristas solo lee los nombres activos', async () => {
    const lala = await proveedor(gerente, 'Lala');
    expect(
      await falla(tienda, `select public.franq_proveedor_guardar($1,null,'X',null,null,null,null,true)`, [E]),
    ).toMatch(/gerente/);
    expect(
      await falla(gerente, `select public.franq_proveedor_guardar($1,null,'lala',null,null,null,null,true)`, [
        E,
      ]),
    ).toMatch(/Ya hay/);
    expect(await filas(tienda, 'select * from franq_proveedores')).toEqual([]);
    expect(await filas(gerenteOtra, 'select * from franq_proveedores')).toEqual([]);
    expect(await filas(tienda, 'select * from public.franq_proveedores_nombres($1)', [E])).toEqual([
      { id: lala, nombre: 'Lala' },
    ]);
    expect(await falla(null, 'delete from franq_proveedores')).toMatch(/no se borran/);
  });
});

describe('migración 109 · compras y su recepción', () => {
  it('la gerencia crea la compra con precio; la cuenta de baristas no compra', async () => {
    const prov = await proveedor(gerente, 'Panadería Sol');
    expect(
      await falla(tienda, 'select public.franq_compra_crear($1,$2,null,null,$3::jsonb,null)', [
        E,
        prov,
        JSON.stringify([{ insumo: pan, cantidad: 10, precio: 18 }]),
      ]),
    ).toMatch(/gerente/);
    expect(
      await falla(gerente, 'select public.franq_compra_crear($1,$2,null,null,$3::jsonb,null)', [
        E,
        prov,
        JSON.stringify([{ insumo: pan, cantidad: 10 }]),
      ]),
    ).toMatch(/precio/);
    const id = await crear(gerente, prov, [
      { insumo: pan, cantidad: 10, precio: 18 },
      { descripcion: 'Bolsas kraft', unidad: 'paquete', cantidad: 2, precio: 45 },
    ]);
    const l = await filas(
      gerente,
      'select descripcion, unidad, insumo_id from franq_compra_lineas where compra_id = $1 order by orden',
      [id],
    );
    // Con insumo de la lista, descripción y unidad son las del insumo.
    expect(l.map((x) => [x.descripcion, x.unidad, x.insumo_id === null])).toEqual([
      ['Croissant', 'pieza', false],
      ['Bolsas kraft', 'paquete', true],
    ]);
    expect(await filas(tienda, 'select * from franq_compras')).toEqual([]);
  });

  it('el barista ve lo por recibir sin precios y recibe con diferencias; entra al inventario lo recibido', async () => {
    const prov = await proveedor(gerente, 'Lácteos del Norte');
    const id = await crear(gerente, prov, [
      { insumo: leche, cantidad: 12, precio: 26.5 },
      { descripcion: 'Crema para batir', unidad: 'litro', cantidad: 2, precio: 80 },
    ]);
    const vista = await uno(tienda, 'select public.franq_compras_recepcion($1,$2) r', [E, '2000-01-01']);
    const c = vista.r.find((x: F) => Number(x.id) === id);
    expect(c.recepcion).toBeNull();
    expect(JSON.stringify(vista.r)).not.toMatch(/precio/);
    const [l1, l2] = await lineasDe(id);
    expect(
      await falla(tienda, 'select public.franq_recibir_compra($1,$2,$3::jsonb,null,$4,null)', [
        E,
        id,
        JSON.stringify([{ linea: l1.id, recibido: 10 }]),
        ana,
      ]),
    ).toMatch(/cada renglón/);
    expect(
      await falla(tienda, 'select public.franq_recibir_compra($1,$2,$3::jsonb,null,$4,null)', [
        E,
        id,
        JSON.stringify([
          { linea: l1.id, recibido: 10 },
          { linea: l2.id, recibido: 2 },
        ]),
        ana,
      ]),
    ).toMatch(/Explica/);
    await recibir(
      tienda,
      id,
      [
        { linea: Number(l1.id), recibido: 10 },
        { linea: Number(l2.id), recibido: 2 },
      ],
      'Faltaron 2 litros de leche',
      ana,
    );
    const r = await uno(
      gerente,
      'select completo, nombre from franq_compra_recepciones where compra_id = $1',
      [id],
    );
    expect(r).toEqual({ completo: false, nombre: 'Ana' });
    // Solo el renglón con insumo de la lista entra al inventario, por lo recibido.
    expect((await entradasDe()).filter((x) => x[0] === leche)).toEqual([[leche, 10, 'compra']]);
    expect(
      await falla(tienda, 'select public.franq_recibir_compra($1,$2,$3::jsonb,null,$4,null)', [
        E,
        id,
        JSON.stringify([
          { linea: l1.id, recibido: 12 },
          { linea: l2.id, recibido: 2 },
        ]),
        ana,
      ]),
    ).toMatch(/ya tiene su recepción/);
    expect(await falla(gerente, 'select public.franq_compra_cancelar($1,$2,$3)', [E, id, 'ya no'])).toMatch(
      /ya se recibió/,
    );
  });

  it('una compra cancelada no se recibe ni aparece por recibir', async () => {
    const prov = await proveedor(gerente, 'Hielo Polar');
    const id = await crear(gerente, prov, [
      { descripcion: 'Hielo', unidad: 'bolsa 5 kg', cantidad: 4, precio: 35 },
    ]);
    expect(await falla(tienda, 'select public.franq_compra_cancelar($1,$2,$3)', [E, id, 'ya no'])).toMatch(
      /gerente/,
    );
    await uno(gerente, 'select public.franq_compra_cancelar($1,$2,$3)', [E, id, 'Se pidió doble']);
    const vista = await uno(tienda, 'select public.franq_compras_recepcion($1,$2) r', [E, '2000-01-01']);
    expect(vista.r.some((x: F) => Number(x.id) === id)).toBe(false);
    const [l] = await lineasDe(id);
    expect(
      await falla(tienda, 'select public.franq_recibir_compra($1,$2,$3::jsonb,null,$4,null)', [
        E,
        id,
        JSON.stringify([{ linea: l.id, recibido: 4 }]),
        ana,
      ]),
    ).toMatch(/canceló/);
  });

  it('entrada directa: el barista la registra sin precio, entra al inventario y la gerencia completa el precio', async () => {
    const prov = await proveedor(gerente, 'Panadería Luna');
    const id = Number(
      (
        await uno(tienda, 'select public.franq_entrada_directa($1,$2,$3::jsonb,null,$4,null) id', [
          E,
          prov,
          JSON.stringify([{ insumo: pan, cantidad: 24, precio: 99 }]),
          ana,
        ])
      ).id,
    );
    const c = await uno(gerente, 'select sin_solicitud, nombre from franq_compras where id = $1', [id]);
    expect(c).toEqual({ sin_solicitud: true, nombre: 'Ana' });
    const [l] = await filas(gerente, 'select id, precio from franq_compra_lineas where compra_id = $1', [id]);
    expect(l.precio).toBeNull(); // el barista no captura precio
    expect((await entradasDe()).filter((x) => x[0] === pan)).toEqual([[pan, 24, 'compra']]);
    expect(await falla(tienda, 'select public.franq_compra_precio($1,$2,18)', [E, l.id])).toMatch(/gerente/);
    await uno(gerente, 'select public.franq_compra_precio($1,$2,18)', [E, l.id]);
    const p = await uno(gerente, 'select precio::float8 p from franq_compra_precios where linea_id = $1', [
      l.id,
    ]);
    expect(p.p).toBe(18);
  });

  it('migración 118: la misma entrada directa dos veces seguidas no duplica el inventario', async () => {
    const prov = await proveedor(gerente, 'Lácteos del Valle 118');
    const directa = (cantidad: number) =>
      uno(tienda, 'select public.franq_entrada_directa($1,$2,$3::jsonb,null,$4,null) id', [
        E,
        prov,
        JSON.stringify([{ insumo: leche, cantidad }]),
        ana,
      ]);
    const antes = (await entradasDe()).filter((x) => x[0] === leche).length;
    await directa(12);
    expect(
      await falla(tienda, 'select public.franq_entrada_directa($1,$2,$3::jsonb,null,$4,null)', [
        E,
        prov,
        JSON.stringify([{ insumo: leche, cantidad: 12 }]),
        ana,
      ]),
    ).toMatch(/ya se registró hace un momento/);
    await directa(6); // otra cantidad sí es otra entrada
    const despues = (await entradasDe()).filter((x) => x[0] === leche);
    expect(despues.length - antes).toBe(2);
    expect(despues.slice(-2).map((x) => x[1])).toEqual([12, 6]);
  });

  it('corregir una entrada de compra: solo la gerencia, con motivo, y conserva su origen', async () => {
    const [e] = await filas(
      gerente,
      `select id from franq_entradas where company_id = $1 and origen = 'compra' and insumo_id = $2 order by id desc limit 1`,
      [E, pan],
    );
    expect(
      await falla(tienda, 'select public.franq_registrar_entrada($1,$2,20,null,null,$3,null,$4,false,null)', [
        E,
        pan,
        ana,
        e.id,
      ]),
    ).toMatch(/Solo la gerencia/);
    await uno(gerente, 'select public.franq_registrar_entrada($1,$2,20,null,null,null,null,$3,false,$4)', [
      E,
      pan,
      e.id,
      'Eran 20, no 24',
    ]);
    expect((await entradasDe()).filter((x) => x[0] === pan)).toEqual([[pan, 20, 'compra']]);
  });
});

describe('migración 109 · pedidos de la Comercializadora', () => {
  it('la cuenta de baristas recibe un pedido con su nombre y lee la recepción', async () => {
    await uno(tienda, 'select public.franq_recibir($1,$2,$3,$4::jsonb,null,$5,$6,$7::jsonb) id', [
      E,
      P1,
      'CMS1',
      '[]',
      ana,
      'tablet',
      JSON.stringify([{ insumo: leche, cantidad: 6, sku: 'LEC1' }]),
    ]);
    expect(
      await filas(tienda, 'select nombre, completo from franq_recepciones where company_id = $1', [E]),
    ).toEqual([{ nombre: 'Ana', completo: true }]);
    expect(
      await falla(tienda, 'select public.franq_recibir($1,$2,$3,$4::jsonb,null,null,$5,$6::jsonb)', [
        E,
        '1f48253a-28bf-4f73-9ef3-9b52cf3d89a7',
        'CMS2',
        '[]',
        'tablet',
        '[]',
      ]),
    ).toMatch(/Elige tu nombre/);
  });

  it('un token OAuth (MCP) no lee proveedores ni compras', async () => {
    const n = await como(gerente, async () => {
      await db.query(`select set_config('request.jwt.claims', $1, false)`, [
        JSON.stringify({ sub: gerente, client_id: 'mcp' }),
      ]);
      try {
        const a = (await db.query<F>('select count(*)::int n from franq_proveedores')).rows[0].n;
        const b = (await db.query<F>('select count(*)::int n from franq_compras')).rows[0].n;
        return a + b;
      } finally {
        await db.query(`select set_config('request.jwt.claims', '', false)`);
      }
    });
    expect(n).toBe(0);
  });
});
