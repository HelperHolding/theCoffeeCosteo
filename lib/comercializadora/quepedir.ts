import { esInactivo, estatusVigente } from './estatus';
import { masDias } from './fechas';
import { numero } from './formato';
import type { ArticuloCatalogo, CompraProyectada, LineaOcZoho, MinMax, ResumenProyeccion } from './tipos';

const n = (x: unknown) => Number(x) || 0;

/** _comSaldoCedis: sin sync de Zoho, saldo de plataforma; con sync, físico de Zoho y si no, contable. */
export function saldoCedis(c: ArticuloCatalogo | undefined): number {
  if (!c) return 0;
  if (c.zoho_sync_at == null) return n(c.saldo_cedis);
  return c.zoho_stock_fisico != null ? Number(c.zoho_stock_fisico) : n(c.zoho_stock);
}

/** Inventario contable de Zoho (stock_on_hand: lo comprado menos lo facturado a venta). La base de cálculo es disponibleVenta. */
export function contable(c: ArticuloCatalogo | undefined): number {
  return n(c?.zoho_stock);
}

/**
 * Disponible para la venta de Zoho (available_for_sale): el contable menos lo comprometido en órdenes de venta. Es la base
 * de inventario de Inventario, Qué pedir y la OC automática (pedido del usuario 2026-12-08). Sin él, el contable.
 */
export function disponibleVenta(c: ArticuloCatalogo | undefined): number {
  return c?.zoho_disponible_venta != null ? Number(c.zoho_disponible_venta) : contable(c);
}

/** Físico de Zoho (actual_available_stock), solo informativo: no entra en ningún cálculo. null si Zoho no lo manda. */
export function fisicoZoho(c: ArticuloCatalogo | undefined): number | null {
  return c?.zoho_stock_fisico == null ? null : Number(c.zoho_stock_fisico);
}

/**
 * Estatus vigente: el de Zoho en el último sync y, si Zoho no lo manda, el del catálogo (el mismo helper que la simulación
 * de com-minmax). Pedido del usuario 2026-12-03: lo inactivo en Zoho no sale en Qué pedir.
 */
export { estatusVigente };

/** Horizonte con que abre Qué pedir y el que usa el correo diario (los dos dicen lo mismo, pedido del usuario 2026-12-28). */
export const DIAS_QUE_PEDIR = 7;

/**
 * Kits y grupos de productos: no se compran como tales, así que no salen en Qué pedir ni en el correo (pedido del usuario
 * 2026-12-28). Zoho no los marca en lo que se sincroniza; el usuario los reconoce por nombre: la palabra "kit" o productos
 * unidos con "+". Un "+" pegado al modelo ("Galaxy A9+ 128GB") no cuenta.
 */
export const esKit = (nombre: string | null | undefined): boolean =>
  /\bkits?\b|\s\+\s*\S|\p{L}\+\p{L}/iu.test(String(nombre ?? ''));

const CERRADAS = ['closed', 'cancelled', 'void'];
const cuenta = (l: LineaOcZoho) =>
  l.sku !== '(sin-sku)' && !CERRADAS.includes(String(l.status ?? '').toLowerCase());

/**
 * En camino de una línea de OC abierta de Zoho (borradores incluidos): cantidad − máx(recibido, facturado), regla del plan
 * de abasto de Victor (08-dic). Lo facturado sin recepción ya está en el contable. 0 si está cerrada o es el marcador.
 */
export function pendienteOc(l: LineaOcZoho): number {
  if (!cuenta(l)) return 0;
  const p = n(l.cantidad) - Math.max(n(l.cantidad_recibida), n(l.cantidad_facturada));
  return p > 0 ? p : 0;
}

/** Lo que Zoho todavía marca por recibir (cantidad − recibido), aunque ya esté facturado. */
function porRecibirOc(l: LineaOcZoho): number {
  if (!cuenta(l)) return 0;
  const p = n(l.cantidad) - n(l.cantidad_recibida);
  return p > 0 ? p : 0;
}

/**
 * Filtros de lo en camino:
 * - sinFacturadas: deja fuera las OCs "billed", cuyas piezas ya cuentan en el contable (como en la simulación);
 * - sinBorradores: solo OCs emitidas, parcialmente recibidas o facturadas (columna "En camino" de Inventario);
 * - soloBorradores: solo OCs en borrador (columna "En borrador"). Pedido del usuario 2026-11-26.
 */
