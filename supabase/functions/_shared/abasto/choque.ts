// supabase/functions/_shared/abasto/choque.ts
// Abasto vs Venta: qué OC cubría cada artículo que faltó y por qué faltó (spec 2026-12-21-abasto-vs-venta-design.md §3).
// Función pura, sin Deno ni Supabase: la importa la página (y en fases siguientes el correo).
import type { LineaOcSku } from "../compras/reglas.ts";
import type { DatosCompras, LeadTimeSku, OcT } from "../compras/tablero.ts";
import { sumar } from "../reporte/fechas.ts";
import type { FaltanteOv } from "../reporte/tipos.ts";

export type Causa = "atrasado" | "tarde" | "fuera" | "no_pedido";
export const ORDEN_CAUSA: Causa[] = ["atrasado", "tarde", "fuera", "no_pedido"];
export const ETIQUETA_CAUSA: Record<Causa, string> = {
  atrasado: "Proveedor atrasado", tarde: "Se pidió tarde", fuera: "Fuera del plan", no_pedido: "No se pidió",
};
export type OcCubre = { folio: string; proveedor: string; emision: string; arribo: string | null; atraso: number };
export type OvChoque = { ov: string; sucursal: string; cliente: string; fecha: string; pedido: number; enviado: number; monto: number; oc: OcCubre | null; causa: Causa };
export type FilaChoque = {
  sku: string; nombre: string; ovs: OvChoque[]; sucursales: number; pedido: number; enviado: number; monto: number;
  oc: OcCubre | null; leadTime: LeadTimeSku | null; causa: Causa;
};
export type Choque = { filas: FilaChoque[]; conteo: { causa: Causa; ovs: number; monto: number }[]; sinDetalle: FaltanteOv[] };
/**
 * Historial de OCs (com_compras_oc.lineas y com_compras_recepcion.skus): todas las OCs, también las ya recibidas, que
 * com_zoho_oc_lineas borra. Una OC sin entrada en `lineas` (aún no releída) usa la línea abierta como antes.
 */
export type HistorialOc = { lineas: Record<string, LineaOcSku[]>; recibido: { zoho_po_id: string; fecha: string; skus: Record<string, number> }[] };
export type ComprasChoque = Pick<DatosCompras, "ocs" | "recepciones" | "lineas" | "leadTimes"> & { historial?: HistorialOc };

const RECURRENTE = "Compra Recurrente";
const dias = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 864e5);
const valida = (o: OcT) => o.estado !== "draft" && o.estado !== "cancelled" && !o.es_registro;

function primeras(c: ComprasChoque): Map<string, string> {
  const m = new Map<string, string>();
  for (const r of c.recepciones) { const ya = m.get(r.zoho_po_id); if (!ya || r.fecha < ya) m.set(r.zoho_po_id, r.fecha); }
  return m;
}

/**
 * OC que cubría el SKU el día del surtido: válida, emitida ese día o antes y todavía pendiente ese día. Con historial:
 * lo pedido de ese SKU menos lo recibido hasta ese día (cerrada a mano, solo si recibió después). Sin historial (OC aún no
 * releída): la línea abierta sigue pendiente y la OC no se cerró, o su primera recepción fue después.
 * Si hay varias, la de arribo más próximo (sin arribo: emisión + lead time; sin ninguno, al final).
 */
