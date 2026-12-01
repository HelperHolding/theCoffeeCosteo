// lib/comercializadora/alertaStock.ts
// Alerta de bajo stock (spec 2026-11-30 §1). Parte de las filas de Inventario para decir exactamente lo mismo que esa pantalla.
import { masDias } from './fechas';
import type { FilaInventario } from './inventario';
import { type Categoria, categoriaSku } from '../../supabase/functions/_shared/compras/reglas.ts';

export type NivelAlerta = 'agotado' | 'porAgotarse' | 'pedir' | 'vigilar';
export const NIVELES: NivelAlerta[] = ['agotado', 'porAgotarse', 'pedir', 'vigilar'];
export const ETIQUETA_NIVEL: Record<NivelAlerta, string> = { agotado: 'Agotado', porAgotarse: 'Por agotarse', pedir: 'Pedir ya', vigilar: 'Vigilar' };
export const DIAS_POR_AGOTARSE = 7;
export const DIAS_VIGILAR = 7;

export type FilaAlerta = {
  nivel: NivelAlerta; sku: string; nombre: string; estatus: string; proveedor: string; categoria: Categoria;
  disponible: number; faltante: number; ventaDiaria: number; dias: number;
  enCamino: number; llega: string | null; llegaTarde: boolean; llegaAtrasada: boolean;
  minimo: number | null; maximo: number | null; bajoMinimo: boolean; pedir: number; monto: number; sinCosto: boolean;
};
export type AlertaStock = { filas: FilaAlerta[]; conteo: Record<NivelAlerta, number>; montoPedir: number };

const n = (x: unknown) => Number(x) || 0;
const RECURRENTE = 'Compra Recurrente';
const HASTA_AGOTAR = 'Hasta Agotar Existencias';

/**
 * Cada SKU en su nivel más grave (Agotado, Por agotarse, Pedir ya, Vigilar) o fuera.
 * - Recurrente: los cuatro niveles. Hasta Agotar y café (INS-CAF-): solo Agotado y Por agotarse.
 * - Venta diaria: la de 30 días (la columna de Inventario); si no hay, la del plan (com_minmax). Venta 0: fuera.
 * - Inventario: como Qué pedir y Esta semana, el contable de Zoho más el 3PL si está activo; sin sync, el disponible.
 * - En camino: con contable, sin borradores ni facturadas (las facturadas ya están en el contable), de `caminoContable`;
 *   sin contable, f.camino (sin borradores). Solo cuenta para Pedir ya y Vigilar.
 */
export function alertaStock(
  filas: FilaInventario[],
  venta30: Record<string, number> | null,
  hoy: string,
  o: { yulius: boolean; caminoContable: Record<string, number> | null } = { yulius: true, caminoContable: null },
): AlertaStock {
  const out: FilaAlerta[] = [];
  for (const f of filas) {
    const recurrente = f.estatus === RECURRENTE;
    if (!recurrente && f.estatus !== HASTA_AGOTAR) continue;
    const ventaDiaria = n(venta30?.[f.sku]) > 0 ? n(venta30?.[f.sku]) : n(f.venta);
    if (!(ventaDiaria > 0)) continue;
    const cafe = f.sku.startsWith('INS-CAF-');
    const conMinimo = recurrente && !cafe && f.minimo != null;
    const conContable = f.contable != null;
    const disponible = conContable ? n(f.contable) + (o.yulius ? n(f.tresPl) : 0) : n(f.disponible);
    const enCamino = conContable && o.caminoContable ? n(o.caminoContable[f.sku]) : n(f.camino);
    const posicion = disponible + enCamino;
    const minimo = conMinimo ? n(f.minimo) : null;
    const bajoMinimo = minimo != null && posicion <= minimo;
    const dias = Math.max(0, disponible) / ventaDiaria;
    const nivel: NivelAlerta | null =
      disponible <= 0 ? 'agotado'
        : dias < DIAS_POR_AGOTARSE ? 'porAgotarse'
        : bajoMinimo ? 'pedir'
        : minimo != null && posicion <= minimo + DIAS_VIGILAR * ventaDiaria ? 'vigilar'
        : null;
    if (!nivel) continue;
    const maximo = conMinimo && f.maximo != null ? n(f.maximo) : null;
    const pedir = bajoMinimo && maximo != null ? Math.max(0, Math.ceil(maximo - posicion)) : 0;
    const costo = n(f.costo);
    const llega = f.llegada ?? null;
    out.push({
      nivel, sku: f.sku, nombre: f.nombre, estatus: f.estatus, proveedor: f.proveedor, categoria: categoriaSku(f.sku),
      disponible, faltante: disponible < 0 ? -disponible : 0, ventaDiaria, dias,
      enCamino, llega, llegaTarde: !!llega && llega > masDias(hoy, Math.floor(dias)), llegaAtrasada: !!llega && !!f.llegadaAtrasada,
      minimo, maximo, bajoMinimo, pedir, monto: pedir * costo, sinCosto: !(costo > 0),
    });
  }
  const rango = (x: NivelAlerta) => NIVELES.indexOf(x);
  out.sort((a, b) => rango(a.nivel) - rango(b.nivel) || a.dias - b.dias || a.nombre.localeCompare(b.nombre, 'es'));
  const conteo = Object.fromEntries(NIVELES.map((x) => [x, out.filter((f) => f.nivel === x).length])) as Record<NivelAlerta, number>;
  return { filas: out, conteo, montoPedir: out.filter((f) => f.bajoMinimo).reduce((a, f) => a + f.monto, 0) };
}
