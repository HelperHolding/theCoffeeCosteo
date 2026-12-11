// supabase/functions/zoho-entregas/index.ts
import { autorizado } from "../_shared/acceso.ts";
import { enviarCorreo } from "../_shared/correo.ts";
import { admin, lanzar, leerConfig, registrar, responder } from "../_shared/db.ts";
import { zohoDesdeEnv } from "../_shared/zoho.ts";
import { CORREOS_DEFECTO, modoDe, procesarCola } from "./servicio.ts";

// Recepción en el portal → paquete y envío entregados en Zoho. La llaman la recepción (al momento) y el cron (reintentos).
// Token propio (ZOHO_ENTREGAS_REFRESH_TOKEN), con permisos de órdenes de venta; sin tocar el de OCs ni el de reportes.
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return responder(null);
  if (!autorizado(req)) return responder({ ok: false, error: "No autorizado" }, 401);
  await req.json().catch(() => ({}));
  const db = admin();
  return lanzar(() => registrar(db, "zoho-entregas", async () => {
    const config = await leerConfig(db);
    const modo = modoDe(config);
    const correos: string[] = Array.isArray(config?.auto?.correos) && config.auto.correos.length ? config.auto.correos : CORREOS_DEFECTO;
    // En simulación el cliente solo lee: aunque el código intentara escribir, no llegaría a Zoho.
    const z = zohoDesdeEnv({ tokenVar: "ZOHO_ENTREGAS_REFRESH_TOKEN", ...(modo === "real" ? {} : { soloLectura: true }) });
    return procesarCola(db, z, {
      modo, ahora: new Date(), correos,
      avisos: { enviar: (to, asunto, html) => enviarCorreo(to, asunto, html, "Entregas en Zoho") },
    });
  }));
});
