import { afterAll, beforeAll, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { crearDbLocal } from '../../scripts/db/pglite';
import type { RpcPeriodoSucursal } from '../../lib/sucursales/periodo-rapido-servidor';
import { comoUsuario, crearUsuario, darModulo } from './utilidades';

/** Migración 147 (docs/sucursales/16): días cerrados de una sucursal, sin contar dos veces el Rappi de Zoho. */
let db: PGlite;
let u: string; // módulo Sucursales con 545
const leer = (quien: string, c: number, d: string, h: string, detalle = true) =>
  comoUsuario(
    db,
    quien,
    async () =>
      (
        await db.query<{ r: RpcPeriodoSucursal | null }>(`select sucursales_periodo($1, $2, $3, $4) r`, [
          c,
          d,
          h,
          detalle,
        ])
      ).rows[0].r,
  );
const serie = (h: number, v: number) => Array.from({ length: 24 }, (_, i) => (i === h ? v : 0));
const dia = (fecha: string, por: Record<string, [number, number]>, corte = 86400, completa = true) =>
  db.query(
    `insert into sucursales_resumen_dia (company_id, fecha, leido_en, corte_segundo, completa, origenes, horas, productos)
     values (545, $1, now(), $2, $3, $4, $5, $6)`,
    [
      fecha,
      corte,
      completa,
      JSON.stringify(
        Object.fromEntries(
          Object.entries(por).map(([o, [p, v]]) => [
            o,
            { pedidos: p, venta_cent: v, descuento_cent: 10, lineas: p },
          ]),
        ),
      ),
      JSON.stringify(
        Object.fromEntries(Object.entries(por).map(([o, [p, v]]) => [o, [serie(9, p), serie(9, v)]])),
      ),
      JSON.stringify([['codigo:L', 'L', 'Latte', por]]),
    ],
  );
const linea = (
  fuente: string,
  fecha: string,
  pedido: string,
  n: number,
  canal: string,
  metodo: string,
  cent: number,
) =>
  db.query(
    `insert into bi_lineas (fuente, company_id, fecha, pedido, linea, hora, canal, metodo_pago, tipo_pago, smartphone,
       codigo, nombre, unidades, importe_cent, importe_neto_cent, descuento_cent)
     values ($1, 545, $2, $3, $4, 10, $5, $6, 'X', false, 'LATTE', 'LATTE', 1, $7, $7, 0)`,
    [fuente, fecha, pedido, n, canal, metodo, cent],
  );
const carga = (fuente: string, fecha: string, rappiEnPos: boolean) =>
  db.query(
    `insert into bi_cargas (fuente, company_id, fecha, leido_en, completa, rappi_en_pos, lineas)
     values ($1, 545, $2, now(), true, $3, 1)`,
    [fuente, fecha, rappiEnPos],
  );

beforeAll(async () => {
  db = await crearDbLocal();
  u = await crearUsuario(db, 'sucursales');
  await darModulo(db, u, 'sucursales', 'lectura');
  await db.query('insert into perfil_sucursales (user_id, company_id) values ($1, 545)', [u]);
  // 1-sep: POS + un pedido de Zoho con dos líneas. 2-sep: el Rappi ya venía en el POS. 3-sep: Rappi del portal.
  await dia('2026-09-01', { mostrador: [2, 2000] });
  await dia('2026-09-02', { mostrador: [1, 1000] });
  await dia('2026-09-03', { mostrador: [1, 1000], rappi: [1, 700] });
  // 4-sep: abierto; 5-sep: cerrado pero incompleto; 6-sep: sin renglón.
  await dia('2026-09-04', { mostrador: [9, 9000] }, 43200);
  await dia('2026-09-05', { mostrador: [9, 9000] }, 86400, false);
  await carga('pos', '2026-09-01', false);
  await carga('pos', '2026-09-02', true);
  for (const f of ['2026-09-01', '2026-09-02', '2026-09-03']) {
    await linea('zoho_rappi', f, 'z1', 1, 'rappi', 'RAPPI', 300);
    await linea('zoho_rappi', f, 'z1', 2, 'rappi', 'RAPPI', 200);
  }
  await linea('pos', '2026-09-01', 'p1', 1, 'mostrador', 'CARTAO', 600);
  await linea('pos', '2026-09-01', 'p1', 2, 'mostrador', 'CARTAO', 400);
  await linea('pos', '2026-09-01', 'p2', 1, 'mostrador', 'DINHEIRO', 1000);
  // Un día abierto no aporta formas de pago aunque el BI ya las tenga.
  await linea('pos', '2026-09-04', 'p9', 1, 'mostrador', 'CARTAO', 9000);
}, 120_000);
afterAll(() => db.close());

it('solo días cerrados y completos; el Rappi de Zoho entra una vez y no pisa al del portal ni al del POS', async () => {
  const r = (await leer(u, 545, '2026-09-01', '2026-09-06'))!;
  expect(r.primera).toBe('2026-09-01');
  expect(r.abiertos).toEqual(['2026-09-04', '2026-09-05', '2026-09-06']);
  expect(r.rappi_zoho).toBe('2026-09-01');
  expect(r.dias).toEqual([
    ['2026-09-01', 'mostrador', 2, 2000, 10, 2],
    ['2026-09-01', 'rappi', 1, 500, 0, 2],
    ['2026-09-02', 'mostrador', 1, 1000, 10, 1],
    ['2026-09-03', 'mostrador', 1, 1000, 10, 1],
    ['2026-09-03', 'rappi', 1, 700, 10, 1],
  ]);
  expect(r.horas).toEqual([
    ['mostrador', 9, 4, 4000],
    ['rappi', 9, 1, 700],
    ['rappi', 10, 1, 500],
  ]);
  expect(r.productos).toEqual([
    ['codigo:L', 'L', 'Latte', 'mostrador', 4, 4000],
    ['codigo:L', 'L', 'Latte', 'rappi', 1, 700],
    [null, null, 'LATTE', 'rappi', 2, 500],
  ]);
  expect(r.pagos).toEqual([
    ['mostrador', 'CARTAO', 1, 1000],
    ['mostrador', 'DINHEIRO', 1, 1000],
    ['rappi', 'RAPPI', 1, 500],
  ]);
});

it('sin detalle no trae productos ni pagos, y los días son los mismos', async () => {
  const con = (await leer(u, 545, '2026-09-01', '2026-09-03'))!;
  const sin = (await leer(u, 545, '2026-09-01', '2026-09-03', false))!;
  expect([sin.productos, sin.pagos]).toEqual([[], []]);
  expect([sin.dias, sin.horas]).toEqual([con.dias, con.horas]);
});

it('sin ventas en el periodo: listas vacías y todos los días abiertos', async () => {
  const r = (await leer(u, 545, '2026-08-01', '2026-08-02'))!;
  expect(r).toMatchObject({ dias: [], horas: [], productos: [], pagos: [], rappi_zoho: null });
  expect(r.abiertos).toHaveLength(2);
});

it('sin la sucursal o sin el módulo, null; anon no la ejecuta; más de un año, error', async () => {
  expect(await leer(u, 513, '2026-09-01', '2026-09-03')).toBeNull();
  const otro = await crearUsuario(db, 'sucursales');
  await db.query('insert into perfil_sucursales (user_id, company_id) values ($1, 545)', [otro]);
  expect(await leer(otro, 545, '2026-09-01', '2026-09-03')).toBeNull();
  await expect(leer(u, 545, '2025-01-01', '2026-09-03')).rejects.toThrow(/un año/);
  await expect(leer(u, 545, '2026-09-03', '2026-09-01')).rejects.toThrow(/inválido/);
  await db.exec('set role anon');
  await expect(
    db
      .query(`select sucursales_periodo(545, '2026-09-01', '2026-09-03')`)
      .finally(() => db.exec('reset role')),
  ).rejects.toThrow(/permission denied/);
});
