// supabase/functions/_shared/reporte/zohoReporte.ts
// Solo Edge: importa el cliente de Zoho. El portal NO importa este archivo.
import type { ZohoClient } from "../zoho.ts";
import { casosAtencion } from "./atencion.ts";
import type { ConfigReporte } from "./config.ts";
import { esTresGuerras } from "./entregas.ts";
import { enRango, finSemana, sumar } from "./fechas.ts";
import type { Lectura } from "./reporte.ts";
import { origenIncidencia, universoSurtido } from "./surtido.ts";
import type { Factura, Guia, LineaOv, NotaCredito, Ov, Paquete, Seccion } from "./tipos.ts";

// deno-lint-ignore no-explicit-any
type J = any;
const s = (x: unknown) => String(x ?? "").trim();
const n = (x: unknown) => Number(x) || 0;
const cf = (d: J, api: string) => s((d?.custom_fields ?? []).find((c: J) => c?.api_name === api)?.value);

export const aFactura = (x: J): Factura => ({
  numero: s(x.invoice_number), ov: s(x.reference_number), fecha: s(x.date), vence: s(x.due_date), cliente: s(x.customer_name),
  sucursal: s(x.cf_sucursal), tipoEnvio: s(x.cf_tipo_de_envio), total: n(x.total), saldo: n(x.balance), estado: s(x.status),
});
export const aPaquete = (x: J): Paquete => ({ id: s(x.package_id), ov: s(x.salesorder_number), fecha: s(x.date), envio: s(x.shipment_date) });
export const aOv = (x: J): Ov => ({
  id: s(x.salesorder_id), numero: s(x.salesorder_number), fecha: s(x.date), cliente: s(x.customer_name), sucursal: s(x.cf_sucursal),
  tipoEnvio: s(x.cf_tipo_de_envio), incidencia: s(x.cf_tipo_de_incidencia), resolucion: s(x.cf_resoluci_n),
  estado: s(x.status), estadoEnvio: s(x.shipped_status),
});
export const descripcionDe = (d: J) => cf(d, "cf_descripci_n_incidencia");
/**
 * Líneas de artículos de una OV (sin servicios como el envío). `enviados`: lo que salió por SKU en los paquetes de la semana;
 * sin él, lo empacado/enviado que la línea marca hoy (incluye reposiciones posteriores).
 */
export const aLineas = (so: J, enviados?: Map<string, number>): LineaOv[] =>
  ((so?.line_items ?? []) as J[])
    .filter((l) => s(l?.sku) && s(l?.product_type) !== "service")
    .map((l) => ({
      sku: s(l?.sku), nombre: s(l?.name), pedido: n(l?.quantity),
      enviado: enviados ? enviados.get(s(l?.sku)) ?? 0 : Math.max(n(l?.quantity_packed), n(l?.quantity_shipped)), precio: n(l?.rate),
    }));
/** De la lista de envíos; la fecha real de entrega solo viene en el detalle ("2026-12-18 12:00": se usa el día). */
export const aGuia = (x: J, detalle?: J): Guia => ({
  guia: s(x.tracking_number) || s(x.shipment_id), paqueteria: s(x.carrier), estimada: s(x.cf_entrega_estimada_unformatted),
  entregado: s(detalle?.shipment_delivered_date).slice(0, 10), cancelada: /void|cancel/i.test(s(x.status)),
});
export const aNota = (x: J): NotaCredito => ({
  numero: s(x.creditnote_number), fecha: s(x.date), cliente: s(x.customer_name), sucursal: s(x.cf_sucursal) || cf(x, "cf_sucursal"),
  total: n(x.total), estado: s(x.status), descripcion: s((x.line_items ?? []).find((l: J) => s(l?.description))?.description),
});

async function intentar<T>(fn: () => Promise<T>): Promise<Seccion<T>> {
  try { return { ok: true, datos: await fn() }; }
  catch (e) { return { ok: false, error: `Zoho no respondió: ${String((e as Error)?.message ?? e)}` }; }
}

/** De a pocos para no gastar la cuota de Zoho (100/min, compartida con zoho-sync). */
const PAUSA_LOTE_MS = 500;
const dormir = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
async function enLotes<T, R>(xs: T[], tam: number, fn: (x: T) => Promise<R>, pausa: (ms: number) => Promise<void>): Promise<R[]> {
  const out: R[] = [];
  for (let i = 0; i < xs.length; i += tam) {
    out.push(...await Promise.all(xs.slice(i, i + tam).map(fn)));
    if (i + tam < xs.length) await pausa(PAUSA_LOTE_MS);
  }
  return out;
}

/**
 * hasta: día de corte (hoy). OVs y paquetes se leen hasta ahí para mostrar aperturas próximas y su envío;
 * surtido y atención se acotan a la semana en su propio cálculo.
 */
