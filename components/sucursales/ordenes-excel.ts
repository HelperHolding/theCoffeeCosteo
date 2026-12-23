/**
 * Hojas del Excel de «Órdenes» del Tablero de México. Mismo formato que la hoja «Pedidos» de una
 * sucursal (un renglón por orden y otro por cada producto y personalización), con las columnas del Excel «Orders
 * Analysis» de Finanzas y lo que la API no manda marcado como tal.
 */
import { etiquetaOrigen } from '@/lib/sucursales/metricas';
import type { Orden, RespuestaOrdenes } from '@/lib/sucursales/ordenes';
import { pesos, type Filtro, type Hoja } from '@/lib/reportes/excel';

const NO_VIENE = 'No viene en la API del POS';
const PORTAL = 'Pedido del portal de Rappi';
const NO_VIENE_PORTAL = 'No viene en el portal de Rappi';

const SIN_LEER = 'No se pudo leer';
/** Vacío = la sucursal no tiene tienda en Rappi. */
const idRappi = (o: Orden) => o.idRappi ?? (o.tiendasRappi === null ? SIN_LEER : null);
const tiendaDe = (tiendas: Orden['tiendasRappi'], canal: 'normal' | 'turbo') =>
  tiendas === null ? SIN_LEER : (tiendas.find((t) => t.canal === canal)?.id ?? null);

