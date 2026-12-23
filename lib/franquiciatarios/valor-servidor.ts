import 'server-only';
import { clienteServicio } from '../sucursales/corte-servidor';
import type { Db } from './servidor';
import { armarValor, type CosteoInsumo, type ValorInventario } from './valor';

/**
 * Valor del inventario de la sucursal para la gerencia. La lista, los costos de la sucursal y los conteos se leen con
 * la sesión del usuario (RLS de gerencia); los costos de Costeo con la llave de servicio, solo de los insumos ligados
 * a esta lista y después de que la página exigió rol de gestor. null = error de lectura.
 */
export async function leerValorInventario(db: Db, companyId: number): Promise<ValorInventario | null> {
  const [insumos, costos, conteos] = await Promise.all([
    db.from('franq_insumos').select('*').eq('company_id', companyId),
    db.from('franq_insumo_costos').select('*').eq('company_id', companyId),
    db.from('franq_conteos').select('*').eq('company_id', companyId).eq('momento', 'apertura'),
  ]);
  if (insumos.error || costos.error || conteos.error) return null;
  const ids = [...new Set((insumos.data ?? []).map((i) => i.insumo_id).filter((x): x is string => !!x))];
  const costeo = new Map<string, CosteoInsumo>();
  const servicio = clienteServicio();
  if (servicio && ids.length) {
    const r = await servicio
      .from('insumos')
      .select('id,nombre,unidad,presentacion,costo_unitario')
      .in('id', ids);
    for (const x of (r.data ?? []) as {
      id: string;
      nombre: string;
      unidad: string;
      presentacion: number;
      costo_unitario: number | null;
    }[])
      costeo.set(x.id, {
        nombre: x.nombre,
        unidad: x.unidad,
        presentacion: Number(x.presentacion) || 1,
        costoUnitario: x.costo_unitario === null ? null : Number(x.costo_unitario),
      });
  }
  return armarValor({
    insumos: insumos.data ?? [],
    costos: costos.data ?? [],
    conteos: conteos.data ?? [],
    costeo,
  });
}
