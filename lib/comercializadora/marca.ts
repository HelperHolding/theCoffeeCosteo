/**
 * Filtro por marca de la Comercializadora (2026-12-07). La marca de cada artículo es su «Modelo de negocio» de Zoho
 * (`com_catalogo.modelo_negocio`, campo cf_modelo_de_negocio que trae zoho-sync): The Coffee, Dodo, Hush, Honest People…
 * Las opciones salen de las marcas que tienen artículos no inactivos; lo sin marca solo se ve en «Todas».
 * La elección se recuerda en la URL (?marca=) y en una cookie, para que cada quien vuelva a ver la suya.
 */
import { esInactivo } from './estatus';

export const TODAS = 'todas';
export const PARAM_MARCA = 'marca';
export const COOKIE_MARCA = 'com_marca';

/** Nombre a mostrar cuando el de Zoho no basta ("Dodo" es Dodo Pizza). */
const ETIQUETAS: Record<string, string> = { dodo: 'Dodo Pizza' };
/** The Coffee y Dodo primero; el resto en orden alfabético. */
const PRIMERO = ['the-coffee', 'dodo'];

export interface OpcionMarca {
  clave: string;
  etiqueta: string;
}

/** Clave estable de la marca para la URL: "The Coffee" → "the-coffee"; null si no tiene marca. */
export function claveMarca(modelo: string | null | undefined): string | null {
  const c = String(modelo ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  return c || null;
}

/**
 * Opciones del filtro: «Todas» y cada marca con al menos un artículo que no esté inactivo (estatus vigente de Zoho).
 * Una marca con solo inactivos (hoy Honest People) dejaría la pantalla vacía; sus artículos siguen en «Todas».
 */
export function opcionesMarca(
  articulos: { modelo_negocio?: string | null; estatus?: string | null; zoho_estatus?: string | null }[],
): OpcionMarca[] {
  const vistas = new Map<string, string>();
  for (const a of articulos) {
    if (esInactivo(a)) continue;
    const c = claveMarca(a.modelo_negocio);
    if (c && !vistas.has(c)) vistas.set(c, ETIQUETAS[c] ?? String(a.modelo_negocio).trim());
  }
  const rango = (c: string) => (PRIMERO.includes(c) ? PRIMERO.indexOf(c) : PRIMERO.length);
  const marcas = [...vistas.entries()]
    .sort((a, b) => rango(a[0]) - rango(b[0]) || a[1].localeCompare(b[1], 'es'))
    .map(([clave, etiqueta]) => ({ clave, etiqueta }));
  return [{ clave: TODAS, etiqueta: 'Todas las marcas' }, ...marcas];
}

/** Marca pedida: la de la URL manda; si no hay, la de la cookie; si no, «Todas». */
export function marcaPedida(url: string | string[] | undefined, cookie: string | undefined): string {
  const u = Array.isArray(url) ? url[0] : url;
  return claveMarca(u) ?? claveMarca(cookie) ?? TODAS;
}

/** La marca pedida si existe entre las opciones; si no (p. ej. una cookie vieja), «Todas». */
export function marcaValida(pedida: string, opciones: OpcionMarca[]): string {
  return opciones.some((o) => o.clave === pedida) ? pedida : TODAS;
}

/** SKU → clave de marca, para filtrar filas que no traen la marca consigo. */
export function marcasPorSku(articulos: { sku: string; modelo_negocio?: string | null }[]): Record<string, string | null> {
  return Object.fromEntries(articulos.map((a) => [a.sku, claveMarca(a.modelo_negocio)]));
}

/** ¿El artículo entra con esta marca? Con «Todas», todo (también lo sin marca). */
export function esDeMarca(clave: string | null | undefined, marca: string): boolean {
  return marca === TODAS || clave === marca;
}