export interface FiltroCamino {
  sinFacturadas?: boolean;
  sinBorradores?: boolean;
  soloBorradores?: boolean;
}
/** Lo en camino que usa Qué pedir: sin borradores (pedido del usuario 2026-11-26) y sin facturadas, que ya están en el contable. */
export const FILTRO_QUE_PEDIR: FiltroCamino = { sinFacturadas: true, sinBorradores: true };

function entra(l: LineaOcZoho, f: FiltroCamino): boolean {
  const s = String(l.status ?? '').toLowerCase();
  if (f.sinFacturadas && s === 'billed') return false;
  if (f.sinBorradores && s === 'draft') return false;
  if (f.soloBorradores && s !== 'draft') return false;
  return true;
}

/** Piezas en camino por SKU: lo pendiente de recibir de OCs de Zoho abiertas (renderComQuePedir). */
export function enCamino(lineas: LineaOcZoho[], filtro: FiltroCamino = {}): Record<string, number> {
  const r: Record<string, number> = {};
  for (const l of lineas) {
    if (!entra(l, filtro)) continue;
    const p = pendienteOc(l);
    if (p > 0) r[l.sku] = (r[l.sku] ?? 0) + p;
  }
  return r;
}

/** Folios de las OCs que aportan a lo en camino de cada SKU, sin repetir y en orden. */
export function ocsEnCamino(lineas: LineaOcZoho[], filtro: FiltroCamino = {}): Record<string, string[]> {
  const r: Record<string, Set<string>> = {};
  for (const l of lineas) {
    if (!entra(l, filtro) || !(pendienteOc(l) > 0) || !l.po_number) continue;
    (r[l.sku] ??= new Set()).add(l.po_number);
  }
  return Object.fromEntries(
    Object.entries(r).map(([sku, s]) => [sku, [...s].sort((a, b) => a.localeCompare(b, 'es'))]),
  );
}

/** OC facturada por completo en Zoho con recepción sin registrar: hay que cerrarla allá (pendiente real 0). */
export interface OcPorCerrar {
  po_number: string;
  sku: string;
  /** Lo que Zoho todavía marca por recibir (pedido − recibido); ya está en el contable. */
  pendiente: number;
  fecha_oc: string | null;
}

/**
 * Órdenes por cerrar en Zoho (pedido del usuario 2026-12-07): líneas de OCs "billed" (facturadas por completo) que
 * siguen con recepción pendiente. Su pendiente real (pedido − facturado) es 0 y sus piezas ya están en el contable, así
 * que no cuentan como en camino; solo ensucian Inventario y se avisan aparte. Más viejas primero.
 */
export function ocsPorCerrar(lineas: LineaOcZoho[]): OcPorCerrar[] {
  return lineas
    .filter((l) => String(l.status ?? '').toLowerCase() === 'billed' && porRecibirOc(l) > 0)
    .map((l) => ({
      po_number: String(l.po_number ?? l.zoho_po_id ?? ''),
      sku: l.sku,
      pendiente: porRecibirOc(l),
      fecha_oc: l.fecha_oc ? String(l.fecha_oc).slice(0, 10) : null,
    }))
    .sort(
      (a, b) =>
        String(a.fecha_oc ?? '').localeCompare(String(b.fecha_oc ?? '')) ||
        a.po_number.localeCompare(b.po_number, 'es') ||
        a.sku.localeCompare(b.sku, 'es'),
    );
}

export interface DatosQuePedir {
  catalogo: ArticuloCatalogo[];
  minmax: MinMax[];
  compras: CompraProyectada[];
  camino: Record<string, number>;
  /** OCs facturadas por completo que siguen abiertas en Zoho (ocsPorCerrar); opcional, solo para el aviso. */
  porCerrar?: OcPorCerrar[];
  /** Llegada más próxima de lo en camino por SKU (llegadaEnCamino); opcional. */
  llegadas?: Record<string, LlegadaCamino>;
  yulius: boolean;
  resumen: ResumenProyeccion;
}

/**
 * Estado de un artículo en Qué pedir (pedido del usuario 2026-12-07): "pedir" si la simulación proyecta compra en el
 * horizonte; "en-camino" si no hay que pedir porque ya viene una OC emitida o parcialmente recibida (lo en camino de
 * FILTRO_QUE_PEDIR: la simulación lo cuenta y no recompra); "ok" si no hay nada que pedir ni nada en camino. Las OCs
 * facturadas por completo no cuentan: su pendiente real es 0 aunque Zoho no registre la recepción (ocsPorCerrar). Lo en camino sigue a la vista con "Solo lo que hay que pedir".
 */
