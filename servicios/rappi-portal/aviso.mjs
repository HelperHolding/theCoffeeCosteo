// Qué del lector va al correo y qué no (docs/rappi-portal/02). Funciones puras.

/**
 * Pedidos que Rappi cuenta (`total_rows`) y no devuelve en el listado. Visto desde el 2026-11-02: tampoco salen en su
 * historial ni en su descarga (docs/rappi-portal/01), y son ~7–10 % de lo leído en cualquier semana. Por eso no se
 * listan tienda por tienda: se resumen y solo se avisa si el porcentaje pasa de UMBRAL_FALTANTES_PCT.
 */
export const UMBRAL_FALTANTES_PCT = 12;
export function faltantesDe(tiendas, leidos) {
  const pares = (tiendas ?? []).flatMap((t) =>
    Object.entries(t.por_dia ?? {})
      .filter(([, c]) => c.total_rows > c.devueltos)
      .map(([dia, c]) => ({ tienda: t.rappi_tienda_id, dia, faltan: c.total_rows - c.devueltos })),
  );
  const pedidos = pares.reduce((a, p) => a + p.faltan, 0);
  return {
    pedidos,
    tienda_dias: pares.length,
    pct: leidos > 0 ? Math.round((pedidos / leidos) * 1000) / 10 : 0,
    mayores: [...pares]
      .sort((a, b) => b.faltan - a.faltan || a.tienda.localeCompare(b.tienda) || a.dia.localeCompare(b.dia))
      .slice(0, 3)
      .map((p) => `${p.tienda} ${p.dia}: ${p.faltan}`),
  };
}

/** Texto para el mensaje de la corrida; vacío si no faltó nada. */
export const textoFaltantes = (f) =>
  f.pedidos
    ? `Rappi contó ${f.pedidos} pedidos que no muestra (${f.pct} % de lo leído, en ${f.tienda_dias} tienda-días; tampoco salen en su historial ni en su descarga). Los que más: ${f.mayores.join(', ')}.`
    : '';

/**
 * Respuestas de Nivel de servicio que no son falla: availability-monitoring da 204 (sin contenido) en tiendas sin
 * datos de disponibilidad (las Turbo «no hub» de Interlomas, Tecnológico y Metepec, sin pedidos en Rappi). Visto del
 * 2026-12-07 al 11: salía como falla en cada cierre.
 */
export const sinDatos = (ruta, status) =>
  status === 204 && /\/availability-monitoring\/\d+(\?|$)/.test(String(ruta));
