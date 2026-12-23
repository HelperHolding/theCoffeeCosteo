import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { crearDbLocal } from '../../scripts/db/pglite';
import { comoUsuario, crearUsuario, darModulo } from './utilidades';

// Migración 111 (antes 110): categoría de los insumos de la lista, origen 'importado' y costos por unidad de conteo (solo gerencia).
let db: PGlite;
let gerente: string;
let tienda: string;
let gerenteOtra: string;
let leche: number;
const E = 514;
const OTRA = 532;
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
});
afterAll(async () => db.close());

describe('migración 111 · categoría y costos de la lista', () => {
  it('alta y edición con categoría (en mayúsculas); una edición sin categoría la conserva', async () => {
    leche = Number(
      (
        await uno(
          gerente,
          `select public.franq_insumo_guardar($1,null,'Leche entera','litros',1,true,'leche') id`,
          [E],
        )
      ).id,
    );
    expect(await uno(tienda, 'select categoria from franq_insumos where id = $1', [leche])).toEqual({
      categoria: 'LECHE',
    });
    await uno(gerente, `select public.franq_insumo_guardar($1,$2,'Leche entera 2L','litros',1,true)`, [
      E,
      leche,
    ]);
    expect(await uno(gerente, 'select nombre, categoria from franq_insumos where id = $1', [leche])).toEqual({
      nombre: 'Leche entera 2L',
      categoria: 'LECHE',
    });
    expect(
      await falla(tienda, `select public.franq_insumo_guardar($1,null,'X','kg',1,true,'Y')`, [E]),
    ).toMatch(/gerente/);
  });

  it('el origen «importado» es válido; otro no', async () => {
    await db.query(
      `insert into franq_insumos (company_id, nombre, unidad, orden, origen, categoria, creado_por)
       values ($1, 'Arugula', 'kg', 2, 'importado', 'PERECEDEROS', $2)`,
      [E, gerente],
    );
    expect(
      await falla(
        null,
        `insert into franq_insumos (company_id, nombre, unidad, orden, origen, creado_por) values ($1,'Z','kg',3,'otro',$2)`,
        [E, gerente],
      ),
    ).toMatch(/check constraint/);
  });

  it('costos: solo la gerencia los captura y los lee; el último manda; no se editan', async () => {
    expect(await falla(tienda, 'select public.franq_insumo_costo_guardar($1,$2,22)', [E, leche])).toMatch(
      /gerente/,
    );
    expect(await falla(gerente, 'select public.franq_insumo_costo_guardar($1,$2,-1)', [E, leche])).toMatch(
      /costo válido/,
    );
    await uno(gerente, 'select public.franq_insumo_costo_guardar($1,$2,22)', [E, leche]);
    await uno(gerente, 'select public.franq_insumo_costo_guardar($1,$2,23.5)', [E, leche]);
    const c = await filas(
      gerente,
      'select costo::float8 c, fuente from franq_insumo_costos where insumo_id = $1 order by id',
      [leche],
    );
    expect(c).toEqual([
      { c: 22, fuente: 'manual' },
      { c: 23.5, fuente: 'manual' },
    ]);
    expect(await filas(tienda, 'select * from franq_insumo_costos')).toEqual([]);
    expect(await filas(gerenteOtra, 'select * from franq_insumo_costos')).toEqual([]);
    expect(await falla(null, 'update franq_insumo_costos set costo = 0')).toMatch(/no se editan/);
    expect(await falla(gerenteOtra, 'select public.franq_insumo_costo_guardar($1,$2,1)', [E, leche])).toMatch(
      /gerente/,
    );
  });
});