export type EstadoQuePedir = 'pedir' | 'en-camino' | 'ok';

export interface FilaQuePedir {
  sku: string;
  nombre: string;
  vendor: string;
  vendorNombre: string;
  /** Sin proveedor ligado en Zoho: la simulación no le propone compra (urgentesSinProveedor). */
  sinProveedor: boolean;
  /** Disponible para la venta de Zoho: contable menos comprometido en OV, negativo como 0 (más 3PL si está activado). */
  inventario: number;
  /** El disponible de Zoho cuando sale negativo (se tomó como 0 y hay que revisarlo); null si no. */
  negativo?: number | null;
  /** Físico de Zoho, solo informativo. */
  fisico: number | null;
  camino: number;
  llegada: LlegadaCamino | null;
  venta: number;
  dias: number | null;
  /** Lead time teórico del SKU en días (el del mín/máx); null si no se conoce. */
  leadTime: number | null;
  /** Piezas para kits de aperturas que ya trae el mínimo: explican pedidos con muchos "días" (que solo miran la venta). */
  kitsAperturas: number;
  costo: number | null;
  pedir: boolean;
  estado: EstadoQuePedir;
  cant: number;
  monto: number;
  veces: number;
  adelanto: boolean;
  tarde: boolean;
  adMin: boolean;
  bajo: boolean;
  nota: 'sin proveedor en Zoho' | 'sin costo' | null;
}

/** _qpFilas: una fila por SKU del mín/máx; las compras con fecha ≤ hoy + dias − 1 (las vencidas siguen pendientes). */
export function filasQuePedir(d: DatosQuePedir, dias: number, hoy: string): FilaQuePedir[] {
  const fin = masDias(hoy, dias - 1);
  const cat = new Map(d.catalogo.map((c) => [c.sku, c]));
  const compra = new Map<
    string,
    {
      cant: number;
      monto: number;
      veces: number;
      adelanto: boolean;
      tarde: boolean;
      adMin: boolean;
      bajo: boolean;
    }
  >();
  for (const r of d.compras) {
    const f = String(r.fecha_oc ?? '').slice(0, 10);
    if (!f || f > fin) continue;
    const a = compra.get(r.sku) ?? {
      cant: 0,
      monto: 0,
      veces: 0,
      adelanto: false,
      tarde: false,
      adMin: false,
      bajo: false,
    };
    a.cant += n(r.cantidad);
    a.monto += n(r.monto);
    a.veces++;
    if (r.adelanto_cierre) a.adelanto = true;
    if (r.cierre_tarde) a.tarde = true;
    if (r.adelanto_minimo) a.adMin = true;
    if (r.bajo_minimo) a.bajo = true;
    compra.set(r.sku, a);
  }
  const sinCosto = new Set(Array.isArray(d.resumen.sinCosto) ? d.resumen.sinCosto : []);
  const sinProv = new Set(Array.isArray(d.resumen.sinProveedor) ? d.resumen.sinProveedor : []);
  // Lo inactivo en Zoho queda fuera aunque siga en el mín/máx de la última corrida (se ve sin esperar a la de mañana). Los kits, también.
  return d.minmax
    .filter((m) => !esInactivo(cat.get(m.sku)) && !esKit(cat.get(m.sku)?.nombre))
    .map((m) => {
      const c = cat.get(m.sku);
      // Un disponible negativo cuenta como 0 (plan de abasto de Victor, 08-dic) y se marca para revisar en Zoho.
      const zoho = disponibleVenta(c);
      const inventario = Math.max(0, zoho) + (d.yulius ? n(c?.saldo_yulius) : 0);
      const v = n(m.venta_diaria);
      const a = compra.get(m.sku);
      const costo = n(c?.costo_unitario) > 0 ? Number(c!.costo_unitario) : null;
      const camino = n(d.camino[m.sku]);
      return {
        sku: m.sku,
        nombre: c?.nombre ?? '',
        vendor: String(c?.zoho_vendor_id || c?.zoho_vendor_name || '(sin proveedor)'),
        vendorNombre: c?.zoho_vendor_name || '(sin proveedor)',
        sinProveedor: !c?.zoho_vendor_id,
        inventario,
        negativo: zoho < 0 ? zoho : null,
        fisico: fisicoZoho(c),
        camino,
        llegada: d.llegadas?.[m.sku] ?? null,
        venta: v,
        dias: v > 0 ? inventario / v : null,
        leadTime: n(m.lead_time) > 0 ? Number(m.lead_time) : null,
        kitsAperturas: Math.max(0, n(m.kits_min)),
        costo,
        pedir: !!a,
        estado: a ? 'pedir' : camino > 0 ? 'en-camino' : 'ok',
        cant: a?.cant ?? 0,
        monto: a?.monto ?? 0,
        veces: a?.veces ?? 0,
        adelanto: !!a?.adelanto,
        tarde: !!a?.tarde,
        adMin: !!a?.adMin,
        bajo: !!a?.bajo,
        nota: sinProv.has(m.sku) ? 'sin proveedor en Zoho' : sinCosto.has(m.sku) ? 'sin costo' : null,
      };
    });
}

