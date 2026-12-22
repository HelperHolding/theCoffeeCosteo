import { describe, expect, it } from 'vitest';
import {
  construirAds,
  hojasAds,
  lunesDe,
  quienPaga,
  semanaDe,
  semanaPorOmision,
  semanasSelector,
  type DiaMarcaRpc,
  type InversionRpc,
  type RpcAdsNacional,
} from '../../lib/sucursales/ads';
import { sumarDias } from '../../lib/sucursales/tiempo';

// Martes 8-dic-2026: la semana en curso es 7–13 dic y la última cerrada 30-nov–6-dic.
const HOY = '2026-12-08';
const SEMANA = semanaDe('2026-11-30');
const SUCURSALES = [
  { companyId: 513, nombre: 'Namóra', ciudad: 'Guadalajara' },
  { companyId: 514, nombre: 'Essentia', ciudad: 'Guadalajara' },
  { companyId: 716, nombre: 'Plaza Cumbres', ciudad: 'Chihuahua' },
];
const dia = (fecha: string, k = 1): DiaMarcaRpc => ({
  fecha,
  inversion: 1000 * k,
  inversion_total: 6000 * k,
  coinversion: 5000 * k,
  clics: 700 * k,
  ordenes: 60 * k,
  ordenes_atrib: 150 * k,
  ventas: 12000.5 * k,
  ventas_atrib: 30000.25 * k,
});
const inversion = (x: Partial<InversionRpc>): InversionRpc => ({
  periodo_id: 1,
  marca_id: 575472,
  inversion_id: 10,
  campana_id: 100,
  nombre: 'ADS Cumbres',
  estado: 'activa',
  creada: '2026-11-28T18:00:00Z',
  inicio: '2026-12-01T06:00:00Z',
  fin: '2027-01-01T05:59:59Z',
  presupuesto: 1500,
  consumido: 182,
  tipo_presupuesto: 'NOMINAL',
  descuento_pct: 50,
  paga_rappi: false,
  tiendas: [{ rappi_tienda_id: 'MX1716', company_id: 716, canal: 'normal' }],
  ...x,
});
/** Semana elegida completa y la anterior completa (k = 0.5: la mitad). */
function rpc(x: Partial<RpcAdsNacional> = {}): RpcAdsNacional {
  const dias = [
    ...Array.from({ length: 7 }, (_, i) => dia(sumarDias('2026-11-23', i), 0.5)),
    ...Array.from({ length: 7 }, (_, i) => dia(sumarDias(SEMANA.desde, i))),
  ];
  return {
    leido_en: '2026-12-08T13:27:00Z',
    dias_hasta: '2026-12-07',
    marca_dia: dias,
    tipos: [
      {
        tipo: 'reactivados',
        inversion: 100,
        clics: 10,
        ordenes: 1,
        ventas: 50,
        ordenes_atrib: 2,
        ventas_atrib: 400,
      },
      {
        tipo: 'nuevos',
        inversion: 300,
        clics: 30,
        ordenes: 3,
        ventas: 150,
        ordenes_atrib: 5,
        ventas_atrib: 900,
      },
    ],
    prime: [
      { grupo: 'prime', inversion: 10, clics: 1, ordenes: 1, ventas: 1, ordenes_atrib: 1, ventas_atrib: 50 },
    ],
    tiendas: [
      {
        rappi_tienda_id: 'MX1513',
        company_id: 513,
        canal: 'normal',
        inversion: 100,
        clics: 50,
        ordenes: 4,
        ventas: 800,
        ordenes_atrib: 9,
        ventas_atrib: 2000,
      },
      {
        rappi_tienda_id: 'MX2513',
        company_id: 513,
        canal: 'turbo',
        inversion: 50,
        clics: 20,
        ordenes: 1,
        ventas: 200,
        ordenes_atrib: 3,
        ventas_atrib: 1000,
      },
      {
        rappi_tienda_id: 'MX1514',
        company_id: 514,
        canal: 'normal',
        inversion: 0,
        clics: 0,
        ordenes: 0,
        ventas: 0,
        ordenes_atrib: 0,
        ventas_atrib: 0,
      },
      {
        rappi_tienda_id: 'MX9999',
        company_id: null,
        canal: null,
        inversion: 10,
        clics: 5,
        ordenes: 0,
        ventas: 0,
        ordenes_atrib: 1,
        ventas_atrib: 90,
      },
    ],
    tiendas_anterior: [
      { rappi_tienda_id: 'MX1513', inversion: 80, ventas_atrib: 1500 },
      { rappi_tienda_id: 'MX2513', inversion: 40, ventas_atrib: 1000 },
    ],
    inversiones: [
      inversion({}),
      inversion({
        periodo_id: 2,
        nombre: 'ADS Rappi',
        presupuesto: 40000,
        consumido: 38321,
        paga_rappi: true,
        descuento_pct: null,
        fin: '2026-12-15T05:59:59Z',
        marca_id: 622404,
        tiendas: [
          { rappi_tienda_id: 'MX1513', company_id: 513, canal: 'normal' },
          { rappi_tienda_id: 'MX2513', company_id: 513, canal: 'turbo' },
          { rappi_tienda_id: 'MX7777', company_id: 9999, canal: 'normal' },
        ],
      }),
      inversion({ periodo_id: 3, estado: 'inactiva', fin: '2026-11-30', inicio: '2026-11-01' }),
      inversion({ periodo_id: 4, estado: 'inactiva', fin: '2026-12-07', inicio: '2026-11-08', tiendas: [] }),
    ],
    ...x,
  };
}

