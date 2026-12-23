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

/**
 * Tiendas de la cuenta que el lector no lee a propósito (revisado el 2026-12-17 con la lista brand/family/email):
 * copias y duplicados que arma el portal, y tiendas que todavía no tienen sucursal en la API del POS.
 */
export const TIENDAS_FUERA = {
  MX1930468098: 'The Coffee Aleden Puerta - Turbo (copy)',
  MX1930427928: 'The Coffee - (Menú duplicado)',
  MX1930455612: 'The Coffee Ventura (copy)',
  MX1930494474: 'The Coffee Montes Urales CDMX (sin sucursal en la API)',
  MX1930494482: 'The Coffee Colima CDMX (sin sucursal en la API)',
};

/** Tiendas de la lista de la cuenta (brand/family/email), con su marca: [{ id, nombre, marca }]. */
export function tiendasDeLaCuenta(familia) {
  const vistas = new Map();
  for (const b of Array.isArray(familia) ? familia : [])
    for (const s of b.stores ?? [])
      for (const t of [s, ...(s.children ?? [])])
        if (t?.id && !vistas.has(String(t.id)))
          vistas.set(String(t.id), {
            id: String(t.id),
            nombre: String(t.name ?? '').trim(),
            marca: String(b.brand_name ?? b.brand_id ?? '').trim(),
          });
  return [...vistas.values()];
}

/**
 * Tiendas que aparecen en la cuenta y el lector no lee (ni están en TIENDAS_FUERA): las aperturas que Rappi liga a
 * nuestro usuario de Partners. n8n avisa por correo una sola vez por tienda.
 */
export const tiendasNuevas = (cuenta, leidas, fuera = TIENDAS_FUERA) =>
  (cuenta ?? []).filter((t) => !leidas.includes(t.id) && !(t.id in fuera));
