/**
 * Órdenes del POS con todo lo que manda la API, en el formato del Excel «Orders Analysis» de Finanzas (Tablero de
 * México · Órdenes). Puro: recibe los registros crudos de `leerPedidos` por sucursal y arma una fila por orden con su detalle.
 *
 * Reglas comprobadas contra el Excel de Finanzas del 14-dic, de 14:00 a 16:38 (500 órdenes):
 * - Total de lista (Total Sales) = Σ precio de lista de cada línea y personalización = amount / (1 − discount %).
 *   Una línea al 100 % llega en 0 y sin precio: si el pedido trae `discount`, el total es cobrado + ese descuento; si
 *   no, se toma el precio de lista del mismo código ese día (primero en la sucursal, luego en cualquiera). 499 de 500.
 * - Descuento (Discounts) = total de lista − cobrado. El `discount` del pedido de la API no siempre coincide.
 * - Por cobrar (Accounts Receivable) = netAmout. Voucher (Vouchers) = cobrado − netAmout fuera de Rappi.
 * - Ingreso sin IVA (Revenue) = cobrado / 1.16; IVA (Vat) = cobrado − ingreso.
 * La API NO manda el tipo de consumo (Dining Option), la propina (Tips) ni el nombre del voucher.
 */
import { centavos, type Origen } from './normalizar';
import { etiquetaPago } from './metricas';

type Custom = { defaultCode?: string | null; productName: string; amount: number; discount: number };
type Item = Custom & { itemsCustom?: Custom[] | null };
export type RegistroPos = {
  id: number;
  companyId: number;
  lookerStoreId?: number | null;
  createdAt: string;
  fromSmartphone?: boolean | null;
  grossAmount: number;
  netAmout?: number | null;
  discount: number;
  paymentMethod?: string | null;
  paymentType?: string | null;
  percentageOfTransfer?: number | null;
  refundId?: unknown;
  items: Item[];
};
export type SucursalOrdenes = { companyId: number; nombre: string; ciudad: string; registros: RegistroPos[] };

export type FuenteLista = 'lista' | 'descuento del pedido' | 'precio del día' | 'sin precio';

export interface LineaOrden {
  tipo: 'producto' | 'personalización';
  /** Producto al que pertenece la personalización. */
  de: string | null;
  codigo: string;
  nombre: string;
  listaCent: number | null;
  descuentoPct: number;
  importeCent: number;
}

export interface Orden {
  id: number;
  companyId: number;
  sucursal: string;
  ciudad: string;
  storeId: number | null;
  fecha: string;
  hora: string;
  origen: Origen;
  /** Como en Finanzas: TABLET - CARD, CONTINGENCY - MONEY, APP - WALLET… */
  formaPago: string;
  /** Como en el portal: Tarjeta, Efectivo, Saldo en app… */
  pago: string;
  metodo: string;
  tipoPago: string;
  listaCent: number | null;
  fuenteLista: FuenteLista;
  descuentoCent: number | null;
  /** discount del pedido en la API (no siempre coincide con el de Finanzas). */
  descuentoApiCent: number;
  cobradoCent: number;
  voucherCent: number;
  porCobrarCent: number;
  ingresoCent: number;
  ivaCent: number;
  transferenciaPct: number | null;
  numeroPedidoRappi: string | null;
  productos: number;
  personalizaciones: number;
  lineas: LineaOrden[];
}

const IVA = 1.16;

/** Forma de pago con la etiqueta del POS que usa Finanzas. */
export function formaPagoFinanzas(metodo: string, tipo: string) {
  if (metodo === 'RAPPI') return 'RAPPI';
  if (metodo === 'WALLET_BALANCE') return 'APP - WALLET';
  if (metodo === 'VIRTUAL_WALLET' || tipo === 'WALLET') return 'APP - CARD';
  if (tipo === 'CONTINGENCY') return metodo === 'DINHEIRO' ? 'CONTINGENCY - MONEY' : 'CONTINGENCY - CARD';
  if (metodo === 'CARTAO') return 'TABLET - CARD';
  return [metodo, tipo].filter(Boolean).join(' - ') || 'Sin dato';
}

const codigoDe = (c: Custom) => c.defaultCode || c.productName;
const listaDe = (c: Custom) => (c.discount < 100 ? c.amount / (1 - c.discount / 100) : null);

