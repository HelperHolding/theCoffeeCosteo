import { accesoSucursales } from '@/lib/supabase/sesion';
import { alcanceDe, rpcDelAlcance, vacioDe } from '@/lib/sucursales/alcance';
import { SEMANAS_PERMITIDAS, hoyLocal } from '@/lib/sucursales/datos';
import { diaLunes } from '@/lib/sucursales/metricas';
import {
  armarHoy,
  armarPeriodo,
  respuestaRango,
  type RpcHoy,
  type RpcPeriodo,
} from '@/lib/sucursales/resumen';
import { json } from '@/lib/sucursales/rutas';
import { hastaCerrados, leerConsulta } from '@/lib/sucursales/tablero-fechas';
import { sumarDias } from '@/lib/sucursales/tiempo';
import type { TableroMexico } from '@/lib/sucursales/contratos';

export const runtime = 'nodejs';

/**
 * Tablero de México (docs/sucursales/16): solo lee los totales que guarda el corte, de las sucursales asignadas Y
 * configuradas del usuario (sucursales_acceso en la base, además del filtro aquí). Nunca lee pedidos.
 * Sin fechas es hoy en vivo; con `dia` es un día cerrado y con `desde` y `hasta`, un rango que puede llegar a hoy.
 * Con `ciudad` es el tablero de esa ciudad (docs/sucursales/19): todas sus sucursales, para quien tiene el módulo.
 */
export async function GET(req: Request) {
  const a = await accesoSucursales();
  if (!a.ok) return json({ error: a.mensaje }, a.status);
  const q = new URL(req.url).searchParams;
  const alcance = alcanceDe(q, a.companias);
  if ('error' in alcance) return json({ error: alcance.error }, alcance.status);
  const sucursales = alcance.sucursales;
  if (!sucursales.length) return json({ error: vacioDe(alcance) }, 404);
  const semanas = Number(q.get('semanas') ?? '8');
  if (!(SEMANAS_PERMITIDAS as readonly number[]).includes(semanas))
    return json({ error: 'Semanas: 4, 8 o 12.' }, 400);

  const hoys = sucursales.map((s) => hoyLocal(s).fecha);
  const hoy = hoys.reduce((m, f) => (f > m ? f : m));
  // Último día cerrado en todas las zonas: el anterior al «hoy» más temprano. Un rango puede llegar al más tardío.
  const consulta = leerConsulta(
    q,
    sumarDias(
      hoys.reduce((m, f) => (f < m ? f : m)),
      -1,
    ),
    hoy,
  );
  if ('error' in consulta) return json({ error: consulta.error }, 400);
  const rango = consulta.modo === 'rango' ? consulta : null;
  // Si el rango llega a hoy, el cambio lee aparte sus días cerrados (de `desde` a ayer); sin días cerrados, no hay.
  const cerradosHasta = rango ? hastaCerrados(rango) : null;

  // Semanas completas (lunes a domingo) hasta el domingo pasado, en la fecha de la Ciudad de México.
  const lunes = sumarDias(hoy, -diaLunes(hoy));
  const hasta = sumarDias(lunes, -1);
  const desde = sumarDias(lunes, -7 * semanas);
  const companias = sucursales.map((s) => s.companyId);
  const periodo = (d: string, h: string) =>
    rpcDelAlcance(a.db, alcance, 'sucursales_tablero_periodo', {
      p_companias: companias,
      p_desde: d,
      p_hasta: h,
    });
  const [h, p, r, rp, rc] = await Promise.all([
    consulta.modo === 'rango'
      ? null
      : rpcDelAlcance(a.db, alcance, 'sucursales_tablero_hoy', {
          p_companias: companias,
          p_hoys: consulta.modo === 'dia' ? companias.map(() => consulta.dia) : hoys,
        }),
    periodo(desde, hasta),
    rango ? periodo(rango.desde, rango.hasta) : null,
    rango ? periodo(rango.previoDesde, rango.previoHasta) : null,
    rango && cerradosHasta ? periodo(rango.desde, cerradosHasta) : null,
  ]);
  const fallo = [h, p, r, rp, rc].find((x) => x && (x.error || !x.data));
  if (fallo) {
    console.error('[sucursales] tablero', fallo.error);
    return json({ error: 'No se pudo leer el tablero.' }, 503);
  }
  const base = {
    generadoEn: new Date().toISOString(),
    semanas,
    periodo: armarPeriodo(p.data as unknown as RpcPeriodo, desde, hasta, sucursales),
  };
  if (consulta.modo === 'rango') {
    const actual = armarPeriodo(r!.data as unknown as RpcPeriodo, consulta.desde, consulta.hasta, sucursales);
    const previo = armarPeriodo(
      rp!.data as unknown as RpcPeriodo,
      consulta.previoDesde,
      consulta.previoHasta,
      sucursales,
    );
    const cerrados =
      rc && cerradosHasta
        ? armarPeriodo(rc.data as unknown as RpcPeriodo, consulta.desde, cerradosHasta, sucursales)
        : null;
    return json<TableroMexico>({
      ...base,
      ...respuestaRango(consulta, actual, previo, cerrados, sucursales),
    });
  }
  return json<TableroMexico>({
    ...base,
    modo: consulta.modo,
    ...(consulta.modo === 'dia' ? { fecha: consulta.dia } : {}),
    hoy: armarHoy(h!.data as unknown as RpcHoy, sucursales),
  });
}
