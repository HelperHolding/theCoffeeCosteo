import 'server-only';
import { unstable_cache } from 'next/cache';
import { headers } from 'next/headers';
import { FIXTURES, HOY_PRUEBA } from './fixtures';
import { conexionDe, leerSheets, tokenVercel, type Credenciales } from './sheets';
import type { IdLibro, LibroCrudo } from './tipos';

/**
 * Fuente de datos de RH: las hojas crudas de un libro (Contador base, Plantilla Autorizada, Inputs y, si existe, P.E.).
 * - Con RH_GOOGLE_CUENTA + RH_GOOGLE_PROVEEDOR (sin llave, token OIDC de Vercel) o RH_GOOGLE_CREDENCIALES (llave
 *   JSON): lee el Sheet por la API (F2), con caché de 60 s por libro (etiqueta `rh:<libro>`) que vacían el botón
 *   «Actualizar ahora» y el aviso del Apps Script (/api/rh/refrescar).
 * - Sin ellas (desarrollo, arnés o antes de conectar): los datos de prueba de lib/rh/fixtures.ts.
 * El P.E. se lee de la hoja «P.E.» del propio libro (ya importada con IMPORTRANGE), así que basta compartir los 2 libros.
 */
export interface Lectura {
  crudo: LibroCrudo;
  fuente: 'prueba' | 'sheets';
  /** ISO del momento en que se leyó el Sheet (en caché, el de la lectura guardada). */
  leidoEn: string;
  /** «Hoy» con el que se calculan antigüedades (en prueba, fijo para que los datos no envejezcan). */
  hoy: string;
}

/** IDs de los libros (los de la URL del Sheet); se pueden cambiar sin desplegar código con RH_SHEET_<LIBRO>. */
const SHEETS: Record<IdLibro, string> = {
  thecoffee: process.env.RH_SHEET_THECOFFEE || '1YH6zLFoxztW1ZVDycCRCNpEgNy1LBcXA2pYi6o8v-hE',
  dodo: process.env.RH_SHEET_DODO || '1IpMe7CmkEdMfb7lML4msoaT9AH4VIblve9ZUXes2x-4',
};

export const VIDA_CACHE = 60;
export const etiquetaRh = (libro: IdLibro) => `rh:${libro}`;

/** Fecha de hoy en la Ciudad de México (YYYY-MM-DD). */
export const hoyMexico = (ahora = new Date()) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City' }).format(ahora);

const leerGuardado = (libro: IdLibro, c: Credenciales) =>
  unstable_cache(
    async () => ({ crudo: await leerSheets(SHEETS[libro], c), leidoEn: new Date().toISOString() }),
    ['rh-libro', libro, SHEETS[libro]],
    { revalidate: VIDA_CACHE, tags: [etiquetaRh(libro)] },
  )();

/** El token OIDC que Vercel manda con esta petición; se toma aquí, fuera de la caché, y se le pasa a la lectura. */
async function tokenDeLaPeticion(): Promise<string | undefined> {
  try {
    return (await headers()).get('x-vercel-oidc-token') || tokenVercel();
  } catch {
    return tokenVercel();
  }
}

export async function leerLibro(libro: IdLibro): Promise<Lectura> {
  const c = conexionDe(process.env);
  if (!c)
    return { crudo: FIXTURES[libro](), fuente: 'prueba', leidoEn: new Date().toISOString(), hoy: HOY_PRUEBA };
  if (!('private_key' in c)) {
    const oidc = await tokenDeLaPeticion();
    c.tokenVercel = () => oidc;
  }
  const { crudo, leidoEn } = await leerGuardado(libro, c);
  return { crudo, fuente: 'sheets', leidoEn, hoy: hoyMexico() };
}
