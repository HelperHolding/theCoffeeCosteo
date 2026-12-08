import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { crearDbLocal } from '../../scripts/db/pglite';
import { comoUsuario, crearUsuario, darModulo } from './utilidades';
import { construirAds, semanaDe, type RpcAdsNacional } from '../../lib/sucursales/ads';

// Migración 107 (docs/rappi-portal/10): sucursales_ads_nacional lee lo que guarda el lector de RappiAds (migración 106,
// rappi_importar_ads). Decisión de Carlos (2026-12-08): con el módulo Sucursales se ve todo; sin él, null.
let db: PGlite;
let conModulo: string;
let sinModulo: string;

const NORMAL = 'MX1930270777'; // Namóra (513), Rappi
const TURBO = 'MX1930301156'; // Namóra (513), Rappi Turbo
const AJENA = 'MX5550001'; // sin alta en rappi_tiendas
const LECTURA = '2026-12-08T13:27:00Z';
const SEMANA = semanaDe('2026-11-30');

// Clics y órdenes son enteros en la 106; los importes, numeric.
const metricas = (k: number) => ({
  inversion: 100 * k,
  clics: Math.round(70 * k),
  ordenes: Math.round(6 * k),
  ventas: 1200 * k,
  ordenes_atrib: Math.round(15 * k),
  ventas_atrib: 3000 * k,
});
const dia = (fecha: string, k: number, tiendas: { tienda: string; k: number }[]) => ({
  fecha,
  marca: {
    ...metricas(k),
    inversion_total: 600 * k,
    coinversion: 500 * k,
    tipos: [
      { tipo: 'nuevos', ...metricas(k / 4) },
      { tipo: 'retenidos', ...metricas((3 * k) / 4) },
    ],
    prime: { prime: metricas(k / 2), no_prime: metricas(k / 2) },
  },
  tiendas: tiendas.map((t) => ({ tienda: t.tienda, ...metricas(t.k) })),
});

async function importar(p: unknown) {
  await db.exec('set role service_role');
  try {
    await db.query('select public.rappi_importar_ads($1)', [JSON.stringify(p)]);
  } finally {
    await db.exec('reset role');
  }
}
const leer = async (usuario: string, args: unknown[]) =>
  comoUsuario(
    db,
    usuario,
    async () =>
      (
        await db.query<{ r: RpcAdsNacional | null }>(
          'select public.sucursales_ads_nacional($1, $2, $3, $4) r',
          args,
        )
      ).rows[0].r,
  );

beforeAll(async () => {
  db = await crearDbLocal();
  conModulo = await crearUsuario(db, 'sucursales');
  sinModulo = await crearUsuario(db, 'sucursales');
  await darModulo(db, conModulo, 'sucursales', 'lectura');
  // Solo una sucursal asignada, y no es Namóra: aun así ve todo (D1).
  await db.query('insert into perfil_sucursales (user_id, company_id) values ($1, 384)', [conModulo]);

  const semana = (desde: number, k: number) =>
    Array.from({ length: 7 }, (_, i) => {
      const fecha = new Date(Date.UTC(2026, 10, desde + i)).toISOString().slice(0, 10);
      return dia(fecha, k, [
        { tienda: NORMAL, k: k * 0.6 },
        { tienda: AJENA, k: k * 0.4 },
      ]);
    });
  await importar({
    momento: LECTURA,
    fallas: [],
    marcas: [
      {
        marca: 575472,
        inversiones_completas: true,
        inversiones: [
          {
            periodo_id: 11,
            inversion_id: 1,
            campana_id: 501,
            nombre: 'ADS Namóra',
            estado: 'activa',
            creada: '2026-11-28T18:00:00Z',
            inicio: '2026-12-01T06:00:00Z',
            fin: '2027-01-01T05:59:59Z',
            presupuesto: 1500,
            consumido: 182,
            tipo_presupuesto: 'NOMINAL',
            financiamiento: ['DISCOUNT'],
            descuento_pct: 50,
            paga_rappi: false,
          },
          {
            periodo_id: 12,
            inversion_id: 2,
            campana_id: 502,
            nombre: 'ADS Rappi',
            estado: 'inactiva',
            inicio: '2026-11-01T06:00:00Z',
            fin: '2026-12-01T05:59:59Z',
            presupuesto: 40000,
            consumido: 39880,
            financiamiento: ['FREE_TRIALS'],
            paga_rappi: true,
          },
        ],
        campanas: [
          { campana_id: 501, estado: 'ACTIVE', tiendas: [{ tienda: NORMAL, cpc: 2.5, franjas: [1, 2] }] },
          { campana_id: 502, estado: 'FINISHED', tiendas: [] },
        ],
        // Semana anterior (23–29 nov) a la mitad y la elegida (30 nov – 6 dic) completa.
        desempeno: [...semana(23, 1), ...semana(30, 2)],
      },
      {
        marca: 622404,
        inversiones_completas: true,
        inversiones: [
          {
            periodo_id: 21,
            inversion_id: 3,
            campana_id: 601,
            nombre: 'ADS Namóra Turbo',
            estado: 'activa',
            inicio: '2026-12-01T06:00:00Z',
            fin: '2027-01-01T05:59:59Z',
            presupuesto: 1000,
            consumido: 50,
            financiamiento: ['DISCOUNT'],
            descuento_pct: 50,
          },
        ],
        campanas: [{ campana_id: 601, estado: 'ACTIVE', tiendas: [{ tienda: TURBO }] }],
        // Turbo leído los 14 días (en ceros salvo el 1-dic), menos el 4-dic: ese día falló su lectura.
        desempeno: Array.from({ length: 14 }, (_, i) =>
          new Date(Date.UTC(2026, 10, 23 + i)).toISOString().slice(0, 10),
        )
          .filter((f) => f !== '2026-12-04')
          .map((f) => (f === '2026-12-01' ? dia(f, 1, [{ tienda: TURBO, k: 1 }]) : dia(f, 0, []))),
      },
    ],
  });
});
afterAll(async () => db.close());

