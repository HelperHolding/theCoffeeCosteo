import { assertEquals, assertRejects } from "@std/assert";
import { FallaEntrega, type FilaEntrega, nota, planear, procesarFila, referenciaDe, siguienteIntento, type ZohoEntregas } from "./entregar.ts";

// deno-lint-ignore no-explicit-any
type J = any;
const AHORA = new Date("2026-12-11T18:00:00Z");
const fila = (x: Partial<FilaEntrega> = {}): FilaEntrega => ({
  id: 1, folio: "#CMS3395", fecha: "2026-12-11", completo: true, diferencias: [], intentos: 0, ...x,
});
const linea = (id: string, q: number, packed = 0, extra: J = {}) => ({
  line_item_id: id, sku: "S" + id, item_type: "inventory", product_type: "goods", quantity: q, quantity_packed: packed, quantity_cancelled: 0, ...extra,
});
const ovLista = (x: J = {}) => ({
  salesorder_id: "SO1", salesorder_number: "COM-OV-05195", reference_number: "CMS3395",
  customer_name: "SUCURSALES THE COFFEE-ESSENTIA", status: "confirmed", ...x,
});

/** Zoho de mentira: responde según la ruta y registra las escrituras. */
function zoho(detalle: J, opts: { lista?: J[]; fallarEn?: string } = {}) {
  const log: string[] = [];
  const z: ZohoEntregas = {
    get<T>(path: string, params?: Record<string, string>) {
      log.push(`GET ${path} ${JSON.stringify(params ?? {})}`);
      if (path === "/salesorders") return Promise.resolve({ salesorders: opts.lista ?? [ovLista()] } as T);
      return Promise.resolve({ salesorder: detalle } as T);
    },
    post<T>(path: string, body: unknown, params?: Record<string, string>) {
      log.push(`POST ${path} ${JSON.stringify(params ?? {})} ${JSON.stringify(body ?? null)}`);
      if (opts.fallarEn && path.startsWith(opts.fallarEn)) return Promise.reject(new Error("Zoho 500"));
      if (path === "/packages") return Promise.resolve({ package: { package_id: "PK9", package_number: "PKG-09999" } } as T);
      if (path === "/shipmentorders") return Promise.resolve({ shipmentorder: { shipment_id: "SH9", shipment_number: "OV4999" } } as T);
      return Promise.resolve({} as T);
    },
  };
  return { z, log, escrituras: () => log.filter((l) => l.startsWith("POST")) };
}

Deno.test("referenciaDe: #CMS → CMS; sin número de Shopify → null", () => {
  assertEquals(referenciaDe("#CMS3395"), "CMS3395");
  assertEquals(referenciaDe("cms12"), "CMS12");
  assertEquals(referenciaDe("PED-ABC123"), null);
  assertEquals(referenciaDe(null), null);
});

Deno.test("planear: sin paquete → paquete con todo, envío y (dentro del envío) entregado", () => {
  const p = planear({ status: "confirmed", line_items: [linea("L1", 2), linea("L2", 1)], packages: [] });
  assertEquals(p.acciones, [
    { tipo: "crear_paquete", lineas: [{ so_line_item_id: "L1", quantity: 2 }, { so_line_item_id: "L2", quantity: 1 }] },
    { tipo: "crear_envio", paquetes: [] },
  ]);
});

Deno.test("planear: empaque parcial previo → solo lo que falta; ignora servicios y cancelado", () => {
  const p = planear({
    status: "confirmed",
    line_items: [linea("L1", 6, 4), linea("L2", 1, 1), linea("L3", 3, 0, { quantity_cancelled: 3 }), linea("L4", 1, 0, { item_type: "service", product_type: "service" })],
    packages: [{ package_id: "P1", shipment_id: "", status: "not_shipped" }],
  });
  assertEquals(p.acciones, [
    { tipo: "crear_paquete", lineas: [{ so_line_item_id: "L1", quantity: 2 }] },
    { tipo: "crear_envio", paquetes: ["P1"] },
  ]);
});

Deno.test("planear: paquete y envío ya existen sin entregar → solo marcar entregado (una vez por envío)", () => {
  const p = planear({
    status: "confirmed",
    line_items: [linea("L1", 2, 2)],
    packages: [
      { package_id: "P1", shipment_id: "S1", shipment_number: "OV1", shipment_status: "shipped" },
      { package_id: "P2", shipment_id: "S1", shipment_number: "OV1", shipment_status: "shipped" },
    ],
  });
  assertEquals(p.acciones, [{ tipo: "marcar_entregado", shipment_id: "S1", shipment_number: "OV1" }]);
});

Deno.test("planear: como COM-OV-05195 el 11-dic (todo entregado a mano) → nada que hacer", () => {
  const p = planear({
    status: "invoiced",
    line_items: [linea("L1", 6, 6)],
    packages: [{ package_id: "P", shipment_id: "S", shipment_status: "delivered", status: "delivered" }],
  });
  assertEquals(p, { acciones: [] });
});

Deno.test("planear: anulada o borrador → omitir", () => {
  assertEquals(planear({ status: "void", line_items: [linea("L1", 1)] }).omitir !== undefined, true);
  assertEquals(planear({ status: "draft", line_items: [linea("L1", 1)] }).omitir !== undefined, true);
});

