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
      /** Inicio de los `dias` días justo antes del rango (hasta `previoHasta`): el cambio de cada barra por día. */
      barrasDesde: string;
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
    // Sin días cerrados (el rango es solo hoy) no hay cambio.
    const base = cerrados || dias;
    return {
      modo: 'rango',
      desde,
      hasta,
      previoDesde: sumarDias(desde, -base),
      previoHasta: sumarDias(desde, -1),
      barrasDesde: sumarDias(desde, -dias),
      dias,
      cerrados,
      enCurso,
    };
  }
  return { modo: 'vivo' };
}

/**
 * El periodo de abajo (las semanas) con fechas propias: `pdesde` y `phasta`, días cerrados del historial a `ayer`,
 * hasta 120 días (el límite de la RPC). Sin ellas, null: las últimas 4, 8 o 12 semanas completas.
 * Un final después de `ayer` pero no después de `hoy` se recorta a `ayer`: alrededor de la medianoche el «ayer» del
 * centro (el del navegador) puede ir un día adelante del de la zona más atrasada, y no debe dejar la página en error.
 */
export function leerPeriodo(
  q: URLSearchParams,
  ayer: string,
  hoy: string = ayer,
): { desde: string; hasta: string } | null | { error: string } {
  const desde = q.get('pdesde');
  const pedido = q.get('phasta');
  if (desde === null && pedido === null) return null;
  if (!fechaValida(desde) || !fechaValida(pedido)) return { error: 'Periodo inválido (AAAA-MM-DD).' };
  const hasta = pedido > ayer && pedido <= hoy ? ayer : pedido;
  if (desde > hasta) return { error: 'El periodo empieza después de terminar.' };
  if (desde < HISTORIAL_DESDE || hasta > ayer)
    return { error: `El periodo debe estar del ${HISTORIAL_DESDE} al ${ayer}.` };
  if (diasEntre(desde, hasta) + 1 > RANGO_MAX_DIAS)
    return { error: `El periodo puede tener hasta ${RANGO_MAX_DIAS} días.` };
  return { desde, hasta };
}

type Ventana = [desde: string, hasta: string];

/**
 * Qué lee la ruta para un rango, además del rango mismo: `barras`, los `dias` días justo antes (el cambio de cada
 * barra contra el mismo día de la semana anterior, como un rango cerrado). Si el rango llega a hoy y tiene días
 * cerrados, también `cerrados` (de `desde` a ayer) y `base` (otros tantos días justo antes), para el cambio; si no,
 * van en null: el rango cerrado se compara con `barras` y el de solo hoy no tiene cambio.
 */
export function ventanasRango(c: Extract<ConsultaTablero, { modo: 'rango' }>): {
  barras: Ventana;
  base: Ventana | null;
  cerrados: Ventana | null;
} {
  const aparte = !!c.enCurso && c.cerrados > 0;
  return {
    barras: [c.barrasDesde, c.previoHasta],
    base: aparte ? [c.previoDesde, c.previoHasta] : null,
    cerrados: aparte ? [c.desde, sumarDias(c.enCurso!, -1)] : null,
  };
}
