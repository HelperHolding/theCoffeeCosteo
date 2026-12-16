import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { crearDbLocal } from '../../scripts/db/pglite';
import { comoUsuario, crearUsuario, darModulo } from './utilidades';

/**
 * Migración 128: consumo por día de las sucursales con tablero de ciudad. Lo escribe solo el corte (service_role) y solo
 * para las de sucursales_ciudades; el rango de la ciudad lo lee todo usuario con el módulo Sucursales (como las demás
 * sucursales_ciudad_*, migración 99) y suma días, cobertura, vendidos sin receta y el periodo anterior comparable.
 */
let db: PGlite;
let conModulo: string; // módulo Sucursales sin sucursales asignadas
let sinModulo: string;
const LECHE = '00000000-0000-0000-0000-000000000001';
const CAFE = '00000000-0000-0000-0000-000000000002';

const uno = async <T>(usuario: string, sql: string, args: unknown[] = []) =>
  comoUsuario(db, usuario, async () => (await db.query<{ r: T }>(sql, args)).rows[0].r);

const guardar = (fecha: string, company: number, insumos: unknown[], meta: Record<string, unknown> = {}) =>
  db.query('select public.sucursales_guardar_consumo_dia($1, $2, $3, $4)', [
    fecha,
    company,
    JSON.stringify({
      recetas_leidas_en: '2026-12-16T12:00:00Z',
      completa: true,
      cobertura: { mostrador: { lineas: 10, incluidas: 9, generico: 0, sinCodigo: 1, sinEnlace: 0 } },
      sin_receta: { mostrador: [{ nombre: 'Galleta nueva', unidades: 2, sinCodigo: true }] },
      ...meta,
    }),
    JSON.stringify(insumos),
  ]);
const leche = (origen: string, cantidad: number) => ({
  origen,
  insumo_id: LECHE,
  insumo: 'LECHE ENTERA',
  unidad: 'ml',
  categoria: 'LECHE',
  cantidad,
});

beforeAll(async () => {
  db = await crearDbLocal();
  conModulo = await crearUsuario(db, 'sucursales');
  sinModulo = await crearUsuario(db, 'operaciones');
  await darModulo(db, conModulo, 'sucursales', 'lectura');
  await db.exec('set role service_role');
  try {
    // Periodo 1–2 dic y su anterior (29–30 nov). 513 tiene los cuatro días; 514 solo el 1 y el 2.
    for (const f of ['2026-11-29', '2026-11-30']) await guardar(f, 513, [leche('mostrador', 100)]);
    await guardar('2026-12-01', 513, [
      leche('mostrador', 300),
      leche('rappi', 50),
      { ...leche('mostrador', 18), insumo_id: CAFE, insumo: 'CAFÉ', unidad: 'gr', categoria: 'CAFÉ' },
    ]);
    await guardar('2026-12-02', 513, [leche('mostrador', 200)]);
    await guardar('2026-12-01', 514, [leche('mostrador', 1000)], { completa: false });
    await guardar('2026-12-02', 514, [leche('mostrador', 1000)]);
    // Volver a guardar un día lo reemplaza (hoy se recalcula en cada corte).
    await guardar('2026-12-02', 514, [leche('mostrador', 500)]);
  } finally {
    await db.exec('reset role');
  }
});
afterAll(async () => db.close());

