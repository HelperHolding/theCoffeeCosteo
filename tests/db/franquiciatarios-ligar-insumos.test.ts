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
    await db.query(`select franq_insumo_ligar($1, $2, 'Nombre distinto en la tienda', $3)`, [
      id,
      aceite,
      gerente,
    ]);
    expect(await ligado(id)).toBe(aceite);
    const reg = (
      await db.query<{ antes: string | null; despues: string; nota: string; registrado_por: string }>(
        'select antes, despues, nota, registrado_por from franq_insumo_enlaces where franq_insumo_id = $1',
        [id],
      )
    ).rows;
    expect(reg).toEqual([
      { antes: null, despues: aceite, nota: 'Nombre distinto en la tienda', registrado_por: gerente },
    ]);
    // Después de la función, un cambio directo en la misma transacción vuelve a estar prohibido.
    await expect(
      db.transaction(async (tx) => {
        await tx.query(`select franq_insumo_ligar($1, $2, 'Otra vez', $3)`, [id, aceite, gerente]);
        await tx.query('update franq_insumos set insumo_id = null where id = $1', [id]);
      }),
    ).rejects.toThrow(/Solo cambian/);
    // Corregir un enlace también deja registro.
    await db.query(`select franq_insumo_ligar($1, null, 'Se desliga por prueba', $2)`, [id, gerente]);
    expect(await ligado(id)).toBeNull();
    expect(
      (await db.query('select 1 from franq_insumo_enlaces where franq_insumo_id = $1', [id])).rows,
    ).toHaveLength(2);
  });

  it('rechaza unidades sin conversión, insumos inactivos y notas vacías', async () => {
    const plancha = await articulo('PLANCHA FOCACCIA', 'piezas');
    await expect(
      db.query(`select franq_insumo_ligar($1, $2, 'Prueba', $3)`, [plancha, focaccia, gerente]),
    ).rejects.toThrow(/no convierte/);
    await expect(
      db.query(`select franq_insumo_ligar($1, $2, 'Prueba', $3)`, [plancha, inactivo, gerente]),
    ).rejects.toThrow(/no está activo/);
    const otro = await articulo('Otro', 'piezas');
    await expect(db.query(`select franq_insumo_ligar($1, null, '  ', $2)`, [otro, gerente])).rejects.toThrow(
      /por qué/,
    );
    expect(await ligado(plancha)).toBeNull();
  });

  it('migración 119: contada por «plancha (280 g)» se liga a PAN FOCACCIA y cada plancha vale 280 g', async () => {
    const plancha = await articulo('Plancha Focaccia 119', 'plancha (280 g)');
    await db.query(`select franq_insumo_ligar($1, $2, 'Carlos: 1 plancha = 280 g', $3)`, [
      plancha,
      focaccia,
      gerente,
    ]);
    expect(await ligado(plancha)).toBe(focaccia);
    const f = await db.query<{ p: string; g: string; m: string; z: string }>(
      `select franq_factor_costeo('plancha (280 g)', 'gr', 280)::text p, franq_factor_costeo('paquete de 1000 ml', 'ml', 1000)::text m,
              franq_factor_costeo('piezas', 'gr', 280)::text g, franq_factor_costeo('paquete de 6', 'pza', 6)::text z`,
    );
    expect(f.rows[0]).toEqual({ p: '280', m: '1000', g: null, z: '6' });
    // Migración 121: «botella (N ml)» también convierte con la presentación.
    const b = await db.query<{ b: string }>(
      `select franq_factor_costeo('Botella (355 ml)', 'ml', 355)::text b`,
    );
    expect(b.rows[0].b).toBe('355');
  });

  it('exige quién liga y no deja dos artículos en el mismo insumo de Costeo', async () => {
    const id = await articulo('Aceite garrafa', 'litros');
    await expect(db.query(`select franq_insumo_ligar($1, $2, 'Prueba', null)`, [id, aceite])).rejects.toThrow(
      /quién liga/,
    );
    const a = await articulo('Pesto frasco', 'kg');
    const b = await articulo('Pesto bote', 'kg');
    const pesto = await crearInsumo(db, {
      nombre: 'PESTO',
      costoPaquete: 210,
      presentacion: 600,
      unidad: 'gr',
    });
    await db.query(`select franq_insumo_ligar($1, $2, 'Prueba', $3)`, [a, pesto, gerente]);
    await expect(
      db.query(`select franq_insumo_ligar($1, $2, 'Prueba', $3)`, [b, pesto, gerente]),
    ).rejects.toThrow(/ya está ligado a «Pesto frasco/);
    expect(await ligado(b)).toBeNull();
  });

  it('el portal no puede llamarla ni leer el registro', async () => {
    const id = await articulo('Aceite', 'litros');
    await expect(
      comoUsuario(db, gerente, () =>
        db.query(`select franq_insumo_ligar($1, $2, 'Prueba', $3)`, [id, aceite, gerente]),
      ),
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
