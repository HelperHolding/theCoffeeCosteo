import { assertEquals } from "@std/assert";
import { conEstatusVigente, esInactivo, estatusVigente } from "./estatus.ts";
import { estatusVigente as deMinmax } from "../com-minmax/minmax.ts";

Deno.test("estatusVigente: Zoho (zoho_estatus) manda; sin dato de Zoho, el del catálogo", () => {
  assertEquals(estatusVigente({ estatus: "Compra Recurrente", zoho_estatus: "Inactivo" }), "Inactivo");
  assertEquals(estatusVigente({ estatus: "Inactivo", zoho_estatus: "Prueba" }), "Prueba");
  assertEquals(estatusVigente({ estatus: "Compra Unica", zoho_estatus: null }), "Compra Unica");
  assertEquals(estatusVigente({ estatus: null }), "");
  assertEquals(estatusVigente(undefined), "");
});

Deno.test("esInactivo y conEstatusVigente", () => {
  assertEquals(esInactivo({ estatus: "Compra Recurrente", zoho_estatus: "Inactivo" }), true);
  assertEquals(esInactivo({ estatus: "Inactivo", zoho_estatus: "Hasta Agotar Existencias" }), false);
  assertEquals(conEstatusVigente({ sku: "A", estatus: "Inactivo", zoho_estatus: "Prueba" }), { sku: "A", estatus: "Prueba", zoho_estatus: "Prueba" });
  assertEquals(conEstatusVigente({ sku: "B", estatus: null, zoho_estatus: null }).estatus, null);
});

Deno.test("com-minmax usa el mismo helper", () => {
  assertEquals(deMinmax, estatusVigente);
});
