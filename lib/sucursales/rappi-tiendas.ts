import 'server-only';
import type { servidor } from '../supabase/servidor';
import type { RpcRappiPortal } from './rappi-portal';

type Db = Awaited<ReturnType<typeof servidor>>;

export interface TiendaRappi {
  /** ID de la tienda en el portal de Rappi Partners (p. ej. MX1930270777). */
  id: string;
  canal: 'normal' | 'turbo';
}

/**
 * Tiendas activas de Rappi de una sucursal (rappi_tiendas), para mostrar sus IDs del portal de Rappi. Usa la misma RPC
 * que la pestaña Rappi (sucursales_rappi_portal, con el acceso del usuario a la sucursal) con un solo día, para no traer
 * pedidos de más. Normal antes que Turbo. null si no se pudo leer: quien la muestra no debe romperse.
 */
export async function tiendasRappi(db: Db, companyId: number, hoy: string): Promise<TiendaRappi[] | null> {
  const r = await db.rpc('sucursales_rappi_portal', { p_company: companyId, p_desde: hoy, p_hasta: hoy });
  if (r.error || !r.data) return null;
  const tiendas = (r.data as unknown as RpcRappiPortal).tiendas ?? [];
  return tiendas
    .map((t) => ({ id: t.id, canal: t.canal }))
    .sort((a, b) => (a.canal === b.canal ? a.id.localeCompare(b.id) : a.canal === 'normal' ? -1 : 1));
}