function* lineasDe(r: RegistroPos) {
  for (const i of r.items) {
    yield { c: i as Custom, de: null as string | null };
    for (const c of i.itemsCustom ?? []) yield { c, de: i.productName };
  }
}

/** Precio de lista más frecuente del día por código, en la sucursal y en todas. */
function preciosDelDia(sucursales: SucursalOrdenes[]) {
  const porSucursal = new Map<string, Map<number, number>>();
  const general = new Map<string, Map<number, number>>();
  const sumar = (m: Map<string, Map<number, number>>, k: string, v: number) => {
    const x = m.get(k) ?? new Map<number, number>();
    x.set(v, (x.get(v) ?? 0) + 1);
    m.set(k, x);
  };
  for (const s of sucursales)
    for (const r of s.registros)
      for (const { c } of lineasDe(r)) {
        const l = listaDe(c);
        if (l === null) continue;
        const v = centavos(l);
        sumar(porSucursal, `${s.companyId}|${codigoDe(c)}`, v);
        sumar(general, codigoDe(c), v);
      }
  const moda = (m?: Map<number, number>) =>
    m ? [...m.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0][0] : null;
  return (companyId: number, codigo: string) =>
    moda(porSucursal.get(`${companyId}|${codigo}`)) ?? moda(general.get(codigo));
}

export function armarOrdenes(
  sucursales: SucursalOrdenes[],
  filtro: (r: RegistroPos) => boolean = () => true,
): Orden[] {
  const precio = preciosDelDia(sucursales);
  const ordenes: Orden[] = [];
  for (const s of sucursales)
    for (const r of s.registros) {
      if (r.companyId !== s.companyId || !filtro(r)) continue;
      const metodo = r.paymentMethod ?? '';
      const tipo = r.paymentType ?? '';
      const cobradoCent = centavos(r.grossAmount);
      const netoCent = r.netAmout === null || r.netAmout === undefined ? cobradoCent : centavos(r.netAmout);
      const descuentoApiCent = centavos(r.discount);
      const lineas: LineaOrden[] = [];
      let fuente: FuenteLista = 'lista';
      let suma = 0;
      for (const { c, de } of lineasDe(r)) {
        const l = listaDe(c);
        let listaCent = l === null ? null : centavos(l);
        if (listaCent === null && descuentoApiCent === 0) {
          listaCent = precio(s.companyId, codigoDe(c));
          if (fuente === 'lista') fuente = listaCent === null ? 'sin precio' : 'precio del día';
          else if (listaCent === null) fuente = 'sin precio';
        } else if (listaCent === null && fuente !== 'sin precio') fuente = 'descuento del pedido';
        suma += listaCent ?? 0;
        lineas.push({
          tipo: de ? 'personalización' : 'producto',
          de,
          codigo: codigoDe(c),
          nombre: c.productName,
          listaCent,
          descuentoPct: c.discount,
          importeCent: centavos(c.amount),
        });
      }
      // Un precio estimado nunca deja un descuento negativo: si sale menor que lo cobrado, se toma lo cobrado.
      const listaCent =
        fuente === 'sin precio'
          ? null
          : fuente === 'descuento del pedido'
            ? cobradoCent + descuentoApiCent
            : fuente === 'precio del día'
              ? Math.max(suma, cobradoCent)
              : suma;
      const ingresoCent = Math.round(cobradoCent / IVA);
      const [fecha, resto] = r.createdAt.split('T');
      ordenes.push({
        id: r.id,
        companyId: s.companyId,
        sucursal: s.nombre,
        ciudad: s.ciudad,
        storeId: r.lookerStoreId ?? null,
        fecha,
        hora: resto.slice(0, 8),
        origen:
          metodo === 'RAPPI'
            ? 'rappi'
            : r.fromSmartphone
              ? 'app'
              : r.fromSmartphone === false
                ? 'mostrador'
                : 'desconocido',
        formaPago: formaPagoFinanzas(metodo, tipo),
        pago: etiquetaPago(metodo),
        metodo,
        tipoPago: tipo,
        listaCent,
        fuenteLista: fuente,
        descuentoCent: listaCent === null ? null : listaCent - cobradoCent,
        descuentoApiCent,
        cobradoCent,
        voucherCent: metodo === 'RAPPI' ? 0 : Math.max(0, cobradoCent - netoCent),
        porCobrarCent: netoCent,
        ingresoCent,
        ivaCent: cobradoCent - ingresoCent,
        transferenciaPct: r.percentageOfTransfer ?? null,
        numeroPedidoRappi:
          metodo === 'RAPPI' && typeof r.refundId === 'string' && /^\d{10}$/.test(r.refundId)
            ? r.refundId
            : null,
        productos: r.items.length,
        personalizaciones: lineas.length - r.items.length,
        lineas,
      });
    }
  return ordenes.sort((a, b) => {
    const ka = a.fecha + a.hora;
    const kb = b.fecha + b.hora;
    return ka === kb ? b.id - a.id : ka < kb ? 1 : -1;
  });
}

