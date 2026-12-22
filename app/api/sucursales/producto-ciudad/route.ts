import { accesoSucursales } from '@/lib/supabase/sesion';
import { alcanceDe, vacioDe, type ClienteRpc } from '@/lib/sucursales/alcance';
import { hoyLocal } from '@/lib/sucursales/datos';
import {
  armarProductoCiudad,
  ventanasProducto,
  type RpcProductoCiudad,
  type VentaProductoCiudad,
} from '@/lib/sucursales/producto-ciudad';
import { json } from '@/lib/sucursales/rutas';
import { leerConsulta } from '@/lib/sucursales/tablero-fechas';
import { sumarDias } from '@/lib/sucursales/tiempo';

export const runtime = 'nodejs';

/**
 * «Venta por producto» del tablero de ciudad (?ciudad, mismas fechas que el tablero: nada = hoy, `dia` o `desde` y
 * `hasta`; `clave` = el producto, sin ella el de más importe). Lee los productos que guarda el corte (migración 129);
 * la base vuelve a exigir el módulo Sucursales. Solo tableros de ciudad.
 */
export async function GET(req: Request) {
  const a = await accesoSucursales();
  if (!a.ok) return json({ error: a.mensaje }, a.status);
  const q = new URL(req.url).searchParams;
  const alcance = alcanceDe(q, a.companias, a.perfil.rol);
  if ('error' in alcance) return json({ error: alcance.error }, alcance.status);
  if (alcance.tipo !== 'ciudad')
    return json({ error: 'La venta por producto es solo para tableros de ciudad.' }, 404);
  if (!alcance.sucursales.length) return json({ error: vacioDe(alcance) }, 404);
  const clave = q.get('clave');
  if (clave !== null && (clave.length === 0 || clave.length > 300))
    return json({ error: 'Producto inválido.' }, 400);
  // Mismas fechas que el tablero (route de /tablero): «ayer» es el último día cerrado en todas las zonas.
  const hoys = alcance.sucursales.map((s) => hoyLocal(s).fecha);
  const hoy = hoys.reduce((m, f) => (f > m ? f : m));
  const ayer = sumarDias(
    hoys.reduce((m, f) => (f < m ? f : m)),
    -1,
  );
  const consulta = leerConsulta(q, ayer, hoy);
  if ('error' in consulta) return json({ error: consulta.error }, 400);
  const v = ventanasProducto(consulta, hoy);
  // RPC de la migración 129 (aún no en los tipos generados): mismo cliente con la sesión del usuario.
  const r = await (a.db as unknown as ClienteRpc).rpc('sucursales_ciudad_producto', {
    p_ciudad: alcance.clave,
    p_desde: v.desde,
    p_hasta: v.hasta,
    p_clave: clave,
    p_comp_desde: v.comparacion?.desde ?? null,
    p_comp_hasta: v.comparacion?.hasta ?? null,
    p_base_desde: v.comparacion?.baseDesde ?? null,
    p_base_hasta: v.comparacion?.baseHasta ?? null,
  });
  if (r.error || !r.data) {
    console.error('[sucursales] venta por producto', r.error);
    return json({ error: 'No se pudo leer la venta del producto.' }, 503);
  }
  return json<VentaProductoCiudad>(
    armarProductoCiudad(
      r.data as unknown as RpcProductoCiudad,
      v,
      alcance.sucursales,
      new Date().toISOString(),
    ),
  );
}