Deno.test("procesarFila real: crea paquete con fecha de recepción, envío PICK UP con ese paquete y lo marca entregado", async () => {
  const { z, escrituras } = zoho({ status: "confirmed", line_items: [linea("L1", 2)], packages: [] });
  const r = await procesarFila(z, fila(), true, AHORA);
  assertEquals(r.estado, "hecho");
  const w = escrituras();
  assertEquals(w.length, 3);
  assertEquals(w[0].startsWith(`POST /packages {"salesorder_id":"SO1"} {"date":"2026-12-11","line_items":[{"so_line_item_id":"L1","quantity":2}]`), true);
  assertEquals(w[1].startsWith(`POST /shipmentorders {"package_ids":"PK9","salesorder_id":"SO1"} {"date":"2026-12-11","delivery_method":"PICK UP","tracking_number":""`), true);
  assertEquals(w[2], "POST /shipmentorders/SH9/status/delivered {} null");
  if (r.estado === "hecho") assertEquals(r.acciones.map((a) => a.tipo), ["crear_paquete", "crear_envio", "marcar_entregado"]);
});

Deno.test("procesarFila: ya entregada → sin_cambios y ninguna escritura", async () => {
  const { z, escrituras } = zoho({ status: "invoiced", line_items: [linea("L1", 1, 1)], packages: [{ package_id: "P", shipment_id: "S", shipment_status: "delivered" }] });
  const r = await procesarFila(z, fila(), true, AHORA);
  assertEquals(r.estado, "sin_cambios");
  assertEquals(escrituras().length, 0);
});

Deno.test("procesarFila simulada: dice qué haría y no escribe", async () => {
  const { z, escrituras } = zoho({ status: "confirmed", line_items: [linea("L1", 2)], packages: [] });
  const r = await procesarFila(z, fila(), false, AHORA);
  assertEquals(r.estado, "simulado");
  assertEquals(escrituras().length, 0);
});

Deno.test("procesarFila: sin folio CMS u OV de otro cliente o duplicada → omitido (sin escribir)", async () => {
  const a = await procesarFila(zoho({}).z, fila({ folio: "PED-ABC" }), true, AHORA);
  assertEquals([a.estado, a.estado === "omitido" && a.avisar], ["omitido", false]);
  const otro = zoho({}, { lista: [ovLista({ customer_name: "DEBORAH XIMENA" })] });
  const b = await procesarFila(otro.z, fila(), true, AHORA);
  assertEquals([b.estado, b.estado === "omitido" && b.avisar], ["omitido", true]);
  const dos = zoho({}, { lista: [ovLista(), ovLista({ salesorder_id: "SO2", salesorder_number: "COM-OV-2" })] });
  assertEquals((await procesarFila(dos.z, fila(), true, AHORA)).estado, "omitido");
  assertEquals(otro.escrituras().length + dos.escrituras().length, 0);
});

Deno.test("procesarFila: la búsqueda solo acepta la referencia exacta y no anulada", async () => {
  const { z } = zoho({ status: "confirmed", line_items: [linea("L1", 1, 1)], packages: [{ shipment_id: "S", shipment_status: "delivered" }] }, {
    lista: [ovLista({ salesorder_id: "X", status: "void" }), ovLista()],
  });
  assertEquals((await procesarFila(z, fila(), true, AHORA)).estado, "sin_cambios");
});

Deno.test("procesarFila: recepción de hace más de 30 días → omitido", async () => {
  const r = await procesarFila(zoho({}).z, fila({ fecha: "2026-10-01" }), true, AHORA);
  assertEquals(r.estado, "omitido");
});

Deno.test("procesarFila: OV que aún no aparece → FallaEntrega (se reintenta)", async () => {
  await assertRejects(() => procesarFila(zoho({}, { lista: [] }).z, fila(), true, AHORA), FallaEntrega, "No hay OV");
});

Deno.test("procesarFila: si falla el envío, la falla lleva el paquete ya creado; el reintento no lo duplica", async () => {
  const primero = zoho({ status: "confirmed", line_items: [linea("L1", 2)], packages: [] }, { fallarEn: "/shipmentorders" });
  const e = await assertRejects(() => procesarFila(primero.z, fila(), true, AHORA), FallaEntrega);
  assertEquals((e as FallaEntrega).acciones.map((a) => a.tipo), ["crear_paquete"]);
  assertEquals((e as FallaEntrega).salesorder, { id: "SO1", numero: "COM-OV-05195" });
  // Reintento: Zoho ya tiene el paquete (sin envío) → solo envío y entregado.
  const luego = zoho({ status: "confirmed", line_items: [linea("L1", 2, 2)], packages: [{ package_id: "PK9", shipment_id: "" }] });
  await procesarFila(luego.z, fila(), true, AHORA);
  const w = luego.escrituras();
  assertEquals(w.length, 2);
  assertEquals(w[0].startsWith(`POST /shipmentorders {"package_ids":"PK9"`), true);
});

Deno.test("nota: dice el folio y, si fue parcial, las diferencias", () => {
  assertEquals(nota(fila()), "Entregado según la recepción de la sucursal en el portal (#CMS3395, 2026-12-11).");
  const t = nota(fila({ completo: false, diferencias: [{ sku: "INS-CAF-003", pedido: 6, recibido: 5 }] }));
  assertEquals(t.endsWith("La sucursal reportó diferencias: INS-CAF-003: pedido 6, recibido 5"), true);
});

Deno.test("siguienteIntento: 15, 30, 60 min… con tope de 12 h", () => {
  const min = (i: number) => (siguienteIntento(i, AHORA).getTime() - AHORA.getTime()) / 60_000;
  assertEquals([min(1), min(2), min(3), min(10)], [15, 30, 60, 720]);
});
