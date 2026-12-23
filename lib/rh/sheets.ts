import { createSign } from 'node:crypto';
import { clave } from './normalizar';
import type { Hoja, LibroCrudo } from './tipos';

/**
 * Cliente mínimo de la API de Google Sheets v4 con la cuenta de servicio rh-lector, sin dependencias y solo con el
 * permiso spreadsheets.readonly (la plataforma NUNCA escribe en los Sheets). Dos formas de identificarse:
 * - **Sin llave (la que se usa):** Vercel entrega en cada función un token OIDC firmado por el equipo; Google lo
 *   cambia por un token propio (STS, Workload Identity Federation) y con él se pide uno de rh-lector
 *   (IAM Credentials). No hay ningún secreto guardado. La organización bloquea las llaves JSON.
 * - **Con llave JSON** (si algún día se permite): OAuth 2.0 «JWT bearer» (RFC 7523) firmado RS256 con node:crypto.
 * El token de Google se guarda en memoria hasta 1 min antes de vencer.
 */

/** Llave JSON de la cuenta de servicio. */
export interface Llave {
  client_email: string;
  private_key: string;
}

/** Federación sin llave: la cuenta a usar y el proveedor de identidad de Google que confía en Vercel. */
export interface Federada {
  client_email: string;
  /** projects/<número>/locations/global/workloadIdentityPools/<pool>/providers/<proveedor> */
  proveedor: string;
  /** De dónde sale el token OIDC de Vercel; por omisión, el de la petición en curso. */
  tokenVercel?: () => string | undefined;
}

export type Credenciales = Llave | Federada;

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
const STS = 'https://sts.googleapis.com/v1/token';
const IAM = 'https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts';
const PROVEEDOR =
  /^projects\/\d+\/locations\/global\/workloadIdentityPools\/[a-z0-9-]+\/providers\/[a-z0-9-]+$/;
const API = 'https://sheets.googleapis.com/v4/spreadsheets';

/** Hojas que se leen; P.E. es opcional (Dodo no la tiene). Dashboard y Rotación nunca (tienen errores, §3). */
export const HOJAS = {
  contador: 'Contador base',
  plantilla: 'Plantilla Autorizada',
  inputs: 'Inputs',
  pe: 'P.E.',
} as const;

