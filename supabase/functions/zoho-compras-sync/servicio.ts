// supabase/functions/zoho-compras-sync/servicio.ts
import type { SupabaseClient } from "../_shared/db.ts";
import { cargarConfig } from "../_shared/db.ts";
import { enviarCorreo } from "../_shared/correo.ts";
import { type ZohoClient, ZohoError } from "../_shared/zoho.ts";
import { normalizarConfigReporte } from "../_shared/reporte/config.ts";
import { lunesDe, sumar as sumarDias } from "../_shared/reporte/fechas.ts";
import { hoyCdmx } from "../_shared/fechas.ts";
import {
  type FilaFactura, facturaDesdeDetalle, facturasBorradas, marcaAvanza, marcaConMargen, ocDesdeDetalle, ocsBorradas, porLeer, semanasConConfigVieja,
  tocaConciliar, ventaSemana,
} from "../_shared/compras/reglas.ts";
import { detallar, LIMITE_DETALLES, leerModificados, type Marca } from "../_shared/compras/zohoCompras.ts";

// deno-lint-ignore no-explicit-any
type J = any;
export const ENFRIAMIENTO_MS = 10 * 60_000;
const INICIO_OCS = "2026-07-01";
const PROCESO = "zoho-compras-sync";
// Tiempo de lectura de detalles por corrida: por debajo de los 120 s de com_invocar y del límite de las Edge Functions.
const LIMITE_MS = 75_000;
// Una OC puede pedir detalles de recepciones además del suyo: cupo menor que el de facturas.
const CUPO_OCS = 20;

export const enfriando = (ultimaOk: string | null, ahora: Date, forzar: boolean) =>
  !forzar && !!ultimaOk && ahora.getTime() - Date.parse(ultimaOk) < ENFRIAMIENTO_MS;

/** Lunes únicos y ordenados de las fechas tocadas, sin semanas anteriores al periodo guardado. */
export const semanasTocadas = (fechas: string[], desde: string) =>
  [...new Set(fechas.filter(Boolean).map(lunesDe))].filter((l) => l >= desde).sort();

/** Corridas más recientes primero (la [0] es la que acaba de fallar): avisar solo en la segunda falla después de una buena. */
export const debeAvisar = (oks: boolean[]) => oks.length >= 3 && oks[0] === false && oks[1] === false && oks[2] === true;

export const faseSinAvance = (f: { filas: unknown[]; omitidos: string[]; error: string | null }) =>
  !!f.error && f.filas.length === 0 && f.omitidos.length === 0;

/**
 * El detalle de la OC no trae created_by_name (solo created_by_id); la lista sí: el comprador se toma de ahí.
 * También la fecha de modificación: es la que se compara después contra la lista para saber si hay que releer la OC.
 */
export const conLista = (po: J, x: J) => ({
  ...po, created_by_name: po.created_by_name || x.created_by_name, last_modified_time: x.last_modified_time || po.last_modified_time,
});

/**
 * Detalle de recepciones solo cuando la OC tiene más de una. Zoho Books puede negar /purchasereceives al token
 * (401 o código 57): entonces null y la OC se guarda con el respaldo de ocDesdeDetalle. Otros errores se propagan.
 */
export async function leerRecepciones(z: ZohoClient, po: J): Promise<Record<string, J> | null> {
  const recs: Record<string, J> = {};
  if ((po.purchasereceives ?? []).length <= 1) return recs;
  try {
    for (const r of po.purchasereceives) recs[r.receive_id] = (await z.get<J>(`/purchasereceives/${r.receive_id}`)).purchasereceive;
  } catch (e) {
    if (e instanceof ZohoError && (e.status === 401 || e.status === 403 || e.code === 57)) return null;
    throw e;
  }
  return recs;
}

export type Resumen = { omitida?: string; ocs: number; recepciones: number; facturas: number; borradas?: number; ocsBorradas?: number; omitidos: number; semanas: string[]; pendientes: boolean; avisos: string[] };

async function ok<T>(p: PromiseLike<{ data: T; error: unknown }>): Promise<T> {
  const r = await p;
  if (r.error) throw r.error;
  return r.data;
}

