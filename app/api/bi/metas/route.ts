import { exportarAnalytics } from '@/lib/bi/zoho-analytics';
import { sincronizarMetas } from '@/lib/bi/metas-sincronizar';
import { autorizadoCron } from '@/lib/cron';
import { clienteServicio } from '@/lib/sucursales/corte-servidor';

export const runtime = 'nodejs';
// Un export de Zoho (token + trabajo asíncrono) y a lo más dos meses por repartir.
export const maxDuration = 300;

/**
 * Metas de venta del BI (y del P&L de Franquiciatarios), automáticas: Vercel Cron diario 13:00 UTC (07:00 CDMX) con
 * `Authorization: Bearer CRON_SECRET`. Lee Zoho Analytics (solo lectura) y guarda la meta del mes en curso y del
 * siguiente cuando es nueva o cambió; los meses anteriores no se tocan (decisión de Carlos, 2026-12-09). Responde 500
 * si el mes en curso no tiene metas en Zoho, para que se note en los registros del cron.
 */
export async function GET(req: Request) {
  if (!autorizadoCron(req)) return Response.json({ error: 'No autorizado.' }, { status: 401 });
  const db = clienteServicio();
  if (!db) return Response.json({ error: 'Falta la llave de servicio de Supabase.' }, { status: 503 });
  try {
    const hasta = Date.now() + 240_000;
    return Response.json(
      await sincronizarMetas(db, (sql) => exportarAnalytics(sql, (k) => process.env[k], { hasta })),
    );
  } catch (e) {
    console.error('[bi] metas', e instanceof Error ? e.message : e);
    return Response.json({ error: 'Las metas no se pudieron cargar de Zoho.' }, { status: 500 });
  }
}
