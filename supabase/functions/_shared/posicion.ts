import { leerCatalogoConZoho, type SupabaseClient, todo } from "./db.ts";
import { type ConEstatus, esInactivo } from "./estatus.ts";
import { ocAbierta, SKU_MARCADOR } from "../zoho-sync/sync.ts";

export type Fila = {
  sku: string; nombre: string; zoho_item_id: string | null; zoho_vendor_id: string | null; zoho_vendor_name: string | null;
  costo: number | null; inventario: number; saldo_yulius: number; enCamino: number; enOcAbierta: boolean;
  minimo: number; maximo: number; venta_diaria: number; kits_max: number; multiplo: number | null; minimoPzas: number | null; lead_time: number;
  /** Mínimo / máximo capturados a mano (minimo_manual / maximo_manual): no traen kits, la proyección no los recorre. */
  minimoManual?: boolean; maximoManual?: boolean;
};

// desdeSync: inicio del último zoho-sync exitoso. Las OCs reales creadas después todavía no están en
// com_zoho_oc_lineas, así que se toman de com_oc_auto para no volver a pedir lo mismo.
export async function cargarFilas(db: SupabaseClient, desdeSync: string): Promise<Fila[]> {
  const [mm, cat, oc, recientes] = await Promise.all([
    todo<{ sku: string; minimo: number; maximo: number; venta_diaria: number; kits_max: number; lead_time: number | null; minimo_manual: number | null; maximo_manual: number | null }>((a, b) =>
      db.from("com_minmax").select("sku,minimo,maximo,venta_diaria,kits_max,lead_time,minimo_manual,maximo_manual").order("sku").range(a, b)),
    leerCatalogoConZoho<Record<string, unknown> & { sku: string }>(db,
      "sku,nombre,estatus,zoho_item_id,zoho_vendor_id,zoho_vendor_name,costo_unitario,zoho_stock,zoho_disponible_venta,saldo_yulius,multiplo_compra,minimo_compra_pzas"),
    todo<{ sku: string; status: string; cantidad: number; cantidad_recibida: number; cantidad_facturada: number | null }>((a, b) =>
      db.from("com_zoho_oc_lineas").select("sku,status,cantidad,cantidad_recibida,cantidad_facturada").order("zoho_po_id").order("sku").range(a, b)),
    todo<{ lineas: unknown }>((a, b) =>
      db.from("com_oc_auto").select("lineas").eq("modo", "real").eq("estado", "creada").gt("creada_at", desdeSync).order("id").range(a, b)),
  ]);
  const catPor = new Map(cat.map((c) => [c.sku, c]));
  const camino = new Map<string, number>();
  const abierta = new Set<string>();
  const sumar = (sku: string, pendiente: number) => {
    if (!sku || !(pendiente > 0)) return;
    abierta.add(sku);
    camino.set(sku, (camino.get(sku) ?? 0) + pendiente);
  };
  // Solo bloquea la línea que aún tiene unidades por recibir; lo facturado ya está en el contable (Zoho lo sube con la
  // factura del proveedor), así que en camino solo va cantidad − máx(recibido, facturado) (plan de Victor, 08-dic).
  for (const l of oc) {
    if (!ocAbierta(l.status) || !l.sku || !(porRecibir(l) > 0)) continue;
    abierta.add(l.sku);
    const real = facturadaOc(l.status) ? 0 : pendienteReal(l);
    if (real > 0) camino.set(l.sku, (camino.get(l.sku) ?? 0) + real);
  }
  for (const r of recientes) {
    for (const l of (Array.isArray(r.lineas) ? r.lineas : []) as { sku?: string; cantidad?: unknown }[]) sumar(String(l.sku ?? ""), Number(l.cantidad));
  }
  // escribir() conserva las filas con mín/máx manual de artículos que salieron del cálculo: las de inactivos no se compran.
  return mm.filter((m) => !esInactivo(catPor.get(m.sku) as ConEstatus | undefined)).map((m) => {
    const c = catPor.get(m.sku) ?? {} as Record<string, unknown>;
    const num = (x: unknown) => (x == null || x === "" ? null : Number(x));
    return {
      sku: m.sku, nombre: String(c.nombre ?? ""), zoho_item_id: (c.zoho_item_id as string) ?? null,
      zoho_vendor_id: (c.zoho_vendor_id as string) ?? null, zoho_vendor_name: (c.zoho_vendor_name as string) ?? null,
      costo: num(c.costo_unitario),
      // Disponible para la venta de Zoho (contable menos lo comprometido en OV; pedido del usuario 2026-12-08). Sin él aún
      // (antes del primer sync con la columna), el contable. El mismo de la pantalla Inventario. Un negativo cuenta como 0
      // (plan de abasto de Victor, 08-dic): es un dato por revisar en Zoho, no piezas que reponer.
      inventario: Math.max(0, Number(c.zoho_disponible_venta ?? c.zoho_stock ?? 0) || 0),
      saldo_yulius: Number(c.saldo_yulius ?? 0),
      enCamino: camino.get(m.sku) ?? 0, enOcAbierta: abierta.has(m.sku),
      minimo: Number(m.minimo), maximo: Number(m.maximo), venta_diaria: Number(m.venta_diaria), kits_max: Number(m.kits_max),
      multiplo: num(c.multiplo_compra), minimoPzas: num(c.minimo_compra_pzas), lead_time: Number(m.lead_time ?? 0),
      minimoManual: m.minimo_manual != null, maximoManual: m.maximo_manual != null,
    };
  });
}

