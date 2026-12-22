import { abiertaDesde, type ConfigSucursal } from './config';
import { productos, type CatalogoNombres, type FiltroOrigen } from './metricas';
import type { Origen, PedidoNormal } from './normalizar';
import type { TableroMexico } from './contratos';
import type { ConsultaTablero } from './tablero-fechas';
import { preciosDelDia, type PreciosDia } from './precios-reales';
import { sumarDias } from './tiempo';

/**
 * Tablero de México (docs/sucursales/16). El corte guarda un renglón por sucursal y día (tabla
 * sucursales_resumen_dia, migración 37) con SOLO totales, calculados con las mismas funciones que la página de cada
 * sucursal: venta y pedidos como `resumen`, productos como `productos` (misma identidad de línea). El tablero suma
 * esos renglones; nunca relee pedidos ni estima lo que falta.
 */

/** Tramos de 10 minutos del día: la comparación «a esta hora» se hace en el límite de un tramo, exacta en los dos días. */
export const TRAMO_SEGUNDOS = 600;
export const TRAMOS = 86400 / TRAMO_SEGUNDOS;

export interface TotalesOrigen {
  pedidos: number;
  venta_cent: number;
  descuento_cent: number;
  lineas: number;
}
/** [pedidos por intervalo, venta_cent por intervalo]. */
export type Serie = [number[], number[]];
export type PorOrigen<T> = Partial<Record<Origen, T>>;
/** [clave, codigo, nombre, {origen: [lineas, importe_cent]}]. */
export type ProductoDia = [string, string, string, PorOrigen<[number, number]>];

export interface FilaResumen {
  company_id: number;
  fecha: string;
  leido_en: string;
  corte_segundo: number;
  completa: boolean;
  origenes: PorOrigen<TotalesOrigen>;
  horas: PorOrigen<Serie>;
  tramos: PorOrigen<Serie> | null;
  productos: ProductoDia[];
  /** Precios cobrados por código y origen (listas por sucursal de Costeo, migración 114). */
  precios: PreciosDia;
}

const serie = (n: number): Serie => [Array<number>(n).fill(0), Array<number>(n).fill(0)];

/** Resumen de UN día de UNA sucursal (POS y, si aplica, Rappi del portal ya sumado con conRappi). */
export function resumirDia(a: {
  companyId: number;
  fecha: string;
  leidoEn: Date;
  corteSegundo: number;
  completa: boolean;
  pedidos: PedidoNormal[];
  catalogo?: CatalogoNombres;
}): FilaResumen {
  const origenes: PorOrigen<TotalesOrigen> = {};
  const horas: PorOrigen<Serie> = {};
  const tramos: PorOrigen<Serie> = {};
  for (const p of a.pedidos) {
    const t = (origenes[p.origen] ??= { pedidos: 0, venta_cent: 0, descuento_cent: 0, lineas: 0 });
    t.pedidos++;
    t.venta_cent += p.ventaCent;
    t.descuento_cent += p.descuentoCent;
    t.lineas += p.lineas.length;
    const h = (horas[p.origen] ??= serie(24));
    const i = Math.min(23, Math.floor(p.segundo / 3600));
    h[0][i]++;
    h[1][i] += p.ventaCent;
    const x = (tramos[p.origen] ??= serie(TRAMOS));
    const j = Math.min(TRAMOS - 1, Math.floor(p.segundo / TRAMO_SEGUNDOS));
    x[0][j]++;
    x[1][j] += p.ventaCent;
  }
  // Misma identidad que la página: la evidencia son todos los pedidos del día, antes de separar por origen.
  const prods = new Map<string, ProductoDia>();
  for (const o of Object.keys(origenes) as Origen[])
    for (const p of productos(
      a.pedidos.filter((x) => x.origen === o),
      a.pedidos,
      a.catalogo,
    )) {
      const fila = prods.get(p.clave) ?? [p.clave, p.codigo, p.nombre, {}];
      fila[3][o] = [p.lineas, p.importeCent];
      prods.set(p.clave, fila);
    }
  return {
    company_id: a.companyId,
    fecha: a.fecha,
    leido_en: a.leidoEn.toISOString(),
    corte_segundo: a.corteSegundo,
    completa: a.completa,
    origenes,
    horas,
    tramos,
    productos: [...prods.values()],
    precios: preciosDelDia(a.pedidos, a.catalogo),
  };
}