/** `lecturas`: de ellas salen los avisos (qué sucursal y día no se leyó completo al descargar). */
export function hojasOrdenes(
  ordenes: Orden[],
  lecturas: Pick<RespuestaOrdenes, 'fecha' | 'lectura'>[] = [],
): Hoja[] {
  const avisos = new Map<string, Hoja['filas'][number]>();
  for (const { fecha, lectura } of lecturas) {
    for (const s of lectura.conError)
      avisos.set(`${fecha}${s}`, { Día: fecha, Sucursal: s, Aviso: 'Sin datos de la API' });
    for (const s of lectura.incompletas)
      avisos.set(`${fecha}${s}`, { Día: fecha, Sucursal: s, Aviso: 'Lectura incompleta' });
  }
  const porSucursal = new Map<string, Orden[]>();
  for (const o of ordenes) {
    const suyas = porSucursal.get(o.sucursal);
    if (suyas) suyas.push(o);
    else porSucursal.set(o.sucursal, [o]);
  }
  const suma = (
    os: Orden[],
    k:
      | 'listaCent'
      | 'descuentoCent'
      | 'cobradoCent'
      | 'voucherCent'
      | 'porCobrarCent'
      | 'ingresoCent'
      | 'ivaCent',
  ) => os.reduce((s, o) => s + (o[k] ?? 0), 0);
  return [
    ...(avisos.size ? [{ nombre: 'Avisos de lectura', filas: [...avisos.values()] }] : []),
    {
      nombre: 'Órdenes',
      filas: ordenes.map((o) => {
        const portal = o.fuente === 'Portal de Rappi';
        const falta = portal ? NO_VIENE_PORTAL : NO_VIENE;
        return {
          Sucursal: o.sucursal,
          Ciudad: o.ciudad,
          'Company ID': o.companyId,
          'Store ID': o.storeId,
          'ID de Rappi': idRappi(o),
          Orden: o.id,
          Fuente: o.fuente,
          'Canal Rappi': o.canal,
          Fecha: o.fecha,
          Hora: o.hora,
          Origen: etiquetaOrigen[o.origen],
          'Forma de pago': o.formaPago,
          Pago: o.pago,
          'Método (API)': portal ? PORTAL : o.metodo,
          'Tipo de pago (API)': portal ? PORTAL : o.tipoPago,
          'Total de lista (MXN)': pesos(o.listaCent),
          'Descuento (MXN)': pesos(o.descuentoCent),
          'Cobrado (MXN)': pesos(o.cobradoCent),
          'Voucher o saldo de la app (MXN)': pesos(o.voucherCent),
          'Por cobrar (MXN)': pesos(o.porCobrarCent),
          'Ingreso sin IVA (MXN)': pesos(o.ingresoCent),
          'IVA (MXN)': pesos(o.ivaCent),
          'Descuento que paga Rappi (MXN)': portal ? pesos(o.descuentoRappiCent) : null,
          'Transferencia (%)': portal ? PORTAL : o.transferenciaPct,
          'Descuento del pedido en la API (MXN)': portal ? PORTAL : pesos(o.descuentoApiCent),
          'Precio de lista':
            o.fuenteLista === 'portal de Rappi'
              ? 'Suma de productos del portal (bruto)'
              : o.fuenteLista === 'lista'
                ? 'De cada línea'
                : o.fuenteLista === 'descuento del pedido'
                  ? 'Cobrado + descuento del pedido (líneas al 100 %)'
                  : o.fuenteLista === 'precio del día'
                    ? 'Precio del mismo producto ese día (línea al 100 %)'
                    : 'Sin precio',
          'Orden Rappi': o.numeroPedidoRappi,
          Productos: o.productos,
          Personalizaciones: o.personalizaciones,
          Detalle: o.lineas
            .filter((l) => l.tipo === 'producto')
            .map((l) => l.nombre)
            .join(', '),
          'Consumo (comer aquí / para llevar)': falta,
          'Propina (MXN)': falta,
          'Nombre del voucher': falta,
        };
      }),
    },
    {
      nombre: 'Órdenes: productos',
      filas: ordenes.flatMap((o) =>
        o.lineas.map((l) => ({
          Sucursal: o.sucursal,
          'Store ID': o.storeId,
          'ID de Rappi': idRappi(o),
          Orden: o.id,
          Fuente: o.fuente,
          Fecha: o.fecha,
          Hora: o.hora,
          'Forma de pago': o.formaPago,
          Tipo: l.tipo === 'producto' ? 'Producto' : `Personalización de ${l.de}`,
          Código: l.codigo,
          Nombre: l.nombre,
          'Precio de lista (MXN)': pesos(l.listaCent),
          'Descuento (%)': l.descuentoPct || null,
          'Importe (MXN)': pesos(l.importeCent),
        })),
      ),
    },
    {
      nombre: 'Por sucursal',
      filas: [...porSucursal.entries()]
        .map(([sucursal, os]) => ({
          Sucursal: sucursal,
          'Store ID': os[0].storeId,
          'ID de Rappi': tiendaDe(os[0].tiendasRappi, 'normal'),
          'ID de Rappi Turbo': tiendaDe(os[0].tiendasRappi, 'turbo'),
          Ciudad: os[0].ciudad,
          Órdenes: os.length,
          'De ellas, Rappi del portal': os.filter((o) => o.fuente === 'Portal de Rappi').length,
          'Total de lista (MXN)': pesos(suma(os, 'listaCent')),
          'Descuento (MXN)': pesos(suma(os, 'descuentoCent')),
          'Cobrado (MXN)': pesos(suma(os, 'cobradoCent')),
          'Voucher o saldo de la app (MXN)': pesos(suma(os, 'voucherCent')),
          'Por cobrar (MXN)': pesos(suma(os, 'porCobrarCent')),
          'Ingreso sin IVA (MXN)': pesos(suma(os, 'ingresoCent')),
          'IVA (MXN)': pesos(suma(os, 'ivaCent')),
          'Ticket promedio (MXN)': pesos(Math.round(suma(os, 'cobradoCent') / os.length)),
        }))
        .sort((a, b) => (b['Cobrado (MXN)'] ?? 0) - (a['Cobrado (MXN)'] ?? 0)),
    },
    {
      nombre: 'Columnas y fuente',
      filas: FUENTES.map(([Columna, Fuente, Finanzas]) => ({
        Columna,
        Fuente,
        'Columna en Finanzas': Finanzas,
      })),
    },
  ];
}

