import { assertEquals } from "@std/assert";
import { cacheTokenDb } from "./zohoToken.ts";
import type { SupabaseClient } from "./db.ts";

// Base falsa con lo que usa cacheTokenDb: select().eq().maybeSingle() y upsert().
function falsa(fila: Record<string, unknown> | null, error: unknown = null) {
  const log: unknown[] = [];
  const db = {
    from: (tabla: string) => ({
      select: (cols: string) => ({ eq: (c: string, v: string) => ({ maybeSingle: () => { log.push(["select", tabla, cols, c, v]); return Promise.resolve({ data: fila, error }); } }) }),
      upsert: (x: unknown) => { log.push(["upsert", tabla, x]); return Promise.resolve({ error }); },
    }),
  } as unknown as SupabaseClient;
  return { db, log };
}

Deno.test("cacheTokenDb lee el token guardado de esa clave y guarda con upsert", async () => {
  const { db, log } = falsa({ token: "C1", vence: "2026-12-22T04:00:00.000Z" });
  const c = cacheTokenDb(db, "ZOHO_REPORTE_REFRESH_TOKEN");
  assertEquals(await c.leer(), { token: "C1", vence: Date.parse("2026-12-22T04:00:00.000Z") });
  await c.guardar("T2", Date.parse("2026-12-22T05:00:00.000Z"));
  assertEquals(log, [
    ["select", "com_zoho_token", "token,vence", "clave", "ZOHO_REPORTE_REFRESH_TOKEN"],
    ["upsert", "com_zoho_token", { clave: "ZOHO_REPORTE_REFRESH_TOKEN", token: "T2", vence: "2026-12-22T05:00:00.000Z" }],
  ]);
});

Deno.test("cacheTokenDb: sin fila es null; un error de la base se lanza (el cliente sigue con un token propio)", async () => {
  assertEquals(await cacheTokenDb(falsa(null).db, "k").leer(), null);
  let lanzo = false;
  try { await cacheTokenDb(falsa(null, { message: "no existe la tabla" }).db, "k").leer(); } catch { lanzo = true; }
  assertEquals(lanzo, true);
});
