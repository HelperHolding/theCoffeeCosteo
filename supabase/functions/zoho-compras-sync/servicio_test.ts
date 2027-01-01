// supabase/functions/zoho-compras-sync/servicio_test.ts
import { assertEquals, assertRejects } from "@std/assert";
import { type ZohoClient, ZohoError } from "../_shared/zoho.ts";
import { conLista, debeAvisar, enfriando, faseSinAvance, leerRecepciones, semanasTocadas, sincronizar } from "./servicio.ts";

Deno.test("enfriando: 10 minutos desde la última corrida buena, salvo forzar", () => {
  const ahora = new Date("2026-11-25T12:00:00Z");
  assertEquals(enfriando("2026-11-25T11:55:00Z", ahora, false), true);
  assertEquals(enfriando("2026-11-25T11:45:00Z", ahora, false), false);
  assertEquals(enfriando("2026-11-25T11:55:00Z", ahora, true), false);
  assertEquals(enfriando(null, ahora, false), false);
});

Deno.test("semanasTocadas: lunes únicos ordenados; ignora fechas vacías y semanas anteriores al periodo guardado", () => {
  assertEquals(semanasTocadas(["2026-11-22", "2026-11-17", "", "2026-11-24", "2026-03-04"], "2026-08-03"), ["2026-11-16", "2026-11-23"]);
});

Deno.test("debeAvisar: correo solo cuando la corrida que acaba de fallar es la segunda seguida después de una buena", () => {
  assertEquals(debeAvisar([false, false, true]), true);
  assertEquals(debeAvisar([false, true, true]), false);
  assertEquals(debeAvisar([false, false, false]), false);
  assertEquals(debeAvisar([false, false]), false);
});

Deno.test("faseSinAvance: una fase con error y sin filas ni omitidos cuenta como falla de la corrida", () => {
  assertEquals(faseSinAvance({ filas: [], omitidos: [], error: "403" }), true);
  assertEquals(faseSinAvance({ filas: [1], omitidos: [], error: "429" }), false);
  assertEquals(faseSinAvance({ filas: [], omitidos: [], error: null }), false);
});

Deno.test("leerRecepciones: una sola recepción no pide detalle; si Zoho niega el permiso, null y aviso; otros errores se propagan", async () => {
  const pedidos: string[] = [];
  const z = (falla?: unknown) => ({
    get: (p: string) => { pedidos.push(p); if (falla) return Promise.reject(falla); return Promise.resolve({ purchasereceive: { line_items: [] } }); },
  }) as unknown as ZohoClient;
  const dos = { purchasereceives: [{ receive_id: "R1" }, { receive_id: "R2" }] };
  assertEquals(await leerRecepciones(z(), { purchasereceives: [{ receive_id: "R1" }] }), {});
  assertEquals(pedidos, []);
  assertEquals(await leerRecepciones(z(), dos), { R1: { line_items: [] }, R2: { line_items: [] } });
  assertEquals(await leerRecepciones(z(new ZohoError("You are not authorized to perform this operation", 401, 57)), dos), null);
  await assertRejects(() => leerRecepciones(z(new ZohoError("Too many requests", 429)), dos));
});

Deno.test("conLista: el comprador sale de la lista de Zoho (el detalle no trae created_by_name)", () => {
  assertEquals(conLista({ purchaseorder_id: "P1" }, { created_by_name: "Compras Comercializadora" }).created_by_name, "Compras Comercializadora");
  assertEquals(conLista({ created_by_name: "Victor" }, { created_by_name: "Otro" }).created_by_name, "Victor");
  assertEquals(conLista({}, {}).created_by_name, undefined);
});

// --- sincronizar contra una base y un Zoho en memoria: la venta por semana queda igual a la de Zoho ---
// deno-lint-ignore no-explicit-any
type Fila = Record<string, any>;
const LLAVES: Record<string, string> = { com_compras_factura: "zoho_invoice_id", com_compras_venta_semana: "semana", com_compras_oc: "zoho_po_id" };

