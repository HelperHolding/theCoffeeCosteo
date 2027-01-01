import 'server-only';
import type { ClienteRpc } from './alcance';

/** Fecha de apertura del BI por sucursal (migración 150). Si falla, sin fechas: la pantalla sigue sirviendo. */
export async function leerAperturas(db: unknown, companias: number[]): Promise<Map<number, string>> {
  const r = await (db as ClienteRpc).rpc('sucursales_aperturas', { p_companias: companias });
  if (r.error || !Array.isArray(r.data)) {
    console.error('[sucursales] aperturas', r.error);
    return new Map();
  }
  return new Map((r.data as { company_id: number; fecha: string }[]).map((x) => [x.company_id, x.fecha]));
}
