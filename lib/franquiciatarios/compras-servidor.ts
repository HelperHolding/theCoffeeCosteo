import 'server-only';
import type { Db } from './servidor';
import { armarComprasGestor, comprasRecepcion, type CompraVista, type RpcCompraRecepcion } from './compras';
import type { FranqProveedor } from './tipos';

/** Ventana de compras que ve la gerencia (la misma que los pedidos a la Comercializadora). */
export const DIAS_COMPRAS = 120;

/** Compras de la sucursal para la gerencia, con precios (RLS: solo gestores). null = error de lectura. */
export async function leerComprasGestor(
  db: Db,
  companyId: number,
  desde: string,
): Promise<CompraVista[] | null> {
  const compras = await db
    .from('franq_compras')
    .select('*')
    .eq('company_id', companyId)
    .gte('registrado_en', desde)
    .order('registrado_en', { ascending: false })
    .limit(300);
  if (compras.error) return null;
  const ids = (compras.data ?? []).map((c) => c.id);
  if (!ids.length) return [];
  const [lineas, precios, cancelaciones, recepciones, recibido, proveedores] = await Promise.all([
    db.from('franq_compra_lineas').select('*').eq('company_id', companyId).in('compra_id', ids),
    db.from('franq_compra_precios').select('*').eq('company_id', companyId),
    db.from('franq_compra_cancelaciones').select('*').eq('company_id', companyId).in('compra_id', ids),
    db.from('franq_compra_recepciones').select('*').eq('company_id', companyId).in('compra_id', ids),
    db.from('franq_compra_recibido').select('*').eq('company_id', companyId),
    db.from('franq_proveedores').select('id,nombre').eq('company_id', companyId),
  ]);
  if ([lineas, precios, cancelaciones, recepciones, recibido, proveedores].some((r) => r.error)) return null;
  const lineasIds = new Set((lineas.data ?? []).map((l) => l.id));
  return armarComprasGestor({
    compras: compras.data ?? [],
    lineas: lineas.data ?? [],
    precios: (precios.data ?? []).filter((p) => lineasIds.has(p.linea_id)),
    cancelaciones: cancelaciones.data ?? [],
    recepciones: recepciones.data ?? [],
    recibido: (recibido.data ?? []).filter((r) => lineasIds.has(r.linea_id)),
    proveedores: proveedores.data ?? [],
  });
}

/** Compras por recibir y recibidas desde `desde` (día), SIN precios: toda la sucursal. null = error. */
export async function leerComprasRecepcion(
  db: Db,
  companyId: number,
  desde: string,
): Promise<CompraVista[] | null> {
  const r = await db.rpc('franq_compras_recepcion', { p_company: companyId, p_desde: desde });
  if (r.error) return null;
  return comprasRecepcion((r.data ?? []) as RpcCompraRecepcion[]);
}

/** Catálogo completo de proveedores (gerencia). */
export async function leerProveedores(db: Db, companyId: number): Promise<FranqProveedor[] | null> {
  const r = await db.from('franq_proveedores').select('*').eq('company_id', companyId).order('nombre');
  return r.error ? null : (r.data ?? []);
}

/** Nombres de los proveedores activos (toda la sucursal, para registrar lo que llegó sin solicitud). */
export async function leerNombresProveedores(
  db: Db,
  companyId: number,
): Promise<{ id: number; nombre: string }[]> {
  const r = await db.rpc('franq_proveedores_nombres', { p_company: companyId });
  return r.error
    ? []
    : ((r.data ?? []) as { id: number; nombre: string }[]).map((p) => ({ ...p, id: Number(p.id) }));
}
