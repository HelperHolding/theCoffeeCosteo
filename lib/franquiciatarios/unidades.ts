/**
 * Unidades base de Costeo (gr, ml o pza) por unidad de conteo de la lista de la sucursal (franq_insumos.unidad).
 * - «paquete de N …»: la lista sugerida (migración 83) cuenta por paquete → la presentación del insumo de Costeo.
 * - KG / kilo(s) / kilogramo(s): 1,000 gr. Litro(s) / L / lt: 1,000 ml (inventario de Essentia, 2026-12-09).
 * - Cualquier otra (pieza, gr, ml…): 1, la unidad base.
 * La misma regla para Existencias, Mermas y las entradas de pedidos.
 */
export function factorConteo(unidad: string, presentacion: number | null | undefined): number {
  const u = unidad.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  if (/^paquete/.test(u)) return presentacion && presentacion > 1 ? presentacion : 1;
  if (/^(kg|kgs|kilo|kilos|kilogramo|kilogramos)\b/.test(u)) return 1000;
  if (/^(l|lt|lts|litro|litros)\b/.test(u)) return 1000;
  return 1;
}
