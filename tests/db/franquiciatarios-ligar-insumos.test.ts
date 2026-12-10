import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { crearDbLocal } from '../../scripts/db/pglite';
import { crearInsumo } from './fabricas';
import { comoUsuario, crearUsuario, darModulo } from './utilidades';

// Migración 117: el artículo del inventario de la sucursal se liga con su insumo de Costeo solo por
// franq_insumo_ligar (con conversión de unidad y registro); la guarda sigue sin dejar cambiar insumo_id a mano.
let db: PGlite;
let gerente: string;
let aceite: string, focaccia: string, inactivo: string;
const E = 514;

async function articulo(nombre: string, unidad: string, ligado: string | null = null) {
  const r = await db.query<{ id: number }>(
    `insert into franq_insumos (company_id, insumo_id, nombre, unidad, orden, origen, categoria, creado_por)
     values ($1, $2, $3, $4, 1, 'importado', 'PRUEBA', $5) returning id`,
    [E, ligado, nombre, unidad, gerente],
  );
  return r.rows[0].id;
}
const ligado = async (id: number) =>
  (await db.query<{ i: string | null }>('select insumo_id i from franq_insumos where id = $1', [id])).rows[0]
    .i;

beforeAll(async () => {
  db = await crearDbLocal();
  gerente = await crearUsuario(db, 'franquiciado');
  await darModulo(db, gerente, 'franquiciatarios', 'lectura');
  await db.query(`insert into franq_miembros (user_id, company_id, rol) values ($1, $2, 'gerente')`, [
    gerente,
    E,
  ]);
  aceite = await crearInsumo(db, {
    nombre: 'ACEITE DE OLIVA',
    costoPaquete: 290,
    presentacion: 1000,
    unidad: 'ml',
  });
  focaccia = await crearInsumo(db, {
    nombre: 'PAN FOCACCIA',
    costoPaquete: 61.6,
    presentacion: 280,
    unidad: 'gr',
  });
  inactivo = await crearInsumo(db, {
    nombre: 'VIEJO',
    costoPaquete: 1,
    presentacion: 1,
    unidad: 'pza',
    activo: false,
  });
});
afterAll(async () => db?.close());

describe('ligar artículos del inventario con Costeo', () => {
  it('a mano sigue prohibido cambiar insumo_id', async () => {
    const id = await articulo('Aceite de Oliva Nutun 1 L', 'litros');
    await expect(
      db.query('update franq_insumos set insumo_id = $1 where id = $2', [aceite, id]),
    ).rejects.toThrow(/Solo cambian/);
    expect(await ligado(id)).toBeNull();
  });

  it('franq_insumo_ligar liga, deja registro y la bandera no queda abierta', async () => {
    const id = await articulo('Aceite de Oliva Extra Virgen Nutun Pet 1 L', 'litros');
    await db.query(`select franq_insumo_ligar($1, $2, 'Nombre distinto en la tienda')`, [id, aceite]);
    expect(await ligado(id)).toBe(aceite);
    const reg = (
      await db.query<{ antes: string | null; despues: string; nota: string }>(
        'select antes, despues, nota from franq_insumo_enlaces where franq_insumo_id = $1',
        [id],
      )
    ).rows;
    expect(reg).toEqual([{ antes: null, despues: aceite, nota: 'Nombre distinto en la tienda' }]);
    // Después de la función, un cambio directo en la misma transacción vuelve a estar prohibido.
    await expect(
      db.transaction(async (tx) => {
        await tx.query(`select franq_insumo_ligar($1, $2, 'Otra vez')`, [id, aceite]);
        await tx.query('update franq_insumos set insumo_id = null where id = $1', [id]);
      }),
    ).rejects.toThrow(/Solo cambian/);
    // Corregir un enlace también deja registro.
    await db.query(`select franq_insumo_ligar($1, null, 'Se desliga por prueba')`, [id]);
    expect(await ligado(id)).toBeNull();
    expect(
      (await db.query('select 1 from franq_insumo_enlaces where franq_insumo_id = $1', [id])).rows,
    ).toHaveLength(2);
  });

  it('rechaza unidades sin conversión, insumos inactivos y notas vacías', async () => {
    const plancha = await articulo('PLANCHA FOCACCIA', 'piezas');
    await expect(
      db.query(`select franq_insumo_ligar($1, $2, 'Prueba')`, [plancha, focaccia]),
    ).rejects.toThrow(/no convierte/);
    await expect(
      db.query(`select franq_insumo_ligar($1, $2, 'Prueba')`, [plancha, inactivo]),
    ).rejects.toThrow(/no está activo/);
    const otro = await articulo('Otro', 'piezas');
    await expect(db.query(`select franq_insumo_ligar($1, null, '  ')`, [otro])).rejects.toThrow(/por qué/);
    expect(await ligado(plancha)).toBeNull();
  });

  it('el portal no puede llamarla ni leer el registro', async () => {
    const id = await articulo('Aceite', 'litros');
    await expect(
      comoUsuario(db, gerente, () => db.query(`select franq_insumo_ligar($1, $2, 'Prueba')`, [id, aceite])),
    ).rejects.toThrow(/permission denied/);
    await expect(
      comoUsuario(db, gerente, () => db.query('select * from franq_insumo_enlaces')),
    ).rejects.toThrow(/permission denied/);
  });

  it('el registro es solo inserción', async () => {
    await expect(db.query(`update franq_insumo_enlaces set nota = 'x'`)).rejects.toThrow();
    await expect(db.query('delete from franq_insumo_enlaces')).rejects.toThrow();
  });
});
