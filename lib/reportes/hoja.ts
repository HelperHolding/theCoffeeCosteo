// lib/reportes/hoja.ts
/**
 * Hoja del PDF de los tableros: carta horizontal. La impresión va sin márgenes de página para que el fondo del tema
 * (claro u oscuro) llegue a la orilla; los márgenes son el relleno del body, repetido en cada hoja
 * (box-decoration-break: clone), y el pie de página se dibuja en el relleno de abajo. Lo comparten el navegador (no
 * partir tarjetas que caben en una hoja, relleno) y el servidor (escala de impresión).
 */
export const MARGEN_MM = { lados: 10, arriba: 10, abajo: 14 } as const;
const mmAPx = (mm: number) => (mm / 25.4) * 96;
/** Ancho y alto útiles a 96 ppp: 279.4 × 215.9 mm menos márgenes. */
export const ANCHO_UTIL_PX = Math.floor(mmAPx(279.4 - 2 * MARGEN_MM.lados));
export const ALTO_UTIL_PX = Math.floor(mmAPx(215.9 - MARGEN_MM.arriba - MARGEN_MM.abajo));

/** Escala para que la vista, con el ancho que tenía en pantalla, quepa entera a lo ancho de la hoja. */
export const escalaPara = (ancho: number) => Math.min(1, Math.max(0.35, ANCHO_UTIL_PX / ancho));
/** Alto de una hoja en px de la vista (antes de escalar). */
export const altoHojaPara = (ancho: number) => ALTO_UTIL_PX / escalaPara(ancho);
/** Relleno del body (px de la vista) que, ya escalado, mide los márgenes en milímetros. */
export const rellenoPara = (ancho: number) => {
  const px = (mm: number) => `${(mmAPx(mm) / escalaPara(ancho)).toFixed(2)}px`;
  return `${px(MARGEN_MM.arriba)} ${px(MARGEN_MM.lados)} ${px(MARGEN_MM.abajo)}`;
};
