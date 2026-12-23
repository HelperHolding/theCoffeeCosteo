import { armarCorreo } from '@/lib/soporte/correo';
import { puertaAvisos } from '@/lib/soporte/servidor';
import type { AvisoTomado } from '@/lib/soporte/tipos';
import { configDe } from '@/lib/sucursales/config';
import { URL_PORTAL } from '@/lib/mcp/config';
import { BASE } from '@/lib/ruta';

export const dynamic = 'force-dynamic';

/** Máximo por llamada: n8n corre cada minuto y manda uno por uno. */
const LOTE = 10;

/**
 * n8n toma avisos pendientes del Help Desk: la función los marca «enviando» (FOR UPDATE SKIP LOCKED, sin
 * duplicar) y aquí se arma el correo ya escapado. Responde [{ id, para, asunto, html, texto }].
 */
export async function POST(req: Request): Promise<Response> {
  const p = puertaAvisos(req);
  if ('error' in p) return p.error;
  const r = await p.db.rpc('soporte_tomar_avisos', { p_lote: LOTE });
  if (r.error) return Response.json({ error: 'No se pudo leer la cola' }, { status: 500 });
  const base = `${URL_PORTAL}${BASE}`;
  const avisos = ((r.data ?? []) as AvisoTomado[]).map((a) => {
    const sucursal =
      a.company_id === null ? null : (configDe(a.company_id)?.nombre ?? `Sucursal ${a.company_id}`);
    return { id: a.aviso_id, para: a.para, ...armarCorreo(a, base, sucursal) };
  });
  return Response.json(avisos, { headers: { 'Cache-Control': 'no-store' } });
}
