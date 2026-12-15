// lib/comercializadora/alertaStock.ts
// Alerta de bajo stock (spec 2026-11-30 §1). Parte de las filas de Inventario para decir exactamente lo mismo que esa pantalla.
import { masDias } from './fechas';
import type { FilaInventario } from './inventario';
import { type Categoria, categoriaSku } from '../../supabase/functions/_shared/compras/reglas.ts';

export type NivelAlerta = 'agotado' | 'porAgotarse' | 'pedir' | 'vigilar' | 'sinVenta';
export const NIVELES: NivelAlerta[] = ['agotado', 'porAgotarse', 'pedir', 'vigilar', 'sinVenta'];
export const ETIQUETA_NIVEL: Record<NivelAlerta, string> = {
  agotado: 'Agotado',
  porAgotarse: 'Por agotarse',
  pedir: 'Pedir ya',
  vigilar: 'Vigilar',
  sinVenta: 'Nuevos o sin venta',
};
export const DIAS_POR_AGOTARSE = 7;
export const DIAS_VIGILAR = 7;
/** Días desde el alta en el catálogo en que un recurrente sin venta sale como nuevo (2026-12-08, caso INS-DES-028). */
export const DIAS_NUEVO = 30;

export type FilaAlerta = {
  nivel: NivelAlerta;
  sku: string;
  nombre: string;
  estatus: string;
  proveedor: string;
  categoria: Categoria;
  disponible: number;
  /** Físico de Zoho (recibido menos enviado), solo informativo: no cambia el nivel. null si Zoho no lo manda. */
  fisico: number | null;
  faltante: number;
  ventaDiaria: number;
  dias: number;
  enCamino: number;
  llega: string | null;
  llegaTarde: boolean;
  llegaAtrasada: boolean;
  minimo: number | null;
  maximo: number | null;
  bajoMinimo: boolean;
  pedir: number;
  monto: number;
  sinCosto: boolean;
  /** Alta en el catálogo del portal (día de CDMX) y si fue hace menos de DIAS_NUEVO días; null si no se conoce. */
  alta: string | null;
  nuevo: boolean;
};
export type AlertaStock = { filas: FilaAlerta[]; conteo: Record<NivelAlerta, number>; montoPedir: number };

const n = (x: unknown) => Number(x) || 0;
const RECURRENTE = 'Compra Recurrente';
const HASTA_AGOTAR = 'Hasta Agotar Existencias';

/**
 * Cada SKU en su nivel más grave (Agotado, Por agotarse, Pedir ya, Vigilar) o fuera.
 * - Recurrente: los cuatro niveles. Hasta Agotar y café (INS-CAF-): solo Agotado y Por agotarse.
 * - Venta diaria: la de 30 días (la columna de Inventario); si no hay, la del plan (com_minmax). Venta 0: fuera.
 * - Inventario: como Qué pedir, el disponible para la venta de Zoho (contable − comprometido en OV) más el 3PL si está
 *   activo; sin sync, el disponible de la plataforma.
 * - En camino: con contable, sin borradores ni facturadas (las facturadas ya están en el contable), de `caminoContable`;
 *   sin contable, f.camino (sin borradores). Solo cuenta para Pedir ya y Vigilar.
 * - Nuevos o sin venta (2026-12-08): un recurrente sin venta no entraba en ningún nivel, así que un insumo recién dado de
 *   alta (INS-DES-028 PS Black Lid 80mm, alta el 3 dic) no se veía hasta tener historial. Ahora sale en su propio nivel,
 *   después de Vigilar, si su alta (`altas`, com_catalogo.created_at) es de hace menos de DIAS_NUEVO días o si está agotado.
 */
/** Día de CDMX (UTC−6 todo el año) de un timestamp; null si no hay. */
function diaCdmx(ts: string | null | undefined): string | null {
  if (!ts) return null;
  const ms = Date.parse(ts);
  return Number.isNaN(ms) ? null : new Date(ms - 6 * 36e5).toISOString().slice(0, 10);
}

