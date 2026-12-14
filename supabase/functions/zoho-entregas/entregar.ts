// supabase/functions/zoho-entregas/entregar.ts
// Recepción en el portal → Zoho (spec 2026-12-11-recepcion-actualiza-zoho-design.md). Por cada recepción de la cola:
// busca la OV por su referencia (CMS####), y deja empacado lo que falte, enviado lo empacado y entregado lo enviado.
// Nunca duplica: cada corrida vuelve a leer la OV y solo hace lo que todavía falta.

// deno-lint-ignore no-explicit-any
type J = any;

/** Lo que este módulo usa del cliente de Zoho (ZohoClient lo cumple). */
export interface ZohoEntregas {
  get<T>(path: string, params?: Record<string, string>): Promise<T>;
  post<T>(path: string, body: unknown, params?: Record<string, string>): Promise<T>;
}

export interface FilaEntrega {
  id: number;
  folio: string | null;
  fecha: string;
  completo: boolean;
  diferencias: { sku?: string | null; nombre?: string; pedido?: number; recibido?: number }[];
  intentos: number;
}

export type Accion =
  | { tipo: "crear_paquete"; lineas: { so_line_item_id: string; quantity: number }[]; package_id?: string; package_number?: string }
  | { tipo: "crear_envio"; paquetes: string[]; shipment_id?: string; shipment_number?: string }
  | { tipo: "marcar_entregado"; shipment_id: string; shipment_number?: string };

export type Resultado =
  | { estado: "hecho" | "sin_cambios"; salesorder_id: string; salesorder_number: string; acciones: Accion[] }
  | { estado: "omitido"; motivo: string; avisar: boolean; salesorder_id?: string; salesorder_number?: string }
  | { estado: "simulado"; salesorder_id: string; salesorder_number: string; acciones: Accion[] };

/** Falla que vale la pena reintentar (Zoho no respondió, la OV aún no aparece…). Lleva lo que alcanzó a hacer. */
export class FallaEntrega extends Error {
  constructor(message: string, public acciones: Accion[] = [], public salesorder?: { id: string; numero: string }) {
    super(message);
  }
}

export const MAX_INTENTOS = 6;
/** Una recepción más vieja que esto ya no se lleva a Zoho (se omite y se avisa). */
export const DIAS_VIGENCIA = 30;
export const METODO_ENVIO = "PICK UP";
const PREFIJO_CLIENTE = "SUCURSALES THE COFFEE";

/** "#CMS3395" → "CMS3395". Los pedidos sin número de Shopify (PED-…) no tienen OV que buscar. */
export function referenciaDe(folio: string | null): string | null {
  const m = /^#?\s*(CMS\d+)$/i.exec((folio ?? "").trim());
  return m ? m[1].toUpperCase() : null;
}

const s = (x: unknown) => String(x ?? "").trim();
const n = (x: unknown) => Number(x) || 0;

/** Reintento: 15 min, 30, 1 h, 2 h, 4 h… (tope 12 h). */
export function siguienteIntento(intentos: number, ahora: Date): Date {
  const min = Math.min(15 * 2 ** Math.max(0, intentos - 1), 12 * 60);
  return new Date(ahora.getTime() + min * 60_000);
}

/** Qué falta en la OV para que quede entregada. Puro: recibe el detalle de GET /salesorders/{id}. */
export function planear(so: J): { omitir?: string; acciones: Accion[] } {
  const estado = s(so.status).toLowerCase();
  if (estado === "void" || s(so.order_status).toLowerCase() === "void") return { omitir: "La OV está anulada en Zoho.", acciones: [] };
  if (estado === "draft") return { omitir: "La OV sigue en borrador en Zoho.", acciones: [] };
  const lineas = ((so.line_items ?? []) as J[])
    .filter((l) => s(l.item_type) !== "service" && s(l.product_type) !== "service")
    .map((l) => ({
      so_line_item_id: s(l.line_item_id),
      quantity: n(l.quantity) - n(l.quantity_packed) - n(l.quantity_cancelled),
    }))
    .filter((l) => l.so_line_item_id && l.quantity > 1e-9);
  const paquetes = (so.packages ?? []) as J[];
  const sinEnvio = paquetes.filter((p) => !s(p.shipment_id)).map((p) => s(p.package_id));
  const abiertos = new Map<string, string>();
  for (const p of paquetes) {
    const id = s(p.shipment_id);
    const st = s(p.shipment_status || p.status).toLowerCase();
    if (id && st !== "delivered" && !abiertos.has(id)) abiertos.set(id, s(p.shipment_number));
  }
  const acciones: Accion[] = [];
  if (lineas.length) acciones.push({ tipo: "crear_paquete", lineas });
  if (lineas.length || sinEnvio.length) acciones.push({ tipo: "crear_envio", paquetes: sinEnvio });
  for (const [id, num] of abiertos) acciones.push({ tipo: "marcar_entregado", shipment_id: id, shipment_number: num || undefined });
  return { acciones };
}

