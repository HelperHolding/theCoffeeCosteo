import { beforeAll, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { crearDbLocal } from '../../scripts/db/pglite';
import { hojasCosteo, type DatosExcelCosteo } from '../../lib/recetas/excel';
import { comoUsuario, crearUsuario } from './utilidades';

let db: PGlite;
let admin: string;
let sucursales: string;
const filas = async <T>(sql: string, args: unknown[] = []) => (await db.query<T>(sql, args)).rows;
const diario = async () => (await filas<{ r: number | null }>('select costeo_corte_diario() r'))[0].r;
const datosDe = async (id: number) =>
  (await filas<{ datos: DatosExcelCosteo }>('select datos from costeo_cortes where id = $1', [id]))[0].datos;

beforeAll(async () => {
  db = await crearDbLocal();
  admin = await crearUsuario(db, 'admin');
  sucursales = await crearUsuario(db, 'sucursales');
  await db.exec(`
    insert into tamanos (nombre, orden) values ('T-corte', 90) on conflict do nothing;
    insert into categorias_producto (nombre, orden) values ('C-corte', 90);
    insert into categorias_insumo (nombre) values ('CI-corte');
    insert into proveedores (nombre) values ('P-corte');
    insert into insumos (nombre, categoria_id, proveedor_id, costo_paquete, presentacion, unidad)
      select 'LECHE-corte', c.id, p.id, 30, 1000, 'ml' from categorias_insumo c, proveedores p
      where c.nombre = 'CI-corte' and p.nombre = 'P-corte';
    insert into recetas (nombre, tipo, categoria_id) select 'Latte-corte', 'producto', id from categorias_producto where nombre = 'C-corte';
    insert into producto_tamanos (producto_id, tamano_id, precio_lista)
      select r.id, t.id, 60 from recetas r, tamanos t where r.nombre = 'Latte-corte' and t.nombre = 'T-corte';
    insert into receta_lineas (receta_id, insumo_id) select r.id, i.id from recetas r, insumos i
      where r.nombre = 'Latte-corte' and i.nombre = 'LECHE-corte';
    insert into linea_cantidades (linea_id, tamano_id, cantidad) select l.id, t.id, 200 from receta_lineas l, tamanos t,
      recetas r where r.id = l.receta_id and r.nombre = 'Latte-corte' and t.nombre = 'T-corte';`);
});

describe('histórico de Costeo (migración 149)', () => {
  it('la migración deja el primer corte', async () => {
    expect(await filas('select origen, nombre from costeo_cortes order by id limit 1')).toEqual([
      { origen: 'automatico', nombre: null },
    ]);
  });

  it('el corte de la noche solo se guarda si algo cambió, y conserva los datos de antes', async () => {
    const antes = await diario();
    expect(antes).not.toBeNull();
    expect(await diario()).toBeNull();
    await db.exec(`update insumos set costo_paquete = 40 where nombre = 'LECHE-corte'`);
    const despues = await diario();
    expect(despues).not.toBeNull();
    const costo = async (id: number) =>
      hojasCosteo(await datosDe(id), 'x')
        .find((h) => h.nombre === 'Menú')!
        .filas.find((f) => f[2] === 'Latte-corte')![5];
    expect(await costo(antes!)).toBe(6);
    expect(await costo(despues!)).toBe(8);
  });

  it('un corte trae las mismas tablas y renglones que la lectura en vivo', async () => {
    const d = await datosDe((await filas<{ id: number }>('select max(id) id from costeo_cortes'))[0].id);
    const tablas: [keyof DatosExcelCosteo, string][] = [
      ['recetas', 'recetas'],
      ['categorias', 'categorias_producto'],
      ['tamanos', 'tamanos'],
      ['productoTamanos', 'producto_tamanos'],
      ['costosProducto', 'v_costo_producto'],
      ['costosSubreceta', 'v_costo_subreceta'],
      ['lineas', 'receta_lineas'],
      ['cantidades', 'linea_cantidades'],
      ['insumos', 'insumos'],
      ['categoriasInsumo', 'categorias_insumo'],
      ['proveedores', 'proveedores'],
      ['resumen', 'v_resumen'],
      ['canales', 'canales'],
      ['codigosPos', 'producto_codigo_pos'],
      ['preciosLista', 'precios_lista'],
    ];
    expect(Object.keys(d).sort()).toEqual(tablas.map(([k]) => k).sort());
    const vivo = Object.fromEntries(
      await Promise.all(tablas.map(async ([k, t]) => [k, await filas(`select * from ${t}`)])),
    ) as unknown as DatosExcelCosteo;
    expect(hojasCosteo(d, 'x')).toEqual(hojasCosteo(vivo, 'x'));
  });

  it('guardar corte: con nombre, aunque nada cambie; sin nombre, no', async () => {
    const id = await comoUsuario(
      db,
      admin,
      async () => (await filas<{ r: number }>(`select costeo_guardar_corte('  Antes del alza ') r`))[0].r,
    );
    expect(await filas('select origen, nombre, creado_por from costeo_cortes where id = $1', [id])).toEqual([
      { origen: 'manual', nombre: 'Antes del alza', creado_por: admin },
    ]);
    // El de la noche no repite lo que ya guardó el manual.
    expect(await diario()).toBeNull();
    await expect(comoUsuario(db, admin, () => filas(`select costeo_guardar_corte('  ')`))).rejects.toThrow(
      /nombre/,
    );
  });

  it('solo los roles de Costeo leen y guardan; nadie escribe ni borra directo', async () => {
    expect(
      (await comoUsuario(db, admin, () => filas('select id from costeo_cortes'))).length,
    ).toBeGreaterThan(0);
    expect(await comoUsuario(db, sucursales, () => filas('select id from costeo_cortes'))).toEqual([]);
    await expect(
      comoUsuario(db, sucursales, () => filas(`select costeo_guardar_corte('x')`)),
    ).rejects.toThrow(/Sin acceso/);
    for (const sql of [
      'delete from costeo_cortes',
      `update costeo_cortes set nombre = 'x'`,
      'select costeo_corte_diario()',
      'select costeo_foto()',
    ])
      await expect(comoUsuario(db, admin, () => filas(sql))).rejects.toThrow(/permission denied/);
  });
});