const args = (marcas: number[] | null = null) => [SEMANA.desde, SEMANA.hasta, '2026-09-14', marcas];

describe('sucursales_ads_nacional', () => {
  it('sin el módulo Sucursales devuelve null', async () => {
    expect(await leer(sinModulo, args())).toBeNull();
  });

  it('con el módulo ve todo, aunque no tenga asignadas esas sucursales (D1)', async () => {
    const r = (await leer(conModulo, args()))!;
    expect(r.dias_hasta).toBe('2026-12-06');
    expect(new Date(r.leido_en!).toISOString()).toBe(new Date(LECTURA).toISOString());
    expect(r.ultima_completa).toBe(true);
    // Las dos cuentas sumadas por día: el 1-dic lleva lo de Turbo.
    const d = (f: string) => r.marca_dia.find((x) => x.fecha === f)!;
    expect(Number(d('2026-11-30').inversion)).toBe(200);
    expect(Number(d('2026-12-01').inversion)).toBe(300);
    expect(Number(d('2026-12-01').coinversion)).toBe(1500);
    expect(r.marca_dia).toHaveLength(14);
    // Cuántas cuentas trajo cada día: el 4-dic falló Turbo.
    expect(d('2026-12-03').marcas).toBe(2);
    expect(d('2026-12-04').marcas).toBe(1);
    // Tiendas con su sucursal y canal; la que no está en rappi_tiendas, sin sucursal.
    const t = new Map(r.tiendas.map((x) => [x.rappi_tienda_id, x]));
    expect(t.get(NORMAL)).toMatchObject({ company_id: 513, canal: 'normal' });
    expect(Number(t.get(NORMAL)!.inversion)).toBeCloseTo(7 * 120, 6);
    expect(t.get(TURBO)).toMatchObject({ company_id: 513, canal: 'turbo' });
    expect(t.get(AJENA)).toMatchObject({ company_id: null, canal: null });
    // La semana anterior en los mismos días.
    const ant = new Map(r.tiendas_anterior.map((x) => [x.rappi_tienda_id, x]));
    expect(Number(ant.get(NORMAL)!.ventas_atrib)).toBeCloseTo(7 * 3000 * 0.6, 6);
  });

  it('tipos y Prime sumados en la semana', async () => {
    const r = (await leer(conModulo, args()))!;
    const tipo = (x: string) => r.tipos.find((t) => t.tipo === x)!;
    // 7 días × k=2 en la cuenta normal + el 1-dic de Turbo (k=1).
    expect(Number(tipo('nuevos').inversion)).toBeCloseTo(7 * 50 + 25, 6);
    expect(Number(tipo('retenidos').ventas_atrib)).toBeCloseTo(7 * 4500 + 2250, 6);
    expect(r.prime.map((p) => p.grupo)).toEqual(['prime', 'no_prime']);
    expect(Number(r.prime[0].ventas_atrib)).toBeCloseTo(7 * 3000 + 1500, 6);
  });

  it('inversiones de las dos cuentas con las tiendas de su campaña; p_marcas filtra una cuenta', async () => {
    const r = (await leer(conModulo, args()))!;
    const inv = new Map(r.inversiones.map((x) => [x.periodo_id, x]));
    expect([...inv.keys()].sort()).toEqual([11, 12, 21]);
    expect(inv.get(11)!.tiendas).toEqual([{ rappi_tienda_id: NORMAL, company_id: 513, canal: 'normal' }]);
    expect(inv.get(12)!.tiendas).toEqual([]);
    expect(inv.get(21)).toMatchObject({ marca_id: 622404, estado: 'activa' });
    const solo = (await leer(conModulo, args([622404])))!;
    expect(solo.inversiones.map((x) => x.periodo_id)).toEqual([21]);
    expect(solo.marca_dia).toHaveLength(13);
    expect(Number(solo.marca_dia.find((x) => x.fecha === '2026-12-01')!.inversion)).toBe(100);
    expect(solo.tiendas.map((x) => x.rappi_tienda_id)).toEqual([TURBO]);
  });

  it('la base por tienda usa solo los días que la semana elegida ya tiene (semana en curso)', async () => {
    // Semana del 7-dic sin datos: ninguna tienda trae base. Semana del 30-nov hasta el martes: base de lunes y martes.
    const vacia = (await leer(conModulo, ['2026-12-07', '2026-12-13', '2026-09-28', null]))!;
    expect(vacia.tiendas_anterior).toEqual([]);
    const corta = (await leer(conModulo, ['2026-11-30', '2026-12-01', '2026-09-28', null]))!;
    const ant = new Map(corta.tiendas_anterior.map((x) => [x.rappi_tienda_id, x]));
    expect(Number(ant.get(NORMAL)!.inversion)).toBeCloseTo(2 * 60, 6);
  });

  it('rechaza un periodo inválido y las tablas siguen cerradas', async () => {
    await expect(leer(conModulo, ['2026-12-06', '2026-11-30', '2026-09-14', null])).rejects.toThrow(
      /Periodo inválido/,
    );
    await expect(leer(conModulo, [SEMANA.desde, SEMANA.hasta, '2026-01-05', null])).rejects.toThrow(
      /Periodo inválido/,
    );
    await expect(
      comoUsuario(db, conModulo, () => db.query('select * from public.rappi_ads_desempeno')),
    ).rejects.toThrow(/permission denied/);
    await expect(
      comoUsuario(db, conModulo, () => db.query('select * from public.rappi_ads_inversion_tiendas')),
    ).rejects.toThrow(/permission denied/);
  });

  it('armado de punta a punta: ROAS, quién paga y por sucursal', async () => {
    const r = (await leer(conModulo, args()))!;
    const a = construirAds(r, SEMANA, '2026-12-08', [
      { companyId: 513, nombre: 'Namóra', ciudad: 'Guadalajara' },
    ]);
    // El 4-dic solo trae una de las dos cuentas: la semana va parcial y ese día no cuenta como leído.
    expect(a.parcial).toBe(true);
    expect(a.dias.filter((x) => !x.leido).map((x) => x.fecha)).toEqual(['2026-12-04']);
    expect(a.totales.inversion).toBe((7 * 200 + 100) * 100);
    expect(a.totales.roas).toBe(30);
    expect(a.anterior?.inversion).toBe(7 * 100 * 100);
    expect(a.porSucursal.map((f) => [f.nombre, f.canales])).toEqual([
      ['Namóra', ['normal', 'turbo']],
      [`Tienda ${AJENA}`, []],
    ]);
    expect(a.activas.map((x) => [x.nombre, x.cuenta, x.fin])).toEqual([
      ['ADS Namóra', 'normal', '2026-12-31'],
      ['ADS Namóra Turbo', 'turbo', '2026-12-31'],
    ]);
    expect(a.inactivas[0]).toMatchObject({ nombre: 'ADS Rappi', pagaRappi: true, sucursales: [] });
  });
});
