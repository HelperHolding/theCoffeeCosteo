// supabase/functions/_shared/compras/reglas.ts
// Reglas puras de la sincronización de compras (spec compras §2). Sin Deno ni Zoho: el portal también las importa.
import { en } from "../reporte/config.ts";
import { dif, enRango, finSemana } from "../reporte/fechas.ts";

// deno-lint-ignore no-explicit-any
type J = any;
export type Categoria = "CAF" | "BEB" | "DES" | "DEL" | "BA" | "LIM" | "FOD" | "RTD" | "otros";
export const CATEGORIAS: Exclude<Categoria, "otros">[] = ["CAF", "BEB", "DES", "DEL", "BA", "LIM", "FOD", "RTD"];
export type PorCategoria = Partial<Record<Categoria, number>>;

export function categoriaSku(sku: string): Categoria {
  const s = String(sku ?? "").toUpperCase();
  if (s.startsWith("RTD-")) return "RTD";
  const m = s.match(/^INS-([A-Z]+)-/);
  return m && (CATEGORIAS as string[]).includes(m[1]) ? (m[1] as Categoria) : "otros";
}

const cent = (x: number) => Math.round(x * 100) / 100;
export function sumar(lineas: { sku: string; monto: number }[]): PorCategoria {
  const p: PorCategoria = {};
  for (const l of lineas) { const c = categoriaSku(l.sku); p[c] = (p[c] ?? 0) + l.monto; }
  for (const k of Object.keys(p) as Categoria[]) p[k] = cent(p[k]!);
  return p;
}
export const insumos = (p: PorCategoria) => cent(CATEGORIAS.reduce((a, c) => a + (p[c] ?? 0), 0));

const s = (x: unknown) => String(x ?? "").trim();
const n = (x: unknown) => Number(x) || 0;
const iva = (base: number, tasa: unknown) => base * (1 + n(tasa) / 100);

export type FilaOc = {
  zoho_po_id: string; folio: string; proveedor: string; vendor_id: string; comprador: string; emision: string;
  arribo: string | null; estado: string; received_status: string; moneda: string; total: number; monto_ins: number;
  por_categoria: PorCategoria; es_registro: boolean; factura_previa: string | null; zoho_modificado: string;
  /** Líneas por SKU (sumadas si se repite): para saber qué OC cubría un artículo aunque ya se haya recibido (Abasto vs Venta). */
  lineas: LineaOcSku[];
};
export type LineaOcSku = { sku: string; cantidad: number; recibida: number };
/** skus: lo recibido por SKU en esta recepción (sin detalle de recepciones, todo en la más reciente, igual que el monto). */
export type FilaRecepcion = { zoho_receive_id: string; zoho_po_id: string; folio_oc: string; fecha: string; monto: number; por_categoria: PorCategoria; skus: Record<string, number> };

function lineasPorSku(lineas: J[]): LineaOcSku[] {
  const m = new Map<string, LineaOcSku>();
  for (const l of lineas) {
    const sku = s(l.sku);
    if (!sku) continue;
    const a = m.get(sku) ?? { sku, cantidad: 0, recibida: 0 };
    a.cantidad += n(l.quantity);
    a.recibida += n(l.quantity_received);
    m.set(sku, a);
  }
  return [...m.values()];
}

