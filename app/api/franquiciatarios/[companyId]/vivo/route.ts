import { construirVivo } from '@/lib/sucursales/datos';
import { invalido, leerFechaVivo, leerOrigen } from '@/lib/sucursales/rutas';
import { autorizarFranq, json } from '@/lib/franquiciatarios/rutas';
import { DIAS_TIRA, fuentesFranq, sinDatosSensibles } from '@/lib/franquiciatarios/ventas';

export const runtime = 'nodejs';

/** «En vivo» de la sucursal para el módulo: mismo constructor que Sucursales, sin neto, costos ni márgenes. */
export async function GET(req: Request, { params }: { params: Promise<{ companyId: string }> }) {
  const a = await autorizarFranq(params);
  if (!a.ok) return a.respuesta;
  const q = new URL(req.url).searchParams;
  const origen = leerOrigen(q);
  if (!origen) return invalido('Origen inválido.');
  // El módulo solo muestra hoy y los 6 días anteriores.
  const dia = leerFechaVivo(q, a.cfg, DIAS_TIRA);
  if (typeof dia === 'string') return invalido(dia);
  const { rappi, catalogo } = await fuentesFranq(a.cfg);
  const datos = await construirVivo(a.cfg, origen, {
    forzar: q.get('fresco') === '1',
    catalogo,
    rappi,
    ...dia,
  });
  return json(sinDatosSensibles(datos));
}