describe('semanas de RappiAds (lunes a domingo, D2)', () => {
  it('lunesDe y la semana por omisión (la última cerrada)', () => {
    expect(lunesDe('2026-12-06')).toBe('2026-11-30');
    expect(lunesDe('2026-11-30')).toBe('2026-11-30');
    expect(semanaPorOmision(HOY)).toEqual({ desde: '2026-11-30', hasta: '2026-12-06' });
    // Lunes: la que terminó ayer.
    expect(semanaPorOmision('2026-12-07')).toEqual({ desde: '2026-11-30', hasta: '2026-12-06' });
  });
  it('el selector abre con la semana en curso y luego las cerradas; en lunes, la en curso aún no aparece', () => {
    const s = semanasSelector(HOY, 3);
    expect(s.map((x) => [x.desde, x.enCurso])).toEqual([
      ['2026-12-07', true],
      ['2026-11-30', false],
      ['2026-11-23', false],
    ]);
    expect(semanasSelector('2026-12-07', 1)[0]).toEqual({
      desde: '2026-11-30',
      hasta: '2026-12-06',
      enCurso: false,
    });
  });
});

describe('construirAds', () => {
  const d = construirAds(rpc(), SEMANA, HOY, SUCURSALES);

  it('suma la semana en centavos y calcula el ROAS como el portal (ventas atribuibles / inversión de la marca)', () => {
    expect(d.parcial).toBe(false);
    expect(d.totales.inversion).toBe(700_000);
    expect(d.totales.coinversion).toBe(3_500_000);
    expect(d.totales.inversionTotal).toBe(4_200_000);
    expect(d.totales.ventasAtrib).toBe(Math.round(30000.25 * 100) * 7);
    expect(d.totales.roas).toBeCloseTo(30.00025, 5);
    expect(d.totales.roasDirecto).toBeCloseTo(12.0005, 4);
    expect(d.totales.costoOrden).toBeCloseTo(700_000 / 1050, 6);
    expect(d.dias).toHaveLength(7);
    expect(d.dias.every((x) => x.leido)).toBe(true);
  });

  it('compara contra la semana anterior completa', () => {
    expect(d.anterior?.inversion).toBe(350_000);
    // La mitad de $30,000.25 se redondea a centavos ($15,000.13).
    expect(d.anterior?.roas).toBeCloseTo(30.00026, 5);
  });

  it('una sucursal que abrió dentro de la semana anterior va sin cambio, aunque ya tuviera ventas de Ads', () => {
    const conNueva = (semana: string) =>
      construirAds(
        rpc({
          tiendas: [{ ...rpc().tiendas[0], rappi_tienda_id: 'MX1805', company_id: 805, ventas_atrib: 700 }],
          tiendas_anterior: [{ rappi_tienda_id: 'MX1805', inversion: 10, ventas_atrib: 400 }],
        }),
        { desde: semana, hasta: semana },
        '2027-01-12',
        [{ companyId: 805, nombre: 'Kauma', ciudad: 'Monterrey' }],
      ).porSucursal[0].cambio;
    expect(conNueva('2026-12-21')).toBeNull(); // Abrió el jueves 17: la semana del 14 es parcial.
    expect(conNueva('2026-12-28')).toBeCloseTo(0.75);
  });

  it('la tendencia corta las semanas sin historia del principio y marca la elegida', () => {
    expect(d.tendencia.map((s) => s.desde)).toEqual(['2026-11-23', '2026-11-30']);
    expect(d.tendencia.every((s) => !s.parcial)).toBe(true);
  });

  it('una semana con días sin leer va parcial y sin semana anterior si esa también lo está', () => {
    const r = rpc({
      dias_hasta: '2026-12-04',
      marca_dia: rpc().marca_dia.filter((x) => x.fecha <= '2026-12-04' && x.fecha !== '2026-11-25'),
    });
    const p = construirAds(r, SEMANA, HOY, SUCURSALES);
    expect(p.parcial).toBe(true);
    expect(p.dias.filter((x) => !x.leido).map((x) => x.fecha)).toEqual(['2026-12-05', '2026-12-06']);
    expect(p.anterior).toBeNull();
  });

  it('un día al que le falta una de las dos cuentas no cuenta como leído', () => {
    const r = rpc({
      marca_dia: rpc().marca_dia.map((x) => ({ ...x, marcas: x.fecha === '2026-12-03' ? 1 : 2 })),
    });
    const p = construirAds(r, SEMANA, HOY, SUCURSALES);
    expect(p.parcial).toBe(true);
    expect(p.dias.filter((x) => !x.leido).map((x) => x.fecha)).toEqual(['2026-12-03']);
    // Sus cifras se ven y la comparación sigue en los mismos 7 días.
    expect(p.totales.inversion).toBe(700_000);
    expect(p.anterior?.inversion).toBe(350_000);
    expect(p.tendencia.at(-1)?.parcial).toBe(true);
    // Con una sola cuenta pedida, un día con esa cuenta está completo.
    expect(construirAds(r, SEMANA, HOY, SUCURSALES, 1).parcial).toBe(false);
  });

  it('la semana en curso se compara contra los mismos días de la anterior (lunes con lunes)', () => {
    const r = rpc({
      dias_hasta: '2026-12-07',
      marca_dia: [...rpc().marca_dia, dia('2026-12-07', 0.25)],
    });
    const p = construirAds(r, semanaDe('2026-12-07'), HOY, SUCURSALES);
    expect(p.parcial).toBe(true);
    expect(p.totales.inversion).toBe(25_000);
    // Solo el lunes 30-nov, no la semana completa.
    expect(p.anterior?.inversion).toBe(100_000);
  });

  it('suma Rappi y Turbo de cada sucursal, deja aparte las tiendas sin sucursal y quita las que no tuvieron nada', () => {
    expect(d.porSucursal.map((f) => f.clave)).toEqual(['s513', 'tMX9999']);
    const n = d.porSucursal[0];
    expect(n.nombre).toBe('Namóra');
    expect(n.canales).toEqual(['normal', 'turbo']);
    expect(n.ventasAtrib).toBe(300_000);
    expect(n.inversion).toBe(15_000);
    expect(n.roas).toBe(20);
    expect(n.cambio).toBeCloseTo(0.2, 10);
    const t = d.porSucursal[1];
    expect(t.nombre).toBe('Tienda MX9999');
    expect(t.companyId).toBeNull();
    expect(t.cambio).toBeNull();
  });

  it('separa activas e inactivas con días restantes, avance, quién paga y sus sucursales', () => {
    expect(d.activas.map((x) => x.nombre)).toEqual(['ADS Rappi', 'ADS Cumbres']);
    const rappi = d.activas[0];
    expect(rappi.pagaRappi).toBe(true);
    expect(quienPaga(rappi)).toBe('Pagada por Rappi');
    expect(rappi.avance).toBeCloseTo(38321 / 40000, 10);
    expect(rappi.diasRestantes).toBe(7);
    expect(rappi.sucursales).toEqual([{ companyId: 513, nombre: 'Namóra' }]);
    expect(rappi.tiendasSinSucursal).toEqual(['MX7777']);
    const cumbres = d.activas[1];
    expect(quienPaga(cumbres)).toBe('50 % de descuento de Rappi');
    expect(cumbres.presupuesto).toBe(150_000);
    expect(cumbres.sucursales).toEqual([{ companyId: 716, nombre: 'Plaza Cumbres' }]);
    // Fechas de la 106 (timestamptz) en la hora del centro; la cuenta de Turbo se distingue.
    expect([cumbres.inicio, cumbres.fin, cumbres.cuenta]).toEqual(['2026-12-01', '2026-12-31', 'normal']);
    expect([rappi.fin, rappi.cuenta]).toEqual(['2026-12-14', 'turbo']);
    expect(d.inactivas.map((x) => x.periodoId)).toEqual([4, 3]);
    expect(d.inactivas[0].diasRestantes).toBeNull();
    expect(d.inactivas[0].sucursales).toEqual([]);
  });

  it('tipos de usuario en el orden del portal y Prime sin la otra mitad en ceros', () => {
    expect(d.tipos.map((t) => [t.tipo, t.nombre])).toEqual([
      ['nuevos', 'Nuevos'],
      ['reactivados', 'Regresan'],
    ]);
    expect(d.prime?.prime.ventasAtrib).toBe(5000);
    expect(d.prime?.noPrime.ventasAtrib).toBe(0);
  });

  it('sin lecturas todavía: todo vacío y sin semana anterior', () => {
    const v = construirAds(
      {
        leido_en: null,
        dias_hasta: null,
        marca_dia: [],
        tipos: [],
        prime: [],
        tiendas: [],
        tiendas_anterior: [],
        inversiones: [],
      },
      SEMANA,
      HOY,
      SUCURSALES,
    );
    expect(v.totales.roas).toBeNull();
    expect(v.tendencia).toEqual([]);
    expect(v.anterior).toBeNull();
    expect(v.prime).toBeNull();
    expect(v.parcial).toBe(true);
  });

  it('el Excel lleva pesos (no centavos) y una fila por día, sucursal e inversión', () => {
    const h = hojasAds(d);
    expect(h.nombreArchivo).toBe('rappi-ads-2026-11-30-a-2026-12-06.xlsx');
    expect(h.resumen[0]['Inversión de la marca']).toBe(7000);
    expect(h.dias).toHaveLength(7);
    expect(h.porSucursal).toHaveLength(2);
    expect(h.activas[0]['Quién paga']).toBe('Pagada por Rappi');
    expect(h.historial).toHaveLength(2);
  });
});