export async function leerZoho(z: ZohoClient, cfg: ConfigReporte, lunes: string, pausa: (ms: number) => Promise<void> = dormir, hasta?: string): Promise<Lectura> {
  const fin = finSemana(lunes);
  const finOvs = hasta && hasta > fin ? hasta : fin;
  const desdeOvs = sumar(lunes, -cfg.dias_incidencias);
  const facturas = await intentar(async () =>
    (await z.listAll<J>("/invoices", "invoices", { date_start: sumar(lunes, -28), date_end: fin })).map(aFactura));
  const paquetes = await intentar(async () =>
    (await z.listAll<J>("/packages", "packages", { date_start: desdeOvs, date_end: finOvs })).map(aPaquete));
  const ovs = await intentar(async () =>
    (await z.listAll<J>("/salesorders", "salesorders", { date_start: desdeOvs, date_end: finOvs })).map(aOv));
  // Un solo detalle por OV: la descripción de la incidencia (atención) y sus líneas (faltante por artículo). Se piden los
  // casos de atención más las OVs de stock que cuentan en el surtido de la semana y no son caso de atención.
  const detalles: Seccion<(readonly [string, string, LineaOv[] | null])[]> = ovs.ok
    ? await intentar(async () => {
      const casos = casosAtencion(ovs.datos, cfg, lunes);
      const ya = new Set(casos.map((o) => o.id));
      const deStock = paquetes.ok
        ? universoSurtido(ovs.datos, paquetes.datos, cfg, lunes).map((x) => x.ov).filter((o) => origenIncidencia(o.incidencia) === "stock")
        : [];
      const idsStock = new Set(deStock.map((o) => o.id));
      // La reposición de lo que faltó se empaca en la misma OV y la línea acaba marcada como empacada (validado en Zoho,
      // 2026-12-21): lo enviado en la semana sale de las líneas de sus paquetes enviados hasta el domingo.
      const enviadosSemana = async (numero: string): Promise<Map<string, number> | undefined> => {
        const ps = (paquetes.ok ? paquetes.datos : []).filter((p) => p.ov === numero && p.envio && p.envio <= fin);
        if (ps.some((p) => !p.id)) return undefined;
        const m = new Map<string, number>();
        for (const p of ps) {
          for (const l of ((await z.get<J>(`/packages/${p.id}`)).package?.line_items ?? []) as J[]) m.set(s(l?.sku), (m.get(s(l?.sku)) ?? 0) + n(l?.quantity));
        }
        return m;
      };
      // Mejor esfuerzo: un detalle que falla deja la descripción vacía y la OV sin líneas (sin leer), no tumba la sección.
      return await enLotes([...casos, ...deStock.filter((o) => !ya.has(o.id))], 4, async (o) => {
        let so: J;
        try { so = (await z.get<J>(`/salesorders/${o.id}`)).salesorder; }
        catch { return [o.id, "", null] as const; }
        if (!idsStock.has(o.id)) return [o.id, descripcionDe(so), null] as const;
        try { return [o.id, descripcionDe(so), aLineas(so, await enviadosSemana(o.numero))] as const; }
        catch { return [o.id, descripcionDe(so), null] as const; }
      }, pausa);
    })
    : { ok: false, error: ovs.error };
  const descripciones: Seccion<Record<string, string>> = detalles.ok
    ? { ok: true, datos: Object.fromEntries(detalles.datos.map(([id, d]) => [id, d])) } : detalles;
  const lineas: Seccion<Record<string, LineaOv[]>> = detalles.ok
    ? { ok: true, datos: Object.fromEntries(detalles.datos.filter(([, , l]) => l !== null).map(([id, , l]) => [id, l!])) } : detalles;
  const notas = await intentar(async () => {
    const lista = await z.listAll<J>("/creditnotes", "creditnotes", { date_start: lunes, date_end: fin });
    return enLotes(lista, 4, async (x) => aNota({ ...x, ...(await z.get<J>(`/creditnotes/${x.creditnote_id}`)).creditnote }), pausa);
  });
  const pendientes = await intentar(async () =>
    (await z.listAll<J>("/invoices", "invoices", { filter_by: "Status.Unpaid" })).map(aFactura));
  // Al final, para que sus detalles (uno por envío, ~75 por semana) no le quiten cuota a las demás secciones. Un detalle que
  // falla tumba la sección: sin esa fecha la guía contaría como no entregada y el porcentaje saldría mal.
  const guias = await intentar(async () => {
    const lista = await z.listAll<J>("/shipmentorders", "shipmentorders", { cf_entrega_estimada_start: lunes, cf_entrega_estimada_end: fin });
    const cuentan = lista.filter((x) => { const g = aGuia(x); return !g.cancelada && esTresGuerras(g.paqueteria) && enRango(g.estimada, lunes, fin); });
    return enLotes(cuentan, 4, async (x) => aGuia(x, (await z.get<J>(`/shipmentorders/${x.shipment_id}`)).shipmentorder), pausa);
  });
  return { facturas, paquetes, ovs, descripciones, lineas, notas, pendientes, guias };
}