// ——— Lo que devuelven las RPC (migración 37) ———

export interface DiaHoyRpc {
  company_id: number;
  fecha: string;
  hoy: boolean;
  leido_en: string;
  corte_segundo: number;
  completa: boolean;
  origenes: PorOrigen<TotalesOrigen>;
  horas: PorOrigen<Serie>;
  tramos: PorOrigen<Serie> | null;
}
export interface RpcHoy {
  ultimo_corte: string | null;
  dias: DiaHoyRpc[];
}
export interface RpcPeriodo {
  dias_leidos: number;
  incompletos: number;
  semanas: {
    company_id: number;
    semana: string;
    origen: Origen;
    pedidos: number;
    venta_cent: number;
    descuento_cent: number;
    lineas: number;
    dias: number;
  }[];
  dias: { fecha: string; origen: Origen; pedidos: number; venta_cent: number }[];
  productos: {
    clave: string;
    codigo: string;
    nombre: string;
    origen: Origen;
    lineas: number;
    importe_cent: number;
    sucursales: number;
  }[];
}

// ——— Vista del tablero: cada cifra separada por origen, para filtrar en el navegador sin volver a leer ———

export type Cifras = PorOrigen<TotalesOrigen>;

export interface SucursalTablero {
  companyId: number;
  nombre: string;
  ciudad: string;
  /**
   * Tiene tienda en el portal de Rappi (`rappiPortal`). Sin ella, con el filtro Rappi no cuenta como «sin venta»: va
   * aparte como «sin tienda en Rappi». Opcional por las respuestas guardadas antes de este campo.
   */
  rappi?: boolean;
  /** Sin renglón de hoy: el corte aún no la lee (o falló); no se cuenta como venta cero. */
  sinCorte: boolean;
  completa: boolean;
  corteSegundo: number | null;
  hoy: Cifras;
  /** Hoy y la semana pasada hasta el mismo tramo de 10 min (null si no hay renglón de la semana pasada). */
  comparable: { hoy: Cifras; base: Cifras } | null;
  /** Hora local de la comparación, en segundos (inicio del tramo en curso). */
  comparadoA: number | null;
}

export interface TableroHoy {
  ultimoCorte: string | null;
  sucursales: SucursalTablero[];
  /**
   * Pedidos y venta por tramo de 10 min (hora local) y por origen, sumando sucursales:
   * - `hastaTramo`: el tramo de referencia, el corte más común (las sucursales en otra zona van una hora antes o
   *   después; si no, la curva tendría una cola de solo 4 sucursales);
   * - `hoy` y `baseHasta`: hoy y la semana pasada hasta el mismo tramo de CADA sucursal y nunca después de
   *   `hastaTramo`, para comparar parejo;
   * - `base`: la semana pasada, el día completo (referencia del resto del día);
   * - `paso`: cada cuántos tramos hay un dato real. 1 = cada 10 min; 6 = por hora, en un día cerrado de hace más de
   *   8 días (sus tramos ya se borraron y quedan las horas, ver `tramosDeHoras`).
   */
  curva: {
    hoy: PorOrigen<Serie>;
    base: PorOrigen<Serie>;
    baseHasta: PorOrigen<Serie>;
    hastaTramo: number;
    paso: number;
    /** La parte de `hoy` de las sucursales sin base (la semana pasada aún no abrían): se resta para el cambio. */
    sinBase?: PorOrigen<Serie>;
  };
}

