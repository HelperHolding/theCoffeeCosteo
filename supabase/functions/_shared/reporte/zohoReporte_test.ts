import { assertEquals } from "@std/assert";
import { ZohoClient } from "../zoho.ts";
import { aFactura, aNota, aOv, aPaquete, descripcionDe, leerZoho } from "./zohoReporte.ts";
import { configReporteDef } from "./config.ts";

Deno.test("mapeos desde el JSON de Zoho Books", () => {
  assertEquals(aFactura({ invoice_number: "COM-FAC-1", reference_number: "COM-OV-1", date: "2026-11-20", due_date: "2026-12-05",
    customer_name: "SUCURSALES THE COFFEE-ALEDEN", cf_sucursal: "Aleden ", cf_tipo_de_envio: "Ordinario", total: 760, balance: 760, status: "sent" }),
    { numero: "COM-FAC-1", ov: "COM-OV-1", fecha: "2026-11-20", vence: "2026-12-05", cliente: "SUCURSALES THE COFFEE-ALEDEN", sucursal: "Aleden", tipoEnvio: "Ordinario", total: 760, saldo: 760, estado: "sent" });
  assertEquals(aPaquete({ package_id: "9", salesorder_number: "COM-OV-1", date: "2026-11-20", shipment_date: "" }), { id: "9", ov: "COM-OV-1", fecha: "2026-11-20", envio: "" });
  assertEquals(aOv({ salesorder_id: "9", salesorder_number: "COM-OV-4883", date: "2026-11-17", customer_name: "VIRTUO", cf_sucursal: "Ávila Camacho ",
    cf_tipo_de_envio: "Ordinario", cf_tipo_de_incidencia: "Pedido Incompleto", cf_resoluci_n: "En Proceso", status: "invoiced", shipped_status: "partially_shipped" }).incidencia, "Pedido Incompleto");
  assertEquals(descripcionDe({ custom_fields: [{ api_name: "cf_descripci_n_incidencia", value: " Falta vaso " }] }), "Falta vaso");
  assertEquals(aNota({ creditnote_number: "CN-1", date: "2026-11-20", customer_name: "MOP", total: 196.04, status: "open",
    custom_fields: [{ api_name: "cf_sucursal", value: "Marina Vallarta" }], line_items: [{ description: "" }, { description: "Base neutra rota" }] }),
    { numero: "CN-1", fecha: "2026-11-20", cliente: "MOP", sucursal: "Marina Vallarta", total: 196.04, estado: "open", descripcion: "Base neutra rota" });
});

Deno.test("leerZoho: rangos de fechas, detalles solo de OVs de atención y fallas por fuente", async () => {
  const llamadas: string[] = [];
  const fetchFn = (url: string | URL | Request) => {
    const u = new URL(String(url));
    if (u.pathname.endsWith("/token")) return Promise.resolve(new Response(JSON.stringify({ access_token: "t", expires_in: 3600 })));
    llamadas.push(`${u.pathname.replace("/books/v3", "")}?${u.searchParams.get("date_start") ?? ""}`);
    const j = (b: unknown) => Promise.resolve(new Response(JSON.stringify({ code: 0, ...b as object, page_context: { has_more_page: false } })));
    if (u.pathname.endsWith("/creditnotes")) return Promise.resolve(new Response(JSON.stringify({ code: 57, message: "falla" }), { status: 400 }));
    if (u.pathname.endsWith("/salesorders")) return j({ salesorders: [
      { salesorder_id: "1", salesorder_number: "A", date: "2026-11-17", customer_name: "X", cf_tipo_de_incidencia: "Pedido Incompleto", cf_resoluci_n: "En Proceso", status: "open" },
      { salesorder_id: "2", salesorder_number: "B", date: "2026-11-17", customer_name: "X", status: "open" }] });
    if (u.pathname.endsWith("/salesorders/1")) return j({ salesorder: { custom_fields: [{ api_name: "cf_descripci_n_incidencia", value: "falta" }] } });
    return j({ invoices: [], packages: [] });
  };
  const z = new ZohoClient({ clientId: "c", clientSecret: "s", refreshToken: "r", orgId: "o", fetchFn: fetchFn as typeof fetch, sleep: () => Promise.resolve(), soloLectura: true });
  const l = await leerZoho(z, configReporteDef(), "2026-11-16");
  assertEquals(l.descripciones, { ok: true, datos: { "1": "falta" } });
  assertEquals(l.notas.ok, false);
  assertEquals(l.facturas.ok, true);
  assertEquals(llamadas.includes("/invoices?2026-10-19"), true);
  assertEquals(llamadas.includes("/salesorders?2026-09-17"), true);
  assertEquals(llamadas.filter((c) => c.startsWith("/salesorders/")), ["/salesorders/1?"]);
});

