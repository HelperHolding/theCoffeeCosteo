import 'server-only';
import { leerTodoCom } from './consultas';
import { conEstatusVigente, esInactivo, type ConEstatus } from './estatus';

/**
 * Lee com_catalogo con el estatus vigente de Zoho ya puesto en `estatus` (conEstatusVigente). Con `sinInactivos` quita los
 * inactivos vigentes. El filtro va aquí y no en la consulta: un `neq('zoho_estatus', …)` de PostgREST deja fuera los NULL
 * (Zoho sin estatus operativo). Si la base aún no tiene zoho_estatus (migración 20261203000102 sin aplicar), lee sin esa
 * columna y queda el estatus del catálogo.
 */
export async function leerCatalogoVigente<R>(
  db: unknown,
  columnas: string,
  opciones: { sinInactivos?: boolean } = {},
): Promise<R[]> {
  const cols = new Set(columnas.split(',').map((c) => c.trim()).filter(Boolean));
  cols.add('estatus');
  cols.delete('zoho_estatus');
  const base = [...cols].join(',');
  const filas = await leerTodoCom<R & ConEstatus>(db, 'com_catalogo', `${base},zoho_estatus`, 'sku').catch(() =>
    leerTodoCom<R & ConEstatus>(db, 'com_catalogo', base, 'sku'),
  );
  const vigentes = filas.map(conEstatusVigente);
  return opciones.sinInactivos ? vigentes.filter((c) => !esInactivo(c)) : vigentes;
}
