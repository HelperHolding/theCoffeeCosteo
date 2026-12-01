// app/api/comercializadora/alerta-stock/route.ts
import { correrAlertaStock, depsReales } from '@/lib/comercializadora/alertaStockEnvio';
import { autorizadoCron } from '@/lib/cron';
import { clienteServicio } from '@/lib/sucursales/corte-servidor';

export const runtime = 'nodejs';
// El motor del plan lee el histórico de pedidos (frío: decenas de segundos) más el envío por destinatario.
export const maxDuration = 300;

/**
 * Correo diario de la alerta de bajo stock (spec 2026-11-30 §3): Vercel Cron de lunes a sábado 13:00 UTC (07:00 CDMX)
 * con `Authorization: Bearer CRON_SECRET`. ?forzar=1 manda aunque ya se haya enviado hoy; ?simular=1 arma sin enviar.
 */
export async function GET(req: Request) {
  if (!autorizadoCron(req)) return Response.json({ error: 'No autorizado.' }, { status: 401 });
  const db = clienteServicio();
  if (!db) return Response.json({ error: 'Falta la llave de servicio de Supabase.' }, { status: 503 });
  try {
    const p = new URL(req.url).searchParams;
    return Response.json(await correrAlertaStock(depsReales(db), { forzar: p.get('forzar') === '1', simular: p.get('simular') === '1' }));
  } catch (e) {
    console.error('[comercializadora] alerta-stock', e instanceof Error ? e.message : e);
    return Response.json({ error: 'La alerta de stock no se pudo enviar.' }, { status: 500 });
  }
}
