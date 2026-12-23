import { abiertaDesde, configDe } from './config';
import type { CanalServicio } from './servicio';
import { enZona, sumarDias } from './tiempo';

/**
 * Tablero de México · Ads (docs/rappi-portal/10): RappiAds del portal de Rappi Partners, leído por «n8n thecoffee»
 * (migración 106) y servido por sucursales_ads_nacional (migración 107). Lo ve todo el que tiene el Tablero de México
 * (decisión de Carlos, 2026-12-08): totales de la marca, todas las tiendas y todas las inversiones.
 *
 * - «Directo»: órdenes y ventas tras un clic en el anuncio. «Atribuible»: además, las de quien lo vio o lo tocó en los
 *   días siguientes (el ROAS del portal es ventas atribuibles / inversión de la marca).
 * - `inversion` es lo que pagó la marca; `coinversion` lo que puso Rappi (el 50 % de descuento y las pruebas
 *   gratuitas, como «ADS Rappi»); `inversion_total` = las dos.
 * - El periodo es una semana de lunes a domingo, como el portal (D2). Los días son los de Rappi (hora del centro).
 * - Son dos cuentas de RappiAds (la de Rappi y la de Rappi Turbo); por omisión se suman.
 */

/** Cuentas de RappiAds del portal (brand_id) y su canal. */
export const CUENTAS_ADS = { normal: 575472, turbo: 622404 } as const;
export type CuentaAds = keyof typeof CUENTAS_ADS;
const CANAL_DE_CUENTA = new Map<number, CuentaAds>(
  (Object.entries(CUENTAS_ADS) as [CuentaAds, number][]).map(([c, id]) => [id, c]),
);
export const esCuentaAds = (x: string | null): x is CuentaAds => x === 'normal' || x === 'turbo';

/** Métricas que se suman por día, tienda, tipo de usuario o Prime (importes en pesos con dos decimales). */
export interface MetricasRpc {
  inversion: number | null;
  clics: number | null;
  ordenes: number | null;
  ventas: number | null;
  ordenes_atrib: number | null;
  ventas_atrib: number | null;
}
export interface DiaMarcaRpc extends MetricasRpc {
  fecha: string;
  /** Cuántas cuentas trajo ese día (con las dos sumadas, 2 si ninguna falló). */
  marcas?: number;
  inversion_total: number | null;
  coinversion: number | null;
}
export type TipoUsuarioAds = 'nuevos' | 'retenidos' | 'reactivados';
export interface InversionRpc {
  periodo_id: number;
  /** Cuenta de RappiAds (CUENTAS_ADS). */
  marca_id: number;
  inversion_id: number | null;
  campana_id: number | null;
  nombre: string;
  /** 'activa' (pestaña Activas) o 'inactiva' (Inactivas). */
  estado: string;
  /** timestamptz (ISO): se pasan a la fecha del centro. */
  creada: string | null;
  inicio: string | null;
  fin: string | null;
  presupuesto: number | null;
  consumido: number | null;
  tipo_presupuesto: string | null;
  descuento_pct: number | null;
  paga_rappi: boolean;
  tiendas: { rappi_tienda_id: string; company_id: number | null; canal: CanalServicio | null }[];
}
/**
 * Lo que devuelve sucursales_ads_nacional(p_desde, p_hasta, p_tendencia_desde, p_marcas) (migración 107); null sin el
 * módulo Sucursales.
 */
export interface RpcAdsNacional {
  /** Inicio de la última lectura completa de RappiAds. */
  leido_en: string | null;
  /** ¿La lectura más reciente vino completa? (false: tuvo fallas; se muestra lo de la última completa). */
  ultima_completa?: boolean | null;
  /** Último día con desempeño guardado. */
  dias_hasta: string | null;
  /** Desempeño de la marca por día, de p_tendencia_desde a p_hasta. */
  marca_dia: DiaMarcaRpc[];
  /** Por tipo de usuario, sumado de p_desde a p_hasta. */
  tipos: (MetricasRpc & { tipo: string })[];
  /** Prime contra no Prime, sumado de p_desde a p_hasta. */
  prime: (MetricasRpc & { grupo: 'prime' | 'no_prime' })[];
  /** Por tienda, sumado de p_desde a p_hasta. */
  tiendas: (MetricasRpc & {
    rappi_tienda_id: string;
    company_id: number | null;
    canal: CanalServicio | null;
  })[];
  /**
   * Por tienda, los mismos días una semana antes: solo los días que la semana elegida ya tiene. Así una semana en curso
   * (o con un día sin leer) se compara contra los mismos días de la anterior, como la marca.
   */
  tiendas_anterior: { rappi_tienda_id: string; inversion: number | null; ventas_atrib: number | null }[];
  /** Todas las inversiones guardadas (activas e inactivas) con sus tiendas. */
  inversiones: InversionRpc[];
}

