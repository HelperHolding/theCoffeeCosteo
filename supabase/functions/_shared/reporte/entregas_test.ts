import { assertEquals } from "@std/assert";
import { calcularEntregas } from "./entregas.ts";
import type { Guia } from "./tipos.ts";

const LUNES = "2026-12-14";
const guia = (x: Partial<Guia>): Guia => ({ guia: "G1", paqueteria: "Tres Guerras", estimada: "2026-12-16", entregado: "2026-12-16", cancelada: false, ...x });
const calc = (gs: Guia[], corte = "2026-12-29") => calcularEntregas(gs, LUNES, corte);

Deno.test("entregas: a tiempo si se entregó el día prometido o antes; tarde si fue después", () => {
  assertEquals(calc([
    guia({ guia: "A", entregado: "2026-12-15" }), guia({ guia: "B" }), guia({ guia: "C", entregado: "2026-12-17" }),
  ]), { valor: 2 / 3, aTiempo: 2, universo: 3 });
});

Deno.test("entregas: una guía vencida sin fecha de entrega cuenta como no cumplida", () => {
  assertEquals(calc([guia({ guia: "A" }), guia({ guia: "B", entregado: "" })]), { valor: 0.5, aTiempo: 1, universo: 2 });
});

Deno.test("entregas: la semana la define la entrega estimada, de lunes a domingo", () => {
  assertEquals(calc([
    guia({ guia: "A", estimada: "2026-12-13" }), guia({ guia: "B", estimada: "2026-12-14" }),
    guia({ guia: "C", estimada: "2026-12-20" }), guia({ guia: "D", estimada: "2026-12-21" }), guia({ guia: "E", estimada: "" }),
  ]).universo, 2);
});

Deno.test("entregas: en la semana en curso solo entran las guías cuya fecha prometida ya pasó", () => {
  assertEquals(calc([
    guia({ guia: "A", estimada: "2026-12-15", entregado: "2026-12-15" }),
    guia({ guia: "B", estimada: "2026-12-16", entregado: "" }), guia({ guia: "C", estimada: "2026-12-18", entregado: "" }),
  ], "2026-12-16"), { valor: 1, aTiempo: 1, universo: 1 });
});

Deno.test("entregas: una guía con varios paquetes cuenta una vez y se cumple cuando llega el último", () => {
  assertEquals(calc([guia({}), guia({ guia: " g1 ", entregado: "2026-12-18" })]), { valor: 0, aTiempo: 0, universo: 1 });
  assertEquals(calc([guia({}), guia({ entregado: "" })]), { valor: 0, aTiempo: 0, universo: 1 });
  assertEquals(calc([guia({ guia: "GPE00518353" }), guia({ guia: "G P E 0 0 5 1 8 3 5 3" })]).universo, 1); // así se captura a veces en Zoho
  assertEquals(calc([guia({}), guia({})]), { valor: 1, aTiempo: 1, universo: 1 });
});

Deno.test("entregas: fuera pick up, otras paqueterías y canceladas", () => {
  assertEquals(calc([
    guia({ guia: "A", paqueteria: "TRESGUERRAS" }), guia({ guia: "B", paqueteria: "Pick up" }), guia({ guia: "C", paqueteria: "DHL" }),
    guia({ guia: "D", paqueteria: "" }), guia({ guia: "E", cancelada: true }),
  ]).universo, 1);
});

Deno.test("entregas: sin guías en la semana no hay porcentaje", () => {
  assertEquals(calc([]), { valor: null, aTiempo: 0, universo: 0 });
});