export interface ProveedorQuePedir {
  vendor: string;
  nombre: string;
  skus: FilaQuePedir[];
  valor: number;
  ventaValor: number;
  caminoValor: number;
  aPedir: number;
  /** Artículos sin nada que pedir porque ya vienen en camino. */
  enCamino: number;
  piezas: number;
  monto: number;
  bajo: boolean;
  dias: number | null;
  diasMin: number | null;
  /** Lead time más corto y más largo de los artículos del proveedor (iguales si todos tienen el mismo). */
  ltMin: number | null;
  ltMax: number | null;
  pedir: boolean;
  estado: EstadoQuePedir;
}

/** _qpProveedores: disponible y días en pesos (inventario × costo, venta × costo), solo artículos con costo. */
export function proveedoresQuePedir(filas: FilaQuePedir[]): ProveedorQuePedir[] {
  const g = new Map<string, ProveedorQuePedir>();
  for (const f of filas) {
    const p = g.get(f.vendor) ?? {
      vendor: f.vendor,
      nombre: f.vendorNombre,
      skus: [],
      valor: 0,
      ventaValor: 0,
      caminoValor: 0,
      aPedir: 0,
      enCamino: 0,
      piezas: 0,
      monto: 0,
      bajo: false,
      dias: null,
      diasMin: null,
      ltMin: null,
      ltMax: null,
      pedir: false,
      estado: 'ok',
    };
    p.skus.push(f);
    if (f.estado === 'en-camino') p.enCamino++;
    if (f.leadTime != null) {
      if (p.ltMin == null || f.leadTime < p.ltMin) p.ltMin = f.leadTime;
      if (p.ltMax == null || f.leadTime > p.ltMax) p.ltMax = f.leadTime;
    }
    if (f.costo != null) {
      p.valor += Math.max(0, f.inventario) * f.costo;
      p.ventaValor += f.venta * f.costo;
      p.caminoValor += f.camino * f.costo;
    }
    if (f.pedir) {
      p.aPedir++;
      p.piezas += f.cant;
      p.monto += f.monto;
      if (f.bajo) p.bajo = true;
    }
    g.set(f.vendor, p);
  }
  return [...g.values()].map((p) => ({
    ...p,
    dias: p.ventaValor > 0 ? p.valor / p.ventaValor : null,
    pedir: p.aPedir > 0,
    estado: p.aPedir > 0 ? 'pedir' : p.enCamino > 0 ? 'en-camino' : 'ok',
    diasMin: p.skus.reduce<number | null>(
      (m, f) => (f.dias != null && (m == null || f.dias < m) ? f.dias : m),
      null,
    ),
  }));
}

/** "Solo lo que hay que pedir": lo que hay que pedir y lo que no se pide porque ya viene en camino. */
export const aLaVista = (x: { estado: EstadoQuePedir }) => x.estado !== 'ok';

type Ordenable = {
  pedir: boolean;
  estado?: EstadoQuePedir;
  dias: number | null;
  sku?: string;
  nombre?: string;
};
const rango = (x: Ordenable) => (x.pedir ? 0 : x.estado === 'en-camino' ? 1 : 2);

/**
 * _qpOrden: lo que hay que pedir primero, luego lo que ya viene en camino; luego menos días (sin venta = infinito);
 * luego por SKU o nombre.
 */
export function ordenQuePedir(a: Ordenable, b: Ordenable): number {
  if (rango(a) !== rango(b)) return rango(a) - rango(b);
  const da = a.dias ?? Infinity;
  const db = b.dias ?? Infinity;
  return da - db || String(a.sku ?? a.nombre).localeCompare(String(b.sku ?? b.nombre), 'es');
}

/**
 * Aviso de Qué pedir y del correo (pedido del usuario 2026-12-28): artículos con venta, con menos de `dias` días de
 * inventario y sin proveedor en Zoho. La simulación no les propone compra, así que sin el aviso no saldrían en ningún
 * lado. Lo que ya viene en camino no entra: ese sí tiene renglón. Menos días primero.
 */
