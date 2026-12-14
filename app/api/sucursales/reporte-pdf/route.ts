import { accesoSucursales } from '@/lib/supabase/sesion';
import { json } from '@/lib/sucursales/rutas';
import { cabeceraArchivo, MAX_HTML, MENSAJE_FALLA, reporteAPdf } from '@/lib/reportes/pdf';

export const runtime = 'nodejs';
// Arrancar Chromium en frío y esperar las fuentes.
export const maxDuration = 60;

/**
 * PDF de la vista de Sucursales que el usuario tiene en pantalla (Tablero México, Tablero de ciudad o una sucursal).
 * El navegador manda el HTML de la vista comprimido con gzip ({ html, ancho, archivo, pie }); aquí solo se imprime.
 * No lee datos: el usuario ya los tenía en pantalla. Exige el módulo de Sucursales para no abrir Chromium a cualquiera.
 */
export async function POST(req: Request) {
  const a = await accesoSucursales();
  if (!a.ok) return json({ error: a.mensaje }, a.status);
  let cuerpo: { html?: unknown; ancho?: unknown; archivo?: unknown; pie?: unknown };
  try {
    if (!req.body) throw new Error('sin cuerpo');
    const flujo =
      req.headers.get('x-cuerpo') === 'gzip'
        ? req.body.pipeThrough(new DecompressionStream('gzip'))
        : req.body;
    // Lee con tope: un cuerpo enorme no se descomprime entero en memoria.
    const lector = flujo.getReader();
    const partes: Uint8Array[] = [];
    let total = 0;
    for (;;) {
      const { done, value } = await lector.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_HTML) {
        await lector.cancel().catch(() => {});
        return json(
          { error: 'La vista es demasiado grande para un PDF. Acota el periodo e intenta de nuevo.' },
          413,
        );
      }
      partes.push(value);
    }
    const bytes = new Uint8Array(total);
    let i = 0;
    for (const p of partes) {
      bytes.set(p, i);
      i += p.byteLength;
    }
    cuerpo = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return json({ error: 'No se pudo leer la vista para el PDF.' }, 400);
  }
  if (typeof cuerpo.html !== 'string' || !cuerpo.html.trim())
    return json({ error: 'No se pudo leer la vista para el PDF.' }, 400);
  const archivo = typeof cuerpo.archivo === 'string' ? cuerpo.archivo : 'Reporte';
  const pie = typeof cuerpo.pie === 'string' ? cuerpo.pie.slice(0, 200) : '';
  try {
    const pdf = await reporteAPdf({ html: cuerpo.html, ancho: Number(cuerpo.ancho), pie });
    return new Response(pdf as BodyInit, {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': cabeceraArchivo(archivo),
        'Cache-Control': 'no-store',
      },
    });
  } catch {
    return json({ error: MENSAJE_FALLA }, 502);
  }
}