type Guardada = { zoho_invoice_id: string; fecha: string; zoho_modificado: string | null };
/** Id, fecha y modificación de las facturas guardadas desde `desde`, de a 1000 (el tope de filas de PostgREST). */
async function facturasGuardadas(db: SupabaseClient, desde: string): Promise<Guardada[]> {
  const out: Guardada[] = [];
  for (let i = 0; ; i += 1000) {
    const filas = await ok(db.from("com_compras_factura").select("zoho_invoice_id,fecha,zoho_modificado").gte("fecha", desde)
      .order("zoho_invoice_id").range(i, i + 999)) as Guardada[];
    out.push(...filas);
    if (filas.length < 1000) return out;
  }
}

type OcGuardada = { zoho_po_id: string; emision: string; zoho_modificado: string | null; lineas: unknown };
/** OCs guardadas, de a 1000. Sin `lineas` (historial de la migración 136 aún sin llenar) cuenta como no leída. */
async function ocsGuardadas(db: SupabaseClient): Promise<OcGuardada[]> {
  const out: OcGuardada[] = [];
  for (let i = 0; ; i += 1000) {
    const filas = await ok(db.from("com_compras_oc").select("zoho_po_id,emision,zoho_modificado,lineas").order("zoho_po_id").range(i, i + 999)) as OcGuardada[];
    out.push(...filas.map((o) => (o.lineas == null ? { ...o, zoho_modificado: null } : o)));
    if (filas.length < 1000) return out;
  }
}

export async function avisarRachaFallas(db: SupabaseClient, mensaje: string, enviar = enviarCorreo): Promise<void> {
  try {
    const { data, error } = await db.from("com_sync_log").select("ok").eq("proceso", PROCESO).not("fin", "is", null)
      .order("inicio", { ascending: false }).limit(3);
    if (error || !data || !debeAvisar(data.map((r: { ok: boolean }) => r.ok))) return;
    const cfg = await cargarConfig(db);
    await enviar(cfg.auto.correos, "⚠ Sincronización de compras con Zoho falló 2 veces seguidas",
      `<p>La sincronización de compras (OCs, recepciones y facturas) falló dos veces seguidas. Último error:</p><pre>${mensaje.replace(/[<&>]/g, "")}</pre>` +
      `<p>Mientras no se resuelva, el tablero de compras no recibe cambios de Zoho.</p>`, "Sincronización de compras");
  } catch (e) {
    console.error(`avisarRachaFallas compras: ${(e as Error)?.message ?? e}`);
  }
}

