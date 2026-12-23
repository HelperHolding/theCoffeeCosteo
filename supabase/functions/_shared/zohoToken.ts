// supabase/functions/_shared/zohoToken.ts
// Access token de Zoho compartido entre corridas de las Edge Functions (com_zoho_token, solo service role).
// Zoho da como máximo 10 access tokens por refresh token cada 10 minutos: sin compartirlo, navegar semana por semana el
// Reporte semanal y la sincronización de compras (mismo refresh token) agotan el cupo y Zoho responde «Access Denied».
import type { SupabaseClient } from "./db.ts";
import type { CacheToken } from "./zoho.ts";

/** clave: el nombre del secreto del refresh token (nunca el token mismo). */
export function cacheTokenDb(db: SupabaseClient, clave: string): CacheToken {
  return {
    async leer() {
      const { data, error } = await db.from("com_zoho_token").select("token,vence").eq("clave", clave).maybeSingle();
      if (error) throw new Error(error.message);
      return data ? { token: String(data.token), vence: Date.parse(String(data.vence)) } : null;
    },
    async guardar(token, vence) {
      const { error } = await db.from("com_zoho_token").upsert({ clave, token, vence: new Date(vence).toISOString() });
      if (error) throw new Error(error.message);
    },
  };
}
