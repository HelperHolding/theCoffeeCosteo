// lib/comercializadora/exportar/excelAbasto.ts
// Abasto vs Venta en hojas (Excel y CSV): resumen, una fila por artículo y OV, y las OVs sin detalle.
import type { DatosAbasto } from '@/lib/comercializadora/abasto/armar';
import { ETIQUETA_CAUSA } from '../../../supabase/functions/_shared/abasto/choque.ts';
import { finSemana } from '../../../supabase/functions/_shared/reporte/fechas.ts';
import { hojaError, type FormatoColumna, type HojaExcel } from './excel';

export function hojasAbasto(a: DatosAbasto): HojaExcel[] {
  const { venta, surtido: s, k } = a;
  const filasResumen: [string, string | number | null, FormatoColumna | null][] = [
    ['Semana', `${a.semana} a ${finSemana(a.semana)}`, null],
    ['Venta (con IVA)', venta, 'pesos'],
    ['Compras recibidas (con IVA)', k?.compras ?? null, 'pesos'],
    ['Compras / venta', k?.ratio ?? null, 'porcentaje'],
    ['Fill rate', s?.fill.valor ?? null, 'porcentaje'],
    ['Faltante por stock', s?.stock.valor ?? null, 'porcentaje'],
    ['Pedidos con faltante por stock', s?.casos.stock ?? null, 'entero'],
    ['Entregas a tiempo', k?.entregas.pct ?? null, 'porcentaje'],
  ];
  const resumen: HojaExcel = {
    nombre: 'Resumen',
    filas: [['Concepto', 'Valor'], ...filasResumen.map(([c, v]) => [c, v])],
    formatosPorFila: [null, ...filasResumen.map(([, , f]) => f)],
  };
  if (!a.choque) return [resumen, { nombre: 'Faltantes', filas: [['Actualiza el reporte para ver el faltante por artículo']] }];
  if (!a.choque.ok) return [resumen, hojaError('Faltantes', a.choque.error)];
  const ch = a.choque.datos;
  const faltantes: HojaExcel = {
    nombre: 'Faltantes',
    filas: [
      ['SKU', 'Artículo', 'OV', 'Sucursal', 'Cliente', 'Fecha de surtido', 'Pedido', 'Enviado', 'Venta no surtida',
        'OC que lo cubría', 'Proveedor', 'Llegada', 'Días de atraso', 'Lead time (días)', 'Causa'],
      ...ch.filas.flatMap((f) => f.ovs.map((o) => [
        f.sku, f.nombre, o.ov, o.sucursal, o.cliente, o.fecha, o.pedido, o.enviado, o.monto,
        o.oc?.folio ?? '', o.oc?.proveedor ?? '', o.oc?.arribo ?? '', o.oc ? o.oc.atraso : null, f.leadTime?.dias ?? null, ETIQUETA_CAUSA[o.causa],
      ])),
    ],
    formatos: { 6: 'decimal', 7: 'decimal', 8: 'pesos', 12: 'entero', 13: 'entero' },
  };
  const sinDetalle: HojaExcel = {
    nombre: 'Sin detalle',
    filas: [['OV', 'Sucursal', 'Incidencia', 'Detalle en Zoho'], ...ch.sinDetalle.map((f) => [f.ov, f.sucursal, f.descripcion, f.leido ? 'Sin diferencia' : 'No se pudo leer'])],
  };
  return [resumen, faltantes, sinDetalle];
}
