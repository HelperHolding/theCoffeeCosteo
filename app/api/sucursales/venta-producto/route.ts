import { accesoSucursales } from '@/lib/supabase/sesion';
import { libroXlsx } from '@/lib/comercializadora/exportar/excel';
import { respuestaArchivo } from '@/lib/comercializadora/exportar/descarga';
import { sucursalesAccesibles } from '@/lib/sucursales/acceso';
import type { ClienteRpc } from '@/lib/sucursales/alcance';
import { leerAperturas } from '@/lib/sucursales/aperturas-servidor';
import { json } from '@/lib/sucursales/rutas';
import { diasEntre, fechaValida } from '@/lib/sucursales/tiempo';
import {
  DIAS_VENTA_PRODUCTO,
  hojasVentaProducto,
  type RpcVentaProducto,
} from '@/lib/sucursales/venta-producto';

export const runtime = 'nodejs';

/**
 * Excel de venta por sucursal y producto del Directorio (?desde&hasta, hasta 120 días). Solo las sucursales asignadas
 * al usuario; la base lo vuelve a exigir (migración 150). Lee los cortes diarios guardados: nunca llama al proveedor.
 */
export async function GET(req: Request) {
  const a = await accesoSucursales();
  if (!a.ok) return json({ error: a.mensaje }, a.status);
  const q = new URL(req.url).searchParams;
  const desde = q.get('desde') ?? '';
  const hasta = q.get('hasta') ?? '';
  if (!fechaValida(desde) || !fechaValida(hasta) || desde > hasta)
    return json({ error: 'Periodo inválido (usa AAAA-MM-DD).' }, 400);
  const dias = diasEntre(desde, hasta) + 1;
  if (dias > DIAS_VENTA_PRODUCTO)
    return json({ error: `El periodo máximo es de ${DIAS_VENTA_PRODUCTO} días.` }, 400);
  const sucursales = sucursalesAccesibles(a.companias);
  if (!sucursales.length) return json({ error: 'Sin sucursales asignadas.' }, 404);
  const ids = sucursales.map((s) => s.companyId);
  const [r, aperturas] = await Promise.all([
    (a.db as unknown as ClienteRpc).rpc('sucursales_venta_producto', {
      p_companias: ids,
      p_desde: desde,
      p_hasta: hasta,
    }),
    leerAperturas(a.db, ids),
  ]);
  if (r.error || !r.data) {
    console.error('[sucursales] venta por sucursal y producto', r.error);
    return json({ error: 'No se pudo leer la venta por producto. Intenta de nuevo.' }, 503);
  }
  const libro = libroXlsx(
    hojasVentaProducto(r.data as RpcVentaProducto, sucursales, aperturas, { desde, hasta, dias }),
  );
  return respuestaArchivo(libro, `Venta_por_sucursal_y_producto_${desde}_a_${hasta}.xlsx`, 'xlsx');
}
