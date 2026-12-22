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

Deno.test("aLineas: enviado = lo que salió en paquetes de la semana; sin servicios ni líneas sin SKU", () => {
  const so = { line_items: [
    { sku: "INS-DES-001", name: "12 OZ KRAFT PAPER CUP", quantity: 5, quantity_packed: 5, quantity_shipped: 5, rate: 1200, product_type: "goods" },
    { sku: "ENV", name: "ENVIO", quantity: 1, rate: 300, product_type: "service" },
    { sku: "", name: "Nota", quantity: 1, rate: 0 },
  ] };
  // Hoy Zoho marca todo empacado (se repuso después): manda lo que salió hasta el domingo.
  assertEquals(aLineas(so, new Map([["INS-DES-001", 1]])), [vaso]);
  assertEquals(aLineas(so, new Map()), [{ ...vaso, enviado: 0 }]);
  // Sin mapa de paquetes: lo empacado/enviado de la línea.
  assertEquals(aLineas(so), [{ ...vaso, enviado: 5 }]);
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
    { ov: "COM-OV-04772", sucursal: "Campanario", cliente: "RICH COFFEE", fecha: "2026-11-11", descripcion: "combo vaso 12 oz", leido: true, lineas: [vaso] },
    { ov: "COM-OV-04805", sucursal: "Campanario", cliente: "RICH COFFEE", fecha: "2026-11-14", descripcion: "", leido: true, lineas: [] },
  ]);
  // OV de stock cuyo detalle no se pudo leer: leido false, no «sin diferencia».
  const g = calcularFaltantes(ovs, paquetes, { "1": [vaso] }, {}, configReporteDef(), "2026-11-09");
  assertEquals(g.map((x) => [x.ov, x.leido]), [["COM-OV-04772", true], ["COM-OV-04805", false]]);
});