export interface TableroPeriodo {
  desde: string;
  hasta: string;
  diasLeidos: number;
  incompletos: number;
  semanas: { semana: string; cifras: Cifras; dias: number }[];
  dias: { fecha: string; venta: PorOrigen<number>; pedidos: PorOrigen<number> }[];
  /** `porSemana`: cifras de la sucursal por lunes de semana (la llave de `semanas`). */
  sucursales: {
    companyId: number;
    nombre: string;
    ciudad: string;
    cifras: Cifras;
    porSemana: Record<string, Cifras>;
  }[];
  productos: {
    clave: string;
    codigo: string;
    nombre: string;
    sucursales: number;
    por: PorOrigen<[number, number]>;
  }[];
}

const sumarEn = (c: Cifras, o: Origen, t: TotalesOrigen) => {
  const x = (c[o] ??= { pedidos: 0, venta_cent: 0, descuento_cent: 0, lineas: 0 });
  x.pedidos += t.pedidos;
  x.venta_cent += t.venta_cent;
  x.descuento_cent += t.descuento_cent;
  x.lineas += t.lineas;
};

/** Totales por origen de los tramos [0, hasta) de un renglón. */
function hastaTramo(tramos: PorOrigen<Serie>, hasta: number): Cifras {
  const c: Cifras = {};
  for (const [o, [p, v]] of Object.entries(tramos) as [Origen, Serie][]) {
    let pedidos = 0;
    let venta = 0;
    for (let i = 0; i < hasta; i++) {
      pedidos += p[i];
      venta += v[i];
    }
    if (pedidos) c[o] = { pedidos, venta_cent: venta, descuento_cent: 0, lineas: 0 };
  }
  return c;
}

/** Corte de un día ya cerrado: leído hasta las 24:00. */
export const DIA_COMPLETO = 86_400;

/**
 * Las 24 horas de un día cerrado como tramos de 10 min: el total de cada hora va en su último tramo, así el
 * acumulado es exacto en cada hora en punto (la curva de ese día solo se dibuja por hora, `paso` 6).
 */
export function tramosDeHoras(horas: PorOrigen<Serie>): PorOrigen<Serie> {
  const r: PorOrigen<Serie> = {};
  for (const [o, [p, v]] of Object.entries(horas) as [Origen, Serie][]) {
    const s = serie(TRAMOS);
    for (let h = 0; h < 24; h++) {
      s[0][h * 6 + 5] = p[h] ?? 0;
      s[1][h * 6 + 5] = v[h] ?? 0;
    }
    r[o] = s;
  }
  return r;
}

const cifrasDe = (origenes: PorOrigen<TotalesOrigen>) => {
  const c: Cifras = {};
  for (const [o, t] of Object.entries(origenes) as [Origen, TotalesOrigen][]) sumarEn(c, o, t);
  return c;
};

/**
 * Hoy en vivo, o un día ya cerrado (la misma RPC con esa fecha para todas). Un día cerrado se compara completo contra
 * el mismo día de la semana anterior; si ya no tiene tramos, su curva sale de las horas.
 */
