import { puertaAvisos } from '@/lib/soporte/servidor';

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** n8n reporta cómo le fue a un aviso: { id, ok, error? }. Fallido → reintento a los 10 min; al 5.º, fallido. */
export async function POST(req: Request): Promise<Response> {
  const p = puertaAvisos(req);
  if ('error' in p) return p.error;
  const cuerpo = (await req.json().catch(() => null)) as {
    id?: unknown;
    ok?: unknown;
    error?: unknown;
  } | null;
  if (!cuerpo || typeof cuerpo.id !== 'string' || !UUID.test(cuerpo.id) || typeof cuerpo.ok !== 'boolean')
    return Response.json({ error: 'Se espera { id, ok, error? }' }, { status: 400 });
  const error = cuerpo.ok ? null : String(cuerpo.error ?? 'Error sin detalle').slice(0, 500);
  const r = await p.db.rpc('soporte_resultado_aviso', {
    p_aviso: cuerpo.id,
    p_ok: cuerpo.ok,
    p_error: error,
  });
  if (r.error) return Response.json({ error: 'No se pudo guardar el resultado' }, { status: 500 });
  return Response.json({ ok: true });
}
