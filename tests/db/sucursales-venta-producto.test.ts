import { beforeAll, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { crearDbLocal } from '../../scripts/db/pglite';
import { comoUsuario, crearUsuario, darModulo } from './utilidades';

let db: PGlite;
let usuario: string;
let sinModulo: string;
const uno = <T>(u: string, sql: string) =>
  comoUsuario(db, u, async () => (await db.query<{ r: T }>(sql)).rows[0].r);
const VENTA = (d = '2026-12-01', h = '2026-12-02') =>
  `select sucursales_venta_producto(array[513,514,545], '${d}', '${h}') r`;
const dia = (company: number, fecha: string, productos: unknown, venta: number, corte = 86400) =>
  db.query(
    `insert into sucursales_resumen_dia (company_id, fecha, leido_en, corte_segundo, completa, origenes, horas, tramos, productos)
     values ($1, $2, now(), $3, true, $4, '{}', null, $5)`,
    [company, fecha, corte, JSON.stringify({ mostrador: { venta_cent: venta } }), JSON.stringify(productos)],
  );

beforeAll(async () => {
  db = await crearDbLocal();
  usuario = await crearUsuario(db, 'sucursales');
  sinModulo = await crearUsuario(db, 'operaciones');
  await darModulo(db, usuario, 'sucursales', 'lectura');
  await db.query(
    'insert into perfil_sucursales (user_id, company_id) values ($1, 513), ($1, 514), ($2, 513)',
    [usuario, sinModulo],
  );
  await dia(
    513,
    '2026-12-01',
    [['codigo:LAT', 'LAT', 'Latte', { mostrador: [3, 18000], rappi: [1, 7000] }]],
    25000,
  );
  await dia(513, '2026-12-02', [['codigo:LAT', 'LAT', 'Latte', { mostrador: [2, 12000] }]], 12000, 43200);
  await dia(513, '2026-12-03', [['codigo:LAT', 'LAT', 'Latte', { mostrador: [9, 99000] }]], 99000);
  await dia(545, '2026-12-01', [['codigo:LAT', 'LAT', 'Latte', { mostrador: [9, 99000] }]], 99000);
});

describe('migración 150', () => {
  it('suma por sucursal, producto y origen solo del periodo y de las sucursales asignadas', async () => {
    expect(await uno(usuario, VENTA())).toEqual({
      productos: [
        [513, 'LAT', 'Latte', 'mostrador', 5, 30000],
        [513, 'LAT', 'Latte', 'rappi', 1, 7000],
      ],
      // 514 sin renglones: no sale (sin datos no es cero). Un día a medias.
      dias: [[513, 2, 1, 37000]],
    });
  });

  it('sin el módulo no devuelve nada, y el periodo tiene tope de 120 días', async () => {
    expect(await uno(sinModulo, VENTA())).toEqual({ productos: [], dias: [] });
    await expect(uno(usuario, VENTA('2026-08-01', '2026-11-28'))).resolves.toBeDefined();
    await expect(uno(usuario, VENTA('2026-08-01', '2026-11-29'))).rejects.toThrow(/120/);
  });

  it('aperturas: solo de las sucursales asignadas', async () => {
    const sql = `select coalesce(array_agg(company_id order by company_id), '{}') r from sucursales_aperturas(array[513,514,545])`;
    expect(await uno(usuario, sql)).toEqual([513, 514]);
    expect(await uno(sinModulo, sql)).toEqual([]);
  });
});
