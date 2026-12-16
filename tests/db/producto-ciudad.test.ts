import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { crearDbLocal } from '../../scripts/db/pglite';
import { comoUsuario, crearUsuario, darModulo } from './utilidades';

/**
 * Migración 129: venta de un producto por sucursal de la ciudad, de los productos que guarda el corte. Mismo acceso que
 * las demás sucursales_ciudad_* (módulo Sucursales) y solo sucursales de la ciudad.
 */
let db: PGlite;
let conModulo: string;
let sinModulo: string;

const uno = async <T>(usuario: string, sql: string, args: unknown[] = []) =>
  comoUsuario(db, usuario, async () => (await db.query<{ r: T }>(sql, args)).rows[0].r);
const LLAMADA = 'select public.sucursales_ciudad_producto($1, $2, $3, $4, $5, $6, $7, $8) r';

type Prod = [string, string, string, Record<string, [number, number]>];
const LATTE = (o: Record<string, [number, number]>): Prod => ['codigo:LAT', 'LAT', 'Latte', o];
const MOKA = (o: Record<string, [number, number]>): Prod => ['codigo:MOK', 'MOK', 'Moka', o];
const dia = (company: number, fecha: string, productos: Prod[], completa = true, corte = 86400) =>
  db.query(
    `insert into sucursales_resumen_dia (company_id, fecha, leido_en, corte_segundo, completa, origenes, horas, tramos, productos)
     values ($1, $2, now(), $5, $3, '{}', '{}', null, $4)`,
    [company, fecha, completa, JSON.stringify(productos), corte],
  );

interface Respuesta {
  clave: string | null;
  productos: {
    clave: string;
    nombre: string;
    origen: string;
    lineas: number;
    importe_cent: number;
    sucursales: number;
  }[];
  dias: { company_id: number; dias: number; incompletos: number; comp: number | null; base: number | null }[];
  lineas: { company_id: number; fecha: string; origen: string; lineas: number; importe_cent: number }[];
}

beforeAll(async () => {
  db = await crearDbLocal();
  conModulo = await crearUsuario(db, 'sucursales');
  sinModulo = await crearUsuario(db, 'operaciones');
  await darModulo(db, conModulo, 'sucursales', 'lectura');
  // 1–2 dic y la semana anterior (24–25 nov). 513 tiene todo; 514 no tiene el 25-nov; 545 (Polanco) no es de GDL.
  await dia(513, '2026-12-01', [
    LATTE({ mostrador: [3, 18000], rappi: [1, 7000] }),
    MOKA({ mostrador: [10, 90000] }),
  ]);
  await dia(513, '2026-12-02', [LATTE({ mostrador: [2, 12000] })]);
  await dia(514, '2026-12-01', [LATTE({ app: [5, 30000] })], false);
  await dia(514, '2026-12-02', [MOKA({ mostrador: [1, 9000] })]);
  for (const f of ['2026-11-24', '2026-11-25']) await dia(513, f, [LATTE({ mostrador: [1, 6000] })]);
  await dia(514, '2026-11-24', [LATTE({ mostrador: [4, 24000] })]);
  // Un día a medias (sin el corte de cierre): no cuenta para comparar.
  await dia(514, '2026-11-25', [MOKA({ mostrador: [1, 9000] })], true, 43200);
  await dia(545, '2026-12-01', [LATTE({ mostrador: [99, 999900] })]);
});
afterAll(async () => db?.close());