export function alertaStock(
  filas: FilaInventario[],
  venta30: Record<string, number> | null,
  hoy: string,
  o: {
    yulius: boolean;
    caminoContable: Record<string, number> | null;
    altas?: Record<string, string | null>;
  } = { yulius: true, caminoContable: null },
): AlertaStock {
  const out: FilaAlerta[] = [];
  for (const f of filas) {
    const recurrente = f.estatus === RECURRENTE;
    if (!recurrente && f.estatus !== HASTA_AGOTAR) continue;
    const ventaDiaria = n(venta30?.[f.sku]) > 0 ? n(venta30?.[f.sku]) : n(f.venta);
    const cafe = f.sku.startsWith('INS-CAF-');
    const conMinimo = recurrente && !cafe && f.minimo != null;
    const base = f.disponibleVenta ?? f.contable;
    const conContable = base != null;
    const disponible = conContable ? n(base) + (o.yulius ? n(f.tresPl) : 0) : n(f.disponible);
    const alta = diaCdmx(o.altas?.[f.sku]);
    const nuevo = alta != null && alta > masDias(hoy, -DIAS_NUEVO);
    if (!(ventaDiaria > 0)) {
      if (!recurrente || !(nuevo || disponible <= 0)) continue;
      out.push({
        nivel: 'sinVenta',
        sku: f.sku,
        nombre: f.nombre,
        estatus: f.estatus,
        proveedor: f.proveedor,
        categoria: categoriaSku(f.sku),
        disponible,
        fisico: f.fisicoZoho ?? null,
        faltante: disponible < 0 ? -disponible : 0,
        ventaDiaria: 0,
        dias: 0,
        enCamino: conContable && o.caminoContable ? n(o.caminoContable[f.sku]) : n(f.camino),
        llega: f.llegada ?? null,
        llegaTarde: false,
        llegaAtrasada: !!f.llegada && !!f.llegadaAtrasada,
        minimo: conMinimo ? n(f.minimo) : null,
        maximo: conMinimo && f.maximo != null ? n(f.maximo) : null,
        bajoMinimo: false,
        pedir: 0,
        monto: 0,
        sinCosto: !(n(f.costo) > 0),
        alta,
        nuevo,
      });
      continue;
    }
    const enCamino = conContable && o.caminoContable ? n(o.caminoContable[f.sku]) : n(f.camino);
    const posicion = disponible + enCamino;
    const minimo = conMinimo ? n(f.minimo) : null;
    const bajoMinimo = minimo != null && posicion <= minimo;
    const dias = Math.max(0, disponible) / ventaDiaria;
    const nivel: NivelAlerta | null =
      disponible <= 0
        ? 'agotado'
        : dias < DIAS_POR_AGOTARSE
          ? 'porAgotarse'
          : bajoMinimo
            ? 'pedir'
            : minimo != null && posicion <= minimo + DIAS_VIGILAR * ventaDiaria
              ? 'vigilar'
              : null;
    if (!nivel) continue;
    const maximo = conMinimo && f.maximo != null ? n(f.maximo) : null;
    const pedir = bajoMinimo && maximo != null ? Math.max(0, Math.ceil(maximo - posicion)) : 0;
    const costo = n(f.costo);
    const llega = f.llegada ?? null;
    out.push({
      nivel,
      sku: f.sku,
      nombre: f.nombre,
      estatus: f.estatus,
      proveedor: f.proveedor,
      categoria: categoriaSku(f.sku),
      disponible,
      fisico: f.fisicoZoho ?? null,
      faltante: disponible < 0 ? -disponible : 0,
      ventaDiaria,
      dias,
      enCamino,
      llega,
      llegaTarde: !!llega && llega > masDias(hoy, Math.floor(dias)),
      llegaAtrasada: !!llega && !!f.llegadaAtrasada,
      minimo,
      maximo,
      bajoMinimo,
      pedir,
      monto: pedir * costo,
      sinCosto: !(costo > 0),
      alta,
      nuevo,
    });
  }
  const rango = (x: NivelAlerta) => NIVELES.indexOf(x);
  out.sort(
    (a, b) => rango(a.nivel) - rango(b.nivel) || a.dias - b.dias || a.nombre.localeCompare(b.nombre, 'es'),
  );
  return conTotales(out);
}

/** Las filas con su conteo por nivel y el monto por pedir. */
export function conTotales(filas: FilaAlerta[]): AlertaStock {
  const conteo = Object.fromEntries(
    NIVELES.map((x) => [x, filas.filter((f) => f.nivel === x).length]),
  ) as Record<NivelAlerta, number>;
  return { filas, conteo, montoPedir: filas.filter((f) => f.bajoMinimo).reduce((a, f) => a + f.monto, 0) };
}
