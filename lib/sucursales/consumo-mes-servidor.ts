import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { ConfigSucursal } from './config';
import type { DatosConsumo } from './consumo';
import { consumoMesSucursal, leerMes, mesCerrado, rappiPorDias, type FilaConsumoMes } from './consumo-mes';
import { datosConsumoDeRpc, type ConsumoRpc } from './consumo-servidor';
import type { DatosCosteo } from './costeo';
import { costeoMesSucursal, type FilaCosteoMes } from './costeo-mes';
import { datosCosteoDeRpc, type CosteoRpc } from './costeo-servidor';
import { conRappi, type FuenteRappi, type LecturaNormal } from './datos';
import type { CatalogoNombres } from './metricas';

/**
 * Consumo nacional por mes (docs/sucursales/17): recorre las sucursales UNA POR UNA (cada una ya lee sus 31 días con 4
 * lecturas a la vez, el semáforo del proveedor; más sucursales a la vez solo harían esperar y agotar lecturas, como
 * pasó en el historial del corte). Una sucursal que no se pudo leer no se escribe: conserva su cálculo anterior.
 */
export interface DependenciasMes {
  leer: (cfg: ConfigSucursal, desde: string, hasta: string) => Promise<LecturaNormal>;
  rappi: (cfg: ConfigSucursal) => FuenteRappi | undefined;
  guardar: (f: FilaConsumoMes) => Promise<number>;
  /** Costeo del mes (docs/sucursales/19), con la misma lectura. Solo si se pasan `costeo` y esta función. */
  guardarCosteo?: (f: FilaCosteoMes) => Promise<void>;
  avance?: (texto: string) => void;
}
export interface ResultadoMes {
  mes: string;
  guardadas: number;
  incompletas: number[];
  fallidas: { companyId: number; motivo: string }[];
  ms: number;
}

export async function calcularMes(a: {
  mes: string;
  sucursales: ConfigSucursal[];
  datos: DatosConsumo;
  /**
   * Costos actuales de Costeo de cada sucursal, con los precios de su ciudad si los tiene (los mismos que su página):
   * con ellos (y deps.guardarCosteo) también se guarda el costeo del mes. Sin costos, esa sucursal no se guarda.
   */
  costeo?: (cfg: ConfigSucursal) => Promise<DatosCosteo | null>;
  catalogo?: CatalogoNombres;
  deps: DependenciasMes;
}): Promise<ResultadoMes> {
  if (!mesCerrado(a.mes)) throw new Error(`El mes ${a.mes.slice(0, 7)} no ha cerrado: solo meses anteriores al actual.`);
  const inicio = Date.now();
  const hasta = leerMes(a.mes.slice(0, 7))!.hasta;
  const r: ResultadoMes = { mes: a.mes, guardadas: 0, incompletas: [], fallidas: [], ms: 0 };
  for (const cfg of a.sucursales) {
    const t = Date.now();
    // Una sucursal que lanza (lectura, cálculo o guardado) se anota y se sigue con la siguiente: no tira todo el mes.
    try {
      const l = await conRappi(await a.deps.leer(cfg, a.mes, hasta), rappiPorDias(a.deps.rappi(cfg)));
      if (l.estado === 'error') {
        r.fallidas.push({ companyId: cfg.companyId, motivo: l.avisos[0] ?? l.error ?? 'error' });
        a.deps.avance?.(`${cfg.companyId} ${cfg.nombre}: sin leer (${l.avisos[0] ?? l.error})`);
        continue;
      }
      const fila = consumoMesSucursal({
        mes: a.mes,
        companyId: cfg.companyId,
        lectura: l,
        datos: a.datos,
        catalogo: a.catalogo,
        piloto: !!cfg.rappiPortal,
      });
      const costos = a.costeo && a.deps.guardarCosteo ? await a.costeo(cfg) : undefined;
      if (costos === null) throw new Error('no se pudieron leer sus costos');
      const n = await a.deps.guardar(fila);
      if (costos && a.deps.guardarCosteo)
        await a.deps.guardarCosteo(
          costeoMesSucursal({
            mes: a.mes,
            companyId: cfg.companyId,
            lectura: l,
            datos: costos,
            catalogo: a.catalogo,
          }),
        );
      r.guardadas++;
      if (!fila.completa) r.incompletas.push(cfg.companyId);
      a.deps.avance?.(
        `${cfg.companyId} ${cfg.nombre}: ${l.pedidos.length} pedidos, ${n} renglones${fila.completa ? '' : ' (INCOMPLETA)'} en ${Math.round((Date.now() - t) / 1000)} s`,
      );
    } catch (e) {
      const motivo = e instanceof Error ? e.message : String(e);
      r.fallidas.push({ companyId: cfg.companyId, motivo });
      a.deps.avance?.(`${cfg.companyId} ${cfg.nombre}: FALLÓ (${motivo})`);
    }
  }
  r.ms = Date.now() - inicio;
  return r;
}