Deno.test("leerZoho: OVs y paquetes se leen hasta hoy; facturas y notas solo hasta el domingo", async () => {
  const fin: Record<string, string> = {};
  const fetchFn = (url: string | URL | Request) => {
    const u = new URL(String(url));
    if (u.pathname.endsWith("/token")) return Promise.resolve(new Response(JSON.stringify({ access_token: "t", expires_in: 3600 })));
    if (u.searchParams.get("date_end")) fin[u.pathname.replace("/books/v3", "") + (u.searchParams.get("filter_by") ?? "")] = u.searchParams.get("date_end")!;
    return Promise.resolve(new Response(JSON.stringify({ code: 0, invoices: [], packages: [], salesorders: [], creditnotes: [], page_context: { has_more_page: false } })));
  };
  const z = new ZohoClient({ clientId: "c", clientSecret: "s", refreshToken: "r", orgId: "o", fetchFn: fetchFn as typeof fetch, sleep: () => Promise.resolve(), soloLectura: true });
  await leerZoho(z, configReporteDef(), "2026-11-16", () => Promise.resolve(), "2026-11-25");
  assertEquals(fin, { "/invoices": "2026-11-22", "/packages": "2026-11-25", "/salesorders": "2026-11-25", "/creditnotes": "2026-11-22" });
  await leerZoho(z, configReporteDef(), "2026-11-16", () => Promise.resolve(), "2026-11-20");
  assertEquals(fin["/salesorders"], "2026-11-22");
});

Deno.test("leerZoho: un detalle de OV que falla deja descripción vacía y la sección sigue ok; pausa entre lotes de 4", async () => {
  const ovs = Array.from({ length: 6 }, (_, i) => ({ salesorder_id: String(i + 1), salesorder_number: `A${i + 1}`, date: "2026-11-17", customer_name: "X", cf_tipo_de_incidencia: "Pedido Incompleto", cf_resoluci_n: "En Proceso", status: "open" }));
  const fetchFn = (url: string | URL | Request) => {
    const u = new URL(String(url));
    if (u.pathname.endsWith("/token")) return Promise.resolve(new Response(JSON.stringify({ access_token: "t", expires_in: 3600 })));
    const j = (b: unknown) => Promise.resolve(new Response(JSON.stringify({ code: 0, ...b as object, page_context: { has_more_page: false } })));
    if (u.pathname.endsWith("/salesorders")) return j({ salesorders: ovs });
    if (u.pathname.endsWith("/salesorders/2")) return Promise.resolve(new Response(JSON.stringify({ code: 57, message: "falla" }), { status: 400 }));
    if (/\/salesorders\/\d+$/.test(u.pathname)) return j({ salesorder: { custom_fields: [{ api_name: "cf_descripci_n_incidencia", value: "d" + u.pathname.slice(-1) }] } });
    return j({ invoices: [], packages: [], creditnotes: [] });
  };
  const z = new ZohoClient({ clientId: "c", clientSecret: "s", refreshToken: "r", orgId: "o", fetchFn: fetchFn as typeof fetch, sleep: () => Promise.resolve(), soloLectura: true });
  const pausas: number[] = [];
  const l = await leerZoho(z, configReporteDef(), "2026-11-16", (ms) => { pausas.push(ms); return Promise.resolve(); });
  assertEquals(l.descripciones.ok, true);
  assertEquals(l.descripciones.ok && l.descripciones.datos, { "1": "d1", "2": "", "3": "d3", "4": "d4", "5": "d5", "6": "d6" });
  assertEquals(pausas, [500]); // 6 detalles = 2 lotes de 4: una pausa entre ellos
});

