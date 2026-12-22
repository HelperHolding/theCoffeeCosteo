import { abiertaDesde, configDe, type ConfigSucursal } from './config';
import { variacion, type FiltroOrigen } from './metricas';
import type { Origen } from './normalizar';
import type { ConsultaTablero } from './tablero-fechas';
import { sumarDias } from './tiempo';

/**
 * «Venta por producto» del tablero de ciudad (migración 129): un producto en cada sucursal, de los productos que guarda
 * el corte. La ruta arma la respuesta y la vista la resume con el filtro de origen (puro: se prueba sin la base).
 */
/** Orígenes con color (barras, leyenda y filtro). */
export const ORIGENES_PRODUCTO: Origen[] = ['mostrador', 'app', 'rappi'];
/**
 * Orígenes de los datos: también «desconocido» (pedidos del POS sin el dato de origen), que cuenta en «Todo» como en
 * «Lo más vendido» y el resto del tablero, pero no tiene barra ni filtro propio.
 */
const ORIGENES_DATOS: Origen[] = ['mostrador', 'app', 'rappi', 'desconocido'];

/** Lo que devuelve sucursales_ciudad_producto. */
export interface RpcProductoCiudad {
  clave: string | null;
  productos: {
    clave: string;
    codigo: string;
    nombre: string;
    origen: string;
    lineas: number | string;
    importe_cent: number | string;
    sucursales: number | string;
  }[];
  dias: { company_id: number; dias: number; incompletos: number; comp: number | null; base: number | null }[];
  lineas: {
    company_id: number;
    fecha: string;
    origen: string;
    lineas: number | string;
    importe_cent: number | string;
  }[];
}

type Cifra = { lineas: number; cent: number };
type PorOrigenCifra = Partial<Record<Origen, Cifra>>;

export interface VentaProductoCiudad {
  generadoEn: string;
  modo: 'vivo' | 'dia' | 'rango';
  desde: string;
  hasta: string;
  /** Qué se compara y contra qué; null sin comparación (hoy en vivo o un rango que solo es hoy). */
  comparacion: { desde: string; hasta: string; baseDesde: string; baseHasta: string } | null;
  clave: string | null;
  /** Todos los productos de lo que se ve, de más a menos importe (con todos los orígenes). */
  productos: { clave: string; codigo: string; nombre: string; sucursales: number; por: PorOrigenCifra }[];
  sucursales: {
    companyId: number;
    nombre: string;
    dias: number;
    incompletos: number;
    comp: number | null;
    base: number | null;
  }[];
  /** El producto elegido por sucursal, día y origen (lo que se ve y, con comparación, la base). */
  lineas: { companyId: number; fecha: string; origen: Origen; lineas: number; cent: number }[];
}

export type VentanasProducto = Pick<VentaProductoCiudad, 'modo' | 'desde' | 'hasta' | 'comparacion'>;

/**
 * Qué se ve y contra qué se compara, con las reglas del tablero (lib/sucursales/tablero-fechas.ts): un día contra el
 * mismo día de la semana anterior; un rango contra los mismos días justo antes, sin los días en curso. Hoy en vivo no
 * se compara: la venta por producto no se guarda por hora para compararla a la misma hora.
 */
export function ventanasProducto(c: ConsultaTablero, hoy: string): VentanasProducto {
  if (c.modo === 'vivo') return { modo: 'vivo', desde: hoy, hasta: hoy, comparacion: null };
  if (c.modo === 'dia') {
    const base = sumarDias(c.dia, -7);
    return {
      modo: 'dia',
      desde: c.dia,
      hasta: c.dia,
      comparacion: { desde: c.dia, hasta: c.dia, baseDesde: base, baseHasta: base },
    };
  }
  return {
    modo: 'rango',
    desde: c.desde,
    hasta: c.hasta,
    comparacion:
      c.cerrados > 0
        ? {
            desde: c.desde,
            hasta: c.enCurso ? sumarDias(c.enCurso, -1) : c.hasta,
            baseDesde: c.previoDesde,
            baseHasta: c.previoHasta,
          }
        : null,
  };
}