/** Métricas en centavos y enteros, listas para formatear. */
export interface Metricas {
  inversion: number;
  clics: number;
  ordenes: number;
  ventas: number;
  ordenesAtrib: number;
  ventasAtrib: number;
}
export interface MetricasMarca extends Metricas {
  coinversion: number;
  inversionTotal: number;
}
export interface Semana {
  desde: string;
  hasta: string;
}
export interface SemanaTendencia extends Semana, MetricasMarca {
  /** La semana en curso o con días sin leer: se dibuja rayada. */
  parcial: boolean;
  roas: number | null;
}
export interface FilaSucursalAds extends Metricas {
  clave: string;
  companyId: number | null;
  nombre: string;
  ciudad: string | null;
  canales: CanalServicio[];
  roas: number | null;
  /** Ventas atribuibles contra la semana anterior (null sin base o si aún no abría al empezar esa semana). */
  cambio: number | null;
}
export interface InversionAds {
  periodoId: number;
  /** Cuenta de RappiAds: Rappi o Rappi Turbo (null si es otra). */
  cuenta: CuentaAds | null;
  campanaId: number | null;
  nombre: string;
  activa: boolean;
  estado: string;
  inicio: string | null;
  fin: string | null;
  /** Días que faltan para el fin, contando hoy (solo activas). */
  diasRestantes: number | null;
  presupuesto: number | null;
  consumido: number | null;
  /** consumido / presupuesto (el % del portal). */
  avance: number | null;
  pagaRappi: boolean;
  descuentoPct: number | null;
  tipoPresupuesto: string | null;
  sucursales: { companyId: number; nombre: string }[];
  /** Tiendas de la campaña que no son de ninguna sucursal configurada. */
  tiendasSinSucursal: string[];
}
export interface RespuestaAds {
  semana: Semana;
  /** Semanas que ofrece el selector, de la más reciente a la más vieja (la primera puede ir en curso). */
  semanas: (Semana & { enCurso: boolean })[];
  /** La semana elegida aún no termina o le faltan días por leer. */
  parcial: boolean;
  leidoEn: string | null;
  /** La lectura más reciente tuvo fallas: lo que se ve es de la última completa. */
  ultimaConFallas: boolean;
  diasHasta: string | null;
  totales: MetricasMarca & { roas: number | null; roasDirecto: number | null; costoOrden: number | null };
  /**
   * La semana anterior en los mismos días leídos de la elegida (completa si la elegida está completa), para el cambio;
   * null si le falta alguno de esos días.
   */
  anterior: (MetricasMarca & { roas: number | null }) | null;
  /** `leido`: el día trae todas las cuentas pedidas (si una falló, sus cifras se ven pero el día no cuenta como leído). */
  dias: (MetricasMarca & { fecha: string; leido: boolean })[];
  tendencia: SemanaTendencia[];
  tipos: (Metricas & { tipo: TipoUsuarioAds | string; nombre: string })[];
  prime: { prime: Metricas; noPrime: Metricas } | null;
  porSucursal: FilaSucursalAds[];
  activas: InversionAds[];
  inactivas: InversionAds[];
}