Deno.test("leerZoho: un solo detalle por OV da descripción y líneas; suma las OVs de stock de la semana que no son de atención", async () => {
  const detalles: string[] = [];
  const fetchFn = (url: string | URL | Request) => {
    const u = new URL(String(url));
    if (u.pathname.endsWith("/token")) return Promise.resolve(new Response(JSON.stringify({ access_token: "t", expires_in: 3600 })));
    const j = (b: unknown) => Promise.resolve(new Response(JSON.stringify({ code: 0, ...b as object, page_context: { has_more_page: false } })));
    if (u.pathname.endsWith("/salesorders")) return j({ salesorders: [
      // De la semana anterior, enviada esta semana y ya resuelta: no es caso de atención, sí cuenta en el surtido.
      { salesorder_id: "7", salesorder_number: "COM-OV-04721", date: "2026-11-06", customer_name: "X", cf_tipo_de_incidencia: "Sin Stock - Pedido Incompleto", cf_resoluci_n: "Resuelto", status: "invoiced" },
    ] });
    if (u.pathname.endsWith("/packages")) return j({ packages: [{ package_id: "k7", salesorder_number: "COM-OV-04721", date: "2026-11-10", shipment_date: "2026-11-10" }] });
    if (u.pathname.endsWith("/packages/k7")) return j({ package: { line_items: [{ sku: "INS-DES-024", quantity: 1 }] } });
    if (u.pathname.includes("/salesorders/")) {
      detalles.push(u.pathname.split("/").pop()!);
      return j({ salesorder: { custom_fields: [{ api_name: "cf_descripci_n_incidencia", value: "Caja de manga" }],
        line_items: [{ sku: "INS-DES-024", name: "MANGAS", quantity: 2, quantity_packed: 1, rate: 400 }] } });
    }
    return j({ invoices: [] });
  };
  const z = new ZohoClient({ clientId: "c", clientSecret: "s", refreshToken: "r", orgId: "o", fetchFn: fetchFn as typeof fetch, sleep: () => Promise.resolve(), soloLectura: true });
  const l = await leerZoho(z, configReporteDef(), "2026-11-09");
  assertEquals(detalles, ["7"]);
  assertEquals(l.lineas, { ok: true, datos: { "7": [{ sku: "INS-DES-024", nombre: "MANGAS", pedido: 2, enviado: 1, precio: 400 }] } });
  assertEquals(l.descripciones, { ok: true, datos: { "7": "Caja de manga" } });
});

Deno.test("leerZoho: el enviado de las OVs de stock sale de los paquetes enviados hasta el domingo; si un paquete falla, la OV queda sin leer", async () => {
  const pedidos: string[] = [];
  const fetchFn = (url: string | URL | Request) => {
    const u = new URL(String(url));
    if (u.pathname.endsWith("/token")) return Promise.resolve(new Response(JSON.stringify({ access_token: "t", expires_in: 3600 })));
    const j = (b: unknown) => Promise.resolve(new Response(JSON.stringify({ code: 0, ...b as object, page_context: { has_more_page: false } })));
    if (u.pathname.endsWith("/salesorders")) return j({ salesorders: [
      { salesorder_id: "1", salesorder_number: "COM-OV-04765", date: "2026-11-09", customer_name: "X", cf_tipo_de_incidencia: "Sin Stock - Pedido Incompleto", cf_resoluci_n: "En Proceso", status: "invoiced" },
      { salesorder_id: "2", salesorder_number: "COM-OV-04769", date: "2026-11-11", customer_name: "X", cf_tipo_de_incidencia: "Sin Stock - Pedido Incompleto", cf_resoluci_n: "En Proceso", status: "invoiced" },
    ] });
    if (u.pathname.endsWith("/packages")) return j({ packages: [
      { package_id: "p1", salesorder_number: "COM-OV-04765", date: "2026-11-09", shipment_date: "2026-11-10" },
      { package_id: "p2", salesorder_number: "COM-OV-04765", date: "2026-11-17", shipment_date: "2026-11-17" }, // reposición después del domingo
      { package_id: "p3", salesorder_number: "COM-OV-04769", date: "2026-11-11", shipment_date: "2026-11-12" },
    ] });
    if (u.pathname.includes("/packages/")) {
      const id = u.pathname.split("/").pop()!;
      pedidos.push(id);
      if (id === "p3") return Promise.resolve(new Response(JSON.stringify({ code: 57, message: "falla" }), { status: 400 }));
      return j({ package: { line_items: [{ sku: "INS-DES-026", quantity: 1 }] } });
    }
    if (u.pathname.includes("/salesorders/")) return j({ salesorder: { line_items: [
      { sku: "INS-DES-026", name: "Vaso 12 oz", quantity: 2, quantity_packed: 2, quantity_shipped: 2, rate: 2800, product_type: "goods" },
      { sku: "ENV", name: "ENVIO", quantity: 1, rate: 300, product_type: "service" },
    ] } });
    return j({ invoices: [] });
  };
  const z = new ZohoClient({ clientId: "c", clientSecret: "s", refreshToken: "r", orgId: "o", fetchFn: fetchFn as typeof fetch, sleep: () => Promise.resolve(), soloLectura: true });
  const l = await leerZoho(z, configReporteDef(), "2026-11-09");
  assertEquals(pedidos.sort(), ["p1", "p3"]);
  assertEquals(l.lineas, { ok: true, datos: { "1": [{ sku: "INS-DES-026", nombre: "Vaso 12 oz", pedido: 2, enviado: 1, precio: 2800 }] } });
});

