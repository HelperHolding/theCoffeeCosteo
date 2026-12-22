// app/(comercializadora)/comercializadora/abasto-vs-venta/descargar/route.ts
import { sesionComercializadora } from '@/lib/supabase/sesion';
import { hoyCdmx } from '@/lib/comercializadora/fechas';
import { leerAbasto } from '@/lib/comercializadora/abasto/armar';
import { archivoAbasto, htmlAbasto } from '@/lib/comercializadora/exportar/reporteAbasto';
import { hojasAbasto } from '@/lib/comercializadora/exportar/excelAbasto';
import { htmlAPdf, MENSAJE_FALLA_PDF } from '@/lib/comercializadora/exportar/pdf';
import { libroXlsx } from '@/lib/comercializadora/exportar/excel';
import { hojasACsv } from '@/lib/comercializadora/exportar/csv';
import { parametrosDescarga, respuestaArchivo, respuestaError } from '@/lib/comercializadora/exportar/descarga';

export const runtime = 'nodejs';
// Puede leer Zoho si la copia de la función venció (hasta 150 s) y luego arrancar Chromium.
export const maxDuration = 300;

export async function GET(req: Request) {
  let db;
  try {
    ({ db } = await sesionComercializadora(false));
  } catch (e) {
    const m = e instanceof Error ? e.message : 'Sin sesión';
    return respuestaError(/sesión venció/i.test(m) ? 401 : 403, m);
  }
  const hoy = hoyCdmx();
  const { semana, formato } = parametrosDescarga(req.url, hoy);
  const r = await leerAbasto(db, semana, hoy, false);
  if (!r.ok) return respuestaError(502, r.error);
  if (formato === 'xlsx') return respuestaArchivo(libroXlsx(hojasAbasto(r.datos)), archivoAbasto(semana, 'xlsx'), 'xlsx');
  if (formato === 'csv') return respuestaArchivo(hojasACsv(hojasAbasto(r.datos)), archivoAbasto(semana, 'csv'), 'csv');
  const html = htmlAbasto(r.datos);
  if (formato === 'html') return respuestaArchivo(html, archivoAbasto(semana, 'html'), 'html');
  try {
    return respuestaArchivo(await htmlAPdf(html), archivoAbasto(semana, 'pdf'), 'pdf');
  } catch {
    // htmlAPdf ya registró el detalle; al usuario solo el mensaje fijo.
    return respuestaError(502, MENSAJE_FALLA_PDF);
  }
}