export const SEMANAS_TENDENCIA = 12;
export const SEMANAS_SELECTOR = 12;
export const NOMBRE_TIPO: Record<TipoUsuarioAds, string> = {
  nuevos: 'Nuevos',
  retenidos: 'Recurrentes',
  reactivados: 'Regresan',
};
/** Orden del portal: 1 nuevos, 2 retenidos, 3 reactivados. */
const ORDEN_TIPO: string[] = ['nuevos', 'retenidos', 'reactivados'];
const ESTADOS_ACTIVOS = new Set(['activa', 'ACTIVE']);
const ZONA = 'America/Mexico_City';
/** Fecha del centro (AAAA-MM-DD) de un timestamptz; una fecha sola se deja igual. */
export const fechaCentro = (x: string | null) =>
  !x ? null : /^\d{4}-\d{2}-\d{2}$/.test(x) ? x : enZona(new Date(x), ZONA).fecha;

const cent = (x: number | null | undefined) =>
  x === null || x === undefined ? 0 : Math.round(Number(x) * 100);
const ent = (x: number | null | undefined) => (x === null || x === undefined ? 0 : Math.round(Number(x)));
const cero = (): Metricas => ({
  inversion: 0,
  clics: 0,
  ordenes: 0,
  ventas: 0,
  ordenesAtrib: 0,
  ventasAtrib: 0,
});
const ceroMarca = (): MetricasMarca => ({ ...cero(), coinversion: 0, inversionTotal: 0 });

export function metricas(m: MetricasRpc): Metricas {
  return {
    inversion: cent(m.inversion),
    clics: ent(m.clics),
    ordenes: ent(m.ordenes),
    ventas: cent(m.ventas),
    ordenesAtrib: ent(m.ordenes_atrib),
    ventasAtrib: cent(m.ventas_atrib),
  };
}
function sumar<T extends Metricas>(a: T, b: Metricas & Partial<MetricasMarca>): T {
  const r = { ...a };
  r.inversion += b.inversion;
  r.clics += b.clics;
  r.ordenes += b.ordenes;
  r.ventas += b.ventas;
  r.ordenesAtrib += b.ordenesAtrib;
  r.ventasAtrib += b.ventasAtrib;
  if ('coinversion' in r && b.coinversion !== undefined) {
    (r as unknown as MetricasMarca).coinversion += b.coinversion;
    (r as unknown as MetricasMarca).inversionTotal += b.inversionTotal ?? 0;
  }
  return r;
}
const diaMarca = (d: DiaMarcaRpc): MetricasMarca => {
  const m = metricas(d);
  const coinversion = cent(d.coinversion);
  return {
    ...m,
    coinversion,
    // Si Rappi no trae el total, es lo de la marca más lo de Rappi.
    inversionTotal:
      d.inversion_total === null || d.inversion_total === undefined
        ? m.inversion + coinversion
        : cent(d.inversion_total),
  };
};
/** Ventas atribuibles por peso invertido por la marca (como el portal); null sin inversión. */
export const roasDe = (ventas: number, inversion: number) => (inversion > 0 ? ventas / inversion : null);
const cambio = (actual: number, base: number) => (base > 0 ? (actual - base) / base : null);

/** Lunes (AAAA-MM-DD) de la semana de `fecha`. */
export function lunesDe(fecha: string) {
  const dia = (new Date(`${fecha}T12:00:00Z`).getUTCDay() + 6) % 7;
  return sumarDias(fecha, -dia);
}
export const semanaDe = (lunes: string): Semana => ({ desde: lunes, hasta: sumarDias(lunes, 6) });

/** Semanas del selector: la en curso (si ya tiene un día leído o ayer) y las cerradas hacia atrás. */
export function semanasSelector(hoy: string, n = SEMANAS_SELECTOR): (Semana & { enCurso: boolean })[] {
  const ayer = sumarDias(hoy, -1);
  const actual = lunesDe(hoy);
  // Hoy lunes: la semana en curso aún no tiene un día cerrado; la primera es la que terminó ayer.
  const primera = actual > ayer ? lunesDe(ayer) : actual;
  return Array.from({ length: n }, (_, i) => {
    const s = semanaDe(sumarDias(primera, -7 * i));
    return { ...s, enCurso: s.hasta >= hoy };
  });
}
/** Semana que abre por omisión: la última cerrada (la del portal); la en curso solo si se elige. */
export function semanaPorOmision(hoy: string): Semana {
  return semanaDe(sumarDias(lunesDe(hoy), -7));
}

