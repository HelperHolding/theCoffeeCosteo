// Conteos de insumos críticos (migración 83): armado puro del historial que ve la gerencia.
import type { FranqConteo, FranqInsumo, MomentoConteo } from './tipos';

export const MOMENTOS: { clave: MomentoConteo; nombre: string }[] = [
  { clave: 'apertura', nombre: 'Apertura' },
  { clave: 'medio', nombre: 'Medio turno' },
];
export const DIAS_HISTORIAL = 7;

export interface ColumnaConteo {
  dia: string;
  momento: MomentoConteo;
  nombre: string | null;
  registrado_en: string | null;
}
export interface FilaHistorial {
  insumo: Pick<FranqInsumo, 'id' | 'nombre' | 'unidad' | 'activo'>;
  /** Cantidad vigente por columna (null = no se contó). */
  cantidades: (number | null)[];
}

/**
 * Historial de conteos: una columna por día y momento con algún conteo (más reciente primero) y una fila por insumo
 * de la lista (activos primero, en su orden). Vale el conteo vigente: el que ningún recuento corrigió.
 */
export function armarHistorial(
  insumos: FranqInsumo[],
  conteos: FranqConteo[],
): { columnas: ColumnaConteo[]; filas: FilaHistorial[] } {
  const corregidos = new Set(conteos.map((c) => c.corrige_id).filter((x) => x !== null));
  const vigentes = conteos.filter((c) => !corregidos.has(c.id));
  const clave = (dia: string, momento: string) => `${dia}|${momento}`;
  const porColumna = new Map<string, ColumnaConteo>();
  for (const c of vigentes) {
    const k = clave(c.dia, c.momento);
    const previa = porColumna.get(k);
    if (!previa || (previa.registrado_en ?? '') < c.registrado_en)
      porColumna.set(k, { dia: c.dia, momento: c.momento, nombre: c.nombre, registrado_en: c.registrado_en });
  }
  const orden: Record<MomentoConteo, number> = { apertura: 0, medio: 1 };
  const columnas = [...porColumna.values()].sort(
    (a, b) => b.dia.localeCompare(a.dia) || orden[b.momento] - orden[a.momento],
  );
  const valor = new Map(
    vigentes.map((c) => [`${c.insumo_id}|${clave(c.dia, c.momento)}`, Number(c.cantidad)]),
  );
  const filas = [...insumos]
    .sort(
      (a, b) => Number(b.activo) - Number(a.activo) || a.orden - b.orden || a.nombre.localeCompare(b.nombre),
    )
    .filter((i) => i.activo || columnas.some((col) => valor.has(`${i.id}|${clave(col.dia, col.momento)}`)))
    .map((i) => ({
      insumo: { id: i.id, nombre: i.nombre, unidad: i.unidad, activo: i.activo },
      cantidades: columnas.map((col) => valor.get(`${i.id}|${clave(col.dia, col.momento)}`) ?? null),
    }));
  return { columnas, filas };
}

/** Días hacia atrás que se revisan para encontrar el último inventario completo. */
export const DIAS_INVENTARIO = 35;

export interface InventarioCompleto {
  dia: string;
  /** Insumos contados ese día en la apertura. */
  insumos: number;
  nombre: string;
  registrado_en: string;
}

/**
 * Último inventario completo (el del domingo): un día cuya apertura contó, además del conteo diario, al menos el 80 %
 * de los insumos activos. Un conteo de apertura normal (solo vasos, leche y café) no cuenta como inventario.
 */
export function ultimoInventario(
  insumos: Pick<FranqInsumo, 'id' | 'activo' | 'conteo_diario'>[],
  conteos: Pick<FranqConteo, 'dia' | 'momento' | 'insumo_id' | 'nombre' | 'registrado_en'>[],
): InventarioCompleto | null {
  const activos = new Set(insumos.filter((i) => i.activo).map((i) => i.id));
  const diarios = insumos.filter((i) => i.activo && i.conteo_diario !== false).length;
  if (!activos.size) return null;
  const porDia = new Map<string, { ids: Set<number>; nombre: string; registrado_en: string }>();
  for (const c of conteos) {
    if (c.momento !== 'apertura' || !activos.has(c.insumo_id)) continue;
    const d = porDia.get(c.dia) ?? {
      ids: new Set<number>(),
      nombre: c.nombre,
      registrado_en: c.registrado_en,
    };
    d.ids.add(c.insumo_id);
    if (c.registrado_en > d.registrado_en) {
      d.registrado_en = c.registrado_en;
      d.nombre = c.nombre;
    }
    porDia.set(c.dia, d);
  }
  const completos = [...porDia.entries()]
    .filter(([, d]) => d.ids.size > diarios && d.ids.size >= activos.size * 0.8)
    .sort(([a], [b]) => b.localeCompare(a));
  if (!completos.length) return null;
  const [dia, d] = completos[0];
  return { dia, insumos: d.ids.size, nombre: d.nombre, registrado_en: d.registrado_en };
}

/**
 * Inventario completo de HOY a partir del estado de los conteos (franq_conteo_estado: quién, a qué hora y cuántos
 * insumos, sin cantidades). Es lo único que puede saber la cuenta de baristas; misma regla que ultimoInventario.
 */
export function inventarioDeHoy(
  insumos: Pick<FranqInsumo, 'activo' | 'conteo_diario'>[],
  estados: { momento: string; nombre: string; registrado_en: string; insumos: number }[],
  hoy: string,
): InventarioCompleto | null {
  const activos = insumos.filter((i) => i.activo);
  const diarios = activos.filter((i) => i.conteo_diario !== false).length;
  const a = estados.find((e) => e.momento === 'apertura');
  if (!a || !activos.length || a.insumos <= diarios || a.insumos < activos.length * 0.8) return null;
  return { dia: hoy, insumos: a.insumos, nombre: a.nombre, registrado_en: a.registrado_en };
}
