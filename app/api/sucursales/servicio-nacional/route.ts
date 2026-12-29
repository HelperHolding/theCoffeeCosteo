import { accesoSucursales } from '@/lib/supabase/sesion';
import { alcanceDe, rpcDelAlcance, vacioDe } from '@/lib/sucursales/alcance';
import { DIAS_PERIODO_LARGO, json } from '@/lib/sucursales/rutas';
import { construirServicioNacional, type RpcServicioNacional } from '@/lib/sucursales/servicio-nacional';
import { leerPublicadoHasta } from '@/lib/sucursales/servicio-publicado';
import { enZona, diasEntre, fechaValida, sumarDias } from '@/lib/sucursales/tiempo';

export const runtime = 'nodejs';

/** Días del historial de cierres, contando hoy. */
const DIAS_HISTORIAL = 7;

/**
 * Tablero de México · Nivel de servicio (docs/rappi-portal/08, fase 3): Rappi del portal de todas las sucursales del
 * usuario (asignadas y configuradas; la RPC vuelve a filtrar con sucursales_acceso). Una sola llamada, hasta 62 días.
 * Las fechas son las de Rappi (hora del centro).
 *
 * Rappi publica cada día con 1 a 2 días de retraso: los indicadores se leen solo hasta el último día publicado (la RPC
 * ya suma por tienda, así que el periodo se recorta antes de leer). Con `?ultimo=1` el periodo es ese último día.
 * Con `ciudad`, las de esa ciudad para quien tiene el módulo (docs/sucursales/19).
 */
export async function GET(req: Request) {
  const a = await accesoSucursales();
  if (!a.ok) return json({ error: a.mensaje }, a.status);
  const q = new URL(req.url).searchParams;
  const alcance = alcanceDe(q, a.companias, a.perfil.rol);
  if ('error' in alcance) return json({ error: alcance.error }, alcance.status);
  const sucursales = alcance.sucursales;
  if (!sucursales.length) return json({ error: vacioDe(alcance) }, 404);
  const companias = sucursales.map((s) => s.companyId);
  const hoy = enZona(new Date(), 'America/Mexico_City').fecha;
  const publicadoHasta = await leerPublicadoHasta(a.db, companias, hoy, alcance);
  const ultimo = q.get('ultimo') === '1';
  const desde = ultimo ? (publicadoHasta ?? hoy) : (q.get('desde') ?? hoy);
  const hasta = ultimo ? desde : (q.get('hasta') ?? desde);
  if (!fechaValida(desde) || !fechaValida(hasta))
    return json({ error: 'Fecha inválida (usa AAAA-MM-DD).' }, 400);
  if (desde > hasta) return json({ error: 'La fecha inicial es posterior a la final.' }, 400);
  if (hasta > hoy) return json({ error: 'El periodo no puede incluir fechas futuras.' }, 400);
  if (diasEntre(desde, hasta) >= DIAS_PERIODO_LARGO)
    return json({ error: `El periodo máximo es de ${DIAS_PERIODO_LARGO} días.` }, 400);
  // Indicadores hasta el último día publicado. Si Rappi aún no publica ningún día del periodo, se lee igual (el estado
  // de ahora es en vivo) pero sin sumas: los ceros de esos días no son datos.
  const corte = publicadoHasta && publicadoHasta < hasta ? publicadoHasta : hasta;
  const sinPublicar = corte < desde;
  // Los cierres son en vivo: siempre los últimos 7 días, sin importar el periodo de los indicadores. Si fallan, la
  // alarma sigue con la foto de ahora y la pantalla avisa que no hay historial.
  const [r, cierres] = await Promise.all([
    rpcDelAlcance(a.db, alcance, 'sucursales_servicio_nacional', {
      p_companias: companias,
      p_desde: desde,
      p_hasta: sinPublicar ? hasta : corte,
    }),
    rpcDelAlcance(a.db, alcance, 'sucursales_rappi_cierres', {
      p_companias: companias,
      p_desde: sumarDias(hoy, 1 - DIAS_HISTORIAL),
    }),
  ]);
  if (cierres.error) console.error('[sucursales] cierres en Rappi', cierres.error);
  if (r.error || !r.data) {
    console.error('[sucursales] servicio nacional', r.error);
    return json({ error: 'No se pudo leer el nivel de servicio de Rappi.' }, 503);
  }
  const rpc = {
    ...(r.data as unknown as RpcServicioNacional),
    cierres: cierres.error ? null : (cierres.data as unknown as RpcServicioNacional['cierres']),
  };
  return json({
    ...construirServicioNacional(
      sinPublicar ? { ...rpc, por_tienda: [], por_dia: [], reclamos: [] } : rpc,
      desde,
      hasta,
      sucursales.map((s) => ({
        companyId: s.companyId,
        nombre: s.nombre,
        ciudad: s.ciudad,
        rappiPortal: s.rappiPortal,
      })),
    ),
    publicadoHasta,
    indicadoresHasta: sinPublicar ? null : corte,
  });
}
