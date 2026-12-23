import type { DiaMarcaRpc, InversionRpc, MetricasRpc, RpcAdsNacional } from '../../../lib/sucursales/ads';
import { sumarDias } from '../../../lib/sucursales/tiempo';

/**
 * RappiAds SINTÉTICO para el arnés (?tablero-mexico&vista=ads): la forma de sucursales_ads_nacional (migración 107).
 * La semana del 30-nov al 6-dic suma exactamente los totales que leyó «n8n thecoffee» del portal (atribuible 1,242
 * órdenes y $240,874; directo 5,778 clics, 492 órdenes y $94,929; inversión $8,073; co-inversión $39,650); el resto,
 * el reparto por día, tienda, tipo y Prime y las inversiones son inventados y deterministas.
 */
const SEMANA_REAL = '2026-11-30';
const REAL = {
  inversion: 8073,
  coinversion: 39650,
  clics: 5778,
  ordenes: 492,
  ventas: 94929,
  ordenes_atrib: 1242,
  ventas_atrib: 240874,
};
type Clave = keyof typeof REAL;
const CLAVES = Object.keys(REAL) as Clave[];
const DINERO = new Set<Clave>(['inversion', 'coinversion', 'ventas', 'ventas_atrib']);

function azar(semilla: number) {
  let a = semilla >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** Reparte `total` en partes con esos pesos; la suma es exacta (centavos o enteros). */
function repartir(total: number, pesos: number[], dinero: boolean) {
  const unidad = dinero ? 100 : 1;
  const t = Math.round(total * unidad);
  const s = pesos.reduce((a, b) => a + b, 0) || 1;
  const partes = pesos.map((p) => Math.floor((t * p) / s));
  let resto = t - partes.reduce((a, b) => a + b, 0);
  for (let i = 0; resto > 0; i = (i + 1) % partes.length, resto--) partes[i]++;
  return partes.map((p) => p / unidad);
}

const lunesDe = (f: string) => sumarDias(f, -((new Date(`${f}T12:00:00Z`).getUTCDay() + 6) % 7));

/** Totales de la marca de una semana: la real tal cual; las demás, alrededor de ella con una tendencia suave. */
function totalesSemana(lunes: string) {
  if (lunes === SEMANA_REAL) return { ...REAL };
  const semanas = Math.round((Date.parse(lunes) - Date.parse(SEMANA_REAL)) / (7 * 86_400_000));
  const r = azar(Date.parse(lunes) / 86_400_000);
  const factor = Math.max(0.35, 1 + semanas * 0.045 + (r() - 0.5) * 0.22);
  const roas = 1 + (r() - 0.5) * 0.3;
  return Object.fromEntries(
    CLAVES.map((k) => {
      const v = REAL[k] * factor * (k.startsWith('ventas') || k.startsWith('ordenes') ? roas : 1);
      return [k, DINERO.has(k) ? Math.round(v * 100) / 100 : Math.round(v)];
    }),
  ) as typeof REAL;
}

export function adsSintetico(
  sucursales: { companyId: number; nombre: string; rappiPortal?: boolean }[],
  desde: string,
  hasta: string,
  tendenciaDesde: string,
  hoy: string,
): RpcAdsNacional {
  const ayer = sumarDias(hoy, -1);
  const marca: DiaMarcaRpc[] = [];
  const PESO_DIA = [0.12, 0.12, 0.13, 0.14, 0.16, 0.18, 0.15];
  for (let lunes = lunesDe(tendenciaDesde); lunes <= hasta; lunes = sumarDias(lunes, 7)) {
    const t = totalesSemana(lunes);
    const porClave = Object.fromEntries(CLAVES.map((k) => [k, repartir(t[k], PESO_DIA, DINERO.has(k))]));
    for (let i = 0; i < 7; i++) {
      const fecha = sumarDias(lunes, i);
      if (fecha < tendenciaDesde || fecha > hasta || fecha > ayer) continue;
      const d = Object.fromEntries(CLAVES.map((k) => [k, porClave[k][i]])) as Record<Clave, number>;
      marca.push({ fecha, ...d, inversion_total: Math.round((d.inversion + d.coinversion) * 100) / 100 });
    }
  }
  const enRango = marca.filter((d) => d.fecha >= desde && d.fecha <= hasta);
  const suma = Object.fromEntries(
    CLAVES.map((k) => [k, enRango.reduce((a, d) => a + (d[k] ?? 0), 0)]),
  ) as Record<Clave, number>;

  // Tiendas: 40 sucursales con portal, una tienda Rappi cada una y Turbo una de cada tres.
  const conPortal = sucursales.filter((s) => s.rappiPortal).slice(0, 40);
  const r = azar(7);
  const tiendasBase = conPortal.flatMap((s, i) => [
    {
      rappi_tienda_id: `MX${900000 + s.companyId}`,
      company_id: s.companyId,
      canal: 'normal' as const,
      peso: 0.3 + r() * (i < 6 ? 3 : 1.2),
    },
    ...(i % 3 === 0
      ? [
          {
            rappi_tienda_id: `MX${950000 + s.companyId}`,
            company_id: s.companyId,
            canal: 'turbo' as const,
            peso: 0.1 + r() * 0.4,
          },
        ]
      : []),
  ]);
  // La inversión y los clics siguen el peso de la tienda; las órdenes y ventas, ese peso por un rendimiento propio
  // (así cada sucursal tiene su ROAS).
  const pesos = tiendasBase.map((t) => t.peso);
  const rinde = tiendasBase.map((t) => t.peso * (0.45 + r() * 1.3));
  const reparto = Object.fromEntries(
    CLAVES.filter((k) => k !== 'coinversion').map((k) => [
      k,
      repartir(suma[k], k === 'inversion' || k === 'clics' ? pesos : rinde, DINERO.has(k)),
    ]),
  );
  const metricasDe = (i: number): MetricasRpc => ({
    inversion: reparto.inversion[i],
    clics: reparto.clics[i],
    ordenes: reparto.ordenes[i],
    ventas: reparto.ventas[i],
    ordenes_atrib: reparto.ordenes_atrib[i],
    ventas_atrib: reparto.ventas_atrib[i],
  });
  const tiendas = tiendasBase.map(({ peso: _p, ...t }, i) => ({ ...t, ...metricasDe(i) }));
  const tiendasAnterior = tiendasBase.map((t, i) => ({
    rappi_tienda_id: t.rappi_tienda_id,
    inversion: reparto.inversion[i] * (0.8 + r() * 0.3),
    ventas_atrib: Math.round(reparto.ventas_atrib[i] * (0.7 + r() * 0.55) * 100) / 100,
  }));

  // Cuotas de gasto (inversión y clics) y de resultado (órdenes y ventas), distintas: cada grupo tiene su ROAS.
  const grupos = (gasto: number[], resultado: number[]) =>
    gasto.map(
      (_, g) =>
        Object.fromEntries(
          (['inversion', 'clics', 'ordenes', 'ventas', 'ordenes_atrib', 'ventas_atrib'] as const).map((k) => [
            k,
            repartir(suma[k], k === 'inversion' || k === 'clics' ? gasto : resultado, DINERO.has(k))[g],
          ]),
        ) as unknown as MetricasRpc,
    );
  const tipos = grupos([0.38, 0.47, 0.15], [0.24, 0.61, 0.15]).map((m, i) => ({
    ...m,
    tipo: ['nuevos', 'retenidos', 'reactivados'][i],
  }));
  const prime = grupos([0.3, 0.7], [0.37, 0.63]).map((m, i) => ({
    ...m,
    grupo: (i === 0 ? 'prime' : 'no_prime') as 'prime' | 'no_prime',
  }));

  // Inversiones: las 5 que se ven en el portal y 13 activas más; 107 en el historial.
  const tiendaDe = (nombre: string) => {
    const s = sucursales.find((x) => x.nombre === nombre);
    return s
      ? [{ rappi_tienda_id: `MX${900000 + s.companyId}`, company_id: s.companyId, canal: 'normal' as const }]
      : [];
  };
  const mes = (f: string) => `${f.slice(0, 8)}01`;
  const finMes = (f: string) =>
    new Date(Date.UTC(Number(f.slice(0, 4)), Number(f.slice(5, 7)), 0)).toISOString().slice(0, 10);
  const inicioActual = mes(hoy);
  const finActual = finMes(hoy);
  let id = 6_200_000;
  const inversion = (
    nombre: string,
    estado: string,
    inicio: string,
    fin: string,
    presupuesto: number,
    consumido: number,
    tiendasInv: InversionRpc['tiendas'],
    pagaRappi = false,
  ): InversionRpc => ({
    periodo_id: ++id,
    // Una de cada siete, de la cuenta de Rappi Turbo.
    marca_id: id % 7 === 0 ? 622404 : 575472,
    inversion_id: id - 1000,
    campana_id: 2_900_000 + id,
    nombre,
    estado,
    creada: sumarDias(inicio, -3),
    inicio,
    fin,
    presupuesto,
    consumido,
    tipo_presupuesto: 'NOMINAL',
    descuento_pct: pagaRappi ? null : 50,
    paga_rappi: pagaRappi,
    tiendas: tiendasInv,
  });
  const ri = azar(11);
  const activas: InversionRpc[] = [
    inversion('ADS Cumbres', 'activa', inicioActual, finActual, 1500, 182, tiendaDe('Plaza Cumbres')),
    inversion('ADS Durango', 'activa', inicioActual, finActual, 1000, 233.5, [
      ...tiendaDe('Durango'),
      ...tiendaDe('Durango Centro'),
    ]),
    inversion('ADS Torre Visu', 'activa', inicioActual, finActual, 1000, 141.2, tiendaDe('Torre Visu')),
    inversion(
      'ADS Rappi',
      'activa',
      sumarDias(hoy, -40),
      sumarDias(hoy, 6),
      40000,
      38321,
      tiendasBase.map(({ peso: _p, ...t }) => t),
      true,
    ),
    inversion('ADS Versalles', 'activa', inicioActual, finActual, 1500, 96, tiendaDe('Versalles')),
    ...conPortal.slice(0, 13).map((s) => {
      const p = [1000, 1500, 2000, 3000][Math.floor(ri() * 4)];
      return inversion(
        `ADS ${s.nombre}`,
        'activa',
        inicioActual,
        finActual,
        p,
        Math.round(p * (0.05 + ri() * 0.4) * 100) / 100,
        tiendaDe(s.nombre),
      );
    }),
  ];
  const inactivas: InversionRpc[] = [];
  for (let k = 1; inactivas.length < 107; k++) {
    const ini = mes(sumarDias(inicioActual, -1 - Math.floor(k / 28) * 30));
    const s = conPortal[k % conPortal.length];
    const p = [1000, 1500, 2000][k % 3];
    inactivas.push(
      inversion(
        k % 9 === 0 ? 'ADS Rappi' : `ADS ${s.nombre}`,
        'inactiva',
        ini,
        finMes(ini),
        k % 9 === 0 ? 40000 : p,
        k % 9 === 0 ? 39880 : Math.round(p * (0.55 + ri() * 0.45) * 100) / 100,
        k % 9 === 0 ? [] : tiendaDe(s.nombre),
        k % 9 === 0,
      ),
    );
  }
  return {
    leido_en: new Date(Date.now() - 3 * 3600_000 - 12 * 60_000).toISOString(),
    dias_hasta: ayer,
    marca_dia: marca,
    tipos,
    prime,
    tiendas,
    tiendas_anterior: tiendasAnterior,
    inversiones: [...activas, ...inactivas],
  };
}

/**
 * Arnés: una sola cuenta de RappiAds (?cuenta=normal|turbo). Se quedan sus tiendas e inversiones, y lo de la marca se
 * escala con la parte de inversión de esas tiendas (aproximación solo para ver la pantalla).
 */
export function soloCuenta(rpc: RpcAdsNacional, cuenta: 'normal' | 'turbo'): RpcAdsNacional {
  const marca = cuenta === 'turbo' ? 622404 : 575472;
  const es = (t: { canal: string | null }) => (t.canal === 'turbo') === (cuenta === 'turbo');
  const tiendas = rpc.tiendas.filter(es);
  const ids = new Set(tiendas.map((t) => t.rappi_tienda_id));
  const total = rpc.tiendas.reduce((a, t) => a + Number(t.inversion ?? 0), 0);
  const parte = total ? tiendas.reduce((a, t) => a + Number(t.inversion ?? 0), 0) / total : 0;
  const escala = <T extends object>(x: T): T =>
    Object.fromEntries(
      Object.entries(x).map(([k, v]) => [k, typeof v === 'number' ? Math.round(v * parte * 100) / 100 : v]),
    ) as T;
  return {
    ...rpc,
    marca_dia: rpc.marca_dia.map(escala),
    tipos: rpc.tipos.map(escala),
    prime: rpc.prime.map(escala),
    tiendas,
    tiendas_anterior: rpc.tiendas_anterior.filter((t) => ids.has(t.rappi_tienda_id)),
    inversiones: rpc.inversiones.filter((x) => x.marca_id === marca),
  };
}
