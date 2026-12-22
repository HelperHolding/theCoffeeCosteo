// lib/comercializadora/abasto/armar.ts
// Lo que muestra Abasto vs Venta de una semana, leído una sola vez para la página y para las descargas.
import 'server-only';
import { leerReporteSemanal } from '@/lib/comercializadora/reporteSemanal';
import { leerDatosCompras } from '@/lib/comercializadora/compras/datos';
import { leerEstatusSku, leerHistorialOc } from '@/lib/comercializadora/abasto/datos';
import { indicadores, periodoDe, type Indicadores } from '../../../supabase/functions/_shared/compras/tablero.ts';
import { armarChoque, type Choque } from '../../../supabase/functions/_shared/abasto/choque.ts';
import type { Surtido } from '../../../supabase/functions/_shared/reporte/surtido.ts';
import type { Seccion } from '../../../supabase/functions/_shared/reporte/tipos.ts';

export type DatosAbasto = {
  semana: string;
  aviso: string | null;
  venta: number | null;
  surtido: Surtido | null;
  k: Indicadores | null;
  /** null: el reporte en caché es de antes del faltante por artículo y hay que actualizarlo. */
  choque: Seccion<Choque> | null;
};

export async function leerAbasto(db: unknown, semana: string, hoy: string, forzar: boolean): Promise<{ ok: true; datos: DatosAbasto } | { ok: false; error: string }> {
  const [r, compras, estatus] = await Promise.all([
    leerReporteSemanal(semana, forzar),
    // Las OCs ya recibidas solo están en el historial (com_compras_oc.lineas): sin él la causa sería engañosa.
    Promise.all([leerDatosCompras(db), leerHistorialOc(db)]).then(
      ([x, historial]) => ({ ok: true as const, datos: { ...x.datos, historial } }),
      (e) => ({ ok: false as const, error: String((e as Error)?.message ?? e) }),
    ),
    leerEstatusSku(db).catch(() => ({}) as Record<string, string | null>),
  ]);
  if (!r.ok) return { ok: false, error: r.error };
  const x = r.reporte;
  const k = compras.ok
    ? indicadores(compras.datos, { periodo: semana, categoria: null, proveedor: null, comprador: null }, periodoDe(semana, hoy))
    : null;
  const choque: Seccion<Choque> | null = !x.faltantes ? null
    : !x.faltantes.ok ? { ok: false, error: x.faltantes.error }
    : !compras.ok ? { ok: false, error: compras.error }
    : { ok: true, datos: armarChoque(x.faltantes.datos, compras.datos, estatus) };
  return {
    ok: true,
    datos: { semana, aviso: r.aviso, venta: x.ventas.ok ? x.ventas.datos.total : null, surtido: x.surtido.ok ? x.surtido.datos : null, k, choque },
  };
}
