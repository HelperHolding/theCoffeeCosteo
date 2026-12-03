import { diasEntre, fechaValida, sumarDias } from './tiempo';

/**
 * Fechas del Tablero de México (docs/sucursales/16): hoy en vivo, un día cerrado o un rango de días que puede llegar a
 * hoy. Se comparte entre la ruta, la vista de prueba y las pruebas.
 */

/** Primer día con historial de las 79 sucursales (corte.ts lo cargó desde el 10 de agosto de 2026). */
export const HISTORIAL_DESDE = '2026-08-10';
/** Límite de sucursales_tablero_periodo (120 días por lectura); el periodo anterior lee otros tantos. */
export const RANGO_MAX_DIAS = 120;

export type ConsultaTablero =
  | { modo: 'vivo' }
  | { modo: 'dia'; dia: string }
  | {
      modo: 'rango';
      desde: string;
      hasta: string;
      /** Los mismos días justo antes de los días cerrados del rango, para el cambio. */
      previoDesde: string;
      previoHasta: string;
      dias: number;
      /** Días cerrados del rango (de `desde` a ayer): solo esos se comparan. Igual a `dias` si el rango ya cerró. */
      cerrados: number;
      /** Primer día del rango que todavía no cierra en todas las zonas (hoy), o null si el rango ya cerró. */
      enCurso: string | null;
    };

/**
 * Lee `dia` o `desde` y `hasta` de la URL. `ayer` es el último día cerrado en TODAS las sucursales (el día anterior al
 * «hoy» más temprano entre zonas) y `hoy`, el «hoy» más tardío: un día solo puede ser cerrado, un rango puede llegar a
 * hoy. Con días en curso, el cambio compara solo los días cerrados contra otros tantos justo antes (un día a medias
 * contra uno completo saldría a la baja). Sin fechas, es hoy en vivo.
 */
export function leerConsulta(
  q: URLSearchParams,
  ayer: string,
  hoy: string = ayer,
): ConsultaTablero | { error: string } {
  const dia = q.get('dia');
  const desde = q.get('desde');
  const hasta = q.get('hasta');
  if (dia !== null) {
    if (!fechaValida(dia)) return { error: 'Día inválido (AAAA-MM-DD).' };
    if (dia < HISTORIAL_DESDE || dia > ayer)
      return { error: `El día debe estar del ${HISTORIAL_DESDE} al ${ayer}.` };
    return { modo: 'dia', dia };
  }
  if (desde !== null || hasta !== null) {
    if (!fechaValida(desde) || !fechaValida(hasta)) return { error: 'Rango inválido (AAAA-MM-DD).' };
    if (desde > hasta) return { error: 'El rango empieza después de terminar.' };
    const ultimo = hoy > ayer ? hoy : ayer;
    if (desde < HISTORIAL_DESDE || hasta > ultimo)
      return { error: `El rango debe estar del ${HISTORIAL_DESDE} al ${ultimo}.` };
    const dias = diasEntre(desde, hasta) + 1;
    if (dias > RANGO_MAX_DIAS) return { error: `El rango puede tener hasta ${RANGO_MAX_DIAS} días.` };
    const enCurso = hasta > ayer ? (desde > ayer ? desde : sumarDias(ayer, 1)) : null;
    const cerrados = enCurso ? diasEntre(desde, enCurso) : dias;
    // Sin días cerrados (el rango es solo hoy) no hay cambio; el periodo anterior queda para las barras por día.
    const base = cerrados || dias;
    return {
      modo: 'rango',
      desde,
      hasta,
      previoDesde: sumarDias(desde, -base),
      previoHasta: sumarDias(desde, -1),
      dias,
      cerrados,
      enCurso,
    };
  }
  return { modo: 'vivo' };
}

/**
 * Último día de la ventana que se lee aparte para el cambio de un rango que llega a hoy (de `desde` a ayer), o null
 * si no hace falta: el rango ya cerró (el cambio sale del rango mismo) o no tiene días cerrados (no hay cambio).
 */
export function hastaCerrados(c: Extract<ConsultaTablero, { modo: 'rango' }>): string | null {
  return c.enCurso && c.cerrados > 0 ? sumarDias(c.enCurso, -1) : null;
}
