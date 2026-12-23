// Existencias de insumos críticos (migración 96). Funciones puras: el servidor lee (existencias-servidor.ts) y aquí se
// arma lo que ve la gerencia.
//
// Existencia esperada = último conteo de APERTURA + entradas − consumo teórico − mermas, todo en la unidad de conteo
// del insumo (franq_insumos.unidad). Entradas y mermas cuentan si se registraron DESPUÉS del conteo (por hora); el
// consumo teórico va por día de operación desde el día del conteo hasta hoy, sin lo vendido ese día ANTES de la hora
// del conteo (el inventario se puede hacer a cualquier hora; uno antes de abrir no descuenta nada).
// La conciliación compara cada conteo de apertura contra lo que se esperaba desde el conteo de apertura anterior.
import { sumarDias } from './dia';
import { enZona } from '../sucursales/tiempo';
import { vigentesMerma } from './mermas';
import type { EntradaPedido, FranqConteo, FranqEntrada, FranqInsumo, FranqMerma } from './tipos';

export const DIAS_EXISTENCIAS = 14;

/** Conversión de la unidad de conteo a la unidad base de Costeo (ver unidades.ts). */
export { factorConteo } from './unidades';
import { factorConteo, medidaDe } from './unidades';

export const vigentesEntrada = (es: FranqEntrada[]) => {
  const corregidas = new Set(es.map((e) => e.corrige_id).filter((x) => x !== null));
  return es.filter((e) => !e.anulada && !corregidas.has(e.id));
};

/** Equivalencia de la OV sugerida (com_insumo_sku): unidades base del insumo por paquete del SKU. */
export interface EquivalenciaSku {
  sku: string;
  insumoId: string;
  factor: number;
}

/**
 * Entradas de un pedido recibido: cada renglón (SKU × cantidad recibida) se convierte a los insumos de la lista de la
 * sucursal con la equivalencia de la OV sugerida. Lo que no se sigue en existencias (sin equivalencia o fuera de la
 * lista) se devuelve aparte para decirlo en pantalla.
 */
export function entradasDePedido(a: {
  /** pesado: lo que pesó en báscula, en la unidad del insumo; solo cuenta si el SKU va a UN insumo que se pesa. */
  lineas: { nombre: string; sku: string | null; recibido: number; pesado?: number | null }[];
  equivalencias: EquivalenciaSku[];
  insumos: Pick<FranqInsumo, 'id' | 'insumo_id' | 'unidad' | 'activo'>[];
  presentaciones: Map<string, number>;
}): { entradas: EntradaPedido[]; sinSeguir: string[] } {
  const porSku = new Map<string, EquivalenciaSku[]>();
  for (const e of a.equivalencias) porSku.set(e.sku, [...(porSku.get(e.sku) ?? []), e]);
  const porInsumo = new Map<string, Pick<FranqInsumo, 'id' | 'unidad'>>();
  for (const i of a.insumos) if (i.activo && i.insumo_id) porInsumo.set(i.insumo_id, i);
  const suma = new Map<number, { cantidad: number; nominal: number; pesada: boolean; sku: string }>();
  const sinSeguir: string[] = [];
  for (const l of a.lineas) {
    if (!(l.recibido > 0)) continue;
    const destinos = (l.sku ? (porSku.get(l.sku) ?? []) : [])
      .map((e) => ({ e, i: porInsumo.get(e.insumoId) }))
      .filter((x) => x.i);
    if (!destinos.length) {
      sinSeguir.push(l.nombre);
      continue;
    }
    const pesada =
      destinos.length === 1 &&
      medidaDe(destinos[0].i!.unidad) !== null &&
      typeof l.pesado === 'number' &&
      Number.isFinite(l.pesado) &&
      l.pesado > 0;
    for (const { e, i } of destinos) {
      const nominal = (l.recibido * e.factor) / factorConteo(i!.unidad, a.presentaciones.get(e.insumoId));
      const previa = suma.get(i!.id);
      suma.set(i!.id, {
        cantidad: (previa?.cantidad ?? 0) + (pesada ? l.pesado! : nominal),
        nominal: (previa?.nominal ?? 0) + nominal,
        pesada: (previa?.pesada ?? false) || pesada,
        sku: previa?.sku ?? l.sku!,
      });
    }
  }
  const r3 = (n: number) => Math.round(n * 1000) / 1000;
  const entradas: EntradaPedido[] = [...suma].map(([insumo, v]) => ({
    insumo,
    cantidad: r3(v.cantidad),
    ...(v.pesada && r3(v.nominal) > 0 ? { nominal: r3(v.nominal) } : {}),
    sku: v.sku,
  }));
  return { entradas: entradas.filter((e) => e.cantidad > 0), sinSeguir };
}