function baseFalsa(tablas: Record<string, Fila[]>) {
  const from = (t: string) => {
    tablas[t] ??= [];
    const filtros: ((r: Fila) => boolean)[] = [];
    let accion: "leer" | "borrar" | "actualizar" = "leer";
    let cambios: Fila = {};
    let rango: [number, number] | null = null;
    let uno = false;
    const q = {
      select: () => q,
      eq: (c: string, v: unknown) => (filtros.push((r) => r[c] === v), q),
      gte: (c: string, v: string) => (filtros.push((r) => r[c] >= v), q),
      lte: (c: string, v: string) => (filtros.push((r) => r[c] <= v), q),
      in: (c: string, vs: unknown[]) => (filtros.push((r) => vs.includes(r[c])), q),
      not: (c: string) => (filtros.push((r) => r[c] != null), q),
      order: () => q,
      limit: () => q,
      range: (a: number, b: number) => ((rango = [a, b]), q),
      maybeSingle: () => ((uno = true), q),
      single: () => ((uno = true), q),
      delete: () => ((accion = "borrar"), q),
      update: (x: Fila) => ((accion = "actualizar"), (cambios = x), q),
      insert: (xs: Fila[]) => (tablas[t].push(...xs), q),
      upsert: (x: Fila | Fila[]) => {
        for (const r of [x].flat()) {
          const i = tablas[t].findIndex((y) => y[LLAVES[t]] === r[LLAVES[t]]);
          if (i >= 0) tablas[t][i] = { ...tablas[t][i], ...r };
          else tablas[t].push({ ...r });
        }
        return q;
      },
      then: (listo: (x: { data: unknown; error: null }) => unknown) => {
        const pasa = (r: Fila) => filtros.every((fn) => fn(r));
        if (accion === "borrar") tablas[t] = tablas[t].filter((r) => !pasa(r));
        if (accion === "actualizar") tablas[t] = tablas[t].map((r) => (pasa(r) ? { ...r, ...cambios } : r));
        let data: Fila[] = tablas[t].filter(pasa);
        if (rango) data = data.slice(rango[0], rango[1] + 1);
        return Promise.resolve(listo({ data: uno ? data[0] ?? null : data, error: null }));
      },
    };
    return q;
  };
  return { from } as unknown as Parameters<typeof sincronizar>[0];
}

/** Zoho con facturas (sin líneas) y, si se dan, OCs sin líneas; la lista viene del más reciente al más viejo, como la ordena Zoho. */
function zohoFalso(facturas: { id: string; fecha: string; cliente?: string; total: number; mod: string }[], ocs: { id: string; mod: string; recibida?: string }[] = [], leidas: string[] = []) {
  const listaOcs = ocs.map((x) => ({ purchaseorder_id: x.id, date: "2026-11-02", last_modified_time: x.mod }))
    .sort((a, b) => Date.parse(b.last_modified_time) - Date.parse(a.last_modified_time));
  const lista = facturas.map((x) => ({ invoice_id: x.id, date: x.fecha, last_modified_time: x.mod }))
    .sort((a, b) => b.last_modified_time.localeCompare(a.last_modified_time));
  const pagina = (key: string, filas: unknown[]) => ({ [key]: filas, page_context: { has_more_page: false } });
  return {
    listAll: (path: string) => Promise.resolve(path === "/invoices" ? lista : listaOcs),
    get: (path: string) => {
      if (path === "/invoices") return Promise.resolve(pagina("invoices", lista));
      if (path === "/purchaseorders") return Promise.resolve(pagina("purchaseorders", listaOcs));
      const po = ocs.find((y) => path === `/purchaseorders/${y.id}`);
      if (po) {
        leidas.push(po.id);
        return Promise.resolve({ purchaseorder: {
          purchaseorder_id: po.id, purchaseorder_number: `COM-OC-${po.id}`, date: "2026-11-02", status: "open", line_items: [],
          received_status: po.recibida ? "received" : "to_be_received", last_modified_time: po.mod,
          purchasereceives: po.recibida ? [{ receive_id: `R-${po.id}`, date: po.recibida }] : [],
        } });
      }
      const x = facturas.find((y) => path === `/invoices/${y.id}`)!;
      return Promise.resolve({
        invoice: { invoice_id: x.id, date: x.fecha, customer_name: x.cliente ?? "CLIENTE", status: "paid", total: x.total, line_items: [], last_modified_time: x.mod },
      });
    },
  } as unknown as ZohoClient;
}

const factura = (id: string, fecha: string, total: number, cliente = "CLIENTE") =>
  ({ zoho_invoice_id: id, fecha, cliente, estado: "paid", total, por_categoria_ci: {}, zoho_modificado: "2026-11-10T00:00:00Z" });
const semanaGuardada = (semana: string, venta_total_ci: number, calculado_at: string) =>
  ({ semana, venta_total_ci, facturas: 0, por_categoria_ci: {}, calculado_at });
