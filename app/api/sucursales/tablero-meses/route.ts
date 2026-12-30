import { accesoSucursales } from '@/lib/supabase/sesion';
import { alcanceDe, rpcDelAlcance, vacioDe } from '@/lib/sucursales/alcance';
import { hoyLocal } from '@/lib/sucursales/datos';
import { json } from '@/lib/sucursales/rutas';
import { armarMeses, leerAnio, type RpcMeses, type TableroMeses } from '@/lib/sucursales/tablero-meses';
import { sumarDias } from '@/lib/sucursales/tiempo';

export const runtime = 'nodejs';

/**
 * Venta por mes del Tablero de México (docs/sucursales/16): solo lee los totales guardados, de las sucursales del
 * usuario. `?anio=2026` (sin él, el año en curso) y `?ciudad=` para el tablero de una ciudad.
 */
export async function GET(req: Request) {
  const a = await accesoSucursales();
  if (!a.ok) return json({ error: a.mensaje }, a.status);
  const q = new URL(req.url).searchParams;
  const alcance = alcanceDe(q, a.companias, a.perfil.rol);
  if ('error' in alcance) return json({ error: alcance.error }, alcance.status);
  const sucursales = alcance.sucursales;
  if (!sucursales.length) return json({ error: vacioDe(alcance) }, 404);
  const hoys = sucursales.map((s) => hoyLocal(s).fecha);
  const hoy = hoys.reduce((m, f) => (f > m ? f : m));
  // Último día cerrado en todas las zonas: el anterior al «hoy» más temprano.
  const corte = sumarDias(
    hoys.reduce((m, f) => (f < m ? f : m)),
    -1,
  );
  const anio = leerAnio(q, hoy);
  if (typeof anio !== 'number') return json({ error: anio.error }, 400);
  const r = await rpcDelAlcance(a.db, alcance, 'sucursales_tablero_meses', {
    p_companias: sucursales.map((s) => s.companyId),
    p_anio: anio,
    p_hoy: hoy,
    p_corte: corte,
  });
  if (r.error || !r.data) {
    console.error('[sucursales] tablero-meses', r.error);
    return json({ error: 'No se pudo leer la venta por mes.' }, 503);
  }
  return json<TableroMeses>(
    armarMeses(r.data as RpcMeses, { anio, hoy, corte, generadoEn: new Date().toISOString() }, sucursales),
  );
}
