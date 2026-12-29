import { assertEquals } from "@std/assert";
import { calcularReporte, type Lectura } from "./reporte.ts";
import { configReporteDef } from "./config.ts";

const ok = <T>(datos: T) => ({ ok: true as const, datos });
const base: Lectura = { facturas: ok([]), paquetes: ok([]), ovs: ok([]), descripciones: ok({}), lineas: ok({}), notas: ok([]), pendientes: ok([]), guias: ok([]) };

Deno.test("calcularReporte: una lectura fallida solo apaga sus secciones", () => {
  const r = calcularReporte({ ...base, notas: { ok: false, error: "Zoho 429" } }, configReporteDef(), "2026-11-16", "2026-11-23", "2026-11-23T10:00:00Z", null);
  assertEquals(r.notas, { ok: false, error: "Zoho 429" });
  assertEquals(r.ventas.ok, true);
  assertEquals(r.fin, "2026-11-22");
});

Deno.test("calcularReporte: paquetes fallidos apagan surtido y aperturas pero no atención", () => {
  const r = calcularReporte({ ...base, paquetes: { ok: false, error: "x" } }, configReporteDef(), "2026-11-16", "2026-11-23", "t", null);
  assertEquals([r.surtido.ok, r.aperturas.ok, r.atencion.ok], [false, false, true]);
});

Deno.test("calcularReporte: anterior de la foto y valores sin clasificar", () => {
  const r = calcularReporte({
    ...base,
    facturas: ok([{ numero: "F", ov: "", fecha: "2026-11-17", vence: "", cliente: "X", sucursal: "", tipoEnvio: "Nuevo tipo", total: 1, saldo: 0, estado: "paid" }]),
    ovs: ok([{ id: "1", numero: "A", fecha: "2026-11-17", cliente: "X", sucursal: "", tipoEnvio: "Ordinario", incidencia: "Raro", resolucion: "", estado: "open", estadoEnvio: "" }]),
  }, configReporteDef(), "2026-11-16", "2026-11-23", "t", { externos: 266433.05, creditos: 0, interna: 0 });
  assertEquals(r.externos.ok && r.externos.datos.anterior, 266433.05);
  assertEquals(r.sinClasificar, ["Tipo de envío: Nuevo tipo", "Tipo de incidencia: Raro"]);
});

Deno.test("calcularReporte: faltantes falla si fallan las líneas, sin tumbar surtido", () => {
  const r = calcularReporte({ ...base, lineas: { ok: false, error: "Zoho no respondió: x" } }, configReporteDef(), "2026-11-09", "2026-11-17", "2026-11-17T12:00:00Z", null);
  assertEquals(r.faltantes, { ok: false, error: "Zoho no respondió: x" });
  assertEquals(r.surtido.ok, true);
});

Deno.test("calcularReporte: entregas a tiempo desde las guías; si fallan no tumban surtido", () => {
  const guias = ok([{ guia: "G1", paqueteria: "Tres Guerras", estimada: "2026-11-18", entregado: "2026-11-18", cancelada: false }]);
  const r = calcularReporte({ ...base, guias }, configReporteDef(), "2026-11-16", "2026-11-23", "t", null);
  assertEquals(r.entregas, { ok: true, datos: { valor: 1, aTiempo: 1, universo: 1 } });
  const mal = calcularReporte({ ...base, guias: { ok: false, error: "x" } }, configReporteDef(), "2026-11-16", "2026-11-23", "t", null);
  assertEquals([mal.entregas?.ok, mal.surtido.ok], [false, true]);
});