/**
 * Renglón de un pedido que se puede pesar al recibir: su SKU va a UN solo insumo de la lista y ese insumo se cuenta en
 * kg, gramos, litros o ml. porUnidad = lo que da cada paquete del SKU en la unidad del insumo (para sugerir el peso).
 */
export function pesablesDePedido(a: {
  skus: (string | null)[];
  equivalencias: EquivalenciaSku[];
  insumos: Pick<FranqInsumo, 'id' | 'insumo_id' | 'unidad' | 'activo'>[];
  presentaciones: Map<string, number>;
}): Record<string, Pesable> {
  const porInsumo = new Map<string, Pick<FranqInsumo, 'id' | 'unidad'>>();
  for (const i of a.insumos) if (i.activo && i.insumo_id) porInsumo.set(i.insumo_id, i);
  const out: Record<string, Pesable> = {};
  for (const sku of new Set(a.skus.filter((s): s is string => !!s))) {
    const destinos = a.equivalencias
      .filter((e) => e.sku === sku)
      .map((e) => ({ e, i: porInsumo.get(e.insumoId) }))
      .filter((x) => x.i);
    if (destinos.length !== 1) continue;
    const { e, i } = destinos[0];
    const medida = medidaDe(i!.unidad);
    if (!medida) continue;
    out[sku] = {
      unidad: i!.unidad,
      medida,
      porUnidad:
        Math.round((e.factor / factorConteo(i!.unidad, a.presentaciones.get(e.insumoId))) * 1000) / 1000,
    };
  }
  return out;
}

/** A qué artículo de la lista entra cada paquete de un SKU y cuánto da, en la unidad del artículo. */
export interface DestinoSku {
  insumo: number;
  nombre: string;
  unidad: string;
  porUnidad: number;
}

/**
 * Conversión de cada SKU de un pedido a los artículos de la lista (la misma de entradasDePedido), para enseñar antes de
 * confirmar cuánto entra al inventario. Un SKU sin equivalencia o fuera de la lista no aparece (no se sigue).
 */
export function conversionesDePedido(a: {
  skus: (string | null)[];
  equivalencias: EquivalenciaSku[];
  insumos: Pick<FranqInsumo, 'id' | 'insumo_id' | 'unidad' | 'activo' | 'nombre'>[];
  presentaciones: Map<string, number>;
}): Record<string, DestinoSku[]> {
  const porInsumo = new Map<string, Pick<FranqInsumo, 'id' | 'unidad' | 'nombre'>>();
  for (const i of a.insumos) if (i.activo && i.insumo_id) porInsumo.set(i.insumo_id, i);
  const out: Record<string, DestinoSku[]> = {};
  for (const sku of new Set(a.skus.filter((s): s is string => !!s))) {
    const destinos = a.equivalencias
      .filter((e) => e.sku === sku)
      .flatMap((e) => {
        const i = porInsumo.get(e.insumoId);
        return i
          ? [
              {
                insumo: i.id,
                nombre: i.nombre,
                unidad: i.unidad,
                porUnidad: e.factor / factorConteo(i.unidad, a.presentaciones.get(e.insumoId)),
              },
            ]
          : [];
      });
    if (destinos.length) out[sku] = destinos;
  }
  return out;
}

/**
 * Lo que entra al inventario con lo capturado en una recepción, sumado por artículo (igual que entradasDePedido: el
 * peso de la báscula manda cuando el SKU va a un solo artículo que se pesa o se mide).
 */
export function previaEntradas(
  lineas: { sku: string | null; recibido: number; pesado?: number | null }[],
  conversiones: Record<string, DestinoSku[]>,
): { insumo: number; nombre: string; unidad: string; cantidad: number }[] {
  const suma = new Map<number, { nombre: string; unidad: string; cantidad: number }>();
  for (const l of lineas) {
    if (!(l.recibido > 0) || !l.sku) continue;
    const destinos = conversiones[l.sku] ?? [];
    const pesada =
      destinos.length === 1 &&
      medidaDe(destinos[0].unidad) !== null &&
      typeof l.pesado === 'number' &&
      Number.isFinite(l.pesado) &&
      l.pesado > 0;
    for (const d of destinos) {
      const previa = suma.get(d.insumo);
      suma.set(d.insumo, {
        nombre: d.nombre,
        unidad: d.unidad,
        cantidad: (previa?.cantidad ?? 0) + (pesada ? l.pesado! : l.recibido * d.porUnidad),
      });
    }
  }
  return [...suma]
    .map(([insumo, v]) => ({ insumo, ...v, cantidad: Math.round(v.cantidad * 1000) / 1000 }))
    .filter((e) => e.cantidad > 0);
}

