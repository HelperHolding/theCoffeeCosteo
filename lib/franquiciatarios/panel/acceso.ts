import { configDe, type ConfigSucursal } from '../../sucursales/config';
import type { RolFranq } from '../../supabase/sesion';
import type { SucursalBase } from './tipos';

/**
 * Sucursales de la vista del franquiciatario: solo donde el rol es franquiciatario o admin (gerente y barista no la
 * ven) y que existan en la configuración. La vista existe con dos o más; con menos, `null` (la página responde 404).
 */
export function sucursalesDelFranquiciatario(
  roles: Map<number, RolFranq>,
): { sucursales: SucursalBase[]; cfgs: ConfigSucursal[] } | null {
  const cfgs: ConfigSucursal[] = [];
  for (const [id, rol] of roles) {
    if (rol !== 'franquiciatario' && rol !== 'admin') continue;
    const cfg = configDe(id);
    if (cfg) cfgs.push(cfg);
  }
  if (cfgs.length < 2) return null;
  cfgs.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  return {
    cfgs,
    sucursales: cfgs.map((c) => ({
      companyId: c.companyId,
      nombre: c.nombre,
      ubicacion: c.ubicacion ?? null,
    })),
  };
}
