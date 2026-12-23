import { assertEquals } from "@std/assert";
import { armarChoque, ocQueCubria, type ComprasChoque } from "./choque.ts";
import type { FaltanteOv } from "../reporte/tipos.ts";
import type { OcT } from "../compras/tablero.ts";

const oc = (id: string, folio: string, emision: string, arribo: string | null, extra: Partial<OcT> = {}): OcT => ({
  zoho_po_id: id, folio, proveedor: "CESAR ALEJANDRO CHAVEZ", comprador: "Victor Palazuelos", emision, arribo,
  estado: "issued", received_status: "partially_received", monto_ins: 0, por_categoria: {}, es_registro: false, ...extra,
});
const base = (x: Partial<ComprasChoque> = {}): ComprasChoque => ({
  ocs: [oc("1266", "COM-OC-01266", "2026-10-01", "2026-10-15")],
  recepciones: [{ zoho_po_id: "1266", fecha: "2026-10-28", monto: 1, por_categoria: {} }],
  lineas: [{ zoho_po_id: "1266", sku: "INS-DES-001", nombre: "12 OZ KRAFT PAPER CUP", pendiente: 23 }],
  leadTimes: { "INS-DES-001": { dias: 60, omision: false }, "INS-DES-025": { dias: 15, omision: false } },
  ...x,
});
const falt = (ov: string, sucursal: string, fecha: string, sku: string, pedido: number, enviado: number, precio = 1000): FaltanteOv => ({
  ov, sucursal, cliente: "C", fecha, descripcion: "", leido: true, lineas: [{ sku, nombre: sku, pedido, enviado, precio }],
});
const REC = { "INS-DES-001": "Compra Recurrente", "INS-DES-025": "Compra Recurrente", "EQ-DEL-003": "Prueba" };

Deno.test("ocQueCubria: pendiente al día del surtido; recibida después; recibida antes no; sin recepciones y sin pendiente no", () => {
  const c = base();
  assertEquals(ocQueCubria("INS-DES-001", "2026-11-11", c, null), { folio: "COM-OC-01266", proveedor: "CESAR ALEJANDRO CHAVEZ", emision: "2026-10-01", arribo: "2026-10-15", atraso: 27 });
  // Ya recibida completa: cubría solo si su primera recepción fue después del surtido.
  const recibida = base({ lineas: [{ zoho_po_id: "1266", sku: "INS-DES-001", nombre: "x", pendiente: 0 }] });
  assertEquals(ocQueCubria("INS-DES-001", "2026-10-20", recibida, null)?.folio, "COM-OC-01266");
  assertEquals(ocQueCubria("INS-DES-001", "2026-11-11", recibida, null), null);
  // Recibida completa pero sin recepciones guardadas: no queda «pendiente para siempre».
  assertEquals(ocQueCubria("INS-DES-001", "2026-11-11", { ...recibida, recepciones: [] }, null), null);
  // Emitida después del surtido, de registro, borrador o cerrada a mano con pendiente: no cubre.
  assertEquals(ocQueCubria("INS-DES-001", "2026-09-30", c, null), null);
  for (const x of [{ es_registro: true }, { estado: "draft" }, { estado: "closed" }] as Partial<OcT>[])
    assertEquals(ocQueCubria("INS-DES-001", "2026-11-11", base({ ocs: [oc("1266", "COM-OC-01266", "2026-10-01", "2026-10-15", x)] }), null), null);
});

Deno.test("ocQueCubria: varias OCs gana el arribo más próximo; sin arribo usa emisión + lead time", () => {
  const c = base({
    ocs: [oc("1266", "COM-OC-01266", "2026-10-01", "2026-10-15"), oc("1497", "COM-OC-01497", "2026-11-01", "2027-01-10"), oc("1500", "COM-OC-01500", "2026-11-05", null)],
    lineas: [
      { zoho_po_id: "1266", sku: "INS-DES-001", nombre: "x", pendiente: 23 },
      { zoho_po_id: "1497", sku: "INS-DES-001", nombre: "x", pendiente: 293 },
      { zoho_po_id: "1500", sku: "INS-DES-025", nombre: "y", pendiente: 10 },
    ],
  });
  assertEquals(ocQueCubria("INS-DES-001", "2026-11-11", c, null)?.folio, "COM-OC-01266");
  assertEquals(ocQueCubria("INS-DES-025", "2026-11-11", c, { dias: 15, omision: false }), { folio: "COM-OC-01500", proveedor: "CESAR ALEJANDRO CHAVEZ", emision: "2026-11-05", arribo: "2026-11-20", atraso: 0 });
});

