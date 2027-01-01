// lib/comercializadora/exportar/excelCompras.ts
// El tablero de compras con los filtros elegidos como libro de Excel: una hoja por sección, como el HTML y el PDF.
import { textoFiltros } from '@/lib/comercializadora/compras/filtros';
import type { PlanCompra } from '@/lib/comercializadora/compras/plan';
import type { Indicadores, TableroCompras } from '../../../supabase/functions/_shared/compras/tablero.ts';
import { hojaError, type Celda, type FormatoColumna, type HojaExcel } from './excel';

const IND: [string, (k: Indicadores) => number | null, FormatoColumna][] = [
  ['Venta con IVA', (k) => k.venta, 'pesos'],
  ['Compras recibidas con IVA', (k) => k.compras, 'pesos'],
  ['Compras / venta', (k) => k.ratio, 'porcentaje'],
  ['OCs que llegaron', (k) => k.llegaron.n, 'entero'],
  ['… con su primera entrega', (k) => k.llegaron.primeras, 'entero'],
  ['… con entrega posterior', (k) => k.llegaron.n - k.llegaron.primeras, 'entero'],
  ['… emitidas en el mismo periodo', (k) => k.llegaron.mismas, 'entero'],
  ['… emitidas antes', (k) => k.llegaron.antes, 'entero'],
  ['Entregas a tiempo', (k) => k.entregas.aTiempo, 'entero'],
  ['Entregas tarde', (k) => k.entregas.tarde, 'entero'],
  ['Entregas sin fecha de arribo', (k) => k.entregas.sinFecha, 'entero'],
  ['% entregas a tiempo', (k) => k.entregas.pct, 'porcentaje'],
  ['Lead time promedio (días)', (k) => k.lead, 'decimal'],
  ['Mayor proveedor: monto', (k) => k.mayor?.monto ?? null, 'pesos'],
];

export function hojasTableroCompras(
  t: TableroCompras,
  o: { plan: PlanCompra | null; errorPlan: string | null; leidoEn: string; ultimaSync: string | null; syncVieja?: boolean },
): HojaExcel[] {
  const general: HojaExcel = {
    nombre: 'Reporte',
    filas: [
      ['Dato', 'Valor'],
      ['Reporte', 'Compras · Comercializadora'],
      ['Filtros', textoFiltros(t.filtros, t.periodo.etiqueta)],
      ['Periodo', `${t.periodo.ini} a ${t.periodo.fin}`],
      ['Periodo anterior', `${t.anterior.ini} a ${t.anterior.fin}`],
      ['Leído de Supabase', o.leidoEn],
      ['Sincronizado con Zoho', o.ultimaSync],
      ...(o.syncVieja ? [['Aviso', 'La última sincronización buena tiene más de 36 horas: las cifras pueden estar atrasadas.']] : []),
      ...(t.sinDetalle.length ? [['Compras recibidas aproximadas', `Zoho no dio el detalle de cada recepción de ${t.sinDetalle.join(', ')}.`]] : []),
      ['Fuente', 'Zoho Books (OCs, recepciones y facturas) sincronizado en Supabase; plan de compra del Plan de abastos. Compras = mercancía de órdenes de compra recibida, no pagos. Montos con IVA.'],
    ],
  };

  const indicadores: HojaExcel = {
    nombre: 'Indicadores',
    filas: [
      ['Indicador', t.periodo.etiqueta, t.anterior.etiqueta],
      ...IND.map(([nombre, f]) => [nombre, f(t.k), f(t.kAnt)] as Celda[]),
      ['Mayor proveedor', t.k.mayor?.proveedor ?? null, t.kAnt.mayor?.proveedor ?? null],
      ['OCs vencidas sin recibir', t.vencidas.n, null],
      ['Monto de OCs vencidas', t.vencidas.monto, null],
      ...(o.plan ? [['Faltan por comprar (plan de compra, esta semana)', o.plan.faltan, null] as Celda[]] : []),
    ],
  };
  // Cada fila es un indicador distinto: su formato aplica a las dos columnas de valores.
  indicadores.formatosPorFila = [null, ...IND.map(([, , f]) => f), null, 'entero', 'pesos', 'pesos'];

  const evolucion: HojaExcel = {
    nombre: 'Evolución',
    filas: [['Semana (lunes)', 'Venta', 'Compras recibidas', 'Presupuesto (50%)'], ...t.serie.map((p) => [p.semana, p.venta, p.compras, p.presupuesto])],
    formatos: { 1: 'pesos', 2: 'pesos', 3: 'pesos' },
  };

  const plan: HojaExcel = o.plan
    ? {
        nombre: 'Plan de compra',
        filas: [
          ['Urgencia', 'Artículo', 'SKU', 'Proveedor', 'Categoría', 'Decisión', 'Inventario', 'Falta surtir', 'Días que alcanza', 'Lead time (días)', 'Lead time por omisión', 'Pedir esta semana', 'Costo esta semana', 'Pedir próxima', 'Costo próxima', 'Llega', 'Llegada vencida'],
          ...o.plan.filas.map((f) => [
            f.urgencia, f.nombre, f.sku, f.proveedor, f.categoria, f.decision, f.inventario, f.faltaSurtir,
            f.dias == null ? null : Math.round(f.dias * 10) / 10, f.leadTime?.dias ?? null, f.leadTime?.omision ? 'Sí' : '', f.pedir[0], f.costo[0], f.pedir[1], f.costo[1], f.llega, f.llegaVencida ? 'Sí' : '',
          ]),
        ],
        formatos: { 6: 'decimal', 7: 'decimal', 8: 'decimal', 9: 'entero', 11: 'decimal', 12: 'pesos', 13: 'decimal', 14: 'pesos' },
      }
    : hojaError('Plan de compra', `No se pudo calcular el plan de compra: ${o.errorPlan ?? ''}`);

  const proveedores: HojaExcel = {
    nombre: 'OCs por proveedor',
    filas: [
      ['Proveedor', 'OCs', 'Monto', 'Registro', 'Recibidas', 'A tiempo', 'Atrasadas', 'Pendientes vencidas', 'Pendientes en plazo', 'Lead time (días)'],
      ...t.proveedores.map((p) => [p.proveedor, p.ocs, p.monto, p.registro, p.recibidas, p.aTiempo, p.atrasadas, p.pendVencidas, p.pendEnPlazo, p.lead]),
    ],
    formatos: { 2: 'pesos', 9: 'decimal' },
  };

  // Una fila por artículo pendiente, para poder filtrar por SKU; los datos de la OC se repiten en cada una.
  const porLlegar: HojaExcel = {
    nombre: 'OCs por llegar',
    filas: [
      ['Folio', 'Proveedor', 'Arribo', 'Estado', 'Monto OC', 'SKU', 'Artículo', 'Pendiente', 'Lead time (días)', 'Lead time por omisión'],
      ...t.porLlegar.flatMap((x) =>
        x.articulos.length
          ? x.articulos.map((a) => [x.folio, x.proveedor, x.arribo, x.estado, x.monto, a.sku, a.nombre, a.pendiente, a.leadTime?.dias ?? null, a.leadTime?.omision ? 'Sí' : ''])
          : [[x.folio, x.proveedor, x.arribo, x.estado, x.monto, null, null, null, null, null]],
      ),
    ],
    formatos: { 4: 'pesos', 7: 'decimal', 8: 'entero' },
  };

  return [general, indicadores, evolucion, plan, proveedores, porLlegar];
}