/** `recepciones` null: Zoho no dio el detalle de cada recepción; lo recibido (quantity_received) va completo a la más reciente. */
export function ocDesdeDetalle(po: J, recepciones: Record<string, J> | null): { oc: FilaOc; recepciones: FilaRecepcion[] } {
  const mxn = s(po.currency_code || "MXN") === "MXN";
  const lineas: J[] = po.line_items ?? [];
  // Las líneas de una recepción traen item_id (no el id de la línea de la OC): se relacionan por item_id y, si falta, por SKU.
  const porItem = new Map<string, J>(lineas.filter((l) => s(l.item_id)).map((l) => [s(l.item_id), l]));
  const porSku = new Map<string, J>(lineas.map((l) => [s(l.sku), l]));
  const por_categoria = mxn ? sumar(lineas.map((l) => ({ sku: s(l.sku), monto: iva(n(l.rate) * n(l.quantity), l.tax_percentage) }))) : {};
  const emision = s(po.date);
  // El arribo esperado vive en el campo personalizado «Fecha de Arribo Esperada»; delivery_date casi siempre viene vacío.
  const cfArribo = s(po.cf_fecha_de_arribo_esperada) ||
    s((po.custom_fields ?? []).find((c: J) => c?.api_name === "cf_fecha_de_arribo_esperada")?.value);
  const arribo = cfArribo || s(po.delivery_date) || null;
  const facturas = (po.bills ?? []).map((b: J) => s(b.date)).filter(Boolean).sort();
  const factura_previa = facturas.find((f: string) => f < emision) ?? null;
  const es_registro = (arribo != null && dif(arribo, emision) > 7) || factura_previa != null;
  const oc: FilaOc = {
    zoho_po_id: s(po.purchaseorder_id), folio: s(po.purchaseorder_number), proveedor: s(po.vendor_name), vendor_id: s(po.vendor_id),
    comprador: s(po.created_by_name) || "Sin comprador", emision, arribo, estado: s(po.status), received_status: s(po.received_status),
    moneda: s(po.currency_code || "MXN"), total: n(po.total), monto_ins: insumos(por_categoria), por_categoria, es_registro, factura_previa,
    zoho_modificado: s(po.last_modified_time),
    lineas: lineasPorSku(lineas),
  };
  const prs: J[] = po.purchasereceives ?? [];
  const recibido = (ls: { sku: string; q: number; linea: J | undefined }[]): PorCategoria => (mxn
    ? sumar(ls.map((l) => ({ sku: l.sku, monto: l.linea ? iva(n(l.linea.rate) * l.q, l.linea.tax_percentage) : 0 })))
    : {});
  // Sin detalle: la recepción más reciente (la primera en empate) se queda con todo lo recibido.
  const ultima = prs.reduce((m: J, r: J) => (m == null || s(r.date) > s(m.date) ? r : m), null);
  const filas = prs.map((r) => {
    const ls = prs.length === 1 || recepciones == null
      ? (r === ultima ? lineas.map((l) => ({ sku: s(l.sku), q: n(l.quantity_received), linea: l })) : [])
      : (recepciones[s(r.receive_id)]?.line_items ?? []).map((l: J) => ({
        sku: s(l.sku), q: n(l.quantity), linea: porItem.get(s(l.item_id)) ?? porSku.get(s(l.sku)),
      }));
    const pc = recibido(ls);
    const monto = cent(Object.values(pc).reduce((a, x) => a + (x ?? 0), 0));
    const skus: Record<string, number> = {};
    for (const l of ls) if (l.sku && l.q) skus[l.sku] = (skus[l.sku] ?? 0) + l.q;
    return { zoho_receive_id: s(r.receive_id), zoho_po_id: oc.zoho_po_id, folio_oc: oc.folio, fecha: s(r.date), monto, por_categoria: pc, skus };
  });
  return { oc, recepciones: filas };
}

export type FilaFactura = { zoho_invoice_id: string; fecha: string; cliente: string; estado: string; total: number; por_categoria_ci: PorCategoria; zoho_modificado: string };
export const facturaDesdeDetalle = (inv: J): FilaFactura => ({
  zoho_invoice_id: s(inv.invoice_id), fecha: s(inv.date), cliente: s(inv.customer_name), estado: s(inv.status), total: n(inv.total),
  por_categoria_ci: sumar((inv.line_items ?? []).map((l: J) => ({ sku: s(l.sku), monto: iva(n(l.item_total), l.tax_percentage) }))),
  zoho_modificado: s(inv.last_modified_time),
});

/**
 * Zoho puede tardar en listar un documento recién modificado: cuando aparece, su last_modified_time ya quedó detrás de la marca
 * y la lectura incremental no lo vería nunca. Por eso cada corrida vuelve a listar desde un margen antes de la marca.
 */
export const MARGEN_MARCA_MS = 2 * 60 * 60_000;
export function marcaConMargen(m: { t: string | null; ids: string[] }): { t: string | null; ids: string[] } {
  return m.t ? { t: new Date(Date.parse(m.t) - MARGEN_MARCA_MS).toISOString(), ids: [] } : m;
}