/** Nota del paquete y del envío: de dónde salió y, si fue parcial, lo que la sucursal reportó distinto. */
export function nota(f: FilaEntrega): string {
  let t = `Entregado según la recepción de la sucursal en el portal (${f.folio ?? "sin folio"}, ${f.fecha}).`;
  if (!f.completo && f.diferencias?.length) {
    const d = f.diferencias.map((x) => `${x.sku || x.nombre || "?"}: pedido ${n(x.pedido)}, recibido ${n(x.recibido)}`).join("; ");
    t += ` La sucursal reportó diferencias: ${d}`;
  }
  return t.length > 900 ? t.slice(0, 897) + "..." : t;
}

/** Busca la OV de la referencia: exactamente una, no anulada y de un cliente "SUCURSALES THE COFFEE-…". */
async function buscarOv(z: ZohoEntregas, ref: string): Promise<{ omitir?: string; avisar?: boolean; ov?: J }> {
  const lista = ((await z.get<J>("/salesorders", { reference_number: ref })).salesorders ?? []) as J[];
  const exactas = lista.filter((o) => s(o.reference_number).toUpperCase() === ref && s(o.status).toLowerCase() !== "void");
  if (!exactas.length) throw new FallaEntrega(`No hay OV en Zoho con la referencia ${ref}.`);
  if (exactas.length > 1)
    return { omitir: `Hay ${exactas.length} OVs con la referencia ${ref} (${exactas.map((o) => s(o.salesorder_number)).join(", ")}).`, avisar: true };
  const ov = exactas[0];
  if (!s(ov.customer_name).toUpperCase().startsWith(PREFIJO_CLIENTE))
    return { omitir: `La OV ${s(ov.salesorder_number)} es de «${s(ov.customer_name)}», no de una sucursal.`, avisar: true };
  return { ov };
}

/**
 * Procesa una fila de la cola. real = false: solo lee y devuelve lo que haría ("simulado").
 * Lanza FallaEntrega (con lo que alcanzó a hacer) si algo falló y conviene reintentar.
 */
export async function procesarFila(z: ZohoEntregas, f: FilaEntrega, real: boolean, ahora: Date): Promise<Resultado> {
  const ref = referenciaDe(f.folio);
  if (!ref) return { estado: "omitido", motivo: "El pedido no tiene número de Shopify (CMS…): no hay OV que buscar.", avisar: false };
  const edad = (ahora.getTime() - Date.parse(`${f.fecha}T12:00:00Z`)) / 86_400_000;
  if (edad > DIAS_VIGENCIA)
    return { estado: "omitido", motivo: `La recepción es de hace más de ${DIAS_VIGENCIA} días.`, avisar: true };

  let ov: J;
  try {
    const b = await buscarOv(z, ref);
    if (b.omitir) return { estado: "omitido", motivo: b.omitir, avisar: !!b.avisar };
    ov = b.ov;
  } catch (e) {
    if (e instanceof FallaEntrega) throw e;
    throw new FallaEntrega(`Zoho no respondió al buscar ${ref}: ${(e as Error).message ?? e}`);
  }
  const so_id = s(ov.salesorder_id);
  const so_num = s(ov.salesorder_number);
  const meta = { id: so_id, numero: so_num };
  const hechas: Accion[] = [];
  try {
    const so = (await z.get<J>(`/salesorders/${so_id}`)).salesorder ?? {};
    const plan = planear(so);
    if (plan.omitir) return { estado: "omitido", motivo: `${so_num}: ${plan.omitir}`, avisar: true, salesorder_id: so_id, salesorder_number: so_num };
    if (!plan.acciones.length) return { estado: "sin_cambios", salesorder_id: so_id, salesorder_number: so_num, acciones: [] };
    if (!real) return { estado: "simulado", salesorder_id: so_id, salesorder_number: so_num, acciones: plan.acciones };

    const texto = nota(f);
    const paraEnvio: string[] = [];
    for (const a of plan.acciones) {
      if (a.tipo === "crear_paquete") {
        const r = await z.post<J>("/packages", { date: f.fecha, line_items: a.lineas, notes: texto }, { salesorder_id: so_id });
        const id = s(r.package?.package_id);
        if (!id) throw new Error("Zoho no devolvió el paquete creado.");
        paraEnvio.push(id);
        hechas.push({ ...a, package_id: id, package_number: s(r.package?.package_number) || undefined });
      } else if (a.tipo === "crear_envio") {
        const ids = [...a.paquetes, ...paraEnvio];
        const r = await z.post<J>(
          "/shipmentorders",
          { date: f.fecha, delivery_method: METODO_ENVIO, tracking_number: "", notes: texto },
          { package_ids: ids.join(","), salesorder_id: so_id },
        );
        const id = s(r.shipmentorder?.shipment_id);
        if (!id) throw new Error("Zoho no devolvió el envío creado.");
        hechas.push({ tipo: "crear_envio", paquetes: ids, shipment_id: id, shipment_number: s(r.shipmentorder?.shipment_number) || undefined });
        await z.post(`/shipmentorders/${id}/status/delivered`, undefined);
        hechas.push({ tipo: "marcar_entregado", shipment_id: id, shipment_number: s(r.shipmentorder?.shipment_number) || undefined });
      } else {
        await z.post(`/shipmentorders/${a.shipment_id}/status/delivered`, undefined);
        hechas.push(a);
      }
    }
    return { estado: "hecho", salesorder_id: so_id, salesorder_number: so_num, acciones: hechas };
  } catch (e) {
    throw new FallaEntrega(`${so_num}: ${(e as Error).message ?? e}`, hechas, meta);
  }
}
