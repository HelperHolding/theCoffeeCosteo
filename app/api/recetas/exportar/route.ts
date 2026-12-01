import { sesion } from '@/lib/supabase/sesion';
import { todas } from '@/lib/portal/consultas';
import { armarExportRecetas } from '@/lib/recetas/exportar';

export const runtime = 'nodejs';

/**
 * «Productos, recetas y costos» de Costeo en CSV (lib/recetas/exportar.ts): todas las recetas, activas e inactivas,
 * con sus líneas por tamaño y costos. Lee con la sesión del usuario: la RLS de Costeo decide qué ve.
 */
export async function GET() {
  let db: Awaited<ReturnType<typeof sesion>>['db'];
  try {
    ({ db } = await sesion(undefined, false));
  } catch (e) {
    const mensaje = e instanceof Error ? e.message : 'Sin acceso.';
    return Response.json({ error: mensaje }, { status: /sesión venció/.test(mensaje) ? 401 : 403 });
  }
  try {
    const [
      recetas,
      categorias,
      tamanos,
      productoTamanos,
      costosProducto,
      costosSubreceta,
      lineas,
      cantidades,
      insumos,
      categoriasInsumo,
      proveedores,
    ] = await Promise.all([
      todas(db, 'recetas', 'nombre,id'),
      todas(db, 'categorias_producto', 'id'),
      todas(db, 'tamanos', 'orden,id'),
      todas(db, 'producto_tamanos', 'producto_id,tamano_id'),
      todas(db, 'v_costo_producto', 'producto_id,tamano_id'),
      todas(db, 'v_costo_subreceta', 'subreceta_id'),
      todas(db, 'receta_lineas', 'id'),
      todas(db, 'linea_cantidades', 'linea_id,tamano_id'),
      todas(db, 'insumos', 'id'),
      todas(db, 'categorias_insumo', 'id'),
      todas(db, 'proveedores', 'id'),
    ]);
    const csv = armarExportRecetas({
      recetas,
      categorias,
      tamanos,
      productoTamanos,
      costosProducto,
      costosSubreceta,
      lineas,
      cantidades,
      insumos,
      categoriasInsumo,
      proveedores,
    });
    const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City' }).format(new Date());
    // BOM para que Excel abra bien los acentos.
    return new Response(String.fromCharCode(0xfeff) + csv, {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="Productos_recetas_y_costos_${hoy}.csv"`,
        'Cache-Control': 'private, no-store',
      },
    });
  } catch (e) {
    console.error('[recetas] exportar', e);
    return Response.json({ error: 'No se pudo armar el archivo. Intenta de nuevo.' }, { status: 503 });
  }
}
