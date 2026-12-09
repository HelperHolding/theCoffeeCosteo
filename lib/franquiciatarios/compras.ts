import type {
  FranqCompra,
  FranqCompraCancelacion,
  FranqCompraLinea,
  FranqCompraPrecio,
  FranqCompraRecepcion,
  FranqCompraRecibido,
  FranqProveedor,
} from './tipos';
import { diaOperacion } from './dia';

/**
 * Compras a proveedores de la sucursal (migración 109): armado puro para Compras (gerencia, con precios) y para
 * Recepciones (toda la sucursal, sin precios). Los pedidos a la Comercializadora no viven aquí: se leen del sitio
 * viejo (pedidos.ts) porque se hacen en Shopify.
 */
export type EstadoCompra = 'solicitada' | 'recibida' | 'con-diferencias' | 'cancelada';

export const ESTADO_COMPRA: Record<EstadoCompra, string> = {
  solicitada: 'Por recibir',
  recibida: 'Recibida',
  'con-diferencias': 'Recibida con diferencias',
  cancelada: 'Cancelada',
};

export interface LineaCompraVista {
  id: number;
  insumoId: number | null;
  descripcion: string;
  unidad: string;
  cantidad: number;
  recibido: number | null;
  /** Lo que pesó en báscula al recibir (migración 113); null = no se pesó. Lo recibido es lo que se paga. */
  pesado?: number | null;
  /** Precio unitario vigente (el último capturado manda sobre el del renglón); solo en Compras. */
  precio?: number | null;
}

export interface CompraVista {
  id: number;
  proveedor: string;
  sinSolicitud: boolean;
  fechaEsperada: string | null;
  nota: string | null;
  nombre: string;
  registradoEn: string;
  estado: EstadoCompra;
  lineas: LineaCompraVista[];
  recepcion: { completo: boolean; observacion: string | null; nombre: string; registradoEn: string } | null;
  cancelacion?: { motivo: string; nombre: string; registradoEn: string } | null;
  /** Solo en Compras: total pedido (cantidad × precio) y total recibido (recibido × precio). */
  totalPedido?: number;
  totalRecibido?: number | null;
  /** Renglones sin precio (entradas directas que la gerencia aún no completa). */
  sinPrecio?: number;
}

const estadoDe = (cancelada: boolean, recepcion: { completo: boolean } | null): EstadoCompra =>
  cancelada ? 'cancelada' : !recepcion ? 'solicitada' : recepcion.completo ? 'recibida' : 'con-diferencias';

/** Lo que devuelve franq_compras_recepcion (sin precios). */
export interface RpcCompraRecepcion {
  id: number;
  proveedor: string;
  sin_solicitud: boolean;
  fecha_esperada: string | null;
  nota: string | null;
  nombre: string;
  registrado_en: string;
  recepcion: { completo: boolean; observacion: string | null; nombre: string; registrado_en: string } | null;
  lineas: {
    id: number;
    insumo_id: number | null;
    descripcion: string;
    unidad: string;
    cantidad: number | string;
    recibido: number | string | null;
    pesado?: number | string | null;
  }[];
}

/** Compras para Recepciones: sin precios, proyección explícita. */
export function comprasRecepcion(rpc: RpcCompraRecepcion[]): CompraVista[] {
  return rpc.map((c) => ({
    id: Number(c.id),
    proveedor: c.proveedor,
    sinSolicitud: c.sin_solicitud,
    fechaEsperada: c.fecha_esperada,
    nota: c.nota,
    nombre: c.nombre,
    registradoEn: c.registrado_en,
    estado: estadoDe(false, c.recepcion),
    recepcion: c.recepcion
      ? {
          completo: c.recepcion.completo,
          observacion: c.recepcion.observacion,
          nombre: c.recepcion.nombre,
          registradoEn: c.recepcion.registrado_en,
        }
      : null,
    lineas: (c.lineas ?? []).map((l) => ({
      id: Number(l.id),
      insumoId: l.insumo_id === null ? null : Number(l.insumo_id),
      descripcion: l.descripcion,
      unidad: l.unidad,
      cantidad: Number(l.cantidad),
      recibido: l.recibido === null ? null : Number(l.recibido),
      pesado: l.pesado === null || l.pesado === undefined ? null : Number(l.pesado),
    })),
  }));
}

