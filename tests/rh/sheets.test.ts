import { createVerify, generateKeyPairSync } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import { ErrorConexion, credencialesDe, firmarJwt, leerSheets, olvidarToken } from '@/lib/rh/sheets';
import { revisarAviso } from '@/lib/rh/refrescar';
import { haceCuanto } from '@/components/rh/barra-conexion';

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const c = {
  client_email: 'rh-lector@proyecto.iam.gserviceaccount.com',
  private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
};

/** fetch falso: responde el token, los nombres de hojas y los valores; guarda las URL pedidas. */
function falso(titulos: string[], opciones: { estado?: number; tokenEstado?: number } = {}) {
  const urls: string[] = [];
  const f = (async (url: string | URL) => {
    const u = String(url);
    urls.push(u);
    if (u.startsWith('https://oauth2.googleapis.com/token'))
      return Response.json(
        opciones.tokenEstado ? { error: 'invalid_grant' } : { access_token: 'tk', expires_in: 3600 },
        { status: opciones.tokenEstado ?? 200 },
      );
    if (opciones.estado) return new Response('{}', { status: opciones.estado });
    if (u.includes('fields=sheets.properties.title'))
      return Response.json({ sheets: titulos.map((title) => ({ properties: { title } })) });
    const rangos = new URL(u).searchParams.getAll('ranges');
    return Response.json({ valueRanges: rangos.map((r) => ({ range: r, values: [[r]] })) });
  }) as typeof fetch;
  return { f, urls };
}

beforeEach(() => olvidarToken());

describe('cuenta de servicio', () => {
  it('el JWT va firmado RS256 con solo lectura de Sheets y vence en 1 h', () => {
    const [cab, cuerpo, firma] = firmarJwt(c, 1_000).split('.');
    expect(JSON.parse(Buffer.from(cab, 'base64url').toString())).toEqual({ alg: 'RS256', typ: 'JWT' });
    expect(JSON.parse(Buffer.from(cuerpo, 'base64url').toString())).toEqual({
      iss: c.client_email,
      scope: 'https://www.googleapis.com/auth/spreadsheets.readonly',
      aud: 'https://oauth2.googleapis.com/token',
      iat: 1_000,
      exp: 4_600,
    });
    const ok = createVerify('RSA-SHA256')
      .update(`${cab}.${cuerpo}`)
      .verify(publicKey, Buffer.from(firma, 'base64url'));
    expect(ok).toBe(true);
  });

  it('lee el JSON de la llave tal cual, con «\\n» literales, y sin variable no conecta', () => {
    const pegada = JSON.stringify({ ...c, private_key: c.private_key.replace(/\n/g, '\\n') });
    expect(credencialesDe(pegada)?.private_key).toBe(c.private_key);
    expect(credencialesDe(undefined)).toBeNull();
    expect(credencialesDe('  ')).toBeNull();
    expect(() => credencialesDe('{no es json')).toThrow(ErrorConexion);
    expect(() => credencialesDe('{"client_email":"x"}')).toThrow(/private_key/);
  });
});

describe('leerSheets', () => {
  it('pide las 4 hojas con valores crudos y fechas seriales, encontrándolas sin importar mayúsculas ni espacios', async () => {
    const { f, urls } = falso([
      'Dashboard RH',
      'Rotación',
      'contador base ',
      'Plantilla Autorizada',
      'P.E.',
      'Inputs',
    ]);
    const libro = await leerSheets('ID1', c, f);
    const lote = new URL(urls.at(-1)!);
    expect(lote.pathname).toBe('/v4/spreadsheets/ID1/values:batchGet');
    expect(lote.searchParams.get('valueRenderOption')).toBe('UNFORMATTED_VALUE');
    expect(lote.searchParams.get('dateTimeRenderOption')).toBe('SERIAL_NUMBER');
    expect(lote.searchParams.getAll('ranges')).toEqual([
      "'contador base '",
      "'Plantilla Autorizada'",
      "'Inputs'",
      "'P.E.'",
    ]);
    expect(libro.contador).toEqual([["'contador base '"]]);
    expect(libro.pe).toEqual([["'P.E.'"]]);
    // Nunca se piden Dashboard ni Rotación.
    expect(urls.join(' ')).not.toMatch(/Dashboard|Rotaci/);
  });

  it('un libro sin P.E. (Dodo) se lee con pe = null', async () => {
    const { f } = falso(['Dashboard RH', 'Contador base', 'Rotación', 'Plantilla Autorizada', 'Inputs']);
    const libro = await leerSheets('ID2', c, f);
    expect(libro.pe).toBeNull();
    expect(libro.inputs).toEqual([["'Inputs'"]]);
  });

  it('reutiliza el token mientras no venza', async () => {
    const { f, urls } = falso(['Contador base', 'Plantilla Autorizada', 'Inputs']);
    await leerSheets('ID1', c, f);
    await leerSheets('ID1', c, f);
    expect(urls.filter((u) => u.includes('oauth2')).length).toBe(1);
  });

  it.each([
    [403, 'sin-acceso', /Compártelo como Lector con rh-lector@/],
    [404, 'sin-acceso', /no está compartido/],
    [429, 'cuota', /cuota/],
    [500, 'red', /500/],
  ])('HTTP %i → %s con mensaje para el tablero', async (estado, tipo, mensaje) => {
    const { f } = falso([], { estado });
    const e = await leerSheets('ID1', c, f).catch((x) => x);
    expect(e).toBeInstanceOf(ErrorConexion);
    expect(e.tipo).toBe(tipo);
    expect(e.message).toMatch(mensaje);
  });

  it('una hoja renombrada se reporta por su nombre', async () => {
    const { f } = falso(['Contador', 'Plantilla Autorizada', 'Inputs']);
    await expect(leerSheets('ID1', c, f)).rejects.toThrow(/«Contador base»/);
  });

  it('una llave revocada es error de credenciales', async () => {
    const { f } = falso([], { tokenEstado: 400 });
    const e = await leerSheets('ID1', c, f).catch((x) => x);
    expect(e.tipo).toBe('credenciales');
  });
});

describe('aviso del Apps Script', () => {
  const S = 'secreto-de-prueba';
  it('acepta el secreto exacto y un libro conocido', () => {
    expect(revisarAviso(`Bearer ${S}`, { libro: 'dodo' }, S)).toEqual({ ok: true, libro: 'dodo' });
  });
  it('rechaza sin secreto configurado, con secreto distinto o libro desconocido', () => {
    expect(revisarAviso(`Bearer ${S}`, { libro: 'dodo' }, undefined)).toMatchObject({
      ok: false,
      status: 401,
    });
    expect(revisarAviso('Bearer otro', { libro: 'dodo' }, S)).toMatchObject({ ok: false, status: 401 });
    expect(revisarAviso(null, { libro: 'dodo' }, S)).toMatchObject({ ok: false, status: 401 });
    expect(revisarAviso(`Bearer ${S}`, { libro: 'otro' }, S)).toMatchObject({ ok: false, status: 400 });
    expect(revisarAviso(`Bearer ${S}`, null, S)).toMatchObject({ ok: false, status: 400 });
  });
});

it('«actualizado hace X» en español', () => {
  const t = Date.parse('2026-12-12T12:00:00Z');
  const hace = (s: number) => haceCuanto(new Date(t - s * 1000).toISOString(), t);
  expect(hace(10)).toBe('hace unos segundos');
  expect(hace(70)).toBe('hace 1 min');
  expect(hace(5 * 60)).toBe('hace 5 min');
  expect(hace(65 * 60)).toBe('hace 1 hora');
  expect(hace(3 * 3600)).toBe('hace 3 horas');
});
