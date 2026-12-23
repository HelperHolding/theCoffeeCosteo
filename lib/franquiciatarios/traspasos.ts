/**
 * Traspasos entre sucursales (migración 133): estado de cada traspaso, lo que quedó en tránsito y los montos del P&L.
 * Funciones puras; las tablas las lee traspasos-servidor.ts.
 * - Estado: cancelado > recibido (completo o con diferencias) > enviado.
 * - En tránsito: lo enviado − lo recibido de un renglón ya recibido, mientras la que envía no lo resuelva
 *   («regresó» o «se perdió»). Va en la unidad de la que recibe (la que lo capturó).
 * - P&L (con IVA, como compras): por la fecha de recepción, lo RECIBIDO × costo fijado al enviar. La que recibe lo
 *   suma como costo; a la que envía se le resta. Lo perdido se le queda como costo a la que envía.
 */
import { diaOperacion } from './dia';
import type {
  FranqTraspaso,
  FranqTraspasoCancelacion,
  FranqTraspasoCosto,
  FranqTraspasoLinea,
  FranqTraspasoRecepcion,
  FranqTraspasoRecibido,
  FranqTraspasoResolucion,
  ResultadoTransito,
} from './tipos';

/** Ventana de traspasos que se leen (pantalla, P&L del mes y Panel). */
export const DIAS_TRASPASOS = 90;

export type EstadoTraspaso = 'enviado' | 'recibido' | 'diferencias' | 'cancelado';

export const ESTADO_TRASPASO: Record<EstadoTraspaso, string> = {
  enviado: 'En camino',
  recibido: 'Recibido',
  diferencias: 'Recibido con diferencias',
  cancelado: 'Cancelado',
};

export const RESULTADO_TRANSITO: Record<ResultadoTransito, string> = {
  regreso: 'Regresó',
  perdida: 'Se perdió',
};

export interface RenglonTraspaso {
  id: number;
  insumoId: number;
  insumoDestinoId: number;
  nombre: string;
  unidad: string;
  nombreDestino: string;
  unidadDestino: string;
  /** Unidad de la que envía. */
  cantidad: number;
  factor: number;
  /** Unidad de la que recibe. */
  cantidadDestino: number;
  altaDestino: boolean;
  /** Lo que llegó (unidad de la que recibe); null mientras no se recibe. */
  recibido: number | null;
  /** Pendiente de resolver (unidad de la que recibe); 0 si llegó completo o ya se resolvió. */
  transito: number;
  /** Diferencia total, resuelta o no (unidad de la que recibe). */
  diferencia: number;
  resolucion: { resultado: ResultadoTransito; cantidad: number; nombre: string; registradoEn: string } | null;
  /** Por unidad de la que envía (con IVA). undefined = quien lee no ve costos; null = sin costo conocido. */
  costoUnitario?: number | null;
}

export interface TraspasoVista {
  id: number;
  origen: number;
  destino: number;
  dia: string;
  nota: string | null;
  nombre: string;
  registradoEn: string;
  estado: EstadoTraspaso;
  recepcion: { nombre: string; registradoEn: string; observacion: string | null; completo: boolean } | null;
  cancelacion: { motivo: string; nombre: string; registradoEn: string } | null;
  renglones: RenglonTraspaso[];
  /** Renglones con algo en tránsito sin resolver. */
  pendientes: number;
  /** Lo enviado × costo (con IVA); null si quien lee no ve costos o falta alguno. */
  valor: number | null;
}

export interface TablasTraspaso {
  traspasos: FranqTraspaso[];
  lineas: FranqTraspasoLinea[];
  /** Solo la gerencia los lee (RLS); sin ellos, no hay montos. */
  costos?: FranqTraspasoCosto[] | null;
  cancelaciones: FranqTraspasoCancelacion[];
  recepciones: FranqTraspasoRecepcion[];
  recibido: FranqTraspasoRecibido[];
  resoluciones: FranqTraspasoResolucion[];
}

const r4 = (x: number) => Math.round(x * 10000) / 10000;
const r2 = (x: number) => Math.round(x * 100) / 100;

const costoDe = (costos: Map<number, number | null>, linea: number): number | null => {
  const k = costos.get(linea);
  return k === null || k === undefined ? null : Number(k);
};

