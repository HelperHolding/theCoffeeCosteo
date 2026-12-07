import 'server-only';
import { cookies } from 'next/headers';
import { COOKIE_MARCA, marcaPedida, PARAM_MARCA } from './marca';

type Busqueda = Promise<Record<string, string | string[] | undefined>>;

/** Marca que pide la página: ?marca= de la URL o, si no viene, la última elegida (cookie). */
export async function leerMarcaPedida(searchParams: Busqueda): Promise<string> {
  const [sp, ck] = await Promise.all([searchParams, cookies()]);
  const cookie = ck.get(COOKIE_MARCA)?.value;
  return marcaPedida(sp[PARAM_MARCA], cookie ? decodeURIComponent(cookie) : undefined);
}