/** Recetas por la función interna (solo service_role), con el mismo armado que la sección Consumo. */
export async function recetasServicio(db: SupabaseClient): Promise<DatosConsumo | null> {
  const r = await db.rpc('sucursales_recetas_consumo_datos');
  if (r.error || !r.data) return null;
  return datosConsumoDeRpc(r.data as unknown as ConsumoRpc, new Date().toISOString());
}

export function guardarServicio(db: SupabaseClient): DependenciasMes['guardar'] {
  return async (f) => {
    const r = await db.rpc('sucursales_guardar_consumo_mes', {
      p_mes: f.mes,
      p_company: f.companyId,
      p_meta: {
        completa: f.completa,
        recetas_leidas_en: f.recetasLeidasEn,
        cobertura: f.cobertura,
        sin_receta: f.sinReceta,
      },
      p_insumos: f.insumos,
    });
    if (r.error) throw new Error(`No se pudo guardar ${f.companyId}: ${r.error.message}`);
    return Number(r.data);
  };
}

/**
 * Guardado del consumo de UN día (migración 128): la fila es la de consumoMesSucursal con la fecha del día en `mes`.
 * Solo las sucursales con tablero de ciudad; la base rechaza las demás. Con `senal`, se aborta al tiempo límite.
 */
export function guardarConsumoDiaServicio(db: SupabaseClient) {
  return async (f: FilaConsumoMes, senal?: AbortSignal): Promise<number> => {
    const q = db.rpc('sucursales_guardar_consumo_dia', {
      p_fecha: f.mes,
      p_company: f.companyId,
      p_meta: {
        completa: f.completa,
        recetas_leidas_en: f.recetasLeidasEn,
        cobertura: f.cobertura,
        sin_receta: f.sinReceta,
      },
      p_insumos: f.insumos,
    });
    const r = await (senal ? q.abortSignal(senal) : q);
    if (r.error) throw new Error(r.error.message);
    return Number(r.data);
  };
}

/**
 * Costos actuales de Costeo de una sucursal por la función interna (solo service_role, migración 112), para el costeo
 * del mes: con los precios de su ciudad (Guadalajara usa los de Essentia), igual que la página de la sucursal.
 */
export async function costeoServicio(db: SupabaseClient, companyId: number): Promise<DatosCosteo | null> {
  const r = await db.rpc('sucursales_datos_costeo_sucursal', { p_company: companyId });
  if (r.error || !r.data) return null;
  const d = datosCosteoDeRpc(r.data as unknown as CosteoRpc, new Date().toISOString());
  return Number.isFinite(d.iva) ? d : null;
}

export function guardarCosteoServicio(db: SupabaseClient): NonNullable<DependenciasMes['guardarCosteo']> {
  return async (f) => {
    const r = await db.rpc('sucursales_guardar_costeo_mes', {
      p_mes: f.mes,
      p_company: f.companyId,
      p: {
        costos_leidos_en: f.costosLeidosEn,
        completa: f.completa,
        resumen: f.resumen,
        productos: f.productos,
      },
    });
    if (r.error) throw new Error(`No se pudo guardar el costeo de ${f.companyId}: ${r.error.message}`);
  };
}
