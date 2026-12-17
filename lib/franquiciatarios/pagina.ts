import 'server-only';
import { notFound } from 'next/navigation';
import { esGestorFranq, sesionFranquiciatarios, vePylFranq } from '../supabase/sesion';
import { clienteServicio } from '../sucursales/corte-servidor';
import { sucursalesDelFranquiciatario } from './panel/acceso';
import { resolverFranq } from './servidor';

/**
 * Contexto de una página de sucursal: sesión del módulo (redirige si no hay) y la sucursal de la URL con el rol del
 * usuario en ella. Otra sucursal o una que no existe = el mismo 404.
 */
export async function contextoSucursal(params: Promise<{ companyId: string }>) {
  const s = await sesionFranquiciatarios();
  const r = resolverFranq((await params).companyId, s.sucursales);
  if (!r) notFound();
  return { ...s, cfg: r.cfg, rol: r.rol, gestor: esGestorFranq(r.rol), companyId: r.cfg.companyId };
}

/** Páginas solo para gerente, franquiciatario o admin: a la cuenta de baristas le responden 404. */
export async function contextoGestor(params: Promise<{ companyId: string }>) {
  const c = await contextoSucursal(params);
  if (!c.gestor) notFound();
  return c;
}

/** P&L y metas: solo franquiciatario o admin; a la gerencia y a la cuenta de baristas les responden 404. */
export async function contextoPyl(params: Promise<{ companyId: string }>) {
  const c = await contextoSucursal(params);
  if (!vePylFranq(c.rol)) notFound();
  return c;
}

/**
 * Vista del franquiciatario (panel, Mis sucursales, comparativa): franquiciatario o admin con 2+ sucursales; si no,
 * 404. El admin (que ve todas las configuradas) la ve con las sucursales que tienen un franquiciatario activo: lo mismo
 * que ve el franquiciatario, no el país entero.
 */
export async function contextoFranquiciatario() {
  const s = await sesionFranquiciatarios();
  const r = await vistaFranquiciatario(s);
  if (!r) notFound();
  return { s, ...r };
}

/** Lo mismo sin 404: null si la sesión no lleva la vista (el inicio decide entre panel y lista). */
export async function vistaFranquiciatario(s: Awaited<ReturnType<typeof sesionFranquiciatarios>>) {
  let roles = s.sucursales;
  if (s.admin) {
    const servicio = clienteServicio();
    const r = servicio
      ? await servicio
          .from('franq_miembros')
          .select('company_id')
          .eq('rol', 'franquiciatario')
          .eq('activo', true)
      : null;
    if (r?.error) console.error('[franquiciatarios] franquiciatarios activos:', r.error.message);
    const con = new Set((r?.data ?? []).map((x) => Number(x.company_id)));
    roles = new Map([...s.sucursales].filter(([id]) => con.has(id)));
  }
  return sucursalesDelFranquiciatario(roles);
}
