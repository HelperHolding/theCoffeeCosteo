import { accesoSucursales } from '@/lib/supabase/sesion';
import { alcanceDe, type ClienteRpc } from '@/lib/sucursales/alcance';
import {
  CONSUMO_RANGO_MAX_DIAS,
  armarConsumoRango,
  type RpcConsumoRango,
} from '@/lib/sucursales/consumo-nacional';
import type { ConsumoNacional } from '@/lib/sucursales/contratos';
import { json } from '@/lib/sucursales/rutas';
import { diasEntre, enZona, fechaValida } from '@/lib/sucursales/tiempo';

export const runtime = 'nodejs';

/**
 * Consumo de un tablero de ciudad por rango de fechas (?ciudad&desde&hasta): suma el consumo por día que guarda el corte
 * (migración 128). Solo tableros de ciudad: el de México sigue por mes. La base vuelve a exigir el módulo Sucursales.
 */
export async function GET(req: Request) {
  const a = await accesoSucursales();
  if (!a.ok) return json({ error: a.mensaje }, a.status);
  const q = new URL(req.url).searchParams;
  const alcance = alcanceDe(q, a.companias, a.perfil.rol);
  if ('error' in alcance) return json({ error: alcance.error }, alcance.status);
  if (alcance.tipo !== 'ciudad')
    return json({ error: 'El rango de fechas es solo para tableros de ciudad.' }, 404);
  const desde = q.get('desde');
  const hasta = q.get('hasta');
  const hoy = enZona(new Date(), 'America/Mexico_City').fecha;
  if (!fechaValida(desde) || !fechaValida(hasta) || desde > hasta || hasta > hoy)
    return json({ error: 'Rango inválido (desde y hasta AAAA-MM-DD, hasta hoy).' }, 400);
  if (diasEntre(desde, hasta) + 1 > CONSUMO_RANGO_MAX_DIAS)
    return json({ error: `El rango va hasta ${CONSUMO_RANGO_MAX_DIAS} días.` }, 400);
  // RPC de la migración 128 (aún no en los tipos generados): mismo cliente con la sesión del usuario.
  const r = await (a.db as unknown as ClienteRpc).rpc('sucursales_ciudad_consumo_rango', {
    p_ciudad: alcance.clave,
    p_desde: desde,
    p_hasta: hasta,
  });
  if (r.error || !r.data) {
    console.error('[sucursales] consumo por rango', r.error);
    return json({ error: 'No se pudo leer el consumo del rango.' }, 503);
  }
  return json<ConsumoNacional>(
    armarConsumoRango(
      r.data as unknown as RpcConsumoRango,
      desde,
      hasta,
      alcance.sucursales,
      new Date().toISOString(),
    ),
  );
}
