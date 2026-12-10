import type { Resumen } from '@/lib/supabase/database.types';
import { precioRealTamano, type CanalReal, type PreciosReales } from '@/lib/sucursales/precios-reales';

/**
 * Listas por sucursal (Costeo): por cada producto enlazado al POS, su costo de Costeo, el precio de lista del portal y el
 * precio REAL que cobró la sucursal (API del POS), en Mostrador/App y en Rappi. El «estándar» de cada producto es el
 * precio real que más sucursales cobran; una sucursal con lista distinta (p. ej. Cancún o Tijuana) se ve contra él.
 * El precio del portal es el de la LISTA de la sucursal: A = producto_tamanos (canal Mostrador) y el canal Rappi de
 * Costeo; B y C = precios_lista (migraciones 115 y 116, por canal). No cambia nada: solo compara.
 */

export type Lista = 'A' | 'B' | 'C';

/** Canal de Costeo para cada canal real: Mostrador y App propia cobran la lista del POS. */
const CANAL_COSTEO: Record<CanalReal, string> = { pos: 'Mostrador', rappi: 'Rappi' };
export const CANALES_LISTA: CanalReal[] = ['pos', 'rappi'];

export interface CeldaCanal {
  /** Precio de lista del portal (con IVA): en Mostrador/App, el de la lista de la sucursal; o null. */
  portal: number | null;
  /** Margen bruto teórico con el precio del portal (misma fórmula que margenReal), o null. */
  margenLista: number | null;
  /** Precio real que cobró la sucursal (con IVA), o null si no se vendió en el periodo. */
  real: number | null;
  /** Último día con venta del precio real. */
  fecha: string | null;
  /** Líneas cobradas a ese precio ese día. */
  lineas: number;
  /** Precio real que más sucursales cobran (con IVA), o null. */
  estandar: number | null;
  /** Margen bruto con el precio real: (real / (1 + IVA) − costo − envase) / (real / (1 + IVA)). */
  margenReal: number | null;
}

export interface FilaLista {
  producto_id: string;
  producto: string;
  categoria: string;
  tamano: string;
  tamano_orden: number;
  codigo: string;
  costo: number;
  canales: Record<CanalReal, CeldaCanal>;
}

export interface ResumenSucursal {
  companyId: number;
  /** Lista de precios asignada en Costeo (sin asignación = A). */
  lista: Lista;
  nombre: string;
  ciudad: string;
  /** Filas con precio real en Mostrador/App. */
  conPrecio: number;
  /** Filas cuyo precio real en Mostrador/App no es el estándar. */
  distintas: number;
  /** Mediana de real ÷ estándar en Mostrador/App (1 = igual), o null sin datos. */
  factor: number | null;
  /** Filas cuyo precio real en Mostrador/App no es el de su lista en el portal. */
  distintasPortal: number;
}

const redondear = (n: number) => Math.round(n * 100) / 100;
const mediana = (xs: number[]) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** Precio que más sucursales cobran; en empate, el más bajo (la lista general es la más barata). */
const masComun = (xs: number[]) => {
  const n = new Map<number, number>();
  for (const x of xs) n.set(x, (n.get(x) ?? 0) + 1);
  let mejor: [number, number] | null = null;
  for (const [p, k] of n) if (!mejor || k > mejor[1] || (k === mejor[1] && p < mejor[0])) mejor = [p, k];
  return mejor?.[0] ?? null;
};

type Enlace = { codigo: string; receta_id: string };
const margen = (precio: number | null, iva: number, costo: number, envase: number) => {
  const neta = precio !== null && precio > 0 ? precio / (1 + iva) : null;
  return neta ? Math.round(((neta - costo - envase) / neta) * 10000) / 10000 : null;
};
type Sucursal = { companyId: number; nombre: string; ciudad: string };

