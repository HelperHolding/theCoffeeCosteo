import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { crearDbLocal } from '../../scripts/db/pglite';
import { comoUsuario, crearUsuario } from './utilidades';

// Migración 106: RappiAds (docs/rappi-portal/10). Escribe n8n (service_role) con rappi_importar_ads; nadie lee las
// tablas directo (las lecturas son de la migración 107, de «Módulo Sucursales»).
let db: PGlite;
let usuario: string;

const MARCA = 575472;
const TURBO = 622404;

const inversion = (periodo: number, o: Record<string, unknown> = {}) => ({
  periodo_id: periodo,
  inversion_id: periodo - 1000,
  campana_id: periodo + 5000,
  nombre: `Inversión ${periodo}`,
  estado: 'activa',
  creada: '2026-11-01T06:00:00Z',
  inicio: '2026-12-01T06:00:00Z',
  fin: '2026-12-31T05:59:59Z',
  presupuesto: 3000,
  consumido: 1200.5,
  tipo_presupuesto: 'NOMINAL',
  financiamiento: ['DISCOUNT'],
  descuento_pct: 50,
  paga_rappi: false,
  ...o,
});
const campana = (id: number, tiendas: string[], o: Record<string, unknown> = {}) => ({
  campana_id: id,
  estado: 'ACTIVE',
  presupuesto: 3000,
  estrategia: 'CPC',
  origen: 'PARTNERS',
  inicio: '2026-12-01T06:00:00Z',
  fin: '2026-12-31T05:59:59Z',
  creada: '2026-11-01T06:00:00Z',
  free_trial: false,
  productos: ['HOME_INDEX', 'REST_SEARCH_INDEX'],
  tiendas: tiendas.map((t) => ({ tienda: t, cpc: 4.5, franjas: [1, 2] })),
  ...o,
});
const dia = (fecha: string, inversionMarca: number, tiendas: [string, number][]) => ({
  fecha,
  marca: {
    inversion: inversionMarca,
    inversion_total: inversionMarca + 100,
    coinversion: 100,
    clics: 500,
    ordenes: 40,
    ventas: 9000,
    ordenes_atrib: 60,
    ventas_atrib: 13000,
    tipos: [
      {
        tipo: 'nuevos',
        inversion: 10,
        clics: 5,
        ordenes: 1,
        ventas: 100,
        ordenes_atrib: 2,
        ventas_atrib: 200,
      },
    ],
    prime: { prime: { inversion: 1 }, no_prime: { inversion: 2 } },
  },
  tiendas: tiendas.map(([tienda, inv]) => ({
    tienda,
    inversion: inv,
    clics: 10,
    ordenes: 2,
    ventas: 400,
    ordenes_atrib: 3,
    ventas_atrib: 600,
  })),
});
const marca = (o: Record<string, unknown>) => ({
  marca: MARCA,
  inversiones: null,
  inversiones_completas: true,
  campanas: null,
  desempeno: [],
  ...o,
});

async function importar(p: unknown) {
  await db.exec('set role service_role');
  try {
    return (
      await db.query<{ r: Record<string, unknown> }>('select public.rappi_importar_ads($1) r', [
        JSON.stringify(p),
      ])
    ).rows[0].r;
  } finally {
    await db.exec('reset role');
  }
}
const filas = async <T = Record<string, unknown>>(sql: string, args: unknown[] = []) =>
  (await db.query<T>(sql, args)).rows;

beforeAll(async () => {
  db = await crearDbLocal();
  usuario = await crearUsuario(db, 'sucursales');
});
afterAll(async () => db.close());

