// app/(comercializadora)/comercializadora/compras/descargar/route.ts
import { sesionComercializadora } from '@/lib/supabase/sesion';
import { hoyCdmx } from '@/lib/comercializadora/fechas';
import { leerDatosCompras } from '@/lib/comercializadora/compras/datos';
import { semDelMotor } from '@/lib/comercializadora/compras/motor';
import { filtrosDeUrl } from '@/lib/comercializadora/compras/filtros';
import { estadoSync, SIN_DATOS } from '@/lib/comercializadora/compras/sync';
import { planCompra } from '@/lib/comercializadora/compras/plan';
import { archivoCompras, htmlTableroCompras } from '@/lib/comercializadora/exportar/reporteCompras';
import { htmlAPdf, MENSAJE_FALLA_PDF } from '@/lib/comercializadora/exportar/pdf';
import { formatoDeUrl, respuestaArchivo, respuestaError } from '@/lib/comercializadora/exportar/descarga';
import { libroXlsx } from '@/lib/comercializadora/exportar/excel';
import { hojasACsv } from '@/lib/comercializadora/exportar/csv';
import { hojasTableroCompras } from '@/lib/comercializadora/exportar/excelCompras';
import { armarTablero, faltanDatos } from '../../../../../supabase/functions/_shared/compras/tablero.ts';

export const runtime = 'nodejs';
// Solo Supabase (sin Zoho) y luego Chromium.
export const maxDuration = 60;


export async function GET(req: Request) {
  let db;
  try {
    ({ db } = await sesionComercializadora(false));
  } catch (e) {
    const m = e instanceof Error ? e.message : 'Sin sesión';
    return respuestaError(/sesión venció/i.test(m) ? 401 : 403, m);
  }
  const sp = new URL(req.url).searchParams;
  const formato = formatoDeUrl(sp.get('formato'));
  const hoy = hoyCdmx();
  let leido;
  try {
    leido = await Promise.all([leerDatosCompras(db), semDelMotor(db)]);
  } catch (e) {
    return respuestaError(500, e instanceof Error ? e.message : 'No se pudieron leer los datos de compras.');
  }
  const [{ datos, ultimaSync }, motor] = leido;
  if (faltanDatos(datos)) return respuestaError(409, SIN_DATOS);
  const t = armarTablero(datos, filtrosDeUrl(Object.fromEntries(sp)), hoy);
  // Si el plan truena al armarse, el archivo sale con el error en esa sección (spec §5), como cuando el motor falla.
  let plan = null, errorPlan = motor.ok ? null : motor.error;
  if (motor.ok) {
    try {
      plan = planCompra(motor.S, t.filtros, hoy, datos.leadTimes);
    } catch {
      errorPlan = 'No se pudo armar el plan con los datos del plan de abastos.';
    }
  }
  const sync = estadoSync(ultimaSync, new Date());
  const opc = { plan, errorPlan, leidoEn: new Date().toISOString(), ultimaSync, syncVieja: sync.viejo && !sync.nunca };
  if (formato === 'xlsx') return respuestaArchivo(libroXlsx(hojasTableroCompras(t, opc)), archivoCompras(t, 'xlsx'), 'xlsx');
  if (formato === 'csv') return respuestaArchivo(hojasACsv(hojasTableroCompras(t, opc)), archivoCompras(t, 'csv'), 'csv');
  const html = htmlTableroCompras(t, opc);
  if (formato === 'html') return respuestaArchivo(html, archivoCompras(t, 'html'), 'html');
  try {
    return respuestaArchivo(await htmlAPdf(html), archivoCompras(t, 'pdf'), 'pdf');
  } catch {
    // htmlAPdf ya registró el detalle; al usuario solo el mensaje fijo.
    return respuestaError(502, MENSAJE_FALLA_PDF);
  }
}