export const POR_PAGINA_ORDENES = 50;
/** Excel (`todo`): tandas de 1,000 órdenes (~1.5 MB cada una) para no pasar el límite de respuesta de Vercel (4.5 MB). */
export const POR_TANDA_EXCEL = 1000;

export interface ResumenOrdenes {
  ordenes: number;
  listaCent: number;
  descuentoCent: number;
  cobradoCent: number;
  voucherCent: number;
  porCobrarCent: number;
}

export interface RespuestaOrdenes {
  fecha: string;
  desde: string;
  hasta: string;
  /** Órdenes con los filtros de sucursal y forma de pago. */
  total: number;
  pagina: number;
  paginas: number;
  porPagina: number;
  resumen: ResumenOrdenes;
  /** Opciones de los filtros: lo que hay en el día y horario elegidos. */
  sucursales: { companyId: number; nombre: string }[];
  formas: string[];
  /** Cómo salió la lectura de la API por sucursal. */
  lectura: { sucursales: number; incompletas: string[]; conError: string[] };
  /**
   * Excel: id más alto del horario al leer la primera tanda. Las siguientes lo mandan (`hastaId`) para que una orden
   * nueva no recorra las tandas (duplicada en una, faltante en otra).
   */
  hastaId: number | null;
  /** La página pedida (50), o una tanda de 1,000 con `todo` (Excel). */
  ordenes: Orden[];
}

export function resumirOrdenes(os: Orden[]): ResumenOrdenes {
  const r: ResumenOrdenes = {
    ordenes: os.length,
    listaCent: 0,
    descuentoCent: 0,
    cobradoCent: 0,
    voucherCent: 0,
    porCobrarCent: 0,
  };
  for (const o of os) {
    r.listaCent += o.listaCent ?? 0;
    r.descuentoCent += o.descuentoCent ?? 0;
    r.cobradoCent += o.cobradoCent;
    r.voucherCent += o.voucherCent;
    r.porCobrarCent += o.porCobrarCent;
  }
  return r;
}

/** Filtra por sucursal y forma de pago y corta la página (o la tanda del Excel con `todo`). */
export function paginarOrdenes(
  todas: Orden[],
  f: {
    sucursal: number | null;
    forma: string | null;
    pagina: number;
    todo: boolean;
    hastaId?: number | null;
  },
): Pick<
  RespuestaOrdenes,
  'total' | 'pagina' | 'paginas' | 'porPagina' | 'resumen' | 'sucursales' | 'formas' | 'hastaId' | 'ordenes'
> {
  const sucursales = [
    ...new Map(todas.map((o) => [o.companyId, { companyId: o.companyId, nombre: o.sucursal }])).values(),
  ].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  const formas = [...new Set(todas.map((o) => o.formaPago))].sort();
  const filtradas = todas.filter(
    (o) =>
      (f.sucursal === null || o.companyId === f.sucursal) &&
      (f.forma === null || o.formaPago === f.forma) &&
      (f.hastaId === null || f.hastaId === undefined || o.id <= f.hastaId),
  );
  const porPagina = f.todo ? POR_TANDA_EXCEL : POR_PAGINA_ORDENES;
  const paginas = Math.max(1, Math.ceil(filtradas.length / porPagina));
  const pagina = Math.min(f.pagina, paginas);
  return {
    total: filtradas.length,
    pagina,
    paginas,
    porPagina,
    resumen: resumirOrdenes(filtradas),
    sucursales,
    formas,
    hastaId: filtradas.reduce<number | null>((m, o) => (m === null || o.id > m ? o.id : m), null),
    ordenes: filtradas.slice((pagina - 1) * porPagina, pagina * porPagina),
  };
}
