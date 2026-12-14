// Prueba controlada de zoho-entregas contra Zoho, sin base ni despliegue (docs/migracion/comercializadora.md §18).
//   deno run --config supabase/functions/deno.json --allow-net --allow-read=.env.local scripts/zoho-entregas/probar.ts CMS3469 [--fecha 2026-12-12] [--aplicar]
// Sin --aplicar solo lee: imprime la OV y lo que se haría. Con --aplicar escribe en Zoho EXACTAMENTE lo mismo que la
// función (procesarFila) y vuelve a leer la OV para mostrar cómo quedó.
// Lee de .env.local: ZOHO_CLIENT_ID, ZOHO_CLIENT_SECRET, ZOHO_ENTREGAS_REFRESH_TOKEN y ZOHO_ORG_ID (o 891749429).
// Nunca imprime secretos.
import { ZohoClient } from "../../supabase/functions/_shared/zoho.ts";
import { type FilaEntrega, planear, procesarFila } from "../../supabase/functions/zoho-entregas/entregar.ts";

const env = new Map<string, string>();
for (const l of (await Deno.readTextFile(".env.local")).split(/\r?\n/)) {
  const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(l);
  if (m && m[2]) env.set(m[1], m[2].replace(/^["']|["']$/g, ""));
}
const falta = ["ZOHO_CLIENT_ID", "ZOHO_CLIENT_SECRET", "ZOHO_ENTREGAS_REFRESH_TOKEN"].filter((k) => !env.get(k));
if (falta.length) {
  console.error(`Falta en .env.local: ${falta.join(", ")}`);
  Deno.exit(1);
}

const args = [...Deno.args];
const aplicar = args.includes("--aplicar");
const iFecha = args.indexOf("--fecha");
const hoy = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Mexico_City" }).format(new Date());
const fecha = iFecha >= 0 ? args[iFecha + 1] : hoy;
const ref = args.find((a) => /^#?CMS\d+$/i.test(a));
if (!ref || !/^\d{4}-\d{2}-\d{2}$/.test(fecha ?? "")) {
  console.error("Uso: probar.ts CMS#### [--fecha AAAA-MM-DD] [--aplicar]");
  Deno.exit(1);
}

const z = new ZohoClient({
  clientId: env.get("ZOHO_CLIENT_ID")!, clientSecret: env.get("ZOHO_CLIENT_SECRET")!,
  refreshToken: env.get("ZOHO_ENTREGAS_REFRESH_TOKEN")!, orgId: env.get("ZOHO_ORG_ID") ?? "891749429",
  soloLectura: !aplicar,
});

// deno-lint-ignore no-explicit-any
type J = any;
async function mostrar(titulo: string) {
  const l = ((await z.get<J>("/salesorders", { reference_number: ref!.replace("#", "").toUpperCase() })).salesorders ?? []) as J[];
  console.log(`\n== ${titulo}: ${l.length} OV(s) con la referencia`);
  for (const o of l) {
    const so = (await z.get<J>(`/salesorders/${o.salesorder_id}`)).salesorder;
    console.log(`${so.salesorder_number} · ${so.customer_name} · estado ${so.status} · envío ${so.shipped_status || "-"}`);
    for (const p of so.packages ?? [])
      console.log(`  ${p.package_number} (${p.date}) → ${p.shipment_number || "sin envío"} ${p.shipment_status || p.status} ${p.shipment_order?.shipment_delivered_date ?? ""}`);
    const plan = planear(so);
    console.log(`  plan: ${plan.omitir ?? (plan.acciones.length ? JSON.stringify(plan.acciones) : "nada que hacer")}`);
  }
}

await mostrar("Antes");
const fila: FilaEntrega = { id: 0, folio: ref.startsWith("#") ? ref : `#${ref}`, fecha, completo: true, diferencias: [], intentos: 0 };
const r = await procesarFila(z, fila, aplicar, new Date());
console.log(`\n== Resultado (${aplicar ? "APLICADO en Zoho" : "simulación, nada se escribió"}, fecha ${fecha}):`);
console.log(JSON.stringify(r, null, 2));
if (aplicar) await mostrar("Después");
console.log(`\nLlamadas a Zoho: ${z.llamadas}`);