/** Arma la pestaña Ads con lo que devuelve la RPC. `sucursales` son las configuradas (nombre y ciudad). */
export function construirAds(
  rpc: RpcAdsNacional,
  semana: Semana,
  hoy: string,
  sucursales: { companyId: number; nombre: string; ciudad: string }[],
  /** Cuentas pedidas a la RPC: 2 con las dos sumadas, 1 con ?cuenta=. */
  cuentas = 2,
): RespuestaAds {
  const porId = new Map(sucursales.map((s) => [s.companyId, s]));
  const ayer = sumarDias(hoy, -1);
  const diasHasta = rpc.dias_hasta;
  const leidoHasta = diasHasta && diasHasta < ayer ? diasHasta : ayer;
  const porFecha = new Map(rpc.marca_dia.map((d) => [d.fecha, diaMarca(d)]));
  // Un día con menos cuentas de las pedidas (una falló o aún no tiene historia) no está completo.
  const completo = new Set(rpc.marca_dia.filter((d) => (d.marcas ?? cuentas) >= cuentas).map((d) => d.fecha));

  const dias = Array.from({ length: 7 }, (_, i) => {
    const fecha = sumarDias(semana.desde, i);
    const m = porFecha.get(fecha);
    return { fecha, leido: completo.has(fecha), ...(m ?? ceroMarca()) };
  });
  const totalesBase = dias.reduce((a, d) => sumar(a, d), ceroMarca());
  const parcial =
    semana.hasta > leidoHasta ||
    dias.some((d) => !d.leido && (d.fecha <= leidoHasta || porFecha.has(d.fecha)));

  // Tendencia: semanas de lunes a domingo hasta la elegida.
  const tendencia: SemanaTendencia[] = Array.from({ length: SEMANAS_TENDENCIA }, (_, i) => {
    const s = semanaDe(sumarDias(semana.desde, -7 * (SEMANAS_TENDENCIA - 1 - i)));
    let t = ceroMarca();
    let leidos = 0;
    for (let k = 0; k < 7; k++) {
      const f = sumarDias(s.desde, k);
      const m = porFecha.get(f);
      if (m) t = sumar(t, m);
      if (completo.has(f)) leidos++;
    }
    return { ...s, ...t, parcial: leidos < 7, roas: roasDe(t.ventasAtrib, t.inversion) };
  });
  // Sin las semanas vacías del principio (antes de que hubiera historia).
  const conHistoria = tendencia.findIndex((x) => x.inversion > 0 || x.ventasAtrib > 0 || x.clics > 0);
  tendencia.splice(0, conHistoria < 0 ? tendencia.length : conHistoria);
  // La semana anterior, en los mismos días que ya tiene la elegida (una semana en curso se compara lunes con lunes, no
  // contra la semana completa); sin base si a la anterior le falta alguno de esos días o no los trae completos.
  let previa = ceroMarca();
  let dePrevia = 0;
  let falta = false;
  dias.forEach((x, i) => {
    if (!porFecha.has(x.fecha)) return;
    const f = sumarDias(semana.desde, i - 7);
    const m = porFecha.get(f);
    if (!m || !completo.has(f)) falta = true;
    else {
      previa = sumar(previa, m);
      dePrevia++;
    }
  });
  const anterior =
    dePrevia && !falta ? { ...previa, roas: roasDe(previa.ventasAtrib, previa.inversion) } : null;

  // Por sucursal: las tiendas (Rappi y Turbo) de cada sucursal sumadas; las que no son de ninguna, aparte.
  const ant = new Map(rpc.tiendas_anterior.map((t) => [t.rappi_tienda_id, cent(t.ventas_atrib)]));
  const filas = new Map<string, FilaSucursalAds & { base: number | null }>();
  for (const t of rpc.tiendas) {
    const s = t.company_id !== null ? porId.get(t.company_id) : undefined;
    const clave = s ? `s${s.companyId}` : `t${t.rappi_tienda_id}`;
    const actual = filas.get(clave) ?? {
      clave,
      companyId: s?.companyId ?? null,
      nombre: s?.nombre ?? `Tienda ${t.rappi_tienda_id}`,
      ciudad: s?.ciudad ?? null,
      canales: [],
      ...cero(),
      roas: null,
      cambio: null,
      base: null,
    };
    const f = sumar(actual, metricas(t));
    if (t.canal && !f.canales.includes(t.canal)) f.canales = [...f.canales, t.canal].sort();
    const b = ant.get(t.rappi_tienda_id);
    if (b !== undefined) f.base = (f.base ?? 0) + b;
    filas.set(clave, f);
  }
  const porSucursal = [...filas.values()]
    .map(({ base, ...f }) => ({
      ...f,
      roas: roasDe(f.ventasAtrib, f.inversion),
      cambio:
        base === null || (f.companyId !== null && !abiertaDesde(configDe(f.companyId), sumarDias(semana.desde, -7)))
          ? null
          : cambio(f.ventasAtrib, base),
    }))
    .filter((f) => f.inversion > 0 || f.clics > 0 || f.ventasAtrib > 0)
    .sort(
      (a, b) =>
        b.ventasAtrib - a.ventasAtrib || b.inversion - a.inversion || a.nombre.localeCompare(b.nombre),
    );

  const inversiones = rpc.inversiones.map((x): InversionAds => {
    const activa = ESTADOS_ACTIVOS.has(x.estado);
    const presupuesto = x.presupuesto === null ? null : cent(x.presupuesto);
    const consumido = x.consumido === null ? null : cent(x.consumido);
    const vistas = new Set<number>();
    const suc: { companyId: number; nombre: string }[] = [];
    const sin: string[] = [];
    for (const t of x.tiendas) {
      const s = t.company_id !== null ? porId.get(t.company_id) : undefined;
      if (!s) sin.push(t.rappi_tienda_id);
      else if (!vistas.has(s.companyId)) {
        vistas.add(s.companyId);
        suc.push({ companyId: s.companyId, nombre: s.nombre });
      }
    }
    const fin = fechaCentro(x.fin);
    return {
      periodoId: x.periodo_id,
      cuenta: CANAL_DE_CUENTA.get(Number(x.marca_id)) ?? null,
      campanaId: x.campana_id,
      nombre: x.nombre || `Inversión ${x.periodo_id}`,
      activa,
      estado: x.estado,
      inicio: fechaCentro(x.inicio),
      fin,
      diasRestantes:
        activa && fin ? Math.max(0, Math.round((Date.parse(fin) - Date.parse(hoy)) / 86_400_000) + 1) : null,
      presupuesto,
      consumido,
      avance: presupuesto && consumido !== null ? consumido / presupuesto : null,
      pagaRappi: x.paga_rappi,
      descuentoPct: x.descuento_pct,
      tipoPresupuesto: x.tipo_presupuesto,
      sucursales: suc.sort((a, b) => a.nombre.localeCompare(b.nombre)),
      tiendasSinSucursal: sin,
    };
  });
  const porFin = (a: InversionAds, b: InversionAds) =>
    (b.fin ?? '').localeCompare(a.fin ?? '') || b.periodoId - a.periodoId;

  return {
    semana,
    semanas: semanasSelector(hoy),
    parcial,
    leidoEn: rpc.leido_en,
    ultimaConFallas: rpc.ultima_completa === false,
    diasHasta,
    totales: {
      ...totalesBase,
      roas: roasDe(totalesBase.ventasAtrib, totalesBase.inversion),
      roasDirecto: roasDe(totalesBase.ventas, totalesBase.inversion),
      costoOrden: totalesBase.ordenesAtrib > 0 ? totalesBase.inversion / totalesBase.ordenesAtrib : null,
    },
    anterior,
    dias,
    tendencia,
    tipos: rpc.tipos
      .map((t) => ({ tipo: t.tipo, nombre: NOMBRE_TIPO[t.tipo as TipoUsuarioAds] ?? t.tipo, ...metricas(t) }))
      .sort((a, b) => {
        const ia = ORDEN_TIPO.indexOf(a.tipo);
        const ib = ORDEN_TIPO.indexOf(b.tipo);
        return (ia < 0 ? 9 : ia) - (ib < 0 ? 9 : ib);
      }),
    prime: (() => {
      const p = rpc.prime.find((x) => x.grupo === 'prime');
      const n = rpc.prime.find((x) => x.grupo === 'no_prime');
      return p || n ? { prime: p ? metricas(p) : cero(), noPrime: n ? metricas(n) : cero() } : null;
    })(),
    porSucursal,
    activas: inversiones
      .filter((x) => x.activa)
      .sort((a, b) => (b.presupuesto ?? 0) - (a.presupuesto ?? 0) || porFin(a, b)),
    inactivas: inversiones.filter((x) => !x.activa).sort(porFin),
  };
}