export function ocQueCubria(sku: string, fecha: string, c: ComprasChoque, lt: LeadTimeSku | null, prim = primeras(c)): OcCubre | null {
  const ocs = new Map(c.ocs.filter(valida).map((o) => [o.zoho_po_id, o]));
  const hl = c.historial?.lineas ?? {};
  // Con historial: pedido menos lo recibido de ese SKU hasta el día del surtido; cerrada a mano solo si recibió después.
  const conHistorial = (o: OcT): boolean => {
    const pedido = (hl[o.zoho_po_id] ?? []).filter((l) => l.sku === sku).reduce((a, l) => a + l.cantidad, 0);
    if (pedido <= 0) return false;
    let hasta = 0, despues = false;
    for (const r of c.historial?.recibido ?? []) {
      if (r.zoho_po_id !== o.zoho_po_id) continue;
      if (r.fecha <= fecha) hasta += r.skus?.[sku] ?? 0;
      else if ((r.skus?.[sku] ?? 0) > 0) despues = true;
    }
    return pedido - hasta > 0 && (o.estado !== "closed" || despues);
  };
  const candidatas: OcT[] = [];
  for (const o of ocs.values()) if (o.zoho_po_id in hl && conHistorial(o)) candidatas.push(o);
  for (const l of c.lineas) {
    if (l.sku !== sku) continue;
    const o = ocs.get(l.zoho_po_id);
    if (!o || o.zoho_po_id in hl) continue;
    const pr = prim.get(o.zoho_po_id);
    if ((l.pendiente > 0 && o.estado !== "closed") || (pr !== undefined && pr > fecha)) candidatas.push(o);
  }
  let mejor: OcCubre | null = null;
  for (const o of candidatas) {
    if (!o.emision || o.emision > fecha) continue;
    const arribo = o.arribo || (lt ? sumar(o.emision, lt.dias) : null);
    const cand: OcCubre = { folio: o.folio, proveedor: o.proveedor, emision: o.emision, arribo, atraso: arribo ? Math.max(0, dias(arribo, fecha)) : 0 };
    if (!mejor || (arribo && (!mejor.arribo || arribo < mejor.arribo))) mejor = cand;
  }
  return mejor;
}

function causaDe(oc: OcCubre | null, fecha: string, estatus: string | null | undefined): Causa {
  if (oc) return oc.arribo && oc.arribo < fecha ? "atrasado" : "tarde";
  return estatus === RECURRENTE ? "no_pedido" : "fuera";
}

export function armarChoque(faltantes: FaltanteOv[], c: ComprasChoque, estatus: Record<string, string | null>): Choque {
  const prim = primeras(c);
  const lts = c.leadTimes ?? {};
  const porSku = new Map<string, { nombre: string; ovs: OvChoque[] }>();
  for (const f of faltantes) {
    for (const l of f.lineas) {
      const lt = lts[l.sku] ?? null;
      const oc = ocQueCubria(l.sku, f.fecha, c, lt, prim);
      const fila: OvChoque = {
        ov: f.ov, sucursal: f.sucursal, cliente: f.cliente, fecha: f.fecha, pedido: l.pedido, enviado: l.enviado,
        monto: (l.pedido - l.enviado) * l.precio, oc, causa: causaDe(oc, f.fecha, estatus[l.sku]),
      };
      const g = porSku.get(l.sku) ?? { nombre: l.nombre || l.sku, ovs: [] };
      g.ovs.push(fila);
      porSku.set(l.sku, g);
    }
  }
  const filas: FilaChoque[] = [...porSku].map(([sku, g]) => {
    const ovs = [...g.ovs].sort((a, b) => b.monto - a.monto || a.ov.localeCompare(b.ov));
    const porCausa = new Map<Causa, number>();
    for (const o of ovs) porCausa.set(o.causa, (porCausa.get(o.causa) ?? 0) + o.monto);
    const causa = ORDEN_CAUSA.filter((x) => porCausa.has(x)).reduce((a, x) => (porCausa.get(x)! > porCausa.get(a)! ? x : a));
    const principal = ovs.find((o) => o.causa === causa)!;
    return {
      sku, nombre: g.nombre, ovs, sucursales: new Set(ovs.map((o) => o.sucursal)).size,
      pedido: ovs.reduce((a, o) => a + o.pedido, 0), enviado: ovs.reduce((a, o) => a + o.enviado, 0), monto: ovs.reduce((a, o) => a + o.monto, 0),
      oc: principal.oc, leadTime: lts[sku] ?? null, causa,
    };
  }).sort((a, b) => b.monto - a.monto || a.sku.localeCompare(b.sku));
  const conteo = ORDEN_CAUSA.map((causa) => {
    const os = filas.flatMap((f) => f.ovs).filter((o) => o.causa === causa);
    return { causa, ovs: new Set(os.map((o) => o.ov)).size, monto: os.reduce((a, o) => a + o.monto, 0) };
  }).filter((x) => x.ovs > 0);
  return { filas, conteo, sinDetalle: faltantes.filter((f) => f.lineas.length === 0) };
}
