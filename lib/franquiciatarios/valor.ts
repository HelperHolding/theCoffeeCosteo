import { factorConteo } from './unidades';
import type { FranqConteo, FranqInsumo, FranqInsumoCosto } from './tipos';

/**
 * Valor del inventario y cotejo con Costeo (migración 110; inventario de Essentia, 2026-12-09). Todo en la unidad de
 * CONTEO del insumo (kg, litros, piezas, paquete…):
 * - Cantidad: el último conteo de apertura vigente.
 * - Costo de la sucursal: el último capturado (franq_insumo_costos), con IVA como su inventario.
 * - Costo de Costeo: costo unitario de Costeo (por gr/ml/pza) × factor de la unidad de conteo.
 * Solo gerencia: aquí hay costos.
 */
export interface CosteoInsumo {
  nombre: string;
  unidad: string;
  presentacion: number;
  /** Costo por unidad base (gr, ml o pza). */
  costoUnitario: number | null;
}

export interface FilaValor {
  id: number;
  nombre: string;
  unidad: string;
  categoria: string;
  cantidad: number | null;
  diaConteo: string | null;
  costo: number | null;
  costoCosteo: number | null;
  /** Nombre del insumo de Costeo ligado (null = sin liga: no entra al costeo de recetas ni al consumo teórico). */
  costeo: string | null;
  /** (costo de la sucursal − costo de Costeo) ÷ costo de Costeo. */
  diferencia: number | null;
  valor: number | null;
  /** Unidad de conteo por peso o volumen contra una unidad de Costeo por pieza, o al revés: revisar. */
  unidadDudosa: boolean;
}
export interface GrupoValor {
  categoria: string;
  filas: FilaValor[];
  valor: number;
}
export interface ValorInventario {
  grupos: GrupoValor[];
  valor: number;
  insumos: number;
  ligados: number;
  sinCosto: number;
  conDiferencia: number;
}

/** Diferencia de costo que ya se marca (10 %). */
export const UMBRAL_DIFERENCIA = 0.1;
export const SIN_CATEGORIA = 'Sin categoría';

const r2 = (x: number) => Math.round(x * 100) / 100;

/** Último conteo de apertura vigente por insumo (un recuento corrige al anterior). */
export function ultimosConteos(conteos: FranqConteo[]): Map<number, FranqConteo> {
  const corregidos = new Set(conteos.map((c) => c.corrige_id).filter((x) => x !== null));
  const m = new Map<number, FranqConteo>();
  for (const c of conteos) {
    if (c.momento !== 'apertura' || corregidos.has(c.id)) continue;
    const u = m.get(c.insumo_id);
    if (!u || c.dia > u.dia || (c.dia === u.dia && c.id > u.id)) m.set(c.insumo_id, c);
  }
  return m;
}

export function costosVigentes(costos: FranqInsumoCosto[]): Map<number, number> {
  const m = new Map<number, FranqInsumoCosto>();
  for (const c of costos) {
    const u = m.get(c.insumo_id);
    if (!u || c.id > u.id) m.set(c.insumo_id, c);
  }
  return new Map([...m].map(([k, v]) => [k, Number(v.costo)]));
}

const porPeso = (u: string) =>
  /^(kg|kgs|kilo|kilos|kilogramo|kilogramos|l|lt|lts|litro|litros)\b/i.test(u.trim());

export function armarValor(a: {
  insumos: FranqInsumo[];
  costos: FranqInsumoCosto[];
  conteos: FranqConteo[];
  costeo: Map<string, CosteoInsumo>;
}): ValorInventario {
  const costo = costosVigentes(a.costos);
  const conteo = ultimosConteos(a.conteos);
  const filas: FilaValor[] = a.insumos
    .filter((i) => i.activo)
    .sort((x, y) => x.orden - y.orden || x.nombre.localeCompare(y.nombre, 'es'))
    .map((i) => {
      const c = i.insumo_id ? a.costeo.get(i.insumo_id) : undefined;
      const factor = c ? factorConteo(i.unidad, c.presentacion) : 1;
      const costoCosteo = c && c.costoUnitario !== null ? r2(c.costoUnitario * factor) : null;
      const k = conteo.get(i.id);
      const cantidad = k ? Number(k.cantidad) : null;
      const propio = costo.get(i.id) ?? null;
      const usado = propio ?? costoCosteo;
      return {
        id: i.id,
        nombre: i.nombre,
        unidad: i.unidad,
        categoria: i.categoria?.trim() || SIN_CATEGORIA,
        cantidad,
        diaConteo: k?.dia ?? null,
        costo: propio,
        costoCosteo,
        costeo: c?.nombre ?? null,
        diferencia: propio !== null && costoCosteo ? (propio - costoCosteo) / costoCosteo : null,
        valor: cantidad !== null && usado !== null ? r2(cantidad * usado) : null,
        unidadDudosa: !!c && porPeso(i.unidad) === (c.unidad === 'pza'),
      };
    });
  const categorias = [...new Set(filas.map((f) => f.categoria))].sort((x, y) =>
    x === SIN_CATEGORIA ? 1 : y === SIN_CATEGORIA ? -1 : x.localeCompare(y, 'es'),
  );
  const grupos = categorias.map((categoria) => {
    const fs = filas.filter((f) => f.categoria === categoria);
    return { categoria, filas: fs, valor: r2(fs.reduce((s, f) => s + (f.valor ?? 0), 0)) };
  });
  return {
    grupos,
    valor: r2(grupos.reduce((s, g) => s + g.valor, 0)),
    insumos: filas.length,
    ligados: filas.filter((f) => f.costeo).length,
    sinCosto: filas.filter((f) => f.costo === null && f.costoCosteo === null).length,
    conDiferencia: filas.filter((f) => f.diferencia !== null && Math.abs(f.diferencia) > UMBRAL_DIFERENCIA)
      .length,
  };
}
