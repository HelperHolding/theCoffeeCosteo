/**
 * Hojas del Excel de «Órdenes» del Tablero de México. Mismo formato que la hoja «Pedidos» de una
 * sucursal (un renglón por orden y otro por cada producto y personalización), con las columnas del Excel «Orders
 * Analysis» de Finanzas y lo que la API no manda marcado como tal.
 */
import { etiquetaOrigen } from '@/lib/sucursales/metricas';
import type { Orden } from '@/lib/sucursales/ordenes';
import { pesos, type Filtro, type Hoja } from '@/lib/reportes/excel';

const NO_VIENE = 'No viene en la API del POS';

export function hojasOrdenes(ordenes: Orden[]): Hoja[] {
  const porSucursal = new Map<string, Orden[]>();
  for (const o of ordenes) porSucursal.set(o.sucursal, [...(porSucursal.get(o.sucursal) ?? []), o]);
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
    {
      nombre: 'Órdenes',
      filas: ordenes.map((o) => ({
        Sucursal: o.sucursal,
        Ciudad: o.ciudad,
        'Company ID': o.companyId,
        'Store ID': o.storeId,
        Orden: o.id,
        Fecha: o.fecha,
        Hora: o.hora,
        Origen: etiquetaOrigen[o.origen],
        'Forma de pago': o.formaPago,
        Pago: o.pago,
        'Método (API)': o.metodo,
        'Tipo de pago (API)': o.tipoPago,
        'Total de lista (MXN)': pesos(o.listaCent),
        'Descuento (MXN)': pesos(o.descuentoCent),
        'Cobrado (MXN)': pesos(o.cobradoCent),
        'Voucher o saldo de la app (MXN)': pesos(o.voucherCent),
        'Por cobrar (MXN)': pesos(o.porCobrarCent),
        'Ingreso sin IVA (MXN)': pesos(o.ingresoCent),
        'IVA (MXN)': pesos(o.ivaCent),
        'Transferencia (%)': o.transferenciaPct,
        'Descuento del pedido en la API (MXN)': pesos(o.descuentoApiCent),
        'Precio de lista':
          o.fuenteLista === 'lista'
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
        'Consumo (comer aquí / para llevar)': NO_VIENE,
        'Propina (MXN)': NO_VIENE,
        'Nombre del voucher': NO_VIENE,
      })),
    },
    {
      nombre: 'Órdenes: productos',
      filas: ordenes.flatMap((o) =>
        o.lineas.map((l) => ({
          Sucursal: o.sucursal,
          Orden: o.id,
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
          Ciudad: os[0].ciudad,
          Órdenes: os.length,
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

export const filtrosOrdenes = (fecha: string, desde: string, hasta: string, total: number): Filtro[] => [
  ['Día', fecha],
  ['Horario', `${desde} a ${hasta} (hora del POS de cada sucursal)`],
  ['Sucursales', 'Todas (las del Tablero de México)'],
  ['Órdenes', String(total)],
];

/** Columna, de dónde sale, y su equivalente en el Excel «Orders Analysis». */
export const FUENTES: [string, string, string][] = [
  [
    'Sucursal / Ciudad / Company ID',
    'Configuración de sucursales del portal (companyId de la API)',
    'Store Name',
  ],
  ['Store ID', 'lookerStoreId', 'Store ID'],
  ['Orden', 'id', 'Order ID'],
  [
    'Fecha / Hora',
    'createdAt: hora del POS de la tienda, como el Excel de Finanzas (Pedidos de cada sucursal la ajusta a su zona y puede diferir)',
    'Date',
  ],
  [
    'Origen',
    'fromSmartphone y paymentMethod = RAPPI. Incluye lo que el POS cobra como Rappi; Ventas lo deja fuera en las sucursales con portal de Rappi',
    '—',
  ],
  ['Forma de pago', 'paymentMethod + paymentType con la etiqueta del POS', 'Payment Method'],
  ['Pago', 'paymentMethod con la etiqueta del portal', '—'],
  ['Método (API) / Tipo de pago (API)', 'paymentMethod / paymentType', '—'],
  [
    'Total de lista',
    'Σ amount / (1 − discount %) de productos y personalizaciones; líneas al 100 %: cobrado + discount del pedido, o precio del mismo producto ese día',
    'Total Sales (Local)',
  ],
  ['Descuento', 'Total de lista − cobrado', 'Discounts'],
  ['Cobrado', 'grossAmount (= Σ amount de las líneas)', '—'],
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
  ['Orden Rappi', 'refundId de 10 dígitos en pagos RAPPI', '—'],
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