export function armarHoy(rpc: RpcHoy, sucursales: ConfigSucursal[]): TableroHoy {
  // Tramo de referencia: el corte más común entre las sucursales con renglón de hoy (en empate, el mayor).
  const cortes = new Map<number, number>();
  for (const d of rpc.dias)
    if (d.hoy && sucursales.some((s) => s.companyId === d.company_id)) {
      const k = Math.floor(d.corte_segundo / TRAMO_SEGUNDOS);
      cortes.set(k, (cortes.get(k) ?? 0) + 1);
    }
  const referencia = [...cortes].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0]?.[0] ?? 0;
  const curva = {
    hoy: {} as PorOrigen<Serie>,
    base: {} as PorOrigen<Serie>,
    baseHasta: {} as PorOrigen<Serie>,
    hastaTramo: referencia,
    paso: 1,
  };
  const sinBase: PorOrigen<Serie> = {};
  const cerrado = (d?: DiaHoyRpc) => !!d && d.corte_segundo >= DIA_COMPLETO;
  // Tramos de 10 min; en un día cerrado que ya no los tiene, las horas (y toda la curva pasa a ir por hora).
  const tramosDe = (d?: DiaHoyRpc) => {
    if (!d) return null;
    if (d.tramos) return d.tramos;
    if (!cerrado(d) || !d.horas) return null;
    curva.paso = 6;
    return tramosDeHoras(d.horas);
  };
  const acumular = (destino: PorOrigen<Serie>, tramos: PorOrigen<Serie>, hasta: number) => {
    for (const [o, [p, v]] of Object.entries(tramos) as [Origen, Serie][]) {
      const d = (destino[o] ??= serie(TRAMOS));
      for (let i = 0; i < hasta; i++) {
        d[0][i] += p[i];
        d[1][i] += v[i];
      }
    }
  };
  const filas = sucursales.map((cfg): SucursalTablero => {
    const hoy = rpc.dias.find((d) => d.company_id === cfg.companyId && d.hoy);
    const base = rpc.dias.find((d) => d.company_id === cfg.companyId && !d.hoy);
    const c = cifrasDe(hoy?.origenes ?? {});
    // Tramos completos: la comparación llega al inicio del tramo en curso, igual en los dos días. Dos días cerrados
    // se comparan completos, con todos sus totales.
    const k = hoy ? Math.floor(hoy.corte_segundo / TRAMO_SEGUNDOS) : 0;
    // Si la semana pasada aún no abría, sin cambio: su cero (o sus pedidos de prueba) no es una base.
    const abria = !base || abiertaDesde(cfg, base.fecha);
    const comparable =
      !abria
        ? null
        : hoy && base && cerrado(hoy) && cerrado(base)
        ? { hoy: c, base: cifrasDe(base.origenes) }
        : hoy?.tramos && base?.tramos
          ? { hoy: hastaTramo(hoy.tramos, k), base: hastaTramo(base.tramos, k) }
          : null;
    const tope = Math.min(k, referencia);
    const th = tramosDe(hoy);
    const tb = tramosDe(base);
    if (th) {
      acumular(curva.hoy, th, tope);
      if (!comparable) acumular(sinBase, th, tope);
    }
    if (tb && abria) {
      acumular(curva.base, tb, TRAMOS);
      // Sin renglón de hoy no hay con qué comparar: la semana pasada solo entra como referencia del día.
      if (hoy) acumular(curva.baseHasta, tb, tope);
    }
    return {
      companyId: cfg.companyId,
      nombre: cfg.nombre,
      ciudad: cfg.ciudad,
      rappi: !!cfg.rappiPortal,
      sinCorte: !hoy,
      completa: hoy?.completa ?? false,
      corteSegundo: hoy?.corte_segundo ?? null,
      hoy: c,
      comparable,
      comparadoA: comparable ? k * TRAMO_SEGUNDOS : null,
    };
  });
  return {
    ultimoCorte: rpc.ultimo_corte,
    sucursales: filas,
    curva: Object.keys(sinBase).length ? { ...curva, sinBase } : curva,
  };
}

