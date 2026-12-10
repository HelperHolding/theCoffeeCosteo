/**
 * Unidades base de Costeo (gr, ml o pza) por unidad de conteo de la lista de la sucursal (franq_insumos.unidad).
 * - «paquete de N …»: la lista sugerida (migración 83) cuenta por paquete → la presentación del insumo de Costeo.
 *   «plancha (N g)» igual (migración 119): Plancha Focaccia = 1 presentación de PAN FOCACCIA (280 g).
 *   «botella (N ml)» igual (migración 121): Topo Chico = 1 presentación (355 ml) del insumo de Costeo en ml.
 * - KG / kilo(s) / kilogramo(s): 1,000 gr. Litro(s) / L / lt: 1,000 ml (inventario de Essentia, 2026-12-09).
 * - Cualquier otra (pieza, gr, ml…): 1, la unidad base.
 * La misma regla para Existencias, Mermas y las entradas de pedidos.
 */
/**
 * Lo que se pesa o se mide al recibir (migración 113): kg y gramos se pesan; litros y ml se miden. En lo demás (piezas,
 * paquetes) no aplica el peso real. Misma lectura de la unidad que factorConteo.
 */
export function medidaDe(unidad: string): 'peso' | 'volumen' | null {
  const u = unidad
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  if (/^(kg|kgs|kilo|kilos|kilogramo|kilogramos|g|gr|grs|gramo|gramos)\b/.test(u)) return 'peso';
  if (/^(l|lt|lts|litro|litros|ml|mililitro|mililitros)\b/.test(u)) return 'volumen';
  return null;
}

export function factorConteo(unidad: string, presentacion: number | null | undefined): number {
  const u = unidad.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  if (/^(paquete|plancha|botella)/.test(u)) return presentacion && presentacion > 1 ? presentacion : 1;
  if (/^(kg|kgs|kilo|kilos|kilogramo|kilogramos)\b/.test(u)) return 1000;
  if (/^(l|lt|lts|litro|litros)\b/.test(u)) return 1000;
  return 1;
}