/** OC "billed": la factura del proveedor ya está en Zoho, así que sus unidades ya cuentan en el contable. */
export const facturadaOc = (status: string) => String(status ?? "").toLowerCase() === "billed";

type CantidadesOc = { cantidad?: unknown; cantidad_recibida?: unknown; cantidad_facturada?: unknown };
const num0 = (x: unknown) => Number(x) || 0;
/** Lo que Zoho todavía marca por recibir en la línea (cantidad − recibido). */
export const porRecibir = (l: CantidadesOc) => num0(l.cantidad) - num0(l.cantidad_recibida);
/**
 * Pendiente real de la línea (plan de abasto de Victor, 08-dic): cantidad − máx(recibido, facturado). Lo facturado sin
 * recepción ya está en el contable. Sin cantidad_facturada (antes del sync con la columna), cantidad − recibido. Nunca negativo.
 */
export const pendienteReal = (l: CantidadesOc) =>
  Math.max(0, num0(l.cantidad) - Math.max(num0(l.cantidad_recibida), num0(l.cantidad_facturada)));

export type LineaAbierta = {
  zoho_po_id: string; sku: string; vendor_id: string | null; vendor_name: string | null; pendiente: number;
  precio: number | null; fecha_oc: string | null; fecha_entrega: string | null;
  // OC "billed": su factura ya está en Zoho y el pago va por cuentas por pagar. Bloquea recompras, pero no es comprometido.
  facturada: boolean;
};

/** Líneas de OC abiertas con unidades por recibir (sin marcadores). */
export async function cargarAbiertas(db: SupabaseClient): Promise<LineaAbierta[]> {
  const filas = await todo<Record<string, unknown>>((a, b) =>
    db.from("com_zoho_oc_lineas")
      .select("zoho_po_id,sku,status,vendor_id,vendor_name,cantidad,cantidad_recibida,cantidad_facturada,precio,fecha_oc,fecha_entrega")
      .order("zoho_po_id").order("sku").range(a, b));
  const out: LineaAbierta[] = [];
  for (const l of filas) {
    const sku = String(l.sku ?? "");
    if (!ocAbierta(String(l.status ?? "")) || sku === SKU_MARCADOR) continue;
    // Entra si Zoho aún espera recepción (bloquea recompras); su pendiente es el real: lo facturado ya va en cuentas por pagar.
    if (!(porRecibir(l) > 0)) continue;
    const pendiente = pendienteReal(l);
    out.push({
      zoho_po_id: String(l.zoho_po_id), sku, vendor_id: (l.vendor_id as string) ?? null, vendor_name: (l.vendor_name as string) ?? null,
      pendiente, precio: l.precio == null ? null : Number(l.precio), fecha_oc: (l.fecha_oc as string) ?? null,
      fecha_entrega: (l.fecha_entrega as string) ?? null, facturada: facturadaOc(String(l.status ?? "")),
    });
  }
  return out;
}

export type OcProveedor = {
  zoho_po_id: string; po_number: string; status: string; vendor_id: string; vendor_name: string | null;
  sku: string; item_id: string | null; cantidad: number; pendiente: number; precio: number | null; fecha_oc: string | null;
};

export const esBorrador = (status: string) => String(status ?? "").toLowerCase() === "draft";

/** Líneas de OCs abiertas con proveedor, para consolidar borradores y alertar emitidas. Incluye marcadores (ENV…). */
export async function cargarOcsProveedor(db: SupabaseClient): Promise<OcProveedor[]> {
  const filas = await todo<Record<string, unknown>>((a, b) =>
    db.from("com_zoho_oc_lineas")
      .select("zoho_po_id,po_number,status,vendor_id,vendor_name,sku,cantidad,cantidad_recibida,precio,fecha_oc")
      .order("zoho_po_id").order("sku").range(a, b));
  const out: OcProveedor[] = [];
  for (const l of filas) {
    const status = String(l.status ?? "");
    if (!ocAbierta(status) || !l.vendor_id) continue;
    const cantidad = Number(l.cantidad);
    out.push({
      zoho_po_id: String(l.zoho_po_id), po_number: String(l.po_number ?? ""), status, vendor_id: String(l.vendor_id),
      vendor_name: (l.vendor_name as string) ?? null, sku: String(l.sku ?? ""), item_id: null, cantidad,
      pendiente: cantidad - Number(l.cantidad_recibida ?? 0), precio: l.precio == null ? null : Number(l.precio),
      fecha_oc: (l.fecha_oc as string) ?? null,
    });
  }
  return out;
}

/** Posición como si los borradores `quitar` no existieran (solo para SKUs de ese mismo proveedor). No muta. */
export function sinBorradores(filas: Fila[], quitar: OcProveedor[]): Fila[] {
  const menos = new Map<string, number>();
  const porSku = new Map(filas.map((f) => [f.sku, f]));
  for (const l of quitar) {
    const f = porSku.get(l.sku);
    if (!f || f.zoho_vendor_id !== l.vendor_id || !(l.pendiente > 0)) continue;
    menos.set(l.sku, (menos.get(l.sku) ?? 0) + l.pendiente);
  }
  return filas.map((f) => {
    const m = menos.get(f.sku);
    if (!m) return f;
    const enCamino = Math.max(0, f.enCamino - m);
    return { ...f, enCamino, enOcAbierta: enCamino > 0 };
  });
}