/** Un SKU que se pesa o se mide al recibir: en qué unidad y cuánto da cada paquete. */
export interface Pesable {
  unidad: string;
  medida: 'peso' | 'volumen';
  porUnidad: number;
}

export interface ConteoBase {
  dia: string;
  cantidad: number;
  nombre: string;
  registrado_en: string;
}

export interface Conciliacion {
  /** Día del conteo que se concilia. */
  dia: string;
  /** Lo que se esperaba ese día desde el conteo anterior. */
  esperado: number;
  contado: number;
  /** contado − esperado: negativo = faltante, positivo = sobrante. */
  diferencia: number;
}

export interface FilaExistencia {
  insumoId: number;
  nombre: string;
  unidad: string;
  /** Último conteo de apertura; sin él no hay de dónde partir. */
  base: ConteoBase | null;
  entradas: number;
  mermas: number;
  /** Enviado a otra sucursal por traspaso (migración 133): sale al enviar, como las mermas, sin serlo. */
  salidas: number;
  /** Consumo teórico desde el conteo; null si el insumo no viene de Costeo o no se pudo calcular. */
  consumo: number | null;
  /** base + entradas − consumo − mermas − salidas; null sin base o sin consumo. */
  esperado: number | null;
  conciliacion: Conciliacion | null;
}

/** Renglón enviado por traspaso, en la unidad de conteo de la sucursal que envía (franq_traspaso_lineas). */
export interface SalidaTraspaso {
  insumo_id: number;
  cantidad: number;
  registrado_en: string;
}

/** Consumo teórico por día de operación: insumo de Costeo → cantidad en unidad base. */
export type ConsumoPorDia = Map<string, Map<string, number>>;

const ms = (x: string) => Date.parse(x);

/**
 * Cuándo se contó, para cortar entradas y mermas: la hora de captura (migración 126) o, en conteos anteriores, la de
 * guardado (como siempre). Para el consumo solo cuenta la hora de captura: sin ella, el conteo vale desde el inicio
 * de su día (la regla de antes: la apertura se cuenta antes de vender).
 */
export const momentoConteo = (c: { registrado_en: string; contado_en?: string | null }) =>
  c.contado_en ?? c.registrado_en;

/**
 * Lo vendido en la fecha local de un conteo ANTES de contarlo, por hora de captura (contado_en): la fecha
 * (zona de la sucursal, como los pedidos) y el consumo de esa fecha hasta esa hora, insumo de Costeo → unidad base.
 * Sin dato para un conteo = se contó antes de abrir su día (como antes de la migración 126).
 */
export type ConsumoAntes = Map<string, { fecha: string; parcial: Map<string, number> }>;

/**
 * Horas de captura (sin repetir) de los conteos que usa Existencias: el último y el anterior de apertura vigentes de
 * cada insumo (base y conciliación). Solo de esos se calcula lo vendido antes: cada hora cuesta un cálculo de consumo.
 */
export function cortesConteo(conteos: FranqConteo[]): string[] {
  const corregidos = new Set(conteos.map((c) => c.corrige_id).filter((x) => x !== null));
  const porInsumo = new Map<number, FranqConteo[]>();
  for (const c of conteos)
    if (!corregidos.has(c.id) && c.momento === 'apertura')
      porInsumo.set(c.insumo_id, [...(porInsumo.get(c.insumo_id) ?? []), c]);
  const horas = new Set<string>();
  for (const xs of porInsumo.values()) {
    xs.sort((x, y) => x.dia.localeCompare(y.dia) || ms(momentoConteo(x)) - ms(momentoConteo(y)));
    for (const c of xs.slice(-2)) if (c.contado_en) horas.add(c.contado_en);
  }
  return [...horas];
}

/** Fecha y segundo locales de un instante en la zona de la sucursal (la escala de PedidoNormal.fecha/segundo). */
export function momentoLocal(instante: string, zona: string): { fecha: string; segundo: number } | null {
  const t = new Date(instante);
  return Number.isNaN(t.getTime()) ? null : enZona(t, zona);
}

/** Tope de cálculos de consumo por fecha al partirla en las horas de los conteos (cada uno recorre las recetas). */
export const MAX_CORTES_POR_FECHA = 48;

