import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { crearDbLocal } from '../../scripts/db/pglite';
import { comoUsuario, crearUsuario, darModulo } from './utilidades';

// Migración 124: cada recepción de pedido deja un pendiente para Zoho (spec 2026-12-11-recepcion-actualiza-zoho-design.md).
type F = Record<string, any>;
let db: PGlite;
let gerente: string;
const E = 514;
const P1 = '04598135-cfcd-428c-96f8-4f9e8627bab4';
const P2 = '1f48253a-28bf-4f73-9ef3-9b52cf3d89a7';

async function comoServicio<T>(fn: () => Promise<T>): Promise<T> {
  await db.exec('set role service_role');
  try {
    return await fn();
  } finally {
    await db.exec('reset role');
  }
}
const recibir = (pedido: string, folio: string, dif: unknown[], obs: string | null) =>
  comoUsuario(db, gerente, () =>
    db.query<F>('select public.franq_recibir($1,$2,$3,$4::jsonb,$5,null,$6) id', [
      E,
      pedido,
      folio,
      JSON.stringify(dif),
      obs,
      'tablet',
    ]),
  );

beforeAll(async () => {
  db = await crearDbLocal();
  gerente = await crearUsuario(db, 'franquiciado');
  await darModulo(db, gerente, 'franquiciatarios', 'lectura');
  await db.query(`insert into franq_miembros (user_id, company_id, rol) values ($1,$2,'gerente')`, [
    gerente,
    E,
  ]);
});
afterAll(async () => db.close());

describe('migración 124 · cola de entregas a Zoho', () => {
  it('la recepción deja su pendiente con folio, día CDMX y diferencias', async () => {
    await recibir(P1, '#CMS3395', [], null);
    await recibir(
      P2,
      '#CMS3396',
      [{ nombre: 'Café', sku: 'INS-CAF-003', pedido: 6, recibido: 5 }],
      'faltó uno',
    );
    const f = (
      await db.query<F>(
        `select e.folio, e.fecha::text fecha, e.completo, e.diferencias, e.estado, e.intentos,
                e.fecha = (r.registrado_en at time zone 'America/Mexico_City')::date mismo_dia
           from com_zoho_entregas e join franq_recepciones r on r.id = e.recepcion_id order by e.id`,
      )
    ).rows;
    expect(f.map((x) => [x.folio, x.completo, x.estado, x.intentos, x.mismo_dia])).toEqual([
      ['#CMS3395', true, 'pendiente', 0, true],
      ['#CMS3396', false, 'pendiente', 0, true],
    ]);
    expect(f[1].diferencias[0]).toMatchObject({ sku: 'INS-CAF-003', recibido: 5 });
  });

  it('tomar aparta los pendientes vencidos: una segunda corrida no los vuelve a ver', async () => {
    const a = await comoServicio(() => db.query<F>('select id from public.com_zoho_entregas_tomar(10)'));
    expect(a.rows).toHaveLength(2);
    const b = await comoServicio(() => db.query<F>('select id from public.com_zoho_entregas_tomar(10)'));
    expect(b.rows).toHaveLength(0);
    // Vencido otra vez (o reintento programado ya cumplido): se vuelve a tomar; lo terminado, nunca.
    await db.query(`update com_zoho_entregas set proximo_intento = now() - interval '1 minute'`);
    await db.query(`update com_zoho_entregas set estado = 'hecho' where folio = '#CMS3395'`);
    const c = await comoServicio(() => db.query<F>('select folio from public.com_zoho_entregas_tomar(10)'));
    expect(c.rows.map((x) => x.folio)).toEqual(['#CMS3396']);
  });

  it('lectura con Comercializadora; nadie autenticado escribe ni toma', async () => {
    const lector = await crearUsuario(db, 'interno');
    await darModulo(db, lector, 'comercializadora', 'lectura');
    const n = await comoUsuario(db, lector, () =>
      db.query<F>('select count(*)::int n from com_zoho_entregas'),
    );
    expect(n.rows[0].n).toBe(2);
    const sin = await comoUsuario(db, gerente, () =>
      db.query<F>('select count(*)::int n from com_zoho_entregas'),
    );
    expect(sin.rows[0].n).toBe(0);
    await expect(
      comoUsuario(db, lector, () => db.query(`update com_zoho_entregas set estado = 'hecho'`)),
    ).rejects.toThrow();
    await expect(
      comoUsuario(db, lector, () => db.query('select * from public.com_zoho_entregas_tomar(1)')),
    ).rejects.toThrow();
  });
});
