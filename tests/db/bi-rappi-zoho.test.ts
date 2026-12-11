import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { crearDbLocal } from '../../scripts/db/pglite';
import { comoUsuario, crearUsuario } from './utilidades';
import { leerFilasRappiZoho, lineasRappiZoho } from '../../lib/bi/rappi-zoho';

// Migración 123 y F3 (docs/bi/06-RAPPI-ZOHO.md): el Rappi de Zoho cuenta en el tablero y apaga el aviso de su día.
let db: PGlite;
let usuario: string;
type T = Record<string, any>;
const L = (pedido: string) => ({
  pedido, linea: 1, hora: 9, canal: 'mostrador', metodo_pago: 'CARTAO', tipo_pago: 'EMV', smartphone: false,
  opcion_consumo: null, codigo: '5IL', nombre: 'Iced Latte', unidades: 1, importe_cent: 10000, importe_neto_cent: 10000,
  descuento_cent: 0,
});
const servicio = async (sql: string, params: unknown[] = []) => {
  await db.exec('set role service_role');
  try { return await db.query(sql, params); } finally { await db.exec('reset role'); }
};
const guardar = (fuente: string, f: string, ls: unknown[], portal = false) =>
  servicio('select public.bi_guardar_dia($1,384,$2,true,now(),$3,$4)', [fuente, f, JSON.stringify(ls), portal]);
const rpc = (fn: string, p: Record<string, unknown>) =>
  comoUsuario(db, usuario, async () => (await db.query<{ r: T }>(`select public.${fn}($1) r`, [JSON.stringify(p)])).rows[0].r);
const rappi = (f: string) =>
  lineasRappiZoho(leerFilasRappiZoho(`${f}|13|2429357519|PUMLAT|Pumpkin Latte|2|180|RAPPI`));

beforeAll(async () => {
  db = await crearDbLocal();
  usuario = await crearUsuario(db, 'sucursales');
  await db.query(`insert into perfil_modulos (user_id, modulo, nivel) values ($1,'bi','lectura')`, [usuario]);
  await db.query('insert into perfil_sucursales (user_id, company_id) values ($1,384)', [usuario]);
  await guardar('pos', '2026-04-01', [L('A')]);
  await guardar('pos', '2026-04-02', [L('B')]);
  await guardar('pos', '2026-10-01', [L('C')], true);
});
afterAll(async () => db.close());

describe('Rappi de Zoho en el BI (F3)', () => {
  it('sin carga de Zoho, la tienda cuenta como pendiente de Rappi', async () => {
    expect((await rpc('bi_opciones', { desde: '2026-04-01', hasta: '2026-04-02' })).tiendas_sin_rappi).toBe(1);
  });

  it('con zoho_rappi en un solo día, sigue pendiente; con los dos, ya no', async () => {
    await guardar('zoho_rappi', '2026-04-01', rappi('2026-04-01'));
    expect((await rpc('bi_opciones', { desde: '2026-04-01', hasta: '2026-04-02' })).tiendas_sin_rappi).toBe(1);
    expect((await rpc('bi_opciones', { desde: '2026-04-01', hasta: '2026-04-01' })).tiendas_sin_rappi).toBe(0);
    await guardar('zoho_rappi', '2026-04-02', []);
    expect((await rpc('bi_opciones', { desde: '2026-04-01', hasta: '2026-04-02' })).tiendas_sin_rappi).toBe(0);
  });

  it('el tablero suma el Rappi de Zoho como «RAPPI»: un ticket, dos unidades, el neto completo', async () => {
    const t = await rpc('bi_tablero', { desde: '2026-04-01', hasta: '2026-04-01', companias: [384] });
    expect(t.kpis).toMatchObject({ tickets: 2, unidades: 3, venta_cent: 28000 });
    expect(t.por_pago.map((x: T) => x.etiqueta).sort()).toEqual(['RAPPI', 'TABLET - CARD']);
  });

  it('en un día con portal de Rappi, el Rappi de Zoho se ignora (sin doble conteo)', async () => {
    await guardar('zoho_rappi', '2026-10-01', rappi('2026-10-01'));
    const t = await rpc('bi_tablero', { desde: '2026-10-01', hasta: '2026-10-01', companias: [384] });
    expect(t.kpis.tickets).toBe(1);
  });
});
