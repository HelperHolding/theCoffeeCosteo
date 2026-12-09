import { decodificar } from './metas';

/** Lector de variables de entorno (process.env en el portal, .env.local en los scripts). */
export type LeerEnv = (clave: string) => string | undefined;

const WORKSPACE = 'https://analyticsapi.zoho.com/restapi/v2/bulk/workspaces/2958916000000074002';
const ORG = '862256713';

/**
 * Export asíncrono por SQL de Zoho Analytics, solo lectura (solo SELECT; tres rutas GET), con el token propio de
 * Analytics (ZOHO_ANALYTICS_REFRESH_TOKEN) y la app de Zoho (ZOHO_CLIENT_ID / ZOHO_CLIENT_SECRET). Nunca devuelve ni
 * registra tokens: los errores solo llevan el código y la ruta.
 */
export async function exportarAnalytics(
  sql: string,
  leer: LeerEnv,
  o: {
    esperar?: (ms: number) => Promise<void>;
    /** Hora límite (ms epoch): pasada, se deja de esperar el export (las funciones de Vercel tienen tope). */
    hasta?: number;
  } = {},
): Promise<string> {
  const esperar = o.esperar ?? ((ms: number) => new Promise<void>((ok) => setTimeout(ok, ms)));
  const hasta = o.hasta ?? Number.POSITIVE_INFINITY;
  if (!/^\s*select\s/i.test(sql)) throw new Error('Solo SELECT');
  for (const k of ['ZOHO_CLIENT_ID', 'ZOHO_CLIENT_SECRET', 'ZOHO_ANALYTICS_REFRESH_TOKEN'])
    if (!leer(k)) throw new Error(`Falta ${k}`);
  const token = (await (
    await fetch(`${leer('ZOHO_ACCOUNTS_URL') || 'https://accounts.zoho.com'}/oauth/v2/token`, {
      method: 'POST',
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        refresh_token: leer('ZOHO_ANALYTICS_REFRESH_TOKEN')!,
        client_id: leer('ZOHO_CLIENT_ID')!,
        client_secret: leer('ZOHO_CLIENT_SECRET')!,
      }),
    })
  ).json()) as { access_token?: string; error?: string };
  if (!token.access_token)
    throw new Error(`No se pudo renovar el token de Analytics (${token.error ?? 'sin respuesta'})`);
  const get = async (ruta: string, config?: object) => {
    await esperar(1100); // < 60 llamadas por minuto
    const res = await fetch(
      `${WORKSPACE}${ruta}${config ? `?CONFIG=${encodeURIComponent(JSON.stringify(config))}` : ''}`,
      { headers: { Authorization: `Zoho-oauthtoken ${token.access_token}`, 'ZANALYTICS-ORGID': ORG } },
    );
    if (!res.ok) throw new Error(`Zoho ${res.status} en ${ruta}: ${(await res.text()).slice(0, 300)}`);
    return res;
  };
  const job = (
    (await (await get('/data', { sqlQuery: sql, responseFormat: 'csv' })).json()) as {
      data?: { jobId?: string };
    }
  ).data?.jobId;
  if (!job) throw new Error('Zoho no devolvió jobId');
  for (let i = 0; i < 90 && Date.now() < hasta; i++) {
    const estado =
      ((await (await get(`/exportjobs/${job}`)).json()) as { data?: { jobStatus?: string } }).data
        ?.jobStatus ?? '';
    if (/COMPLETED/i.test(estado))
      return decodificar(await (await get(`/exportjobs/${job}/data`)).arrayBuffer());
    if (/ERROR|FAIL/i.test(estado)) throw new Error(`El export de Zoho falló: ${estado}`);
    await esperar(2000);
  }
  throw new Error('El export de Zoho no terminó a tiempo');
}
