// supabase/functions/zoho-entregas/servicio.ts
// Toma la cola com_zoho_entregas (la llena el trigger de franq_recepciones) y la lleva a Zoho con procesarFila.
import type { SupabaseClient } from "../_shared/db.ts";
import { FallaEntrega, type FilaEntrega, MAX_INTENTOS, procesarFila, siguienteIntento, type ZohoEntregas } from "./entregar.ts";

/** Filas por corrida: cada una son 2 a 5 llamadas a Zoho (cuota de 100/min compartida con zoho-sync). */
export const LOTE = 15;
export const CORREOS_DEFECTO = ["compras@mx.thecoffee.jp"];

/**
 * com_plan_config.config.zoho_entregas.modo: "real" escribe en Zoho; cualquier otro valor (o nada) simula: lee la OV y
 * guarda en `acciones` lo que haría, sin escribir, y la fila sigue pendiente para cuando se prenda.
 */
// deno-lint-ignore no-explicit-any
export const modoDe = (config: any): "real" | "simular" => (config?.zoho_entregas?.modo === "real" ? "real" : "simular");

const SIMULAR_CADA_MS = 6 * 3_600_000;

export interface Avisos {
  enviar(to: string[], asunto: string, html: string): Promise<boolean>;
}

const esc = (t: unknown) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

export function correoAvisos(filas: { folio: string | null; fecha: string; estado: string; salesorder_number: string | null; motivo: string | null; error: string | null }[]): string {
  const renglones = filas.map((f) =>
    `<tr><td>${esc(f.folio)}</td><td>${esc(f.salesorder_number ?? "")}</td><td>${esc(f.fecha)}</td><td>${esc(f.error ?? f.motivo)}</td></tr>`
  ).join("");
  return `<p>Estas recepciones de sucursales no se pudieron reflejar en Zoho. Captura el paquete y el envío a mano ` +
    `(entregado, ${"PICK UP"}) o revisa la OV.</p><table border="1" cellpadding="4" cellspacing="0">` +
    `<tr><th>Pedido</th><th>OV</th><th>Recepción</th><th>Motivo</th></tr>${renglones}</table>`;
}

export async function procesarCola(
  db: SupabaseClient,
  z: ZohoEntregas,
  opts: { modo: "real" | "simular"; ahora: Date; correos: string[]; avisos: Avisos },
) {
  // Tomar aparta las filas (for update skip locked): otra corrida simultánea no las ve.
  const { data, error } = await db.rpc("com_zoho_entregas_tomar", { p_limite: LOTE });
  if (error) throw error;
  const real = opts.modo === "real";
  const cuenta: Record<string, number> = {};
  for (const f of (data ?? []) as FilaEntrega[]) {
    const ahora = opts.ahora.toISOString();
    let cambio: Record<string, unknown>;
    try {
      const r = await procesarFila(z, f, real, opts.ahora);
      if (r.estado === "simulado") {
        cambio = {
          salesorder_id: r.salesorder_id, salesorder_number: r.salesorder_number, acciones: r.acciones,
          motivo: "Simulación: esto se haría en Zoho al prender zoho_entregas.modo = real.",
          proximo_intento: new Date(opts.ahora.getTime() + SIMULAR_CADA_MS).toISOString(),
        };
      } else if (r.estado === "omitido") {
        cambio = {
          estado: "omitido", motivo: r.motivo, salesorder_id: r.salesorder_id ?? null, salesorder_number: r.salesorder_number ?? null,
          // Lo que no vale la pena avisar se marca como ya avisado.
          ...(r.avisar ? {} : { avisado_at: ahora }),
        };
      } else {
        cambio = { estado: r.estado, salesorder_id: r.salesorder_id, salesorder_number: r.salesorder_number, acciones: r.acciones, error: null, motivo: null };
      }
      cuenta[r.estado] = (cuenta[r.estado] ?? 0) + 1;
    } catch (e) {
      const intentos = f.intentos + 1;
      const fe = e instanceof FallaEntrega ? e : null;
      const agotado = intentos >= MAX_INTENTOS;
      cambio = {
        intentos, error: String((e as Error)?.message ?? e).slice(0, 1000),
        ...(fe?.salesorder ? { salesorder_id: fe.salesorder.id, salesorder_number: fe.salesorder.numero } : {}),
        ...(fe?.acciones.length ? { acciones: fe.acciones } : {}),
        ...(agotado ? { estado: "error" } : { proximo_intento: siguienteIntento(intentos, opts.ahora).toISOString() }),
      };
      cuenta[agotado ? "error" : "reintento"] = (cuenta[agotado ? "error" : "reintento"] ?? 0) + 1;
    }
    const u = await db.from("com_zoho_entregas").update({ ...cambio, actualizado_at: ahora }).eq("id", f.id);
    if (u.error) throw u.error;
  }

  // Aviso único por fila: errores que agotaron los intentos y omisiones que alguien debe revisar.
  const pend = await db
    .from("com_zoho_entregas")
    .select("id,folio,fecha,estado,salesorder_number,motivo,error")
    .in("estado", ["error", "omitido"])
    .is("avisado_at", null)
    .order("id")
    .limit(50);
  if (pend.error) throw pend.error;
  let avisadas = 0;
  if (pend.data?.length) {
    const ok = await opts.avisos.enviar(opts.correos, `Recepciones de sucursales sin reflejar en Zoho (${pend.data.length})`, correoAvisos(pend.data));
    if (ok) {
      const u = await db.from("com_zoho_entregas").update({ avisado_at: opts.ahora.toISOString() }).in("id", pend.data.map((x) => x.id));
      if (u.error) throw u.error;
      avisadas = pend.data.length;
    }
  }
  return { modo: opts.modo, revisadas: data?.length ?? 0, ...cuenta, avisadas };
}