export const urgentesSinProveedor = (filas: FilaQuePedir[], dias: number): FilaQuePedir[] =>
  filas
    .filter((f) => f.sinProveedor && f.estado === 'ok' && f.dias != null && f.dias < dias)
    .sort(ordenQuePedir);

/** Los textos del aviso, los mismos en la pantalla y en el correo. */
export const textoSinProveedor = (cuantos: number, dias: number) => ({
  titulo: `${cuantos} ${cuantos === 1 ? 'artículo urgente' : 'artículos urgentes'} sin proveedor en Zoho`,
  detalle: `: menos de ${dias} días de inventario y sin compra calculada. Asígnales proveedor en Zoho para que entren en la siguiente simulación.`,
});
export const renglonSinProveedor = (f: FilaQuePedir) =>
  `${f.nombre || f.sku} (${f.sku}): ${numero(f.inventario)} disponibles, ${numero(f.dias)} días de inventario`;

export function kpisQuePedir(filas: FilaQuePedir[], diasAlerta: number) {
  const pedir = filas.filter((f) => f.pedir);
  return {
    articulos: pedir.length,
    monto: pedir.reduce((s, f) => s + f.monto, 0),
    proveedores: new Set(pedir.map((f) => f.vendor)).size,
    cortos: filas.filter((f) => f.dias != null && f.dias < diasAlerta).length,
  };
}

/** Lead time de un SKU: el de Zoho (`zoho_lead_time`), si no el de `com_lead_times`, si no el de Configuración. */
export function leadTimePorSku(
  catalogo: { sku: string; zoho_lead_time?: number | null }[],
  leadTimes: { sku: string; dias: number | null }[],
  ltDefault: number,
): (sku: string) => number {
  const zoho = new Map(catalogo.map((c) => [c.sku, n(c.zoho_lead_time)]));
  const tabla = new Map(leadTimes.map((l) => [l.sku, n(l.dias)]));
  return (sku) =>
    n(zoho.get(sku)) > 0 ? n(zoho.get(sku)) : n(tabla.get(sku)) > 0 ? n(tabla.get(sku)) : ltDefault;
}

export interface LlegadaCamino {
  /** Llegada más próxima de lo en camino ('YYYY-MM-DD'). */
  fecha: string;
  /** true si salió de fecha de OC + lead time (la OC no trae fecha de entrega en Zoho). */
  estimada: boolean;
  /** La fecha ya pasó y sigue pendiente de recibir. */
  atrasada: boolean;
  /** Cuántas OCs más traen ese SKU, además de la más próxima. */
  mas: number;
}

/**
 * Llegada de lo en camino por SKU (pedido del usuario 2026-11-25): por cada OC con pendiente, la fecha de entrega de
 * Zoho o, si no tiene, fecha de la OC + lead time del SKU; se muestra la más próxima. Las OCs sin ninguna fecha no
 * cuentan. sinFacturadas: igual que enCamino (Qué pedir deja fuera las "billed").
 */
export function llegadaEnCamino(
  lineas: LineaOcZoho[],
  leadTime: (sku: string) => number,
  hoy: string,
  filtro: FiltroCamino = {},
): Record<string, LlegadaCamino> {
  const porSku = new Map<string, Map<string, { fecha: string; estimada: boolean }>>();
  for (const l of lineas) {
    if (!entra(l, filtro)) continue;
    if (!(pendienteOc(l) > 0)) continue;
    const fecha =
      l.fecha_entrega || (l.fecha_oc ? masDias(String(l.fecha_oc).slice(0, 10), leadTime(l.sku)) : null);
    if (!fecha) continue;
    const oc = String(l.zoho_po_id ?? l.po_number ?? `${l.sku}:${fecha}`);
    const ocs = porSku.get(l.sku) ?? new Map();
    const previa = ocs.get(oc);
    if (!previa || fecha < previa.fecha)
      ocs.set(oc, { fecha: String(fecha).slice(0, 10), estimada: !l.fecha_entrega });
    porSku.set(l.sku, ocs);
  }
  const r: Record<string, LlegadaCamino> = {};
  for (const [sku, ocs] of porSku) {
    const [primera] = [...ocs.values()].sort((a, b) => a.fecha.localeCompare(b.fecha));
    r[sku] = { ...primera, atrasada: primera.fecha < hoy, mas: ocs.size - 1 };
  }
  return r;
}