function tablasBase(facturas: Fila[], semanas: Fila[], cfg: Fila = { id: 1, config: {}, actualizado_at: "2026-11-01T00:00:00Z" }) {
  const marca = "2026-11-20T00:00:00Z";
  return {
    com_sync_log: [] as Fila[],
    com_compras_sync_estado: [{ id: 1, oc_modificado_hasta: marca, oc_ids_en_marca: [], factura_modificado_hasta: marca, factura_ids_en_marca: [] }],
    com_reporte_config: [cfg], com_compras_factura: facturas, com_compras_venta_semana: semanas,
  } as Record<string, Fila[]>;
}
const venta = (t: Record<string, Fila[]>, semana: string) => t.com_compras_venta_semana.find((s) => s.semana === semana)?.venta_total_ci;
const sinPausa = () => Promise.resolve();
// 12:00 en CDMX: no toca la conciliación diaria.
const MEDIODIA = new Date("2026-12-07T18:00:00Z");

Deno.test("sincronizar: si una factura cambia de semana, la semana vieja se recalcula y deja de contarla", async () => {
  const t = tablasBase(
    [factura("F1", "2026-11-03", 143693.19), factura("F2", "2026-11-04", 50)],
    [semanaGuardada("2026-11-02", 143743.19, "2026-11-26T08:52:01Z")],
  );
  await sincronizar(baseFalsa(t), zohoFalso([{ id: "F1", fecha: "2026-11-30", total: 143693.19, mod: "2026-11-30T23:56:23Z" }]), MEDIODIA, false, sinPausa);
  assertEquals(venta(t, "2026-11-02"), 50);
  assertEquals(venta(t, "2026-11-30"), 143693.19);
});

Deno.test("sincronizar: al cambiar la lista de excluidos se recalculan las semanas calculadas antes del cambio", async () => {
  const t = tablasBase(
    [factura("F1", "2026-11-10", 1000), factura("F2", "2026-11-11", 5306, "DODO PIZZA")],
    [semanaGuardada("2026-11-09", 6306, "2026-11-20T00:00:00Z"), semanaGuardada("2026-11-30", 777, "2026-12-01T00:00:00Z")],
    { id: 1, config: { excluir_ventas: ["DODO PIZZA"] }, actualizado_at: "2026-11-25T17:07:46Z" },
  );
  await sincronizar(baseFalsa(t), zohoFalso([]), MEDIODIA, false, sinPausa);
  assertEquals(venta(t, "2026-11-09"), 1000);
  // Calculada después del cambio: no se toca.
  assertEquals(venta(t, "2026-11-30"), 777);
});

Deno.test("sincronizar: la conciliación quita las facturas borradas en Zoho y recalcula todas las semanas", async () => {
  const ids = ["F1", "F2", "F3", "F4", "F5", "F6"];
  const t = tablasBase(
    [...ids.map((id) => factura(id, "2026-11-30", 100)), factura("V1", "2026-11-03", 50)],
    [semanaGuardada("2026-11-30", 600, "2026-12-07T17:00:00Z"), semanaGuardada("2026-11-02", 143743.19, "2026-12-07T17:00:00Z")],
  );
  const z = zohoFalso([...ids.filter((id) => id !== "F6"), "V1"].map((id) => ({ id, fecha: id === "V1" ? "2026-11-03" : "2026-11-30", total: id === "V1" ? 50 : 100, mod: "2026-11-01T00:00:00Z" })));
  const r = await sincronizar(baseFalsa(t), z, MEDIODIA, true, sinPausa);
  assertEquals(r.borradas, 1);
  assertEquals(t.com_compras_factura.map((f) => f.zoho_invoice_id).sort(), ["F1", "F2", "F3", "F4", "F5", "V1"]);
  assertEquals(venta(t, "2026-11-30"), 500);
  // Una semana que quedó vieja antes del arreglo se corrige aunque nada la haya tocado.
  assertEquals(venta(t, "2026-11-02"), 50);
});

Deno.test("sincronizar: sin forzar y fuera de las 3 a. m. no concilia ni borra nada", async () => {
  const t = tablasBase([factura("F1", "2026-11-30", 100)], []);
  const r = await sincronizar(baseFalsa(t), zohoFalso([]), MEDIODIA, false, sinPausa);
  assertEquals(r.borradas, 0);
  assertEquals(t.com_compras_factura.length, 1);
});