export function armarListas(a: {
  resumen: Pick<
    Resumen,
    | 'producto_id'
    | 'tamano_id'
    | 'producto'
    | 'activo'
    | 'categoria'
    | 'tamano'
    | 'tamano_orden'
    | 'canal'
    | 'precio_canal'
    | 'costo'
    | 'costo_envase'
    | 'iva'
  >[];
  enlaces: Enlace[];
  precios: PreciosReales;
  sucursales: Sucursal[];
  /** company_id → lista B o C (las demás, A). */
  listas?: Map<number, Exclude<Lista, 'A'>>;
  /** Precios de las listas B y C: `${producto_id}:${tamano_id}:${lista}:${'mostrador' | 'rappi'}` → precio con IVA. */
  preciosLista?: Map<string, number>;
}): { sucursales: ResumenSucursal[]; filas: Map<number, FilaLista[]> } {
  // Producto × tamaño de Costeo, con el precio de lista de cada canal.
  const base = new Map<
    string,
    { r: (typeof a.resumen)[number]; portal: Partial<Record<CanalReal, number | null>> }
  >();
  for (const r of a.resumen) {
    if (!r.activo) continue;
    const k = `${r.producto_id}:${r.tamano}`;
    const x = base.get(k) ?? { r, portal: {} };
    base.set(k, x);
    for (const c of CANALES_LISTA) if (r.canal === CANAL_COSTEO[c]) x.portal[c] = r.precio_canal;
  }
  const codigosDe = new Map<string, string[]>();
  for (const e of a.enlaces) codigosDe.set(e.receta_id, [...(codigosDe.get(e.receta_id) ?? []), e.codigo]);

  // Una receta puede tener varios códigos POS: en cada sucursal y canal se usa el que tiene el día más reciente.
  const celdaReal = (companyId: number, recetaId: string, tamano: string, canal: CanalReal) => {
    const suc = a.precios.get(companyId);
    let mejor: { cent: number; fecha: string; lineas: number; codigo: string } | null = null;
    for (const codigo of codigosDe.get(recetaId) ?? []) {
      const p = precioRealTamano(suc?.get(codigo)?.[canal], tamano);
      if (p && (!mejor || p.fecha > mejor.fecha || (p.fecha === mejor.fecha && p.lineas > mejor.lineas)))
        mejor = { ...p, codigo };
    }
    return mejor;
  };

  const filas = new Map<number, FilaLista[]>();
  const vistos = new Map<string, number[]>();
  for (const s of a.sucursales) {
    const listaSuc: Lista = a.listas?.get(s.companyId) ?? 'A';
    const lista: FilaLista[] = [];
    for (const [k, { r, portal }] of base) {
      const codigos = codigosDe.get(r.producto_id);
      if (!codigos?.length) continue;
      const canales = {} as Record<CanalReal, CeldaCanal>;
      let codigo = codigos[0];
      for (const c of CANALES_LISTA) {
        const real = celdaReal(s.companyId, r.producto_id, r.tamano, c);
        if (real && c === 'pos') codigo = real.codigo;
        const pesos = real ? real.cent / 100 : null;
        if (pesos !== null) {
          const kk = `${k}:${c}`;
          vistos.set(kk, [...(vistos.get(kk) ?? []), pesos]);
        }
        // El precio de la lista de la sucursal: A = el del portal (Mostrador o Rappi); B y C = precios_lista del canal.
        const precioPortal =
          listaSuc !== 'A'
            ? (a.preciosLista?.get(
                `${r.producto_id}:${r.tamano_id}:${listaSuc}:${c === 'pos' ? 'mostrador' : 'rappi'}`,
              ) ?? null)
            : (portal[c] ?? null);
        canales[c] = {
          portal: precioPortal,
          margenLista: margen(precioPortal, r.iva, r.costo, r.costo_envase),
          real: pesos,
          fecha: real?.fecha ?? null,
          lineas: real?.lineas ?? 0,
          estandar: null,
          margenReal: margen(pesos, r.iva, r.costo, r.costo_envase),
        };
      }
      lista.push({
        producto_id: r.producto_id,
        producto: r.producto,
        categoria: r.categoria,
        tamano: r.tamano,
        tamano_orden: r.tamano_orden,
        codigo,
        costo: r.costo,
        canales,
      });
    }
    lista.sort(
      (x, y) =>
        x.categoria.localeCompare(y.categoria, 'es') ||
        x.producto.localeCompare(y.producto, 'es') ||
        x.tamano_orden - y.tamano_orden,
    );
    filas.set(s.companyId, lista);
  }

  // Estándar: el precio real que más sucursales cobran.
  const estandar = new Map([...vistos].map(([k, xs]) => [k, masComun(xs)]));
  const resumen: ResumenSucursal[] = a.sucursales.map((s) => {
    const lista = filas.get(s.companyId) ?? [];
    const factores: number[] = [];
    let conPrecio = 0;
    let distintas = 0;
    let distintasPortal = 0;
    for (const f of lista) {
      for (const c of CANALES_LISTA)
        f.canales[c].estandar = estandar.get(`${f.producto_id}:${f.tamano}:${c}`) ?? null;
      const x = f.canales.pos;
      if (x.real === null) continue;
      conPrecio++;
      if (x.estandar !== null && x.real !== x.estandar) distintas++;
      if (x.portal !== null && x.real !== x.portal) distintasPortal++;
      if (x.estandar) factores.push(x.real / x.estandar);
    }
    const m = mediana(factores);
    return {
      companyId: s.companyId,
      lista: a.listas?.get(s.companyId) ?? 'A',
      nombre: s.nombre,
      ciudad: s.ciudad,
      conPrecio,
      distintas,
      factor: m === null ? null : redondear(m * 1000) / 1000,
      distintasPortal,
    };
  });
  return { sucursales: resumen, filas };
}
