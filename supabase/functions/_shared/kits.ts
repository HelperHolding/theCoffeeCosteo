// Kits (artículos compuestos de Zoho): se venden como tales, pero se compran sus componentes. Antes de calcular, cada línea
// de kit se cambia por sus componentes (com_kit_componentes); así los motores portados del sitio viejo no cambian y su
// paridad se conserva. Pedido del usuario 2026-12-28. La OV sugerida no usa esto: la tienda sí pide el kit.
import { parseItems, type PedidoPlan } from "./planEngine.ts";

export type FilaKit = { kit_sku: string; sku: string; cantidad: number | string };
export type Componente = { sku: string; cantidad: number };
/** Componentes finales por kit; la clave es el SKU sin espacios y en mayúsculas. */
export type Composicion = Map<string, Componente[]>;

const clave = (sku: unknown) => String(sku ?? "").trim().toUpperCase();

/** Aplana los kits dentro de kits y suma repetidos. Un kit con un ciclo es un dato inválido: queda sin composición. */
export function composicionKits(filas: FilaKit[]): Composicion {
  const directos: Composicion = new Map();
  for (const f of filas) {
    const cantidad = Number(f.cantidad);
    if (!clave(f.kit_sku) || !clave(f.sku) || !Number.isFinite(cantidad) || cantidad <= 0) continue;
    directos.set(clave(f.kit_sku), [...(directos.get(clave(f.kit_sku)) ?? []), { sku: f.sku, cantidad }]);
  }
  const finales = (k: string, ruta: string[]): Componente[] | null => {
    const suma = new Map<string, Componente>();
    for (const c of directos.get(k)!) {
      const kc = clave(c.sku);
      if (kc === k || ruta.includes(kc)) return null;
      const partes = directos.has(kc) ? finales(kc, [...ruta, k]) : [{ sku: c.sku, cantidad: 1 }];
      if (!partes) return null;
      for (const p of partes) {
        const ya = suma.get(clave(p.sku));
        suma.set(clave(p.sku), { sku: p.sku, cantidad: (ya?.cantidad ?? 0) + p.cantidad * c.cantidad });
      }
    }
    return [...suma.values()];
  };
  const out: Composicion = new Map();
  for (const k of directos.keys()) {
    const c = finales(k, []);
    if (c) out.set(k, c);
  }
  return out;
}

export const esCompuesto = (comp: Composicion, sku: unknown): boolean => comp.has(clave(sku));

/** Filas con sku y cantidad (p. ej. ventas por enviar): las de un kit se cambian por una fila por componente. */
export function repartirLineas<T extends { sku?: unknown; cantidad?: unknown }>(filas: T[], comp: Composicion): T[] {
  if (!comp.size) return filas;
  return filas.flatMap((f) => {
    const partes = comp.get(clave(f.sku));
    return partes ? partes.map((c) => ({ ...f, sku: c.sku, cantidad: Number(f.cantidad || 0) * c.cantidad })) : [f];
  });
}

type Linea = { sku?: string; nombre?: string; cantidad?: unknown } | null;

/**
 * Pedidos con las líneas de kit cambiadas por sus componentes (cantidad × piezas por kit). El SKU se resuelve como en
 * serieDiaria: el de la línea, el del mapeo por nombre o el de la línea original con el mismo nombre. No muta: el pedido
 * sin kits se devuelve tal cual. Una cantidad inválida se deja en la línea para que el motor la descarte o la cuente.
 */
export function repartirPedidos<P extends Pick<PedidoPlan, "items" | "items_editados">>(
  pedidos: P[], comp: Composicion, mapa: { shopify_nombre: string; sku: string }[],
): P[] {
  if (!comp.size) return pedidos;
  const porNombre = new Map(mapa.map((m) => [m.shopify_nombre, m.sku]));
  return pedidos.map((p) => {
    const orig = parseItems(p.items) as Linea[];
    const enOriginal = new Map(orig.flatMap((o) => (o?.sku && o.nombre ? [[o.nombre, o.sku] as const] : [])));
    const repartir = (lineas: Linea[]) => {
      let cambio = false;
      const out = lineas.flatMap((l): Linea[] => {
        if (!l) return [l];
        const nombre = l.nombre ?? "";
        const partes = comp.get(clave(l.sku || porNombre.get(nombre) || enOriginal.get(nombre)));
        const n = Number(l.cantidad == null ? 0 : l.cantidad);
        if (!partes || !Number.isFinite(n) || n < 0) return [l];
        cambio = true;
        // Sin nombre: así ninguna línea editada recupera por nombre el SKU de un componente.
        return partes.map((c) => ({ sku: c.sku, cantidad: n * c.cantidad }));
      });
      return cambio ? out : null;
    };
    const items = repartir(orig);
    const editados = p.items_editados ? repartir(parseItems(p.items_editados) as Linea[]) : null;
    return items || editados ? { ...p, ...(items ? { items } : {}), ...(editados ? { items_editados: editados } : {}) } : p;
  });
}

/**
 * Piezas por apertura capturadas en los kits, pasadas a los componentes que no tienen las suyas (0 = sin capturar). Lo
 * capturado en el componente manda: ya es el total por apertura.
 */
export function piezasPorApertura(filas: { sku: string; piezas: number }[], comp: Composicion): Record<string, number> {
  const canonico = new Map(filas.map((f) => [clave(f.sku), f]));
  const out: Record<string, number> = {};
  for (const f of filas) {
    if (!(f.piezas > 0)) continue;
    for (const c of comp.get(clave(f.sku)) ?? []) {
      const destino = canonico.get(clave(c.sku));
      if (destino && !(destino.piezas > 0)) out[destino.sku] = (out[destino.sku] ?? 0) + f.piezas * c.cantidad;
    }
  }
  return out;
}

/** Zoho no marca los kits en lo que se sincroniza: por nombre, la palabra "kit" o productos unidos con "+" (solo para avisar). */
export const pareceKit = (nombre: string | null | undefined): boolean =>
  /(?<!\p{L})kits?(?!\p{L})|\s\+\s*\S|\p{L}\+\p{L}/iu.test(String(nombre ?? ""));