Deno.test("sincronizar: una factura que Zoho listó tarde (modificada antes de la marca) se trae; las guardadas iguales no se releen", async () => {
  const marca = "2026-12-07T15:11:47Z";
  const t = tablasBase(
    [{ ...factura("S1", "2026-12-04", 23696, "SUCURSALES THE COFFEE - GRAN PLAZA"), zoho_modificado: "2026-12-07T15:11:47+00:00" }],
    [semanaGuardada("2026-11-30", 23696, "2026-12-07T15:22:30Z")],
  );
  t.com_compras_sync_estado[0].factura_modificado_hasta = marca;
  const z = zohoFalso([
    { id: "S1", fecha: "2026-12-04", total: 23696, mod: "2026-12-07T09:11:47-0600" },
    { id: "S2", fecha: "2026-12-03", total: 57987, cliente: "SUCURSALES THE COFFEE-OTTAWA", mod: "2026-12-07T09:11:40-0600" },
  ]);
  const r = await sincronizar(baseFalsa(t), z, MEDIODIA, false, sinPausa);
  assertEquals(r.facturas, 1);
  assertEquals(venta(t, "2026-11-30"), 23696 + 57987);
  // La marca no retrocede por lo releído.
  assertEquals(t.com_compras_sync_estado[0].factura_modificado_hasta, marca);
});

const ocGuardada = (id: string, mod: string, o: Fila = {}) =>
  ({ zoho_po_id: id, folio: `COM-OC-${id}`, emision: "2026-11-02", received_status: "to_be_received", zoho_modificado: mod, lineas: [], ...o });
const VIEJA = "2026-11-10T00:00:00+00:00";

Deno.test("sincronizar: una OC recibida que Zoho listó tarde (antes de la marca) se trae; las guardadas iguales no se releen", async () => {
  const t = tablasBase([], []);
  t.com_compras_oc = [ocGuardada("P1", VIEJA), ocGuardada("P2", "2026-11-19T23:30:00+00:00")];
  const leidas: string[] = [];
  const z = zohoFalso([], [{ id: "P1", mod: "2026-11-19T17:40:00-0600", recibida: "2026-11-19" }, { id: "P2", mod: "2026-11-19T17:30:00-0600" }], leidas);
  const r = await sincronizar(baseFalsa(t), z, MEDIODIA, false, sinPausa);
  assertEquals(leidas, ["P1"]);
  assertEquals([r.ocs, r.recepciones], [1, 1]);
  assertEquals(t.com_compras_oc.find((o) => o.zoho_po_id === "P1")?.received_status, "received");
  // La marca no retrocede por lo releído.
  assertEquals(t.com_compras_sync_estado[0].oc_modificado_hasta, "2026-11-20T00:00:00Z");
});

Deno.test("sincronizar: la conciliación relee las OCs atrasadas de cualquier fecha y quita las borradas en Zoho", async () => {
  const t = tablasBase([], []);
  t.com_compras_oc = ["P1", "P2", "P3", "P4", "P5", "P6"].map((id) => ocGuardada(id, VIEJA));
  const leidas: string[] = [];
  const z = zohoFalso([], [
    { id: "P1", mod: "2026-11-12T00:00:00Z", recibida: "2026-11-12" }, ...["P2", "P3", "P4", "P5"].map((id) => ({ id, mod: "2026-11-10T00:00:00Z" })),
  ], leidas);
  const r = await sincronizar(baseFalsa(t), z, MEDIODIA, true, sinPausa);
  assertEquals(leidas, ["P1"]);
  assertEquals(r.ocsBorradas, 1);
  assertEquals(t.com_compras_oc.map((o) => o.zoho_po_id), ["P1", "P2", "P3", "P4", "P5"]);
  assertEquals(t.com_compras_oc[0].received_status, "received");
});

Deno.test("sincronizar: si Zoho regresa muy pocas OCs no se borra ninguna y queda el aviso", async () => {
  const t = tablasBase([], []);
  t.com_compras_oc = ["P1", "P2", "P3"].map((id) => ocGuardada(id, VIEJA));
  const r = await sincronizar(baseFalsa(t), zohoFalso([]), MEDIODIA, true, sinPausa);
  assertEquals([r.ocsBorradas, t.com_compras_oc.length], [0, 3]);
  assertEquals(r.avisos.some((a) => a.includes("Conciliación de OCs")), true);
});

Deno.test("sincronizar: una OC guardada sin líneas (historial pendiente) se relee aunque no haya cambiado", async () => {
  const t = tablasBase([], []);
  t.com_compras_oc = [ocGuardada("P1", VIEJA, { lineas: null })];
  const leidas: string[] = [];
  await sincronizar(baseFalsa(t), zohoFalso([], [{ id: "P1", mod: "2026-11-10T00:00:00Z" }], leidas), MEDIODIA, true, sinPausa);
  assertEquals(leidas, ["P1"]);
});