export async function sincronizar(db: SupabaseClient, z: ZohoClient, ahora: Date, forzar: boolean, pausa?: (ms: number) => Promise<void>): Promise<Resumen> {
  const ultima = await ok(db.from("com_sync_log").select("fin").eq("proceso", PROCESO).eq("ok", true)
    .not("fin", "is", null).order("fin", { ascending: false }).limit(1).maybeSingle()) as { fin: string } | null;
  if (enfriando(ultima?.fin ?? null, ahora, forzar)) {
    return { omitida: "sincronización reciente", ocs: 0, recepciones: 0, facturas: 0, omitidos: 0, semanas: [], pendientes: false, avisos: [] };
  }

  const estado = await ok(db.from("com_compras_sync_estado")
    .select("oc_modificado_hasta,oc_ids_en_marca,factura_modificado_hasta,factura_ids_en_marca").eq("id", 1).single()) as
    { oc_modificado_hasta: string | null; oc_ids_en_marca: string[] | null; factura_modificado_hasta: string | null; factura_ids_en_marca: string[] | null };
  const cfgR = await ok(db.from("com_reporte_config").select("config,actualizado_at").eq("id", 1).maybeSingle()) as
    { config: unknown; actualizado_at: string | null } | null;
  const excluir = normalizarConfigReporte(cfgR?.config).excluir_ventas;
  const avisos: string[] = [];
  const t0 = Date.now();

  // OCs: detalle de cada OC modificada; detalle de recepciones solo si tiene más de una.
  const marcaOc: Marca = { t: estado.oc_modificado_hasta, ids: estado.oc_ids_en_marca ?? [] };
  const sinDetalle: string[] = [];
  const guardadasOc = await ocsGuardadas(db);
  // Conciliación (diaria o al forzar), igual que en facturas: la lista completa, para releer lo atrasado y quitar lo borrado.
  const conciliar = tocaConciliar(ahora, forzar);
  let ocsEnZoho: J[] | null = null;
  if (conciliar) {
    try {
      ocsEnZoho = await z.listAll<J>("/purchaseorders", "purchaseorders", { date_start: INICIO_OCS });
    } catch (e) {
      avisos.push(`Conciliación de OCs: ${String((e as Error)?.message ?? e)}`);
    }
  }
  // Sin conciliación, lo modificado desde 2 h antes de la marca: Zoho puede listar tarde una OC recién recibida.
  const ocsLista = porLeer(
    ocsEnZoho ?? await leerModificados(z, "/purchaseorders", "purchaseorders", marcaConMargen(marcaOc), INICIO_OCS, "purchaseorder_id"),
    new Map(guardadasOc.map((o) => [String(o.zoho_po_id), o.zoho_modificado])), "purchaseorder_id");
  const ocs = await detallar(ocsLista, CUPO_OCS, "purchaseorder_id", async (x: J) => {
    const po = (await z.get<J>(`/purchaseorders/${x.purchaseorder_id}`)).purchaseorder;
    const recs = await leerRecepciones(z, po);
    if (recs == null) sinDetalle.push(String(po.purchaseorder_number ?? x.purchaseorder_id));
    return ocDesdeDetalle(conLista(po, x), recs);
  }, { pausa, limite: LIMITE_MS / 2 });
  let nRec = 0;
  for (const { oc, recepciones } of ocs.filas) {
    await ok(db.from("com_compras_oc").upsert({ ...oc, actualizado_at: ahora.toISOString() }, { onConflict: "zoho_po_id" }));
    await ok(db.from("com_compras_recepcion").delete().eq("zoho_po_id", oc.zoho_po_id));
    if (recepciones.length) await ok(db.from("com_compras_recepcion").insert(recepciones));
    nRec += recepciones.length;
  }
  // La marca de OCs se guarda en cuanto sus filas quedaron guardadas: si la corrida se corta después, no se repiten.
  if (ocs.marca && marcaAvanza(estado.oc_modificado_hasta, ocs.marca.t)) await ok(db.from("com_compras_sync_estado").update({ oc_modificado_hasta: ocs.marca.t, oc_ids_en_marca: ocs.marca.ids }).eq("id", 1));
  if (ocs.error) avisos.push(`OCs: ${ocs.error}`);
  let nOcsBorradas = 0;
  if (ocsEnZoho) {
    const c = ocsBorradas(guardadasOc, ocsEnZoho.map((x) => String(x.purchaseorder_id)), INICIO_OCS);
    if (c.sospechoso) avisos.push("Conciliación de OCs: faltan demasiadas OCs en Zoho; no se borró nada");
    // Sus recepciones se borran en cascada.
    for (let i = 0; i < c.borradas.length; i += 100) {
      await ok(db.from("com_compras_oc").delete().in("zoho_po_id", c.borradas.slice(i, i + 100).map((o) => o.zoho_po_id)));
    }
    nOcsBorradas = c.borradas.length;
  }
  if (sinDetalle.length) avisos.push(`Recepciones sin detalle (todo a la más reciente): ${sinDetalle.join(", ")}`);

  // Facturas: detalle con líneas; luego se recalculan las semanas tocadas dentro del periodo guardado.
  const inicioFact = sumarDias(lunesDe(hoyCdmx(ahora)), -7 * 16);
  const marcaFact: Marca = { t: estado.factura_modificado_hasta, ids: estado.factura_ids_en_marca ?? [] };
  const guardadasF = await facturasGuardadas(db, inicioFact);
  const modGuardado = new Map(guardadasF.map((f) => [String(f.zoho_invoice_id), f.zoho_modificado]));
  // Conciliación (diaria o al forzar): la lista completa del periodo en Zoho, para traer lo que falte y quitar lo borrado.
  let enZoho: J[] | null = null;
  if (conciliar) {
    try {
      enZoho = await z.listAll<J>("/invoices", "invoices", { date_start: inicioFact });
    } catch (e) {
      avisos.push(`Conciliación de facturas: ${String((e as Error)?.message ?? e)}`);
    }
  }
  // Sin conciliación, lo modificado desde 2 h antes de la marca (Zoho puede tardar en listar). Solo se lee lo que no está guardado igual.
  const factLista = porLeer(enZoho ?? await leerModificados(z, "/invoices", "invoices", marcaConMargen(marcaFact), inicioFact, "invoice_id"), modGuardado);
  const restante = Math.max(0, LIMITE_MS - (Date.now() - t0));
  const facts = await detallar(factLista, LIMITE_DETALLES - ocs.filas.length, "invoice_id", async (x: J) =>
    facturaDesdeDetalle((await z.get<J>(`/invoices/${x.invoice_id}`)).invoice), { pausa, limite: restante });
  if (facts.filas.length) await ok(db.from("com_compras_factura").upsert(facts.filas, { onConflict: "zoho_invoice_id" }));
  if (facts.error) avisos.push(`Facturas: ${facts.error}`);
  // También la fecha que cada factura tenía guardada: si cambió de semana, la vieja se recalcula (si no, la factura cuenta en las dos).
  const fechaGuardada = new Map(guardadasF.map((f) => [String(f.zoho_invoice_id), f.fecha]));
  const fechas = facts.filas.flatMap((f) => [f.fecha, fechaGuardada.get(f.zoho_invoice_id) ?? ""]);

  // Semanas calculadas antes del último cambio de la configuración (lista de clientes excluidos).
  const guardadas = await ok(db.from("com_compras_venta_semana").select("semana,calculado_at").gte("semana", inicioFact)) as { semana: string; calculado_at: string }[];
  fechas.push(...semanasConConfigVieja(guardadas, cfgR?.actualizado_at ?? null, inicioFact));

  // Conciliación: quita las facturas borradas en Zoho y recalcula todas las semanas del periodo.
  let borradas = 0;
  if (enZoho) {
    const c = facturasBorradas(guardadasF, enZoho.map((x) => String(x.invoice_id)), inicioFact);
    if (c.sospechoso) avisos.push("Conciliación de facturas: faltan demasiadas facturas en Zoho; no se borró nada");
    for (let i = 0; i < c.borradas.length; i += 100) {
      await ok(db.from("com_compras_factura").delete().in("zoho_invoice_id", c.borradas.slice(i, i + 100).map((b) => b.zoho_invoice_id)));
    }
    borradas = c.borradas.length;
    for (let l = inicioFact; l <= lunesDe(hoyCdmx(ahora)); l = sumarDias(l, 7)) fechas.push(l);
  }
  const semanas = semanasTocadas(fechas, inicioFact);
  for (const lunes of semanas) {
    const fs = await ok(db.from("com_compras_factura").select("zoho_invoice_id,fecha,cliente,estado,total,por_categoria_ci,zoho_modificado")
      .gte("fecha", lunes).lte("fecha", sumarDias(lunes, 6))) as FilaFactura[];
    await ok(db.from("com_compras_venta_semana").upsert({ ...ventaSemana(fs, lunes, excluir), calculado_at: ahora.toISOString() }, { onConflict: "semana" }));
  }
  if (facts.marca && marcaAvanza(estado.factura_modificado_hasta, facts.marca.t)) await ok(db.from("com_compras_sync_estado").update({ factura_modificado_hasta: facts.marca.t, factura_ids_en_marca: facts.marca.ids }).eq("id", 1));

  // Una fase que no pudo avanzar nada (scope, token, documento que siempre falla) marca la corrida como fallida: entra al aviso de racha.
  if (faseSinAvance(ocs) || faseSinAvance(facts)) throw new Error(avisos.join(" · "));
  return {
    ocs: ocs.filas.length, recepciones: nRec, facturas: facts.filas.length, borradas, ocsBorradas: nOcsBorradas, omitidos: ocs.omitidos.length + facts.omitidos.length,
    semanas, pendientes: ocs.pendientes || facts.pendientes, avisos,
  };
}