/**
 * Lo vendido antes de cada momento de conteo, en su fecha local. Por fecha, los pedidos se ordenan por hora y se
 * calcula una vez por cada «cuántos pedidos quedaron antes» distinto (un inventario de horas no recalcula por insumo).
 * Si hay más de MAX_CORTES_POR_FECHA, las horas se redondean (10, 20, 40… minutos) hasta caber.
 */
export function consumoAntes<P extends { fecha: string; segundo: number }>(
  momentos: string[],
  zona: string,
  desde: string,
  hasta: string,
  pedidos: P[],
  calcular: (ps: P[], fecha: string) => { insumoId: string; cantidad: number }[],
): ConsumoAntes {
  const antes: ConsumoAntes = new Map();
  const porFecha = new Map<string, { momento: string; segundo: number }[]>();
  for (const m of new Set(momentos)) {
    const l = momentoLocal(m, zona);
    if (!l || l.fecha < desde) continue;
    // Después de la medianoche, aún en el día de operación anterior: ese día ya se vendió completo y lo de la fecha
    // nueva todavía no se lee (ni se descuenta).
    if (l.fecha > hasta) {
      antes.set(m, { fecha: l.fecha, parcial: new Map() });
      continue;
    }
    porFecha.set(l.fecha, [...(porFecha.get(l.fecha) ?? []), { momento: m, segundo: l.segundo }]);
  }
  for (const [fecha, cortes] of porFecha) {
    const delDia = pedidos.filter((p) => p.fecha === fecha).sort((x, y) => x.segundo - y.segundo);
    const previos = (seg: number) => {
      let k = 0;
      while (k < delDia.length && delDia[k].segundo < seg) k++;
      return k;
    };
    // Si hay demasiados cortes distintos, las horas se redondean a 10, 20, 40… minutos (al más cercano) hasta caber.
    let paso = 1;
    const cuantos = (seg: number) => previos(Math.round(seg / paso) * paso);
    while (new Set(cortes.map((c) => cuantos(c.segundo))).size > MAX_CORTES_POR_FECHA)
      paso = paso === 1 ? 600 : paso * 2;
    const memo = new Map<number, Map<string, number>>();
    for (const c of cortes) {
      const k = cuantos(c.segundo);
      if (!memo.has(k))
        memo.set(
          k,
          new Map(k ? calcular(delDia.slice(0, k), fecha).map((x) => [x.insumoId, x.cantidad]) : []),
        );
      antes.set(c.momento, { fecha, parcial: memo.get(k)! });
    }
  }
  return antes;
}

const redondear = (x: number) => Math.round(x * 1000) / 1000;