describe('consumo por día (migración 128)', () => {
  it('solo se guardan las sucursales con tablero de ciudad', async () => {
    await db.exec('set role service_role');
    try {
      await expect(guardar('2026-12-01', 545, [leche('mostrador', 1)])).rejects.toThrow(/tablero de ciudad/);
    } finally {
      await db.exec('reset role');
    }
  });

  it('el portal no escribe ni lee las tablas', async () => {
    await expect(comoUsuario(db, conModulo, () => guardar('2026-12-03', 513, []))).rejects.toThrow(
      /permission denied/,
    );
    for (const t of ['sucursales_consumo_dia', 'sucursales_consumo_dia_sucursal'])
      await expect(comoUsuario(db, conModulo, () => db.query(`select * from ${t}`))).rejects.toThrow(
        /permission denied/,
      );
  });

  it('el rango suma días, cobertura y sin receta; compara solo con las sucursales de días completos', async () => {
    type R = {
      primer_dia: string;
      sucursales: {
        company_id: number;
        dias: number;
        completa: boolean;
        cobertura: Record<string, Record<string, number>>;
        sin_receta: Record<string, { nombre: string; unidades: number; sinCodigo: boolean }[]>;
      }[];
      insumos: { insumo_id: string; origen: string; cantidad: number }[];
      desglose: { company_id: number; insumo_id: string; origen: string; cantidad: number }[];
      anterior: { insumo_id: string; origen: string; cantidad: number }[];
      actual_comun: { insumo_id: string; origen: string; cantidad: number }[];
      sucursales_anterior: number;
    };
    const r = await uno<R>(
      conModulo,
      `select sucursales_ciudad_consumo_rango('guadalajara', '2026-12-01', '2026-12-02') r`,
    );
    expect(r.primer_dia).toBe('2026-11-29');
    const s513 = r.sucursales.find((s) => s.company_id === 513)!;
    const s514 = r.sucursales.find((s) => s.company_id === 514)!;
    expect([s513.dias, s513.completa, s514.dias, s514.completa]).toEqual([2, true, 2, false]);
    expect(s513.cobertura.mostrador).toEqual({
      lineas: 20,
      incluidas: 18,
      generico: 0,
      sinCodigo: 2,
      sinEnlace: 0,
    });
    expect(s513.sin_receta.mostrador).toEqual([{ nombre: 'Galleta nueva', unidades: 4, sinCodigo: true }]);
    const cantidad = (xs: { insumo_id: string; origen: string; cantidad: number }[], id: string, o: string) =>
      Number(xs.find((x) => x.insumo_id === id && x.origen === o)?.cantidad ?? 0);
    // 513: 300 + 200 mostrador; 514: 1000 + 500 (el 2 de dic reemplazado).
    expect(cantidad(r.insumos, LECHE, 'mostrador')).toBe(2000);
    expect(cantidad(r.insumos, LECHE, 'rappi')).toBe(50);
    expect(cantidad(r.insumos, CAFE, 'mostrador')).toBe(18);
    expect(
      r.desglose
        .filter((d) => d.insumo_id === LECHE && d.origen === 'mostrador')
        .map((d) => [d.company_id, Number(d.cantidad)]),
    ).toEqual([
      [513, 500],
      [514, 1500],
    ]);
    // Solo 513 tiene los dos días de ambos periodos: anterior 200 contra su actual 500.
    expect(r.sucursales_anterior).toBe(1);
    expect(cantidad(r.anterior, LECHE, 'mostrador')).toBe(200);
    expect(cantidad(r.actual_comun, LECHE, 'mostrador')).toBe(500);
  });

  it('sin el módulo, vacío; rango inválido o de más de 93 días, error', async () => {
    const r = await uno<{ sucursales: unknown[]; insumos: unknown[]; desglose: unknown[] }>(
      sinModulo,
      `select sucursales_ciudad_consumo_rango('guadalajara', '2026-12-01', '2026-12-02') r`,
    );
    expect([r.sucursales, r.insumos, r.desglose]).toEqual([[], [], []]);
    await expect(
      uno(conModulo, `select sucursales_ciudad_consumo_rango('guadalajara', '2026-12-02', '2026-12-01') r`),
    ).rejects.toThrow(/Rango inválido/);
    await expect(
      uno(conModulo, `select sucursales_ciudad_consumo_rango('guadalajara', '2026-08-01', '2026-12-01') r`),
    ).rejects.toThrow(/93 días/);
  });
});