const esOrigen = (o: string): o is Origen => (ORIGENES_DATOS as string[]).includes(o);

export function armarProductoCiudad(
  rpc: RpcProductoCiudad,
  v: VentanasProducto,
  sucursales: Pick<ConfigSucursal, 'companyId' | 'nombre'>[],
  generadoEn: string,
): VentaProductoCiudad {
  const productos = new Map<string, VentaProductoCiudad['productos'][number]>();
  for (const p of rpc.productos) {
    if (!esOrigen(p.origen)) continue;
    const x = productos.get(p.clave) ?? {
      clave: p.clave,
      codigo: p.codigo,
      nombre: p.nombre,
      sucursales: Number(p.sucursales),
      por: {},
    };
    x.por[p.origen] = { lineas: Number(p.lineas), cent: Number(p.importe_cent) };
    productos.set(p.clave, x);
  }
  const dias = new Map(rpc.dias.map((d) => [d.company_id, d]));
  return {
    generadoEn,
    ...v,
    clave: rpc.clave,
    productos: [...productos.values()].sort(
      (a, b) => total(b.por).cent - total(a.por).cent || a.nombre.localeCompare(b.nombre),
    ),
    sucursales: sucursales.map((s) => {
      const d = dias.get(s.companyId);
      return {
        companyId: s.companyId,
        nombre: s.nombre,
        dias: Number(d?.dias ?? 0),
        incompletos: Number(d?.incompletos ?? 0),
        comp: d?.comp === null || d?.comp === undefined ? null : Number(d.comp),
        base: d?.base === null || d?.base === undefined ? null : Number(d.base),
      };
    }),
    lineas: rpc.lineas.flatMap((l) =>
      esOrigen(l.origen)
        ? [
            {
              companyId: l.company_id,
              fecha: l.fecha,
              origen: l.origen,
              lineas: Number(l.lineas),
              cent: Number(l.importe_cent),
            },
          ]
        : [],
    ),
  };
}

const total = (por: PorOrigenCifra, f: FiltroOrigen = 'todos'): Cifra =>
  ORIGENES_DATOS.reduce(
    (a, o) =>
      f === 'todos' || f === o
        ? { lineas: a.lineas + (por[o]?.lineas ?? 0), cent: a.cent + (por[o]?.cent ?? 0) }
        : a,
    { lineas: 0, cent: 0 },
  );
const diasDe = (desde: string, hasta: string) => {
  const r: string[] = [];
  for (let f = desde; f <= hasta; f = sumarDias(f, 1)) r.push(f);
  return r;
};

export interface VistaProducto {
  producto: VentaProductoCiudad['productos'][number] | null;
  /** Lugar por importe con el filtro de origen (1 = el que más vende) y de cuántos productos con venta. */
  lugar: { n: number; de: number } | null;
  venta: number;
  unidades: number;
  /** Parte del importe de todos los productos de lo que se ve (con el filtro). */
  participacion: number | null;
  conVenta: number;
  total: number;
  /** Cambio de las sucursales con todos los días guardados en las dos ventanas (null sin base). */
  cambio: { venta: number | null; unidades: number | null; comparables: number } | null;
  porOrigen: { origen: Origen; venta: number; unidades: number }[];
  /** Venta sin el dato de origen (solo con «Todo»): cuenta en el total, sin barra propia. */
  sinOrigen: number;
  porSucursal: {
    companyId: number;
    nombre: string;
    venta: number;
    unidades: number;
    por: Partial<Record<Origen, number>>;
    delta: number | null;
    sinDatos: boolean;
    incompleta: boolean;
  }[];
  /** Solo en un rango de más de un día: la venta de cada día por origen. */
  porDia: { fecha: string; por: Partial<Record<Origen, number>> }[] | null;
}

