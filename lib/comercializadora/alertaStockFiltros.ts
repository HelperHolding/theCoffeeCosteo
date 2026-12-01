// lib/comercializadora/alertaStockFiltros.ts
import { type Cat, ETIQUETA_CAT } from '../../supabase/functions/_shared/compras/tablero.ts';
import { NIVELES, type FilaAlerta, type NivelAlerta } from './alertaStock';

export type FiltrosAlerta = { nivel: NivelAlerta | null; proveedor: string | null; categoria: Cat | null };
const RUTA = '/comercializadora/alerta-stock';
const uno = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)?.trim() || null;

export function filtrosAlertaDeUrl(sp: Record<string, string | string[] | undefined>): FiltrosAlerta {
  const nivel = uno(sp.nivel), cat = uno(sp.categoria);
  return {
    nivel: nivel && (NIVELES as string[]).includes(nivel) ? (nivel as NivelAlerta) : null,
    proveedor: uno(sp.proveedor),
    categoria: cat && cat in ETIQUETA_CAT ? (cat as Cat) : null,
  };
}

export function hrefAlerta(f: FiltrosAlerta, cambio: Partial<FiltrosAlerta> = {}): string {
  const x = { ...f, ...cambio };
  const q = new URLSearchParams();
  if (x.nivel) q.set('nivel', x.nivel);
  if (x.proveedor) q.set('proveedor', x.proveedor);
  if (x.categoria) q.set('categoria', x.categoria);
  const s = q.toString();
  return s ? `${RUTA}?${s}` : RUTA;
}

export const filtrarAlerta = (filas: FilaAlerta[], f: FiltrosAlerta) =>
  filas.filter((x) => (!f.nivel || x.nivel === f.nivel) && (!f.proveedor || x.proveedor === f.proveedor) && (!f.categoria || x.categoria === f.categoria));

export function opcionesAlerta(filas: FilaAlerta[]): { proveedores: string[]; categorias: Cat[] } {
  const prov = [...new Set(filas.map((x) => x.proveedor).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'));
  const cats = (Object.keys(ETIQUETA_CAT) as Cat[]).filter((c) => filas.some((x) => x.categoria === c));
  return { proveedores: prov, categorias: cats };
}
