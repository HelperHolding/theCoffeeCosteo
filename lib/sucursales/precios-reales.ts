import { ES_TAMANO, identificador, type CatalogoNombres } from './metricas';
import type { Origen, PedidoNormal } from './normalizar';

/**
 * Precio REAL de cada producto por sucursal (listas por sucursal de Costeo): lo que cobra el POS, no el precio de lista
 * del portal. El corte guarda por día, código y origen cuántas líneas se cobraron a cada precio base y a cada cargo de
 * «Large». La lista usa el precio que más se cobró el ÚLTIMO día con venta, para que un cambio de precio se vea al día
 * siguiente. Nunca estima: lo que no se vendió queda sin precio real.
 */

/** Centavos → líneas cobradas a ese precio. */
export type Histograma = Record<string, number>;
/** b: precio base de la línea; l: cargo de la opción «Large» (solo si hubo). */
export interface PreciosOrigen {
  b: Histograma;
  l?: Histograma;
}
/** Código POS → origen → histogramas del día. */
export type PreciosDia = Record<string, Partial<Record<Origen, PreciosOrigen>>>;

const sumar = (h: Histograma, cent: number) => {
  const k = String(cent);
  h[k] = (h[k] ?? 0) + 1;
};

/**
 * Histogramas de UN día de UNA sucursal. Fuera: pedidos cuya venta se ajustó (descuento de Rappi o saldo de la app:
 * sus líneas ya vienen prorrateadas), líneas con descuento, líneas sin código, el genérico y las de importe cero.
 */
export function preciosDelDia(pedidos: PedidoNormal[], catalogo?: CatalogoNombres): PreciosDia {
  const identidad = identificador(pedidos, catalogo);
  const out: PreciosDia = {};
  for (const p of pedidos) {
    if (p.brutoCent !== undefined && p.brutoCent !== p.ventaCent) continue;
    for (const l of p.lineas) {
      if (l.descuentoPct > 0 || l.importeCent <= 0) continue;
      const { codigo, sinCodigo } = identidad(l);
      if (sinCodigo || !codigo) continue;
      const o = ((out[codigo] ??= {})[p.origen] ??= { b: {} });
      sumar(o.b, l.importeCent);
      const vasos = l.customs.filter((c) => ES_TAMANO.test(c.nombre));
      if (vasos.length === 1 && vasos[0].nombre.startsWith('Large') && vasos[0].descuentoPct === 0)
        sumar((o.l ??= {}), vasos[0].importeCent);
    }
  }
  return out;
}

/** Precio que más se cobró (en empate, el más alto) y cuántas líneas lo respaldan, de cuántas. */
export function moda(
  h: Histograma | null | undefined,
): { cent: number; lineas: number; total: number } | null {
  if (!h) return null;
  let mejor: { cent: number; lineas: number } | null = null;
  let total = 0;
  for (const [k, n] of Object.entries(h)) {
    const cent = Number(k);
    if (!Number.isFinite(cent) || !(n > 0)) continue;
    total += n;
    if (!mejor || n > mejor.lineas || (n === mejor.lineas && cent > mejor.cent)) mejor = { cent, lineas: n };
  }
  return mejor ? { ...mejor, total } : null;
}

// ——— Lo que devuelve la RPC costeo_precios_reales (migración 114) ———

/** Último día con venta de un código en una sucursal, por origen y tipo (b = base, l = Large). */
export interface PrecioRealRpc {
  c: number;
  k: string;
  o: Origen;
  t: 'b' | 'l';
  f: string;
  h: Histograma;
}

export interface PrecioReal {
  cent: number;
  fecha: string;
  lineas: number;
  total: number;
}
/** company_id → código → canal de Costeo → { base, large }. */
export type PreciosReales = Map<
  number,
  Map<string, Partial<Record<CanalReal, { b?: PrecioReal; l?: PrecioReal }>>>
>;
export type CanalReal = 'pos' | 'rappi';

/**
 * Mostrador y App propia cobran la misma lista del POS: se toma el origen con el día más reciente (mostrador si
 * empatan). Rappi va aparte.
 */
export function armarPreciosReales(filas: PrecioRealRpc[]): PreciosReales {
  const out: PreciosReales = new Map();
  for (const f of filas) {
    const canal: CanalReal | null =
      f.o === 'rappi' ? 'rappi' : f.o === 'mostrador' || f.o === 'app' ? 'pos' : null;
    const m = moda(f.h);
    if (!canal || !m) continue;
    const suc = out.get(f.c) ?? new Map();
    out.set(f.c, suc);
    const cod = suc.get(f.k) ?? {};
    suc.set(f.k, cod);
    const x = (cod[canal] ??= {});
    const previo = x[f.t];
    const nuevo: PrecioReal = { cent: m.cent, fecha: f.f, lineas: m.lineas, total: m.total };
    if (!previo || f.f > previo.fecha || (f.f === previo.fecha && f.o === 'mostrador')) x[f.t] = nuevo;
  }
  return out;
}

/** Precio real de un tamaño de Costeo: Chica y Único = base; Grande = base + cargo de Large (los dos observados). */
export function precioRealTamano(
  x: { b?: PrecioReal; l?: PrecioReal } | undefined,
  tamano: string,
): { cent: number; fecha: string; lineas: number } | null {
  if (!x?.b) return null;
  if (tamano === 'Chica' || tamano === 'Único')
    return { cent: x.b.cent, fecha: x.b.fecha, lineas: x.b.lineas };
  if (tamano === 'Grande' && x.l)
    return {
      cent: x.b.cent + x.l.cent,
      fecha: x.b.fecha > x.l.fecha ? x.b.fecha : x.l.fecha,
      lineas: Math.min(x.b.lineas, x.l.lineas),
    };
  return null;
}
