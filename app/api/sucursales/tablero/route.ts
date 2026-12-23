import { accesoSucursales } from '@/lib/supabase/sesion';
import { alcanceDe, rpcDelAlcance, vacioDe } from '@/lib/sucursales/alcance';
import { SEMANAS_PERMITIDAS, hoyLocal } from '@/lib/sucursales/datos';
import { diaLunes } from '@/lib/sucursales/metricas';
import {
  armarHoy,
  armarPeriodo,
  gruposSinBase,
  respuestaRango,
  type RpcHoy,
  type RpcPeriodo,
} from '@/lib/sucursales/resumen';
import { json } from '@/lib/sucursales/rutas';
import { leerConsulta, leerPeriodo, ventanasRango } from '@/lib/sucursales/tablero-fechas';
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
  const alcance = alcanceDe(q, a.companias, a.perfil.rol);
  if ('error' in alcance) return json({ error: alcance.error }, alcance.status);
  const sucursales = alcance.sucursales;
  if (!sucursales.length) return json({ error: vacioDe(alcance) }, 404);
  const semanas = Number(q.get('semanas') ?? '8');
  if (!(SEMANAS_PERMITIDAS as readonly number[]).includes(semanas))
    return json({ error: 'Semanas: 4, 8 o 12.' }, 400);

  const hoys = sucursales.map((s) => hoyLocal(s).fecha);
  const hoy = hoys.reduce((m, f) => (f > m ? f : m));
  // Último día cerrado en todas las zonas: el anterior al «hoy» más temprano. Un rango puede llegar al más tardío.
  const ayer = sumarDias(
    hoys.reduce((m, f) => (f < m ? f : m)),
    -1,
  );
  const consulta = leerConsulta(q, ayer, hoy);
  if ('error' in consulta) return json({ error: consulta.error }, 400);
  const pr = leerPeriodo(q, ayer, hoy);
  if (pr && 'error' in pr) return json({ error: pr.error }, 400);
  // Un rango lee: el rango, los días de antes (barras) y, si llega a hoy, sus días cerrados y otros tantos de antes.
  const v = consulta.modo === 'rango' ? ventanasRango(consulta) : null;
  const ventanas =
    consulta.modo === 'rango' && v
      ? ([[consulta.desde, consulta.hasta], v.barras, v.base, v.cerrados] as const)
      : ([] as const);
  // Las que aún no abrían la semana anterior se leen aparte: no entran en el cambio de cada barra.
  const grupos = consulta.modo === 'rango' ? gruposSinBase(consulta.desde, consulta.hasta, sucursales) : [];

  // El periodo de abajo: las fechas que se pidieron o semanas completas (lunes a domingo) hasta el domingo pasado, en
  // la fecha de la Ciudad de México.
  const lunes = sumarDias(hoy, -diaLunes(hoy));
  const hasta = pr ? pr.hasta : sumarDias(lunes, -1);
  const desde = pr ? pr.desde : sumarDias(lunes, -7 * semanas);
  const companias = sucursales.map((s) => s.companyId);
  const periodo = (d: string, h: string, cs = companias) =>
    rpcDelAlcance(a.db, alcance, 'sucursales_tablero_periodo', {
      p_companias: cs,
      p_desde: d,
      p_hasta: h,
    });
  const [h, p, ...lr] = await Promise.all([
    consulta.modo === 'rango'
      ? null
      : rpcDelAlcance(a.db, alcance, 'sucursales_tablero_hoy', {
          p_companias: companias,
          p_hoys: consulta.modo === 'dia' ? companias.map(() => consulta.dia) : hoys,
        }),
    periodo(desde, hasta),
    ...ventanas.map((w) => (w ? periodo(w[0], w[1]) : null)),
    ...grupos.map((g) => periodo(g.desde, g.hasta, g.companias)),
  ]);
  const fallo = [h, p, ...lr].find((x) => x && (x.error || !x.data));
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
    const [actual, barras, previo, cerrados] = ventanas.map((w, i) =>
      w && lr[i] ? armarPeriodo(lr[i].data as unknown as RpcPeriodo, w[0], w[1], sucursales) : null,
    );
    return json<TableroMexico>({
      ...base,
      ...respuestaRango(
        consulta,
        actual!,
        barras!,
        previo,
        cerrados,
        sucursales,
        grupos.map((g, i) => ({
          hasta: g.hasta,
          dias: armarPeriodo(
            lr[ventanas.length + i]!.data as unknown as RpcPeriodo,
            g.desde,
            g.hasta,
            sucursales,
          ).dias,
        })),
      ),
    });
  }
  return json<TableroMexico>({
    ...base,
    modo: consulta.modo,
    ...(consulta.modo === 'dia' ? { fecha: consulta.dia } : {}),
    hoy: armarHoy(h!.data as unknown as RpcHoy, sucursales),
  });
}
