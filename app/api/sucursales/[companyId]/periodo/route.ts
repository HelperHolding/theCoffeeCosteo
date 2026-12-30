import type { ClienteRpc } from '@/lib/sucursales/alcance';
import { leerCatalogoPos } from '@/lib/sucursales/catalogo-pos';
import { esRapido } from '@/lib/sucursales/periodo-rapido';
import { construirPeriodoRapido, type RpcPeriodoSucursal } from '@/lib/sucursales/periodo-rapido-servidor';
import { fuenteRappi } from '@/lib/sucursales/rappi-pos-servidor';
import { autorizar, invalido, json, leerOrigen } from '@/lib/sucursales/rutas';

export const runtime = 'nodejs';

/**
 * Ventas · En vivo por periodo de calendario (?p=semana|mes|mes-anterior|anio). Los días cerrados salen de la base
 * (migración 147) y solo hoy se pide a la API del POS.
 */
export async function GET(req: Request, { params }: { params: Promise<{ companyId: string }> }) {
  const a = await autorizar(params);
  if (!a.ok) return a.respuesta;
  const q = new URL(req.url).searchParams;
  const origen = leerOrigen(q);
  if (!origen) return invalido('Origen inválido.');
  const id = q.get('p');
  if (!esRapido(id)) return invalido('Periodo inválido.');
  const db = a.db as unknown as ClienteRpc;
  const r = await construirPeriodoRapido(a.cfg, origen, id, {
    catalogo: await leerCatalogoPos(a.db, a.cfg.companyId),
    rappi: fuenteRappi(a.db, a.cfg),
    leer: async (desde, hasta, detalle) => {
      const x = await db.rpc('sucursales_periodo', {
        p_company: a.cfg.companyId,
        p_desde: desde,
        p_hasta: hasta,
        p_detalle: detalle,
      });
      if (x.error) console.error('[sucursales] periodo', a.cfg.companyId, desde, hasta, x.error);
      return x.error ? null : (x.data as RpcPeriodoSucursal | null);
    },
  });
  return r ? json(r) : json({ error: 'No se pudieron leer las ventas guardadas.' }, 503);
}