export function armarPeriodo(
  rpc: RpcPeriodo,
  desde: string,
  hasta: string,
  sucursales: ConfigSucursal[],
): TableroPeriodo {
  const semanas = new Map<string, { cifras: Cifras; dias: number }>();
  const porSucursal = new Map<number, { cifras: Cifras; porSemana: Record<string, Cifras> }>();
  for (const s of rpc.semanas) {
    const t = {
      pedidos: s.pedidos,
      venta_cent: s.venta_cent,
      descuento_cent: s.descuento_cent,
      lineas: s.lineas,
    };
    const w = semanas.get(s.semana) ?? { cifras: {}, dias: 0 };
    sumarEn(w.cifras, s.origen, t);
    w.dias = Math.max(w.dias, s.dias);
    semanas.set(s.semana, w);
    const c = porSucursal.get(s.company_id) ?? { cifras: {}, porSemana: {} };
    sumarEn(c.cifras, s.origen, t);
    sumarEn((c.porSemana[s.semana] ??= {}), s.origen, t);
    porSucursal.set(s.company_id, c);
  }
  const dias = new Map<string, { fecha: string; venta: PorOrigen<number>; pedidos: PorOrigen<number> }>();
  for (const d of rpc.dias) {
    const x = dias.get(d.fecha) ?? { fecha: d.fecha, venta: {}, pedidos: {} };
    x.venta[d.origen] = (x.venta[d.origen] ?? 0) + d.venta_cent;
    x.pedidos[d.origen] = (x.pedidos[d.origen] ?? 0) + d.pedidos;
    dias.set(d.fecha, x);
  }
  const prods = new Map<string, TableroPeriodo['productos'][number]>();
  for (const p of rpc.productos) {
    const x = prods.get(p.clave) ?? {
      clave: p.clave,
      codigo: p.codigo,
      nombre: p.nombre,
      sucursales: 0,
      por: {},
    };
    x.por[p.origen] = [p.lineas, p.importe_cent];
    x.sucursales = Math.max(x.sucursales, p.sucursales);
    prods.set(p.clave, x);
  }
  return {
    desde,
    hasta,
    diasLeidos: rpc.dias_leidos,
    incompletos: rpc.incompletos,
    semanas: [...semanas]
      .map(([semana, w]) => ({ semana, ...w }))
      .sort((a, b) => a.semana.localeCompare(b.semana)),
    dias: [...dias.values()].sort((a, b) => a.fecha.localeCompare(b.fecha)),
    sucursales: sucursales
      .filter((s) => porSucursal.has(s.companyId))
      .map((s) => ({
        companyId: s.companyId,
        nombre: s.nombre,
        ciudad: s.ciudad,
        ...porSucursal.get(s.companyId)!,
      })),
    productos: [...prods.values()],
  };
}

/**
 * Un rango de días con la forma de «hoy», para pintar el mismo tablero: cada sucursal con su total del rango y, para
 * el cambio, su total de los mismos días justo antes (`previo`). Si el rango llega a hoy, el cambio compara solo sus
 * días cerrados (`cerrados`, de `desde` a ayer) contra `previo`, que entonces tiene otros tantos días; con `null`
 * (el rango es solo hoy) no hay cambio. Sin curva: un rango no tiene tramos. Una sucursal sin venta en el rango queda
 * en cero (el periodo no distingue un día cerrado de uno sin leer; los días incompletos los cuenta `incompletos`).
 */
export function armarRango(
  actual: TableroPeriodo,
  previo: TableroPeriodo,
  sucursales: ConfigSucursal[],
  cerrados: TableroPeriodo | null = actual,
): TableroHoy {
  const de = (p: TableroPeriodo) => new Map(p.sucursales.map((s) => [s.companyId, s.cifras]));
  const [a, b, c] = [de(actual), de(previo), cerrados ? de(cerrados) : null];
  return {
    ultimoCorte: null,
    sucursales: sucursales.map((cfg): SucursalTablero => {
      const hoy = a.get(cfg.companyId) ?? {};
      const base = b.get(cfg.companyId);
      return {
        companyId: cfg.companyId,
        nombre: cfg.nombre,
        ciudad: cfg.ciudad,
        rappi: !!cfg.rappiPortal,
        sinCorte: false,
        completa: true,
        corteSegundo: null,
        hoy,
        comparable: base && c && abiertaDesde(cfg, previo.desde) ? { hoy: c.get(cfg.companyId) ?? {}, base } : null,
        comparadoA: null,
      };
    }),
    curva: { hoy: {}, base: {}, baseHasta: {}, hastaTramo: 0, paso: 1 },
  };
}