Deno.test("armarChoque: las cuatro causas, filas por SKU, conteo y sin detalle (semana 9–15 nov)", () => {
  const c = base({ lineas: [...base().lineas, { zoho_po_id: "1266", sku: "INS-DES-025", nombre: "240 ML", pendiente: 0 }] });
  // OC emitida antes del surtido con arribo posterior: «se pidió tarde».
  c.ocs.push(oc("1600", "COM-OC-01600", "2026-11-08", "2026-11-25"));
  c.lineas.push({ zoho_po_id: "1600", sku: "INS-BEB-039", nombre: "STEVIA", pendiente: 5 });
  const sinDetalle: FaltanteOv = { ov: "COM-OV-04828", sucursal: "Satélite", cliente: "C", fecha: "2026-11-12", descripcion: "Caja de manga", leido: true, lineas: [] };
  const ch = armarChoque([
    falt("COM-OV-04765", "Ciudad Juárez", "2026-11-11", "INS-DES-001", 5, 1),
    falt("COM-OV-04771", "Ávila Camacho", "2026-11-11", "INS-DES-001", 5, 1),
    falt("COM-OV-04790", "Galerías Metepec", "2026-11-12", "INS-DES-025", 5, 4),
    falt("COM-OV-04769", "Malecón Cancún", "2026-11-11", "INS-BEB-039", 1, 0, 300),
    falt("COM-OV-04758", "Costera Acapulco", "2026-11-10", "EQ-DEL-003", 1, 0, 800),
    falt("COM-OV-04900", "X", "2026-11-10", "SKU-NUEVO", 1, 0, 50),
    sinDetalle,
  ], c, { ...REC, "INS-BEB-039": "Compra Recurrente" });
  assertEquals(ch.filas.map((f) => [f.sku, f.causa, f.ovs.length, f.sucursales, f.pedido, f.enviado, f.monto]), [
    ["INS-DES-001", "atrasado", 2, 2, 10, 2, 8000],
    ["INS-DES-025", "no_pedido", 1, 1, 5, 4, 1000],
    ["EQ-DEL-003", "fuera", 1, 1, 1, 0, 800],
    ["INS-BEB-039", "tarde", 1, 1, 1, 0, 300],
    ["SKU-NUEVO", "fuera", 1, 1, 1, 0, 50],
  ]);
  assertEquals(ch.filas[0].oc?.folio, "COM-OC-01266");
  assertEquals(ch.filas[0].leadTime, { dias: 60, omision: false });
  assertEquals(ch.filas.find((f) => f.sku === "SKU-NUEVO")?.leadTime, null);
  assertEquals(ch.conteo, [
    { causa: "atrasado", ovs: 2, monto: 8000 }, { causa: "tarde", ovs: 1, monto: 300 },
    { causa: "fuera", ovs: 2, monto: 850 }, { causa: "no_pedido", ovs: 1, monto: 1000 },
  ]);
  assertEquals(ch.sinDetalle, [sinDetalle]);
});

Deno.test("armarChoque: un SKU con dos causas en la semana toma la de más venta no surtida", () => {
  const c = base();
  const ch = armarChoque([
    falt("A", "S1", "2026-11-11", "INS-DES-001", 2, 1),                 // atrasado, $1,000
    falt("B", "S2", "2026-09-20", "INS-DES-001", 5, 0),                 // antes de emitir la OC: no se pidió, $5,000
  ], c, REC);
  assertEquals(ch.filas[0].causa, "no_pedido");
  assertEquals(ch.filas[0].ovs.map((o) => o.causa), ["no_pedido", "atrasado"]);
});

Deno.test("ocQueCubria con historial: la OC ya recibida y fuera de com_zoho_oc_lineas sigue explicando la semana pasada", () => {
  // COM-OC-01266 ya se recibió y su línea se borró de las abiertas; el historial guarda lo pedido y lo recibido por fecha.
  const h = (recibido: { zoho_po_id: string; fecha: string; skus: Record<string, number> }[], extra: Partial<OcT> = {}) => base({
    ocs: [oc("1266", "COM-OC-01266", "2026-10-01", "2026-10-15", extra)],
    lineas: [],
    historial: { lineas: { "1266": [{ sku: "INS-DES-001", cantidad: 23, recibida: 23 }] }, recibido },
  });
  const completa = h([{ zoho_po_id: "1266", fecha: "2026-10-28", skus: { "INS-DES-001": 23 } }]);
  assertEquals(ocQueCubria("INS-DES-001", "2026-10-20", completa, null)?.atraso, 5);
  assertEquals(ocQueCubria("INS-DES-001", "2026-11-11", completa, null), null);
  // Recepción parcial antes del surtido: aún faltaban 13 ese día.
  const parcial = h([{ zoho_po_id: "1266", fecha: "2026-10-28", skus: { "INS-DES-001": 10 } }, { zoho_po_id: "1266", fecha: "2026-11-20", skus: { "INS-DES-001": 13 } }]);
  assertEquals(ocQueCubria("INS-DES-001", "2026-11-11", parcial, null)?.folio, "COM-OC-01266");
  // Lo recibido de otro SKU no cuenta; la OC sin ese SKU no cubre.
  assertEquals(ocQueCubria("INS-DES-025", "2026-10-20", completa, null), null);
  // Cerrada a mano con faltante y sin recepciones después del surtido: no cubre.
  assertEquals(ocQueCubria("INS-DES-001", "2026-11-11", h([{ zoho_po_id: "1266", fecha: "2026-10-28", skus: { "INS-DES-001": 10 } }], { estado: "closed" }), null), null);
  // OC sin historial todavía (antes de releer las OCs): se usa la línea abierta como antes.
  const mixto = base({ historial: { lineas: {}, recibido: [] } });
  assertEquals(ocQueCubria("INS-DES-001", "2026-11-11", mixto, null)?.folio, "COM-OC-01266");
});
