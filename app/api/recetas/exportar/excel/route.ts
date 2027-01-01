import { sesion } from '@/lib/supabase/sesion';
import { libroXlsx } from '@/lib/comercializadora/exportar/excel';
import { respuestaArchivo } from '@/lib/comercializadora/exportar/descarga';
import { fechaHoraMexico, hoyMexico } from '@/lib/recetas/cortes';
import { hojasCosteo, type DatosExcelCosteo } from '@/lib/recetas/excel';
import { leerDatosCosteo } from '@/lib/recetas/exportar-servidor';

export const runtime = 'nodejs';

/**
 * «Descargar Excel» de Costeo: menú, costeo por canal, recetas e insumos (lib/recetas/excel.ts). Sin parámetros, los
 * datos de ahora; con ?corte=ID, los de ese corte del histórico (costeo_cortes). La RLS de Costeo decide qué ve.
 */
export async function GET(req: Request) {
  let db: Awaited<ReturnType<typeof sesion>>['db'];
  try {
    ({ db } = await sesion(undefined, false));
  } catch (e) {
    const mensaje = e instanceof Error ? e.message : 'Sin acceso.';
    return Response.json({ error: mensaje }, { status: /sesión venció/.test(mensaje) ? 401 : 403 });
  }
  const corte = new URL(req.url).searchParams.get('corte');
  if (corte !== null && !/^[1-9]\d{0,14}$/.test(corte))
    return Response.json({ error: 'Corte inválido.' }, { status: 400 });
  try {
    if (corte === null) {
      const ahora = new Date();
      const libro = libroXlsx(hojasCosteo(await leerDatosCosteo(db), fechaHoraMexico(ahora)));
      return respuestaArchivo(libro, `Costeo_y_menu_${hoyMexico(ahora)}.xlsx`, 'xlsx');
    }
    const r = await db
      .from('costeo_cortes')
      .select('fecha,creado_en,nombre,datos')
      .eq('id', Number(corte))
      .maybeSingle();
    if (r.error) throw r.error;
    if (!r.data) return Response.json({ error: 'Ese corte no existe.' }, { status: 404 });
    const c = r.data;
    const fecha = fechaHoraMexico(new Date(c.creado_en)) + (c.nombre ? ` · ${c.nombre}` : '');
    const libro = libroXlsx(hojasCosteo(c.datos as unknown as DatosExcelCosteo, fecha));
    return respuestaArchivo(libro, `Costeo_y_menu_${c.fecha}_corte-${corte}.xlsx`, 'xlsx');
  } catch (e) {
    console.error('[recetas] exportar excel', e);
    return Response.json({ error: 'No se pudo armar el archivo. Intenta de nuevo.' }, { status: 503 });
  }
}