/** Sucursales que no se comparan en los primeros días de un rango, con lo que hay que leer para restarlas. */
export interface GrupoSinBase {
  companias: number[];
  /** Ventana de lectura: sus días del rango sin base y los de la semana anterior. */
  desde: string;
  /** Último día del rango sin base (y fin de la ventana). */
  hasta: string;
}

/**
 * Cada barra de un rango se compara con el mismo día de la semana anterior. Una sucursal que ese día aún no abría no
 * entra en el cambio: se lee aparte para restarla de los dos lados. Van juntas las que dejan de estar sin base el
 * mismo día (abrieron el mismo día, o después del rango).
 */
export function gruposSinBase(
  desde: string,
  hasta: string,
  sucursales: Pick<ConfigSucursal, 'companyId' | 'apertura'>[],
): GrupoSinBase[] {
  const inicio = sumarDias(desde, -7);
  const grupos = new Map<string, number[]>();
  for (const s of sucursales) {
    if (!s.apertura || s.apertura <= inicio) continue;
    const ultimo = sumarDias(s.apertura, 6);
    const fin = ultimo < hasta ? ultimo : hasta;
    grupos.set(fin, [...(grupos.get(fin) ?? []), s.companyId]);
  }
  return [...grupos].map(([fin, companias]) => {
    // La RPC lee hasta 120 días: en un rango más largo se recortan los primeros, de mucho antes de abrir.
    const tope = sumarDias(fin, -119);
    return { companias, desde: inicio > tope ? inicio : tope, hasta: fin };
  });
}

/**
 * La respuesta del tablero para un rango (la ruta y la vista de prueba), con lo que pide `ventanasRango`: `actual` es
 * el rango, `barras` los días de antes, y `base` y `cerrados` lo que se lee aparte cuando el rango llega a hoy (null si
 * no se leyó). `sinBase` es lo leído de `gruposSinBase`.
 */
export function respuestaRango(
  c: Extract<ConsultaTablero, { modo: 'rango' }>,
  actual: TableroPeriodo,
  barras: TableroPeriodo,
  base: TableroPeriodo | null,
  cerrados: TableroPeriodo | null,
  sucursales: ConfigSucursal[],
  sinBase: { hasta: string; dias: TableroPeriodo['dias'] }[] = [],
): Required<Pick<TableroMexico, 'modo' | 'rango' | 'hoy'>> {
  return {
    modo: 'rango',
    rango: {
      desde: c.desde,
      hasta: c.hasta,
      previoDesde: c.previoDesde,
      previoHasta: c.previoHasta,
      dias: actual.dias,
      diasPrevio: barras.dias,
      productos: actual.productos,
      diasLeidos: actual.diasLeidos,
      incompletos: actual.incompletos,
      cerrados: c.cerrados,
      enCurso: c.enCurso,
      ...(sinBase.length ? { sinBase } : {}),
    },
    hoy: c.enCurso
      ? armarRango(actual, base ?? barras, sucursales, base && cerrados)
      : armarRango(actual, barras, sucursales),
  };
}

/** Suma de las cifras que deja pasar el filtro de origen (el mismo filtro de la página de cada sucursal). */
export function filtrar(c: Cifras, filtro: FiltroOrigen): TotalesOrigen {
  const t = { pedidos: 0, venta_cent: 0, descuento_cent: 0, lineas: 0 };
  for (const [o, x] of Object.entries(c) as [Origen, TotalesOrigen][])
    if (filtro === 'todos' || o === filtro) {
      t.pedidos += x.pedidos;
      t.venta_cent += x.venta_cent;
      t.descuento_cent += x.descuento_cent;
      t.lineas += x.lineas;
    }
  return t;
}

/** Suma de un valor por origen con el filtro. */
export const sumaFiltrada = <T extends number>(v: PorOrigen<T>, filtro: FiltroOrigen) =>
  (Object.entries(v) as [Origen, T][]).reduce(
    (a, [o, x]) => (filtro === 'todos' || o === filtro ? a + x : a),
    0,
  );