export const filtrosOrdenes = (inicio: string, fin: string, desde: string, hasta: string): Filtro[] => [
  inicio === fin ? ['Día', inicio] : ['Fechas', `${inicio} a ${fin}`],
  ['Horario', `${desde} a ${hasta}${inicio === fin ? '' : ' cada día'} (hora del POS de cada sucursal)`],
  ['Sucursales', 'Todas (las del Tablero de México)'],
];

/** Columna, de dónde sale, y su equivalente en el Excel «Orders Analysis». */
export const FUENTES: [string, string, string][] = [
  [
    'Sucursal / Ciudad / Company ID',
    'Configuración de sucursales del portal (companyId de la API)',
    'Store Name',
  ],
  [
    'Store ID',
    'Número de tienda: lookerStoreId; en Rappi, el de la sucursal en la configuración del portal',
    'Store ID',
  ],
  [
    'ID de Rappi',
    'Tienda en el portal de Rappi: en un pedido de Rappi o Rappi Turbo, la que lo tomó; en los demás, la tienda de Rappi de la sucursal. Vacío = sin tienda en Rappi',
    '—',
  ],
  ['Orden', 'id del POS; en Rappi, el número de pedido del portal', 'Order ID'],
  [
    'Fuente',
    'API del POS, o portal de Rappi (Rappi y Rappi Turbo, como en Ventas). Lo que el POS cobra como RAPPI no se cuenta, para no duplicarlo',
    '—',
  ],
  ['Canal Rappi', 'Canal de la tienda en el portal: Rappi o Rappi Turbo', '—'],
  [
    'Fecha / Hora',
    'POS: createdAt, hora del POS de la tienda, como el Excel de Finanzas (Pedidos de cada sucursal la ajusta a su zona y puede diferir). Rappi: hora del portal pasada a la zona de la sucursal',
    'Date',
  ],
  ['Origen', 'fromSmartphone; Rappi para los pedidos del portal', '—'],
  ['Forma de pago', 'paymentMethod + paymentType con la etiqueta del POS', 'Payment Method'],
  ['Pago', 'paymentMethod con la etiqueta del portal', '—'],
  ['Método (API) / Tipo de pago (API)', 'paymentMethod / paymentType', '—'],
  [
    'Total de lista',
    'Σ amount / (1 − discount %) de productos y personalizaciones; líneas al 100 %: cobrado + discount del pedido, o precio del mismo producto ese día (nunca menor que lo cobrado). Rappi: bruto del portal (suma de productos)',
    'Total Sales (Local)',
  ],
  ['Descuento', 'Total de lista − cobrado (Rappi: el descuento que paga la tienda)', 'Discounts'],
  [
    'Cobrado',
    'grossAmount (= Σ amount de las líneas). Rappi: venta neta = bruto − descuento que paga la tienda; los cancelados no entran',
    '—',
  ],
  [
    'Descuento que paga Rappi',
    'Rappi: promociones que paga Rappi (Pro Rewards); no se restan a la venta',
    '—',
  ],
  ['Voucher o saldo de la app', 'grossAmount − netAmout (0 en Rappi)', 'Vouchers'],
  ['Por cobrar', 'netAmout', 'Accounts Receivable (Local)'],
  ['Ingreso sin IVA', 'Cobrado / 1.16', 'Revenue (Local)'],
  ['IVA', 'Cobrado − ingreso sin IVA', 'Vat'],
  ['Transferencia (%)', 'percentageOfTransfer', '—'],
  [
    'Descuento del pedido en la API',
    'discount del pedido (referencia; no siempre coincide con Finanzas)',
    '—',
  ],
  ['Orden Rappi', 'Número de pedido del portal de Rappi', '—'],
  ['Productos / Personalizaciones', 'items / itemsCustom', 'Itens (= productos)'],
  [
    'Hoja «Órdenes: productos»',
    'items[] e itemsCustom[]: defaultCode, productName, amount, discount %',
    '— (Finanzas pidió el producto)',
  ],
  ['Consumo', 'No viene en la API del POS', 'Dining Option'],
  ['Propina', 'No viene en la API del POS', 'Tips'],
  ['Nombre del voucher', 'No viene en la API del POS', '— (Finanzas lo pidió)'],
];