/** De lo que lista Zoho, solo lo que no está guardado o cambió desde que se guardó; del más viejo al más nuevo (la marca avanza en orden). */
// deno-lint-ignore no-explicit-any
export function porLeer<T extends Record<string, any>>(lista: T[], guardadas: Map<string, string | null>, idKey = "invoice_id"): T[] {
  const t = (x: unknown) => Date.parse(String(x ?? "")) || 0;
  return lista
    .filter((x) => { const g = guardadas.get(String(x[idKey])); return g == null || t(g) !== t(x.last_modified_time); })
    .sort((a, b) => t(a.last_modified_time) - t(b.last_modified_time));
}

/** La marca no retrocede: lo releído por el margen o por la conciliación puede ser anterior a la marca guardada. */
export const marcaAvanza = (actual: string | null, nueva: string | null) => !!nueva && (!actual || Date.parse(nueva) >= Date.parse(actual));

/**
 * Facturas guardadas desde `desde` que ya no están en Zoho (borradas): la lectura incremental nunca las ve.
 * Por seguridad no borra nada si Zoho no regresó facturas o si faltaría más de la quinta parte de lo guardado.
 */
export const facturasBorradas = (guardadas: { zoho_invoice_id: string; fecha: string }[], enZoho: string[], desde: string) =>
  borradosEnZoho(guardadas, enZoho, (f) => f.zoho_invoice_id, (f) => f.fecha >= desde);
/** Lo mismo para las OCs guardadas. */
export const ocsBorradas = (guardadas: { zoho_po_id: string; emision: string }[], enZoho: string[], desde: string) =>
  borradosEnZoho(guardadas, enZoho, (o) => o.zoho_po_id, (o) => o.emision >= desde);

function borradosEnZoho<T>(guardadas: T[], enZoho: string[], id: (x: T) => string, enPeriodo: (x: T) => boolean): { borradas: T[]; sospechoso: boolean } {
  const periodo = guardadas.filter(enPeriodo);
  const ids = new Set(enZoho.map(String));
  const borradas = periodo.filter((x) => !ids.has(String(id(x))));
  if (borradas.length === 0) return { borradas, sospechoso: false };
  if (ids.size === 0 || borradas.length > periodo.length / 5) return { borradas: [], sospechoso: true };
  return { borradas, sospechoso: false };
}

/** Semanas guardadas (desde `desde`) calculadas antes del último cambio de la configuración: su exclusión de clientes puede ser vieja. */
export function semanasConConfigVieja(semanas: { semana: string; calculado_at: string }[], configCambio: string | null, desde: string): string[] {
  if (!configCambio) return [];
  const t = Date.parse(configCambio);
  return semanas.filter((s) => s.semana >= desde && Date.parse(s.calculado_at) < t).map((s) => s.semana).sort();
}

/**
 * La conciliación lista todas las OCs y las facturas del periodo en Zoho (unas 15 llamadas) y recalcula todas las semanas:
 * una vez al día (la corrida de las 3 a. m. CDMX) o al forzar la sincronización.
 */
export function tocaConciliar(ahora: Date, forzar: boolean): boolean {
  if (forzar) return true;
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: "America/Mexico_City", hour: "numeric", minute: "numeric", hourCycle: "h23" })
    .formatToParts(ahora).map((x) => [x.type, x.value]));
  return Number(p.hour) === 3 && Number(p.minute) < 15;
}

export type VentaSemana ={ semana: string; venta_total_ci: number; facturas: number; por_categoria_ci: PorCategoria };
export function ventaSemana(fs: FilaFactura[], lunes: string, excluir: string[]): VentaSemana {
  const fin = finSemana(lunes);
  const v = fs.filter((f) => f.estado !== "void" && f.estado !== "draft" && !en(excluir, f.cliente) && enRango(f.fecha, lunes, fin));
  const pc: PorCategoria = {};
  for (const f of v) for (const [k, x] of Object.entries(f.por_categoria_ci) as [Categoria, number][]) pc[k] = (pc[k] ?? 0) + x;
  for (const k of Object.keys(pc) as Categoria[]) pc[k] = cent(pc[k]!);
  return { semana: lunes, venta_total_ci: cent(v.reduce((a, f) => a + f.total, 0)), facturas: v.length, por_categoria_ci: pc };
}