describe('Migración 106 — RappiAds', () => {
  it('sin Ads en la corrida no registra nada', async () => {
    expect(await importar(null)).toEqual({ sin_ads: true });
    expect(await importar({ momento: '2026-12-08T13:27:00Z', marcas: [], fallas: [] })).toEqual({
      sin_ads: true,
    });
    expect(await filas('select * from rappi_ads_corridas')).toHaveLength(0);
  });

  it('guarda inversiones, campañas con tiendas y desempeño; la vista liga inversión → tiendas', async () => {
    const r = await importar({
      momento: '2026-12-08T13:27:00Z',
      fallas: [],
      marcas: [
        marca({
          inversiones: [
            inversion(1),
            inversion(2, {
              campana_id: 9999,
              nombre: 'ADS Rappi',
              paga_rappi: true,
              financiamiento: ['FREE_TRIALS'],
            }),
            inversion(3, { estado: 'inactiva' }),
          ],
          campanas: [campana(5001, ['MX1930270777', 'MX1930213018']), campana(9999, [])],
          desempeno: [
            dia('2026-12-07', 300, [
              ['MX1930270777', 120.25],
              ['MX1930213018', 80],
            ]),
          ],
        }),
        marca({
          marca: TURBO,
          inversiones: [inversion(10)],
          campanas: [campana(5010, ['MX1930301156'])],
          desempeno: [dia('2026-12-07', 50, [['MX1930301156', 50]])],
        }),
      ],
    });
    expect(r).toMatchObject({
      marcas: 2,
      inversiones: 4,
      campanas: 3,
      tiendas_campana: 3,
      dias: 2,
      filas_tienda: 3,
    });
    expect(
      await filas(
        'select periodo_id, marca_id, estado, paga_rappi from rappi_ads_inversiones order by periodo_id',
      ),
    ).toEqual([
      { periodo_id: 1, marca_id: MARCA, estado: 'activa', paga_rappi: false },
      { periodo_id: 2, marca_id: MARCA, estado: 'activa', paga_rappi: true },
      { periodo_id: 3, marca_id: MARCA, estado: 'inactiva', paga_rappi: false },
      { periodo_id: 10, marca_id: TURBO, estado: 'activa', paga_rappi: false },
    ]);
    expect(
      await filas('select periodo_id, rappi_tienda_id from rappi_ads_inversion_tiendas order by 1, 2'),
    ).toEqual([
      { periodo_id: 1, rappi_tienda_id: 'MX1930213018' },
      { periodo_id: 1, rappi_tienda_id: 'MX1930270777' },
      { periodo_id: 10, rappi_tienda_id: 'MX1930301156' },
    ]);
    const [d] = await filas<{ inversion: string; marca_id: number }>(
      "select inversion, marca_id from rappi_ads_desempeno where rappi_tienda_id = 'MX1930270777'",
    );
    expect(Number(d.inversion)).toBe(120.25);
    const [m] = await filas<{ tipos: unknown[]; prime: Record<string, unknown> }>(
      'select tipos, prime from rappi_ads_desempeno_marca where marca_id = $1',
      [MARCA],
    );
    expect(m.tipos).toHaveLength(1);
    expect(m.prime).toHaveProperty('no_prime');
    const [c] = await filas<{ completa: boolean }>(
      'select completa from rappi_ads_corridas order by id desc limit 1',
    );
    expect(c.completa).toBe(true);
  });

  it('una activa que deja de venir con las listas completas pasa a inactiva; con listas incompletas no', async () => {
    await importar({
      momento: '2026-12-08T19:27:00Z',
      fallas: ['investments/all 500'],
      marcas: [marca({ inversiones: [inversion(1)], inversiones_completas: false })],
    });
    expect((await filas("select periodo_id from rappi_ads_inversiones where estado = 'activa'")).length).toBe(
      3,
    );
    const [c] = await filas<{ completa: boolean }>(
      'select completa from rappi_ads_corridas order by id desc limit 1',
    );
    expect(c.completa).toBe(false);

    const r = await importar({
      momento: '2026-12-09T13:27:00Z',
      fallas: [],
      marcas: [marca({ inversiones: [inversion(1), inversion(2, { estado: 'inactiva' })] })],
    });
    expect(r).toMatchObject({ cerradas: 0 });
    // La 10 es de Turbo, que no vino: no se toca.
    expect(await filas('select periodo_id, estado from rappi_ads_inversiones order by periodo_id')).toEqual([
      { periodo_id: 1, estado: 'activa' },
      { periodo_id: 2, estado: 'inactiva' },
      { periodo_id: 3, estado: 'inactiva' },
      { periodo_id: 10, estado: 'activa' },
    ]);
    await importar({
      momento: '2026-12-09T19:27:00Z',
      fallas: [],
      marcas: [marca({ inversiones: [] })],
    });
    expect(
      (
        await filas(
          "select periodo_id from rappi_ads_inversiones where marca_id = $1 and estado = 'activa'",
          [MARCA],
        )
      ).length,
    ).toBe(0);
  });

  it('un día releído reemplaza sus filas; una lectura más vieja no pisa la nueva', async () => {
    await importar({
      momento: '2026-12-09T13:27:00Z',
      fallas: [],
      marcas: [marca({ desempeno: [dia('2026-12-07', 310, [['MX1930270777', 130]])] })],
    });
    expect(
      await filas(
        "select rappi_tienda_id from rappi_ads_desempeno where marca_id = $1 and fecha = '2026-12-07'",
        [MARCA],
      ),
    ).toEqual([{ rappi_tienda_id: 'MX1930270777' }]);
    // Turbo del mismo día sigue.
    expect((await filas('select 1 from rappi_ads_desempeno where marca_id = $1', [TURBO])).length).toBe(1);

    const r = await importar({
      momento: '2026-12-08T13:27:00Z',
      fallas: [],
      marcas: [marca({ desempeno: [dia('2026-12-07', 1, [['MX1930213018', 1]])] })],
    });
    expect(r).toMatchObject({ dias: 0, filas_tienda: 0, dias_viejos: 1 });
    const [m] = await filas<{ inversion: string }>(
      "select inversion from rappi_ads_desempeno_marca where marca_id = $1 and fecha = '2026-12-07'",
      [MARCA],
    );
    expect(Number(m.inversion)).toBe(310);
  });

  it('las tiendas de una campaña releída se reemplazan', async () => {
    await importar({
      momento: '2026-12-10T13:27:00Z',
      fallas: [],
      marcas: [marca({ campanas: [campana(5001, ['MX1930270777'], { estado: 'PAUSED_BY_BUDGET' })] })],
    });
    expect(
      await filas('select rappi_tienda_id from rappi_ads_campana_tiendas where campana_id = 5001'),
    ).toEqual([{ rappi_tienda_id: 'MX1930270777' }]);
    const [c] = await filas('select estado from rappi_ads_campanas where campana_id = 5001');
    expect(c).toEqual({ estado: 'PAUSED_BY_BUDGET' });
  });

  it('cerrado para anon y authenticated; solo service_role importa', async () => {
    for (const t of [
      'rappi_ads_inversiones',
      'rappi_ads_campanas',
      'rappi_ads_campana_tiendas',
      'rappi_ads_desempeno',
      'rappi_ads_desempeno_marca',
      'rappi_ads_corridas',
      'rappi_ads_inversion_tiendas',
    ])
      await expect(comoUsuario(db, usuario, () => db.query(`select * from public.${t}`))).rejects.toThrow(
        /permission denied/,
      );
    await expect(
      comoUsuario(db, usuario, () => db.query("select public.rappi_importar_ads('{}'::jsonb)")),
    ).rejects.toThrow(/permission denied/);
  });
});
