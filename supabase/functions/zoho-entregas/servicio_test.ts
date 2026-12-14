import { assertEquals } from "@std/assert";
import type { SupabaseClient } from "../_shared/db.ts";
import type { ZohoEntregas } from "./entregar.ts";
import { correoAvisos, modoDe, procesarCola } from "./servicio.ts";

// deno-lint-ignore no-explicit-any
type J = any;
const AHORA = new Date("2026-12-11T18:00:00Z");

/** Base de mentira con lo que usa procesarCola: rpc de tomar, update().eq/in y la lectura de avisos. */
function base(filas: J[]) {
  const tabla = filas.map((f) => ({ estado: "pendiente", avisado_at: null, intentos: 0, error: null, motivo: null, ...f }));
  const db = {
    rpc: (_fn: string, _p: J) => Promise.resolve({ data: tabla.filter((f) => f.estado === "pendiente").map((f) => ({ ...f })), error: null }),
    from: (_t: string) => ({
      update: (cambio: J) => ({
        eq: (_c: string, id: number) => { Object.assign(tabla.find((f) => f.id === id)!, cambio); return Promise.resolve({ error: null }); },
        in: (_c: string, ids: number[]) => { for (const f of tabla) if (ids.includes(f.id)) Object.assign(f, cambio); return Promise.resolve({ error: null }); },
      }),
      select: (_cols: string) => {
        const q: J = {
          _estados: [] as string[],
          in(_c: string, v: string[]) { q._estados = v; return q; },
          is() { return q; },
          order() { return q; },
          limit() { return Promise.resolve({ data: tabla.filter((f) => q._estados.includes(f.estado) && !f.avisado_at), error: null }); },
        };
        return q;
      },
    }),
  };
  return { db: db as unknown as SupabaseClient, tabla };
}

const zohoQueFalla: ZohoEntregas = {
  get: () => Promise.reject(new Error("timeout")),
  post: () => Promise.reject(new Error("no debe escribir")),
};
const zohoEntregada: ZohoEntregas = {
  get: <T>(path: string) => Promise.resolve((path === "/salesorders"
    ? { salesorders: [{ salesorder_id: "SO1", salesorder_number: "COM-OV-1", reference_number: "CMS1", customer_name: "SUCURSALES THE COFFEE-X" }] }
    : { salesorder: { status: "confirmed", line_items: [], packages: [{ package_id: "P", shipment_id: "S", shipment_status: "delivered" }] } }) as T),
  post: () => Promise.reject(new Error("no debe escribir")),
};

function avisos() {
  const enviados: { to: string[]; asunto: string }[] = [];
  return { enviados, avisos: { enviar: (to: string[], asunto: string) => { enviados.push({ to, asunto }); return Promise.resolve(true); } } };
}

Deno.test("modoDe: solo 'real' escribe; lo demás simula", () => {
  assertEquals(modoDe({ zoho_entregas: { modo: "real" } }), "real");
  assertEquals(modoDe({}), "simular");
  assertEquals(modoDe({ zoho_entregas: { modo: "REAL" } }), "simular");
});

Deno.test("procesarCola: Zoho falla → reintento con espera; al sexto intento queda en error y se avisa una vez", async () => {
  const { db, tabla } = base([{ id: 1, folio: "#CMS1", fecha: "2026-12-11", completo: true, diferencias: [], intentos: 0 }]);
  const a = avisos();
  const r1 = await procesarCola(db, zohoQueFalla, { modo: "real", ahora: AHORA, correos: ["c@x"], avisos: a.avisos });
  assertEquals([(r1 as Record<string, unknown>).reintento, tabla[0].estado, tabla[0].intentos], [1, "pendiente", 1]);
  assertEquals(tabla[0].proximo_intento, "2026-12-11T18:15:00.000Z");
  assertEquals(a.enviados.length, 0);
  tabla[0].intentos = 5;
  await procesarCola(db, zohoQueFalla, { modo: "real", ahora: AHORA, correos: ["c@x"], avisos: a.avisos });
  assertEquals(tabla[0].estado, "error");
  assertEquals(a.enviados.length, 1);
  assertEquals(tabla[0].avisado_at, AHORA.toISOString());
  await procesarCola(db, zohoQueFalla, { modo: "real", ahora: AHORA, correos: ["c@x"], avisos: a.avisos });
  assertEquals(a.enviados.length, 1);
});

Deno.test("procesarCola: ya entregada → sin_cambios; pedido sin CMS → omitido sin aviso", async () => {
  const { db, tabla } = base([
    { id: 1, folio: "#CMS1", fecha: "2026-12-11", completo: true, diferencias: [] },
    { id: 2, folio: "PED-AB12", fecha: "2026-12-11", completo: true, diferencias: [] },
  ]);
  const a = avisos();
  const r = await procesarCola(db, zohoEntregada, { modo: "real", ahora: AHORA, correos: ["c@x"], avisos: a.avisos });
  assertEquals([tabla[0].estado, tabla[0].salesorder_number, tabla[1].estado], ["sin_cambios", "COM-OV-1", "omitido"]);
  assertEquals(r.revisadas, 2);
  assertEquals(a.enviados.length, 0);
});

Deno.test("procesarCola en simulación: guarda lo que haría y la fila sigue pendiente 6 h", async () => {
  const z: ZohoEntregas = {
    get: <T>(path: string) => Promise.resolve((path === "/salesorders"
      ? { salesorders: [{ salesorder_id: "SO1", salesorder_number: "COM-OV-1", reference_number: "CMS1", customer_name: "SUCURSALES THE COFFEE-X" }] }
      : { salesorder: { status: "confirmed", line_items: [{ line_item_id: "L1", quantity: 2 }], packages: [] } }) as T),
    post: () => Promise.reject(new Error("no debe escribir")),
  };
  const { db, tabla } = base([{ id: 1, folio: "#CMS1", fecha: "2026-12-11", completo: true, diferencias: [] }]);
  await procesarCola(db, z, { modo: "simular", ahora: AHORA, correos: [], avisos: avisos().avisos });
  assertEquals(tabla[0].estado, "pendiente");
  assertEquals(tabla[0].acciones.map((x: J) => x.tipo), ["crear_paquete", "crear_envio"]);
  assertEquals(tabla[0].proximo_intento, "2026-12-12T00:00:00.000Z");
});

Deno.test("correoAvisos escapa el texto", () => {
  const h = correoAvisos([{ folio: "#CMS1", fecha: "2026-12-11", estado: "error", salesorder_number: null, motivo: null, error: "<b>x</b>" }]);
  assertEquals(h.includes("&lt;b&gt;x&lt;/b&gt;"), true);
});
