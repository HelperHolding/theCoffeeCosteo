/**
 * El portal vive bajo helperholding.com/thecoffee (detrás de la puerta de HelperHolding), así que todo cuelga de este
 * prefijo (`basePath`). `next/link`, `redirect()`, `router.*` y los Server Actions lo agregan solos. A mano va en:
 * `<a href>`, `<img src>`, `<form action>` con texto, `fetch()`, `new Audio()`, el worker de MapLibre, redirects de
 * route handlers y URLs absolutas que salen del portal (correos).
 */
export const BASE = '/thecoffee';

/** Ruta interna con el prefijo. URL completas (Storage, blob:, data:), `?query`, `#ancla` y las que ya lo traen pasan igual. */
export function publica<T extends string | null | undefined>(ruta: T): T {
  if (!ruta || !ruta.startsWith('/') || ruta.startsWith('//')) return ruta;
  if (ruta === BASE || ruta.startsWith(`${BASE}/`) || ruta.startsWith(`${BASE}?`)) return ruta;
  return `${BASE}${ruta}` as T;
}

/** Selector de marca de helperholding.com. URL completa: desde portal.thecoffeemexico.com no existe /entrar. */
export const SELECTOR_MARCAS = 'https://www.helperholding.com/entrar';
