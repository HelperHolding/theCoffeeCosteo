import { accesoSucursales } from '@/lib/supabase/sesion';
import { sucursalesAccesibles } from '@/lib/sucursales/acceso';
import { hoyLocal } from '@/lib/sucursales/datos';
import { construirOrdenes } from '@/lib/sucursales/ordenes-servidor';
import { json } from '@/lib/sucursales/rutas';
import { fechaValida } from '@/lib/sucursales/tiempo';

export const runtime = 'nodejs';
// Un día sin caché lee la API de las 87 sucursales (~12 s el 14-dic con el semáforo del proveedor).
export const maxDuration = 60;

const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
// Etiquetas de formaPagoFinanzas: TABLET - CARD, APP - WALLET… o «Sin dato».
const FORMA = /^[\p{L}_ -]{1,60}$/u;

/**
 * Tablero de México · Órdenes: los pedidos del POS de un día y un horario, de las sucursales asignadas y configuradas del
 * usuario (el mismo acceso que el Tablero de México), con el detalle de productos y las columnas del Excel de Finanzas.
 * Pagina en el servidor (50); con `todo=1`, tandas de 1,000 para el Excel (desde la segunda, con `hastaId` y `hastaRappi`).
 * Un rango se pide día por día (use-ordenes-rango.ts); con `solo=1` se leen únicamente las sucursales elegidas.
 * Si el navegador cambia de filtros y corta la petición, las sucursales que faltaban ya no se leen (vercel.json).
 * Rappi y Rappi Turbo salen del portal, leído con la sesión del usuario. Solo el tablero nacional.
 */
export async function GET(req: Request) {
  const a = await accesoSucursales();
  if (!a.ok) return json({ error: a.mensaje }, a.status);
  const q = new URL(req.url).searchParams;
  if (q.has('ciudad')) return json({ error: 'Tablero no disponible.' }, 404);
  const sucursales = sucursalesAccesibles(a.companias);
  if (!sucursales.length) return json({ error: 'No tienes sucursales asignadas.' }, 404);
  const hoy = sucursales.map((s) => hoyLocal(s).fecha).reduce((m, f) => (f > m ? f : m));
  const fecha = q.get('fecha') ?? hoy;
  const desde = q.get('desde') ?? '00:00';
  const hasta = q.get('hasta') ?? '23:59';
  if (!fechaValida(fecha)) return json({ error: 'Fecha inválida (usa AAAA-MM-DD).' }, 400);
  if (fecha > hoy) return json({ error: 'La fecha no puede ser futura.' }, 400);
  if (!HORA.test(desde) || !HORA.test(hasta)) return json({ error: 'Hora inválida (usa HH:MM).' }, 400);
  if (desde > hasta) return json({ error: 'La hora inicial es posterior a la final.' }, 400);
  // Una o varias, separadas por coma (sucursal=513,612; forma=RAPPI,RAPPI TURBO).
  const lista = (k: string) => {
    const v = (q.get(k) ?? '').split(',').filter(Boolean);
    return v.length ? [...new Set(v)] : null;
  };
  const s = lista('sucursal');
  const sucursal = s && s.map(Number);
  if (sucursal && sucursal.some((id) => !sucursales.some((x) => x.companyId === id)))
    return json({ error: 'Sucursal no disponible.' }, 404);
  const forma = lista('forma');
  if (forma && (forma.length > 20 || forma.some((f) => !FORMA.test(f))))
    return json({ error: 'Forma de pago inválida.' }, 400);
  const pagina = Number(q.get('pagina') ?? '1');
  if (!Number.isSafeInteger(pagina) || pagina < 1 || pagina > 10_000)
    return json({ error: 'Página inválida.' }, 400);
  const h = q.get('hastaId');
  const hastaId = h === null || h === '' ? null : Number(h);
  const hr = q.get('hastaRappi');
  const hastaRappi = hr === null || hr === '' ? null : Number(hr);
  if (
    (hastaId !== null && !Number.isSafeInteger(hastaId)) ||
    (hastaRappi !== null && !Number.isSafeInteger(hastaRappi))
  )
    return json({ error: 'Tanda inválida.' }, 400);
  return json(
    await construirOrdenes(
      sucursal && q.get('solo') === '1'
        ? sucursales.filter((x) => sucursal.includes(x.companyId))
        : sucursales,
      {
        fecha,
        desde,
        hasta,
        sucursal,
        forma,
        pagina,
        todo: q.get('todo') === '1',
        hastaId,
        hastaRappi,
      },
      a.db,
      req.signal,
    ),
  );
}