/** Lee RH_GOOGLE_CREDENCIALES: el JSON completo de la llave de la cuenta de servicio, tal como lo baja Google. */
export function credencialesDe(valor: string | undefined): Llave | null {
  if (!valor?.trim()) return null;
  let j: Partial<Llave>;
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

/**
 * Decide cómo conectarse a partir de las variables de entorno:
 * - RH_GOOGLE_CREDENCIALES (llave JSON), si existe;
 * - si no, RH_GOOGLE_CUENTA + RH_GOOGLE_PROVEEDOR (sin llave, con el token OIDC de Vercel);
 * - si no hay ninguna, null: el tablero usa los datos de prueba.
 */
export function conexionDe(env: Record<string, string | undefined>): Credenciales | null {
  const llave = credencialesDe(env.RH_GOOGLE_CREDENCIALES);
  if (llave) return llave;
  const cuenta = env.RH_GOOGLE_CUENTA?.trim();
  const proveedor = env.RH_GOOGLE_PROVEEDOR?.trim()
    .replace(/^(https:)?\/\/iam\.googleapis\.com\//, '')
    .replace(/\/+$/, '');
  if (!cuenta && !proveedor) return null;
  if (!cuenta || !proveedor)
    throw new ErrorConexion(
      'credenciales',
      'Para conectar sin llave hacen falta las dos variables: RH_GOOGLE_CUENTA y RH_GOOGLE_PROVEEDOR.',
    );
  if (!cuenta.endsWith('.iam.gserviceaccount.com'))
    throw new ErrorConexion('credenciales', 'RH_GOOGLE_CUENTA debe ser el correo de la cuenta de servicio.');
  if (!PROVEEDOR.test(proveedor))
    throw new ErrorConexion(
      'credenciales',
      'RH_GOOGLE_PROVEEDOR debe verse así: projects/<número>/locations/global/workloadIdentityPools/<pool>/providers/<proveedor>.',
    );
  return { client_email: cuenta, proveedor };
}

/**
 * Token OIDC de Vercel de la petición en curso: Vercel lo manda en la cabecera x-vercel-oidc-token (mismo lugar
 * donde lo busca @vercel/oidc) y, en compilación o con `vercel env pull`, en VERCEL_OIDC_TOKEN.
 */
export function tokenVercel(): string | undefined {
  const contexto = (
    globalThis as {
      [k: symbol]: { get?: () => { headers?: Record<string, string | undefined> } } | undefined;
    }
  )[Symbol.for('@vercel/request-context')]?.get?.();
  const deEncabezado = contexto?.headers?.['x-vercel-oidc-token'];
  // VERCEL_OIDC_TOKEN es el de compilación (dura 1 h): en producción solo sirve el de la petición.
  return (
    deEncabezado ||
    (process.env.VERCEL_ENV === 'production' ? undefined : process.env.VERCEL_OIDC_TOKEN) ||
    undefined
  );
}

const b64url = (s: string | Buffer) => Buffer.from(s).toString('base64url');

export function firmarJwt(c: Llave, ahora = Math.floor(Date.now() / 1000)): string {
  const cabecera = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const cuerpo = b64url(
    JSON.stringify({ iss: c.client_email, scope: ALCANCE, aud: TOKEN, iat: ahora, exp: ahora + 3600 }),
  );
  const firma = createSign('RSA-SHA256').update(`${cabecera}.${cuerpo}`).sign(c.private_key);
  return `${cabecera}.${cuerpo}.${b64url(firma)}`;
}

let enMemoria: { correo: string; token: string; vence: number } | null = null;

async function tokenConLlave(c: Llave, f: typeof fetch): Promise<string> {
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
  guardar(c.client_email, j.access_token, Date.now() + (j.expires_in ?? 3600) * 1000);
  return j.access_token;
}

async function tokenFederado(c: Federada, f: typeof fetch): Promise<string> {
  const oidc = (c.tokenVercel ?? tokenVercel)();
  if (!oidc)
    throw new ErrorConexion(
      'credenciales',
      'Vercel no entregó su token OIDC. Activa «OIDC Federation» en Settings → Security del proyecto y vuelve a desplegar.',
    );
  const sts = await f(STS, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      grantType: 'urn:ietf:params:oauth:grant-type:token-exchange',
      audience: `//iam.googleapis.com/${c.proveedor}`,
      scope: 'https://www.googleapis.com/auth/cloud-platform',
      requestedTokenType: 'urn:ietf:params:oauth:token-type:access_token',
      subjectTokenType: 'urn:ietf:params:oauth:token-type:jwt',
      subjectToken: oidc,
    }),
    cache: 'no-store',
  }).catch(() => null);
  if (!sts) throw new ErrorConexion('red', 'No hubo respuesta de Google. Intenta de nuevo en un momento.');
  const federado = (await sts.json().catch(() => ({}))) as {
    access_token?: string;
    error?: string;
    error_description?: string;
  };
  if (!sts.ok || !federado.access_token) {
    console.error('[rh] sts', sts.status, federado.error, federado.error_description);
    fallaTemporal(sts.status);
    throw new ErrorConexion(
      'credenciales',
      'Google no aceptó el token de Vercel. Revisa el proveedor de identidad «vercel» en Google Cloud.',
    );
  }
  const r = await f(`${IAM}/${encodeURIComponent(c.client_email)}:generateAccessToken`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${federado.access_token}` },
    body: JSON.stringify({ scope: [ALCANCE], lifetime: '3600s' }),
    cache: 'no-store',
  }).catch(() => null);
  if (!r) throw new ErrorConexion('red', 'No hubo respuesta de Google. Intenta de nuevo en un momento.');
  const j = (await r.json().catch(() => ({}))) as {
    accessToken?: string;
    expireTime?: string;
    error?: { status?: string; message?: string };
  };
  if (!r.ok || !j.accessToken) {
    console.error('[rh] iamcredentials', r.status, j.error?.status, j.error?.message);
    fallaTemporal(r.status);
    throw new ErrorConexion(
      'credenciales',
      `Vercel no tiene permiso para usar la cuenta ${c.client_email} (falta el rol «Workload Identity User»).`,
    );
  }
  const vence = Date.parse(j.expireTime ?? '') || Date.now() + 3_600_000;
  guardar(c.client_email, j.accessToken, vence);
  return j.accessToken;
}

/** 429 y 5xx de Google son pasajeros: no hay que mandar a revisar la configuración. */
function fallaTemporal(status: number) {
  if (status === 429) throw new ErrorConexion('cuota', 'Google pidió esperar (cuota). Intenta en un minuto.');
  if (status >= 500)
    throw new ErrorConexion('red', `Google respondió ${status}. Intenta de nuevo en un momento.`);
}

function guardar(correo: string, tk: string, vence: number) {
  enMemoria = { correo, token: tk, vence };
}

async function token(c: Credenciales, f: typeof fetch): Promise<string> {
  if (enMemoria && enMemoria.correo === c.client_email && enMemoria.vence > Date.now() + 60_000)
    return enMemoria.token;
  return 'private_key' in c ? tokenConLlave(c, f) : tokenFederado(c, f);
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
  const meta = await pedir<{ sheets?: { properties: { title: string; sheetId?: number } }[] }>(
    `${API}/${encodeURIComponent(id)}?fields=sheets.properties(title,sheetId)`,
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
  const gidContador =
    meta.sheets?.find((s) => s.properties.title === buscar(HOJAS.contador))?.properties.sheetId ?? null;
  return {
    contador: hojas.contador,
    plantilla: hojas.plantilla,
    inputs: hojas.inputs,
    pe: hojas.pe ?? null,
    origen: { id, gidContador },
  };
}