/** Precio vigente por renglón: el último de franq_compra_precios o, si no hay, el del renglón. */
export function preciosVigentes(
  lineas: FranqCompraLinea[],
  precios: FranqCompraPrecio[],
): Map<number, number | null> {
  const ultimo = new Map<number, FranqCompraPrecio>();
  for (const p of precios) {
    const u = ultimo.get(p.linea_id);
    if (!u || p.id > u.id) ultimo.set(p.linea_id, p);
  }
  return new Map(
    lineas.map((l) => {
      const u = ultimo.get(l.id);
      return [l.id, u ? Number(u.precio) : l.precio === null ? null : Number(l.precio)];
    }),
  );
}

const r2 = (x: number) => Math.round(x * 100) / 100;

/** Compras para la gerencia (con precios y totales), de la más reciente a la más vieja. */
export function armarComprasGestor(a: {
  compras: FranqCompra[];
  lineas: FranqCompraLinea[];
  precios: FranqCompraPrecio[];
  cancelaciones: FranqCompraCancelacion[];
  recepciones: FranqCompraRecepcion[];
  recibido: FranqCompraRecibido[];
  proveedores: Pick<FranqProveedor, 'id' | 'nombre'>[];
}): CompraVista[] {
  const precio = preciosVigentes(a.lineas, a.precios);
  const prov = new Map(a.proveedores.map((p) => [p.id, p.nombre]));
  const rec = new Map(a.recibido.map((r) => [r.linea_id, Number(r.recibido)]));
  const peso = new Map(
    a.recibido
      .filter((r) => r.pesado !== null && r.pesado !== undefined)
      .map((r) => [r.linea_id, Number(r.pesado)]),
  );
  return [...a.compras]
    .sort((x, y) =>
      x.registrado_en < y.registrado_en ? 1 : x.registrado_en > y.registrado_en ? -1 : y.id - x.id,
    )
    .map((c) => {
      const r = a.recepciones.find((x) => x.compra_id === c.id) ?? null;
      const k = a.cancelaciones.find((x) => x.compra_id === c.id) ?? null;
      const lineas = a.lineas
        .filter((l) => l.compra_id === c.id)
        .sort((x, y) => x.orden - y.orden)
        .map((l) => ({
          id: l.id,
          insumoId: l.insumo_id,
          descripcion: l.descripcion,
          unidad: l.unidad,
          cantidad: Number(l.cantidad),
          recibido: r ? (rec.get(l.id) ?? null) : null,
          pesado: r ? (peso.get(l.id) ?? null) : null,
          precio: precio.get(l.id) ?? null,
        }));
      const total = (q: (l: LineaCompraVista) => number | null) =>
        r2(lineas.reduce((s, l) => s + (q(l) ?? 0) * (l.precio ?? 0), 0));
      return {
        id: c.id,
        proveedor: prov.get(c.proveedor_id) ?? 'Proveedor',
        sinSolicitud: c.sin_solicitud,
        fechaEsperada: c.fecha_esperada,
        nota: c.nota,
        nombre: c.nombre,
        registradoEn: c.registrado_en,
        estado: estadoDe(!!k, r),
        recepcion: r
          ? {
              completo: r.completo,
              observacion: r.observacion,
              nombre: r.nombre,
              registradoEn: r.registrado_en,
            }
          : null,
        cancelacion: k ? { motivo: k.motivo, nombre: k.nombre, registradoEn: k.registrado_en } : null,
        lineas,
        totalPedido: total((l) => l.cantidad),
        totalRecibido: r ? total((l) => l.recibido) : null,
        sinPrecio: lineas.filter((l) => l.precio === null).length,
      };
    });
}

/**
 * Compras a proveedores que van al P&L de un periodo: lo RECIBIDO × precio vigente (con IVA, como el ticket), por la
 * fecha de recepción (devengado: cuando llegó). Las canceladas y las no recibidas no cuentan. Los renglones sin precio
 * no suman y se avisan.
 */
export function comprasProveedoresPeriodo(
  compras: CompraVista[],
  desde: string,
  hasta: string,
): { monto: number; sinPrecio: number } {
  let monto = 0;
  let sinPrecio = 0;
  for (const c of compras) {
    if (c.estado === 'cancelada' || !c.recepcion) continue;
    // Día de operación de la recepción (hora de Ciudad de México, corte a las 4:00), no la fecha UTC.
    const dia = diaOperacion(new Date(c.recepcion.registradoEn));
    if (dia < desde || dia > hasta) continue;
    for (const l of c.lineas) {
      if ((l.recibido ?? 0) <= 0) continue;
      if (l.precio === null || l.precio === undefined) sinPrecio++;
      else monto += (l.recibido ?? 0) * l.precio;
    }
  }
  return { monto: r2(monto), sinPrecio };
}