describe('sucursales_ciudad_producto (migración 129)', () => {
  it('sin clave elige el producto de más importe y suma solo las sucursales de la ciudad', async () => {
    const r = await uno<Respuesta>(conModulo, LLAMADA, [
      'guadalajara',
      '2026-12-01',
      '2026-12-02',
      null,
      null,
      null,
      null,
      null,
    ]);
    expect(r.clave).toBe('codigo:MOK');
    expect(r.productos.map((p) => [p.clave, p.origen, p.lineas, p.importe_cent, p.sucursales])).toEqual([
      ['codigo:MOK', 'mostrador', 11, 99000, 2],
      ['codigo:LAT', 'app', 5, 30000, 2],
      ['codigo:LAT', 'mostrador', 5, 30000, 2],
      ['codigo:LAT', 'rappi', 1, 7000, 2],
    ]);
    expect(r.lineas.map((l) => [l.company_id, l.fecha, l.lineas])).toEqual([
      [513, '2026-12-01', 10],
      [514, '2026-12-02', 1],
    ]);
    expect(r.dias.find((d) => d.company_id === 514)).toMatchObject({
      dias: 2,
      incompletos: 1,
      comp: null,
      base: null,
    });
    expect(r.dias).toHaveLength(11);
  });

  it('con clave y comparación trae el producto en las dos ventanas y los días guardados de cada una', async () => {
    const r = await uno<Respuesta>(conModulo, LLAMADA, [
      'guadalajara',
      '2026-12-01',
      '2026-12-02',
      'codigo:LAT',
      '2026-12-01',
      '2026-12-02',
      '2026-11-24',
      '2026-11-25',
    ]);
    expect(r.clave).toBe('codigo:LAT');
    expect(r.lineas.map((l) => [l.company_id, l.fecha, l.origen, l.lineas, l.importe_cent])).toEqual([
      [513, '2026-11-24', 'mostrador', 1, 6000],
      [514, '2026-11-24', 'mostrador', 4, 24000],
      [513, '2026-11-25', 'mostrador', 1, 6000],
      [513, '2026-12-01', 'mostrador', 3, 18000],
      [513, '2026-12-01', 'rappi', 1, 7000],
      [514, '2026-12-01', 'app', 5, 30000],
      [513, '2026-12-02', 'mostrador', 2, 12000],
    ]);
    expect(r.dias.filter((d) => d.dias).map((d) => [d.company_id, d.comp, d.base])).toEqual([
      [513, 2, 2],
      [514, 2, 1],
    ]);
  });

  it('la lista de productos es la misma de «Lo más vendido» del tablero de la ciudad', async () => {
    for (const [d, h] of [
      ['2026-12-01', '2026-12-02'],
      ['2026-11-24', '2026-12-02'],
    ]) {
      const r = await uno<Respuesta>(conModulo, LLAMADA, ['guadalajara', d, h, null, null, null, null, null]);
      const periodo = await uno<{ productos: unknown[] }>(
        conModulo,
        'select public.sucursales_ciudad_tablero_periodo($1, $2, $3, $4) r',
        ['guadalajara', [513, 514, 545], d, h],
      );
      expect(r.productos).toEqual(periodo.productos);
    }
  });

  it('sin el módulo no hay sucursales; el periodo y la comparación se validan', async () => {
    const r = await uno<Respuesta>(sinModulo, LLAMADA, [
      'guadalajara',
      '2026-12-01',
      '2026-12-02',
      null,
      null,
      null,
      null,
      null,
    ]);
    expect(r).toEqual({ clave: null, productos: [], dias: [], lineas: [] });
    const mal = (args: unknown[]) => comoUsuario(db, conModulo, () => db.query(LLAMADA, args));
    await expect(
      mal(['guadalajara', '2026-12-02', '2026-12-01', null, null, null, null, null]),
    ).rejects.toThrow(/Periodo inválido/);
    await expect(
      mal(['guadalajara', '2026-08-01', '2026-12-01', null, null, null, null, null]),
    ).rejects.toThrow(/Periodo inválido/);
    await expect(
      mal(['guadalajara', '2026-12-01', '2026-12-02', null, '2026-12-01', null, null, null]),
    ).rejects.toThrow(/incompleta/);
    await expect(
      mal([
        'guadalajara',
        '2026-12-01',
        '2026-12-02',
        null,
        '2026-11-30',
        '2026-12-02',
        '2026-11-24',
        '2026-11-25',
      ]),
    ).rejects.toThrow(/Comparación inválida/);
    await expect(
      mal(['guadalajara', '2026-12-01', '2026-12-02', 'x'.repeat(301), null, null, null, null]),
    ).rejects.toThrow(/Producto/);
  });

  it('solo usuarios del portal: anon no la ejecuta', async () => {
    await db.exec('set role anon');
    try {
      await expect(
        db.query(LLAMADA, ['guadalajara', '2026-12-01', '2026-12-02', null, null, null, null, null]),
      ).rejects.toThrow(/permission denied/);
    } finally {
      await db.exec('reset role');
    }
  });
});
