import { createSign } from 'node:crypto';
import { clave } from './normalizar';
import type { Hoja, LibroCrudo } from './tipos';

/**
 * Cliente mínimo de la API de Google Sheets v4 con cuenta de servicio (OAuth 2.0 «JWT bearer», RFC 7523), sin
 * dependencias: firma RS256 con node:crypto, token en memoria hasta 1 min antes de vencer y solo el permiso
 * spreadsheets.readonly. La plataforma NUNCA escribe en los Sheets.
 */

export interface Credenciales {
  client_email: string;
  private_key: string;
}

export type TipoFalla = 'credenciales' | 'sin-acceso' | 'hoja-faltante' | 'cuota' | 'red';

/** Falla de conexión con un mensaje que se puede mostrar tal cual en el tablero (sin datos de personas). */
export class ErrorConexion extends Error {
  constructor(
    readonly tipo: TipoFalla,
    message: string,
  ) {
    super(message);
    this.name = 'ErrorConexion';
  }
}

const ALCANCE = 'https://www.googleapis.com/auth/spreadsheets.readonly';
const TOKEN = 'https://oauth2.googleapis.com/token';
const API = 'https://sheets.googleapis.com/v4/spreadsheets';

/** Hojas que se leen; P.E. es opcional (Dodo no la tiene). Dashboard y Rotación nunca (tienen errores, §3). */
export const HOJAS = {
  contador: 'Contador base',
  plantilla: 'Plantilla Autorizada',
  inputs: 'Inputs',
  pe: 'P.E.',
} as const;

/** Lee RH_GOOGLE_CREDENCIALES: el JSON completo de la llave de la cuenta de servicio, tal como lo baja Google. */
export function credencialesDe(valor: string | undefined): Credenciales | null {
  if (!valor?.trim()) return null;
  let j: Partial<Credenciales>;
  try {
    j = JSON.parse(valor);
  } catch {
    throw new ErrorConexion(
      'credenciales',
      'La llave de Google (RH_GOOGLE_CREDENCIALES) no es un JSON válido.',
    );
  }
  if (!j.client_email || !j.private_key)
    throw new ErrorConexion('credenciales', 'A la llave de Google le falta client_email o private_key.');
  // Pegada a mano en Vercel, la llave a veces llega con «\n» literales en lugar de saltos de línea.
  return { client_email: j.client_email, private_key: j.private_key.replace(/\\n/g, '\n') };
}

const b64url = (s: string | Buffer) => Buffer.from(s).toString('base64url');

export function firmarJwt(c: Credenciales, ahora = Math.floor(Date.now() / 1000)): string {
  const cabecera = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const cuerpo = b64url(
    JSON.stringify({ iss: c.client_email, scope: ALCANCE, aud: TOKEN, iat: ahora, exp: ahora + 3600 }),
  );
  const firma = createSign('RSA-SHA256').update(`${cabecera}.${cuerpo}`).sign(c.private_key);
  return `${cabecera}.${cuerpo}.${b64url(firma)}`;
}

let enMemoria: { correo: string; token: string; vence: number } | null = null;

async function token(c: Credenciales, f: typeof fetch): Promise<string> {
  if (enMemoria && enMemoria.correo === c.client_email && enMemoria.vence > Date.now() + 60_000)
    return enMemoria.token;
  let jwt: string;
  try {
    jwt = firmarJwt(c);
  } catch {
    throw new ErrorConexion('credenciales', 'La llave privada de Google no se pudo usar para firmar.');
  }
  const r = await f(TOKEN, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: jwt }),
    cache: 'no-store',
  }).catch(() => null);
  if (!r) throw new ErrorConexion('red', 'No hubo respuesta de Google. Intenta de nuevo en un momento.');
  const j = (await r.json().catch(() => ({}))) as { access_token?: string; expires_in?: number };
  if (!r.ok || !j.access_token)
    throw new ErrorConexion(
      'credenciales',
      'Google rechazó la llave de la cuenta de servicio (¿fue borrada?).',
    );
  enMemoria = {
    correo: c.client_email,
    token: j.access_token,
    vence: Date.now() + (j.expires_in ?? 3600) * 1000,
  };
  return j.access_token;
}

/** Solo para pruebas: olvida el token en memoria. */
export function olvidarToken() {
  enMemoria = null;
}

async function pedir<T>(url: string, tk: string, f: typeof fetch, correo: string): Promise<T> {
  const r = await f(url, { headers: { Authorization: `Bearer ${tk}` }, cache: 'no-store' }).catch(() => null);
  if (!r)
    throw new ErrorConexion('red', 'No hubo respuesta de Google Sheets. Intenta de nuevo en un momento.');
  if (r.status === 403 || r.status === 404)
    throw new ErrorConexion(
      'sin-acceso',
      `El libro no está compartido con la cuenta de servicio. Compártelo como Lector con ${correo}.`,
    );
  if (r.status === 429)
    throw new ErrorConexion(
      'cuota',
      'Google Sheets pidió esperar (cuota de lecturas). Intenta en un minuto.',
    );
  if (!r.ok)
    throw new ErrorConexion('red', `Google Sheets respondió ${r.status}. Intenta de nuevo en un momento.`);
  return (await r.json()) as T;
}

/**
 * Lee las hojas de un libro en 2 llamadas: los nombres de sus hojas (para localizarlas sin importar mayúsculas o
 * espacios y saber si existe P.E.) y luego values:batchGet con UNFORMATTED_VALUE + SERIAL_NUMBER (números y fechas
 * crudos, que normalizar() ya entiende).
 */
export async function leerSheets(id: string, c: Credenciales, f: typeof fetch = fetch): Promise<LibroCrudo> {
  const tk = await token(c, f);
  const meta = await pedir<{ sheets?: { properties: { title: string } }[] }>(
    `${API}/${encodeURIComponent(id)}?fields=sheets.properties.title`,
    tk,
    f,
    c.client_email,
  );
  const titulos = (meta.sheets ?? []).map((s) => s.properties.title);
  const buscar = (nombre: string) => titulos.find((t) => clave(t) === clave(nombre)) ?? null;
  const faltan = (['contador', 'plantilla', 'inputs'] as const).filter((k) => !buscar(HOJAS[k]));
  if (faltan.length)
    throw new ErrorConexion(
      'hoja-faltante',
      `No se encontró la hoja ${faltan.map((k) => `«${HOJAS[k]}»`).join(', ')} en el libro. ¿Se renombró o se borró?`,
    );
  const claves = (['contador', 'plantilla', 'inputs', 'pe'] as const).filter((k) => buscar(HOJAS[k]));
  const q = new URLSearchParams({
    valueRenderOption: 'UNFORMATTED_VALUE',
    dateTimeRenderOption: 'SERIAL_NUMBER',
  });
  for (const k of claves) q.append('ranges', `'${buscar(HOJAS[k])!.replace(/'/g, "''")}'`);
  const datos = await pedir<{ valueRanges?: { values?: Hoja }[] }>(
    `${API}/${encodeURIComponent(id)}/values:batchGet?${q}`,
    tk,
    f,
    c.client_email,
  );
  const hojas = Object.fromEntries(claves.map((k, i) => [k, datos.valueRanges?.[i]?.values ?? []]));
  return { contador: hojas.contador, plantilla: hojas.plantilla, inputs: hojas.inputs, pe: hojas.pe ?? null };
}