export function armarTraspasos(t: TablasTraspaso): TraspasoVista[] {
  const lineas = new Map<number, FranqTraspasoLinea[]>();
  for (const l of [...t.lineas].sort((a, b) => a.orden - b.orden))
    lineas.set(l.traspaso_id, [...(lineas.get(l.traspaso_id) ?? []), l]);
  const cancel = new Map(t.cancelaciones.map((c) => [c.traspaso_id, c]));
  const recep = new Map(t.recepciones.map((r) => [r.traspaso_id, r]));
  const recibido = new Map(t.recibido.map((r) => [r.linea_id, Number(r.recibido)]));
  const resol = new Map(t.resoluciones.map((r) => [r.linea_id, r]));
  const costos = t.costos ? new Map(t.costos.map((c) => [c.linea_id, c.costo_unitario])) : null;

  return [...t.traspasos]
    .sort((a, b) => Date.parse(b.registrado_en) - Date.parse(a.registrado_en) || b.id - a.id)
    .map((x) => {
      const c = cancel.get(x.id) ?? null;
      const r = recep.get(x.id) ?? null;
      const renglones: RenglonTraspaso[] = (lineas.get(x.id) ?? []).map((l) => {
        const rec = r && recibido.has(l.id) ? recibido.get(l.id)! : null;
        const diferencia = rec === null ? 0 : r4(Math.max(0, Number(l.cantidad_destino) - rec));
        const s = resol.get(l.id);
        return {
          id: l.id,
          insumoId: l.insumo_id,
          insumoDestinoId: l.insumo_destino_id,
          nombre: l.nombre,
          unidad: l.unidad,
          nombreDestino: l.nombre_destino,
          unidadDestino: l.unidad_destino,
          cantidad: Number(l.cantidad),
          factor: Number(l.factor),
          cantidadDestino: Number(l.cantidad_destino),
          altaDestino: l.alta_destino,
          recibido: rec,
          diferencia,
          transito: s ? 0 : diferencia,
          resolucion: s
            ? {
                resultado: s.resultado,
                cantidad: Number(s.cantidad),
                nombre: s.nombre,
                registradoEn: s.registrado_en,
              }
            : null,
          ...(costos ? { costoUnitario: costoDe(costos, l.id) } : {}),
        };
      });
      const estado: EstadoTraspaso = c
        ? 'cancelado'
        : r
          ? renglones.some((l) => l.diferencia > 0)
            ? 'diferencias'
            : 'recibido'
          : 'enviado';
      const valor =
        costos && renglones.every((l) => typeof l.costoUnitario === 'number')
          ? r2(renglones.reduce((s, l) => s + l.cantidad * (l.costoUnitario as number), 0))
          : null;
      return {
        id: x.id,
        origen: x.company_id,
        destino: x.destino_id,
        dia: x.dia,
        nota: x.nota,
        nombre: x.nombre,
        registradoEn: x.registrado_en,
        estado,
        recepcion: r
          ? {
              nombre: r.nombre,
              registradoEn: r.registrado_en,
              observacion: r.observacion,
              completo: r.completo,
            }
          : null,
        cancelacion: c ? { motivo: c.motivo, nombre: c.nombre, registradoEn: c.registrado_en } : null,
        renglones,
        pendientes: renglones.filter((l) => l.transito > 0).length,
        valor,
      };
    });
}

/** Los que la sucursal tiene que recibir (enviados a ella, sin recibir ni cancelar). */
export const porRecibir = (vistas: TraspasoVista[], company: number) =>
  vistas.filter((v) => v.destino === company && v.estado === 'enviado');

/**
 * Montos del P&L de una sucursal en un periodo (días de operación, por la fecha de recepción), con IVA. Lo recibido ×
 * costo por unidad de la que envía (recibido / factor). Los renglones sin costo no suman y se cuentan aparte.
 */
export function traspasosPeriodo(
  vistas: TraspasoVista[],
  company: number,
  desde: string,
  hasta: string,
): { recibidos: number; enviados: number; sinCosto: number } {
  let recibidos = 0;
  let enviados = 0;
  let sinCosto = 0;
  for (const v of vistas) {
    if (v.estado === 'cancelado' || !v.recepcion) continue;
    if (v.origen !== company && v.destino !== company) continue;
    const dia = diaOperacion(new Date(v.recepcion.registradoEn));
    if (dia < desde || dia > hasta) continue;
    for (const l of v.renglones) {
      if ((l.recibido ?? 0) <= 0) continue;
      if (typeof l.costoUnitario !== 'number') {
        sinCosto++;
        continue;
      }
      const monto = ((l.recibido ?? 0) / l.factor) * l.costoUnitario;
      if (v.destino === company) recibidos += monto;
      else enviados += monto;
    }
  }
  return { recibidos: r2(recibidos), enviados: r2(enviados), sinCosto };
}

/** Texto de una cantidad con su unidad (máximo 2 decimales). */
export const cantidadTexto = (n: number, unidad: string) =>
  `${n.toLocaleString('es-MX', { maximumFractionDigits: 2 })} ${unidad}`;