/** Resumen del producto elegido con el filtro de origen. Importes en centavos, como el resto del tablero. */
export function vistaProducto(d: VentaProductoCiudad, f: FiltroOrigen): VistaProducto {
  const pasa = (o: Origen) => f === 'todos' || o === f;
  const producto = d.productos.find((p) => p.clave === d.clave) ?? null;
  const conImporte = d.productos
    .map((p) => ({ clave: p.clave, cent: total(p.por, f).cent }))
    .filter((p) => p.cent > 0);
  const todos = conImporte.reduce((a, p) => a + p.cent, 0);
  const orden = [...conImporte].sort((a, b) => b.cent - a.cent);
  const idx = orden.findIndex((p) => p.clave === d.clave);
  const dentro = (fe: string, a: string, b: string) => fe >= a && fe <= b;
  const lineas = d.lineas.filter((l) => pasa(l.origen));
  const actuales = lineas.filter((l) => dentro(l.fecha, d.desde, d.hasta));
  const suma = (ls: typeof lineas) =>
    ls.reduce((a, l) => ({ lineas: a.lineas + l.lineas, cent: a.cent + l.cent }), { lineas: 0, cent: 0 });

  const c = d.comparacion;
  const nComp = c ? diasDe(c.desde, c.hasta).length : 0;
  const nBase = c ? diasDe(c.baseDesde, c.baseHasta).length : 0;
  const comparable = new Set(
    c
      ? d.sucursales
          .filter(
            (s) =>
              s.comp === nComp && s.base === nBase && abiertaDesde(configDe(s.companyId), c.baseDesde),
          )
          .map((s) => s.companyId)
      : [],
  );
  const enVentana = (companyId: number | null, a: string, b: string) =>
    suma(
      lineas.filter(
        (l) =>
          (companyId === null ? comparable.has(l.companyId) : l.companyId === companyId) &&
          dentro(l.fecha, a, b),
      ),
    );

  const porSucursal = d.sucursales
    .map((s) => {
      const propias = actuales.filter((l) => l.companyId === s.companyId);
      const t = suma(propias);
      const por: Partial<Record<Origen, number>> = {};
      for (const l of propias) por[l.origen] = (por[l.origen] ?? 0) + l.cent;
      let delta: number | null = null;
      if (c && comparable.has(s.companyId)) {
        const base = enVentana(s.companyId, c.baseDesde, c.baseHasta).cent;
        delta = variacion(enVentana(s.companyId, c.desde, c.hasta).cent, base);
      }
      return {
        companyId: s.companyId,
        nombre: s.nombre,
        venta: t.cent,
        unidades: t.lineas,
        por,
        delta,
        sinDatos: s.dias === 0,
        incompleta: s.incompletos > 0,
      };
    })
    .sort((a, b) => b.venta - a.venta || a.nombre.localeCompare(b.nombre));

  const t = suma(actuales);
  let cambio: VistaProducto['cambio'] = null;
  if (c && comparable.size) {
    const hoy = enVentana(null, c.desde, c.hasta);
    const base = enVentana(null, c.baseDesde, c.baseHasta);
    cambio = {
      venta: variacion(hoy.cent, base.cent),
      unidades: variacion(hoy.lineas, base.lineas),
      comparables: comparable.size,
    };
  }
  const porDia =
    d.modo === 'rango' && d.desde < d.hasta
      ? diasDe(d.desde, d.hasta).map((fecha) => {
          const por: Partial<Record<Origen, number>> = {};
          for (const l of actuales) if (l.fecha === fecha) por[l.origen] = (por[l.origen] ?? 0) + l.cent;
          return { fecha, por };
        })
      : null;
  return {
    producto,
    lugar: idx >= 0 ? { n: idx + 1, de: orden.length } : null,
    venta: t.cent,
    unidades: t.lineas,
    participacion: todos > 0 ? t.cent / todos : null,
    conVenta: porSucursal.filter((s) => s.venta > 0).length,
    total: d.sucursales.length,
    cambio,
    porOrigen: ORIGENES_PRODUCTO.filter(pasa).map((o) => {
      const x = suma(actuales.filter((l) => l.origen === o));
      return { origen: o, venta: x.cent, unidades: x.lineas };
    }),
    porSucursal,
    porDia,
    sinOrigen: suma(actuales.filter((l) => l.origen === 'desconocido')).cent,
  };
}