export function armarExistencias(a: {
  insumos: FranqInsumo[];
  conteos: FranqConteo[];
  entradas: FranqEntrada[];
  mermas: FranqMerma[];
  /** Traspasos enviados (salen al enviar; si se cancelan, regresan como entrada a la hora de cancelar). */
  salidas?: SalidaTraspaso[];
  /** null si el consumo teórico no se pudo calcular. */
  consumo: ConsumoPorDia | null;
  /** Lo vendido antes de la hora de cada conteo (ver ConsumoAntes); sin él, cada conteo cuenta desde el inicio de su día. */
  antes?: ConsumoAntes | null;
  presentaciones: Map<string, number>;
  hoy: string;
}): FilaExistencia[] {
  const corregidos = new Set(a.conteos.map((c) => c.corrige_id).filter((x) => x !== null));
  const aperturas = a.conteos
    .filter((c) => !corregidos.has(c.id) && c.momento === 'apertura')
    .sort((x, y) => x.dia.localeCompare(y.dia) || ms(momentoConteo(x)) - ms(momentoConteo(y)));
  const entradas = vigentesEntrada(a.entradas);
  // Días con consumo (los de la ventana de ventas), en orden: el acumulado se arma sobre ellos.
  const diasConsumo = a.consumo ? [...a.consumo.keys()].sort() : [];
  const mermas = vigentesMerma(a.mermas);
  const salidas = a.salidas ?? [];

  return [...a.insumos]
    .filter((i) => i.activo)
    .sort((x, y) => x.orden - y.orden || x.nombre.localeCompare(y.nombre))
    .map((i) => {
      const factor = factorConteo(i.unidad, i.insumo_id ? a.presentaciones.get(i.insumo_id) : null);
      // Consumo acumulado de la ventana hasta un momento: los días anteriores a su fecha completos, más lo vendido en
      // su fecha antes de esa hora. Así lo vendido entre dos momentos es la resta, a cualquier hora que se cuente.
      const acumulado = (fecha: string, parcial: Map<string, number> | undefined): number => {
        let s = 0;
        for (const d of diasConsumo) if (d < fecha) s += a.consumo!.get(d)?.get(i.insumo_id!) ?? 0;
        return (s + (parcial?.get(i.insumo_id!) ?? 0)) / factor;
      };
      const hasta = (c: FranqConteo): number | null => {
        if (!i.insumo_id || !a.consumo) return null;
        const x = c.contado_en ? a.antes?.get(c.contado_en) : undefined;
        return x ? acumulado(x.fecha, x.parcial) : acumulado(c.dia, undefined);
      };
      const sumaEntre = <T extends { insumo_id: number; cantidad: number; registrado_en: string }>(
        xs: T[],
        desde: string,
        hasta: string | null,
      ) =>
        xs
          .filter(
            (x) =>
              x.insumo_id === i.id &&
              ms(x.registrado_en) > ms(desde) &&
              (hasta === null || ms(x.registrado_en) <= ms(hasta)),
          )
          .reduce((s, x) => s + Number(x.cantidad), 0);

      const propios = aperturas.filter((c) => c.insumo_id === i.id);
      const base = propios.at(-1) ?? null;
      const previo = propios.at(-2) ?? null;
      const vacia: FilaExistencia = {
        insumoId: i.id,
        nombre: i.nombre,
        unidad: i.unidad,
        base: null,
        entradas: 0,
        mermas: 0,
        salidas: 0,
        consumo: null,
        esperado: null,
        conciliacion: null,
      };
      if (!base) return vacia;

      // Entradas, mermas y consumo cuentan desde que se CONTÓ (no desde que se guardó).
      const enBase = momentoConteo(base);
      const ent = sumaEntre(entradas, enBase, null);
      const mer = sumaEntre(mermas, enBase, null);
      const sal = sumaEntre(salidas, enBase, null);
      const hastaBase = hasta(base);
      // Lo vendido antes de contar ya no estaba en el anaquel: no se descuenta otra vez.
      const con =
        hastaBase === null ? null : Math.max(0, acumulado(sumarDias(a.hoy, 1), undefined) - hastaBase);
      let conciliacion: Conciliacion | null = null;
      if (previo) {
        // Lo vendido entre el momento del conteo anterior y el de este.
        const hastaPrevio = hasta(previo);
        const c = hastaBase === null || hastaPrevio === null ? null : hastaBase - hastaPrevio;
        if (c !== null) {
          const enPrevio = momentoConteo(previo);
          const esperado =
            Number(previo.cantidad) +
            sumaEntre(entradas, enPrevio, enBase) -
            sumaEntre(mermas, enPrevio, enBase) -
            sumaEntre(salidas, enPrevio, enBase) -
            c;
          conciliacion = {
            dia: base.dia,
            esperado: redondear(esperado),
            contado: Number(base.cantidad),
            // A centésimas: el conteo se captura así; una diferencia menor es redondeo, no faltante.
            diferencia: Math.round((Number(base.cantidad) - esperado) * 100) / 100 || 0,
          };
        }
      }
      return {
        ...vacia,
        base: {
          dia: base.dia,
          cantidad: Number(base.cantidad),
          nombre: base.nombre,
          registrado_en: base.registrado_en,
        },
        entradas: redondear(ent),
        mermas: redondear(mer),
        salidas: redondear(sal),
        consumo: con === null ? null : redondear(con),
        esperado: con === null ? null : redondear(Number(base.cantidad) + ent - con - mer - sal),
        conciliacion,
      };
    });
}

/** Primer día que hay que leer de ventas: el conteo de apertura anterior más viejo (acotado a DIAS_EXISTENCIAS). */
export function desdeConsumo(conteos: FranqConteo[], hoy: string): string {
  const corregidos = new Set(conteos.map((c) => c.corrige_id).filter((x) => x !== null));
  const porInsumo = new Map<number, string[]>();
  for (const c of conteos)
    if (!corregidos.has(c.id) && c.momento === 'apertura')
      porInsumo.set(c.insumo_id, [...(porInsumo.get(c.insumo_id) ?? []), c.dia + '|' + c.registrado_en]);
  let min = hoy;
  for (const xs of porInsumo.values()) {
    const orden = xs.sort();
    const d = (orden.at(-2) ?? orden.at(-1))!.split('|')[0];
    if (d < min) min = d;
  }
  const limite = sumarDias(hoy, -(DIAS_EXISTENCIAS - 1));
  return min < limite ? limite : min;
}