/** Zoho de mentira para las guías: lista de envíos y su detalle; lo demás vacío. */
function zohoGuias(envios: Record<string, unknown>[], entregado: (id: string) => string | null, falla = false) {
  const llamadas: string[] = [];
  const j = (b: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify({ code: status === 200 ? 0 : 57, ...b as object, page_context: { has_more_page: false } }), { status }));
  const fetchFn = (url: string | URL | Request) => {
    const u = new URL(String(url));
    if (u.pathname.endsWith("/token")) return j({ access_token: "t", expires_in: 3600 });
    const ruta = u.pathname.replace("/books/v3", "");
    if (ruta === "/shipmentorders") {
      llamadas.push(`lista ${u.searchParams.get("cf_entrega_estimada_start")} ${u.searchParams.get("cf_entrega_estimada_end")}`);
      return falla ? j({ message: "sin permiso" }, 401) : j({ shipmentorders: envios });
    }
    if (ruta.startsWith("/shipmentorders/")) {
      const id = ruta.split("/").pop()!;
      llamadas.push(id);
      const e = entregado(id);
      return e === null ? j({ message: "falla" }, 400) : j({ shipmentorder: { shipment_delivered_date: e } });
    }
    return j({ invoices: [], packages: [], salesorders: [], creditnotes: [] });
  };
  const z = new ZohoClient({ clientId: "c", clientSecret: "s", refreshToken: "r", orgId: "o", fetchFn: fetchFn as typeof fetch, sleep: () => Promise.resolve(), soloLectura: true });
  return { z, llamadas };
}
const envio = (id: string, o: Record<string, unknown> = {}) =>
  ({ shipment_id: id, tracking_number: `GPE${id}`, carrier: "TRES GUERRAS", status: "delivered", cf_entrega_estimada: "18 nov 2026", cf_entrega_estimada_unformatted: "2026-11-18", ...o });

Deno.test("leerZoho: guías de Tres Guerras de la semana con su fecha de entrega, por día", async () => {
  const { z, llamadas } = zohoGuias([envio("1"), envio("2", { tracking_number: "", status: "shipped" })], (id) => (id === "1" ? "2026-11-19 12:00" : ""));
  const l = await leerZoho(z, configReporteDef(), "2026-11-16", () => Promise.resolve());
  assertEquals(l.guias, { ok: true, datos: [
    { guia: "GPE1", paqueteria: "TRES GUERRAS", estimada: "2026-11-18", entregado: "2026-11-19", cancelada: false },
    { guia: "2", paqueteria: "TRES GUERRAS", estimada: "2026-11-18", entregado: "", cancelada: false },
  ] });
  assertEquals(llamadas, ["lista 2026-11-16 2026-11-22", "1", "2"]);
});

Deno.test("leerZoho: no pide el detalle de otras paqueterías, canceladas ni envíos de otra semana", async () => {
  const { z, llamadas } = zohoGuias([
    envio("1", { carrier: "PICK UP" }), envio("2", { status: "void" }), envio("3", { cf_entrega_estimada_unformatted: "2026-11-25" }), envio("4"),
  ], () => "2026-11-18 12:00");
  await leerZoho(z, configReporteDef(), "2026-11-16", () => Promise.resolve());
  assertEquals(llamadas.slice(1), ["4"]);
});

Deno.test("leerZoho: si falla la lista o el detalle de una guía, la sección falla en vez de dar un porcentaje incompleto", async () => {
  const detalle = await leerZoho(zohoGuias([envio("1"), envio("2")], (id) => (id === "1" ? "2026-11-18 12:00" : null)).z, configReporteDef(), "2026-11-16", () => Promise.resolve());
  assertEquals([detalle.guias.ok, detalle.facturas.ok], [false, true]);
  const lista = await leerZoho(zohoGuias([], () => "", true).z, configReporteDef(), "2026-11-16", () => Promise.resolve());
  assertEquals([lista.guias.ok, lista.facturas.ok], [false, true]);
});