/** Cambio de una métrica contra la semana anterior (null sin base). */
export const cambioContra = (actual: number, base: number | null | undefined) =>
  base === null || base === undefined ? null : cambio(actual, base);

/** Como las pestañas del portal: «Inactivas» junta las terminadas y las por terminar (la 106 no las separa). */
export const ESTADO_INVERSION: Record<string, string> = {
  activa: 'Activa',
  inactiva: 'Inactiva',
  ACTIVE: 'Activa',
  ENDING: 'Por terminar',
  ENDED: 'Terminada',
};
/** Quién paga una inversión, en palabras. */
export const quienPaga = (x: Pick<InversionAds, 'pagaRappi' | 'descuentoPct'>) =>
  x.pagaRappi
    ? 'Pagada por Rappi'
    : x.descuentoPct
      ? `${x.descuentoPct} % de descuento de Rappi`
      : 'La marca';

/** Hojas del Excel de la pestaña (importes en pesos, como el portal). */
export function hojasAds(d: RespuestaAds) {
  const p = (c: number | null) => (c === null ? null : c / 100);
  const r = (x: number | null) => (x === null ? null : Math.round(x * 100) / 100);
  const fila = (m: Metricas) => ({
    'Inversión de la marca': p(m.inversion),
    Clics: m.clics,
    'Órdenes directas': m.ordenes,
    'Ventas directas': p(m.ventas),
    'Órdenes atribuibles': m.ordenesAtrib,
    'Ventas atribuibles': p(m.ventasAtrib),
    ROAS: r(roasDe(m.ventasAtrib, m.inversion)),
  });
  const inversion = (x: InversionAds) => ({
    Inversión: x.nombre,
    Cuenta: x.cuenta === 'turbo' ? 'Rappi Turbo' : x.cuenta === 'normal' ? 'Rappi' : null,
    'ID inversión': x.periodoId,
    'ID campaña Ads': x.campanaId,
    Estado: ESTADO_INVERSION[x.estado] ?? x.estado,
    Inicio: x.inicio,
    Fin: x.fin,
    Presupuesto: p(x.presupuesto),
    Consumido: p(x.consumido),
    'Avance %': x.avance === null ? null : Math.round(x.avance * 1000) / 10,
    'Quién paga': quienPaga(x),
    Sucursales: x.sucursales.map((s) => s.nombre).join(', '),
    'Tiendas sin sucursal': x.tiendasSinSucursal.join(', '),
  });
  return {
    nombreArchivo: `rappi-ads-${d.semana.desde}-a-${d.semana.hasta}.xlsx`,
    resumen: [
      {
        Semana: `${d.semana.desde} a ${d.semana.hasta}`,
        Parcial: d.parcial ? 'Sí' : 'No',
        ...fila(d.totales),
        'Co-inversión de Rappi': p(d.totales.coinversion),
        'Inversión total': p(d.totales.inversionTotal),
      },
    ],
    dias: d.dias.map((x) => ({
      Fecha: x.fecha,
      Leído: x.leido ? 'Sí' : 'No',
      ...fila(x),
      'Co-inversión de Rappi': p(x.coinversion),
    })),
    semanas: d.tendencia.map((x) => ({
      Desde: x.desde,
      Hasta: x.hasta,
      Parcial: x.parcial ? 'Sí' : 'No',
      ...fila(x),
      'Co-inversión de Rappi': p(x.coinversion),
    })),
    porSucursal: d.porSucursal.map((x) => ({
      Sucursal: x.nombre,
      Ciudad: x.ciudad,
      Tiendas: x.canales.map((c) => (c === 'turbo' ? 'Rappi Turbo' : 'Rappi')).join(', '),
      ...fila(x),
      'Cambio ventas atribuibles %': x.cambio === null ? null : Math.round(x.cambio * 1000) / 10,
    })),
    activas: d.activas.map(inversion),
    historial: d.inactivas.map(inversion),
  };
}
