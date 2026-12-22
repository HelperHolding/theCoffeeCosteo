import { assertEquals } from "@std/assert";
import { configReporteDef } from "./config.ts";
import { calcularFaltantes } from "./faltantes.ts";
import { aLineas } from "./zohoReporte.ts";
import type { Ov, Paquete } from "./tipos.ts";

const ov = (id: string, numero: string, fecha: string, incidencia: string): Ov => ({
  id, numero, fecha, cliente: "RICH COFFEE", sucursal: "Campanario ", tipoEnvio: "Ordinario", incidencia, resolucion: "En Proceso", estado: "invoiced", estadoEnvio: "shipped",
});
const paq = (ov: string, envio: string): Paquete => ({ ov, fecha: envio, envio });
const vaso = { sku: "INS-DES-001", nombre: "12 OZ KRAFT PAPER CUP", pedido: 5, enviado: 1, precio: 1200 };
const manga = { sku: "INS-DES-024", nombre: "MANGAS", pedido: 2, enviado: 2, precio: 400 };

Deno.test("aLineas: max(empacado, enviado), sin líneas sin SKU", () => {
  assertEquals(aLineas({ line_items: [
    { sku: "INS-DES-001", name: "12 OZ KRAFT PAPER CUP", quantity: 5, quantity_packed: 1, quantity_shipped: 0, rate: 1200 },
    { sku: "", name: "Envío", quantity: 1, rate: 300 },
  ] }), [vaso]);
  assertEquals(aLineas({}), []);
});

Deno.test("calcularFaltantes: solo OVs de stock de la semana, solo líneas cortas, fecha de surtido", () => {
  const ovs = [
    ov("1", "COM-OV-04772", "2026-11-10", "Sin Stock - Pedido Incompleto"), // enviada en la semana
    ov("2", "COM-OV-04875", "2026-11-12", "Pedido Incompleto"),             // pickeo: fuera
    ov("3", "COM-OV-04700", "2026-11-03", "Sin Stock - Pedido Incompleto"), // enviada la semana anterior: fuera
    ov("4", "COM-OV-04805", "2026-11-14", "Sin Stock - Pedido Incompleto"), // sin envío, fecha en la semana
  ];
  const paquetes = [paq("COM-OV-04772", "2026-11-11"), paq("COM-OV-04700", "2026-11-04")];
  const f = calcularFaltantes(ovs, paquetes, { "1": [vaso, manga], "4": [manga] }, { "1": "combo vaso 12 oz" }, configReporteDef(), "2026-11-09");
  assertEquals(f, [
    { ov: "COM-OV-04772", sucursal: "Campanario", cliente: "RICH COFFEE", fecha: "2026-11-11", descripcion: "combo vaso 12 oz", lineas: [vaso] },
    { ov: "COM-OV-04805", sucursal: "Campanario", cliente: "RICH COFFEE", fecha: "2026-11-14", descripcion: "", lineas: [] },
  ]);
});
