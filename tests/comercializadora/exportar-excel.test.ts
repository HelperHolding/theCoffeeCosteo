// tests/comercializadora/exportar-excel.test.ts
import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import { libroXlsx, nombreHoja, type HojaExcel } from '@/lib/comercializadora/exportar/excel';
import { hojasReporteVentas } from '@/lib/comercializadora/exportar/excelVentas';
import { hojasTableroCompras } from '@/lib/comercializadora/exportar/excelCompras';
import { archivoVentas } from '@/lib/comercializadora/exportar/reporteVentas';
import { archivoCompras } from '@/lib/comercializadora/exportar/reporteCompras';
import type { PlanCompra } from '@/lib/comercializadora/compras/plan';
import { armarTablero } from '../../supabase/functions/_shared/compras/tablero.ts';
import { base } from './reporte-fixture';

const leer = (hojas: HojaExcel[]) => XLSX.read(libroXlsx(hojas), { type: 'array', cellNF: true });
const celda = (wb: XLSX.WorkBook, hoja: string, ref: string) => wb.Sheets[hoja][ref];
const filas = (wb: XLSX.WorkBook, hoja: string) => XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[hoja], { header: 1 });

describe('armador de libros de Excel', () => {
  it('números con formato (no texto), nombres de hoja válidos y sin repetir', () => {
    const wb = leer([
      { nombre: 'Montos: [enero]/febrero y un nombre demasiado largo', filas: [['Concepto', 'Monto', '%'], ['A', 1234.5, 0.25]], formatos: { 1: 'pesos', 2: 'porcentaje' } },
      { nombre: 'Dato', filas: [['Dato', 'Valor'], ['Pedidos', 83], ['Venta', 1000]], formatosPorFila: [null, 'entero', 'pesos'] },
      { nombre: 'Dato', filas: [['x']] },
    ]);
    expect(wb.SheetNames).toEqual(['Montos enero febrero y un nombr', 'Dato', 'Dato 2']);
    const n = wb.SheetNames[0];
    expect(celda(wb, n, 'B2')).toMatchObject({ t: 'n', v: 1234.5, z: '"$"#,##0.00' });
    expect(celda(wb, n, 'C2')).toMatchObject({ t: 'n', v: 0.25, z: '0.0%' });
    expect(celda(wb, 'Dato', 'B2')).toMatchObject({ t: 'n', v: 83, z: '#,##0' });
    expect(celda(wb, 'Dato', 'B3').z).toBe('"$"#,##0.00');
    expect(nombreHoja('')).toBe('Hoja');
  });
});

describe('Excel del Reporte semanal', () => {
  const wb = leer(hojasReporteVentas(base(), { excluidasSucursales: ['Polanco'], aviso: null }));
  it('una hoja por sección, en orden', () => {
    expect(wb.SheetNames).toEqual([
      'Reporte', 'Ventas', 'Ventas por semana', 'Top clientes', 'Surtido', 'Incidencias', 'Envíos fuera de meta',
      'Atención', 'Notas de crédito', 'Saldos sucursales', 'Saldos externos', 'Aperturas',
    ]);
    expect(archivoVentas('2026-11-16', 'xlsx')).toBe('reporte-ventas-2026-11-16.xlsx');
  });
  it('montos y porcentajes como números con formato', () => {
    expect(filas(wb, 'Ventas')[1]).toEqual(['Ventas con IVA', 1193333.39]);
    expect(celda(wb, 'Ventas', 'B2').z).toBe('"$"#,##0.00');
    expect(celda(wb, 'Ventas', 'B4')).toMatchObject({ v: 97, z: '#,##0' });
    expect(celda(wb, 'Ventas', 'B6')).toMatchObject({ v: -0.058, z: '0.0%' });
    expect(filas(wb, 'Top clientes')).toHaveLength(10);
    expect(filas(wb, 'Ventas por semana')[0]).toEqual(['Semana (lunes)', 'Ordinario', 'Llenado de canal', 'Apertura', 'Sin clasificar', 'Total']);
  });
  it('surtido: valor y meta en porcentaje sobre los pedidos facturados; casos como enteros', () => {
    expect(filas(wb, 'Surtido')[1]).toEqual(['Fill rate', 0.507, 0.98, 'No', 35, 97]);
    expect(celda(wb, 'Surtido', 'B2').z).toBe('0.0%');
    expect(celda(wb, 'Surtido', 'C2').z).toBe('0.0%');
    expect(celda(wb, 'Surtido', 'E2').z).not.toBe('0.0%');
    expect(filas(wb, 'Incidencias')[1]).toEqual(['COM-OV-04809', 'Marina Vallarta', 'MOP', 'Paquetería', 'Derrame', 'Resuelto']);
  });
  it('atención, saldos y aperturas con sus filas', () => {
    expect(filas(wb, 'Atención')[1]).toEqual(['Clientes externos', '2026-11-16', 'COM-OV-04883', '2026-11-17', 'Ávila Camacho', 'Virtuo <MKT>', 'Pedido Incompleto', 'En Proceso', 'Falta vaso\n12 oz']);
    expect(filas(wb, 'Saldos sucursales').at(-1)).toEqual(['Excluye', 'Polanco']);
    expect(filas(wb, 'Saldos externos')).toContainEqual(['Total la semana pasada', undefined, undefined, undefined, undefined, undefined, 266433.05]);
    expect(filas(wb, 'Aperturas')[1]).toEqual(['Plaza Sania', 'Jorge Montelongo', 'COM-OV-05069', '2026-11-24', undefined, 'Por enviar']);
  });
  it('una sección que falló sale como hoja con el error', () => {
    expect(filas(wb, 'Notas de crédito')).toEqual([['No se pudo leer esta sección'], ['Zoho no respondió: 429']]);
  });
});

describe('Excel del tablero de compras', () => {
  const datos = {
    ocs: [
      { zoho_po_id: 'P1', folio: 'COM-OC-1', proveedor: 'Prov A', comprador: 'CC', emision: '2026-11-17', arribo: '2026-11-30', estado: 'open', received_status: '', monto_ins: 1000, por_categoria: { CAF: 1000 }, es_registro: false },
    ],
    recepciones: [],
    ventas: [{ semana: '2026-11-16', venta_total_ci: 4000, por_categoria_ci: { CAF: 4000 } }],
    lineas: [
      { zoho_po_id: 'P1', sku: 'INS-CAF-001', nombre: 'Café grano', pendiente: 5 },
      { zoho_po_id: 'P1', sku: 'INS-CAF-002', nombre: 'Café molido', pendiente: 2 },
    ],
    leadTimes: { 'INS-CAF-001': { dias: 12, omision: false }, 'INS-CAF-002': { dias: 7, omision: true } },
  };
  const t = armarTablero(datos, { periodo: '2026-11-16', categoria: 'CAF', proveedor: null, comprador: null }, '2026-11-26');
  const plan: PlanCompra = {
    filas: [{ urgencia: 'Urgente', sku: 'INS-CAF-001', nombre: 'Café grano', proveedor: 'Prov A', categoria: 'CAF', decision: 'PEDIR', inventario: 3, faltaSurtir: 0, dias: 2.345, pedir: [10, 0], costo: [1500, 0], llega: null, llegaVencida: false, leadTime: { dias: 12, omision: false } }],
    urgentes: { n: 1, monto: 1500 }, pronto: { n: 0, monto: 0 }, faltan: 1500,
  };
  const opc = { plan, errorPlan: null, leidoEn: '2026-11-26T18:00:00Z', ultimaSync: '2026-11-26T17:52:00Z' };
  const wb = leer(hojasTableroCompras(t, opc));
  it('una hoja por sección y el mismo nombre que el PDF', () => {
    expect(wb.SheetNames).toEqual(['Reporte', 'Indicadores', 'Evolución', 'Plan de compra', 'OCs por proveedor', 'OCs por llegar']);
    expect(archivoCompras(t, 'xlsx')).toBe('compras-2026-11-16-caf.xlsx');
    expect(filas(wb, 'Reporte')[2]).toEqual(['Filtros', '16 nov – 22 nov 2026 · Café']);
  });
  it('indicadores del periodo y del anterior, con formato por fila', () => {
    const f = filas(wb, 'Indicadores');
    expect(f[1]).toEqual(['Venta con IVA', 4000, 0]);
    expect(celda(wb, 'Indicadores', 'B2').z).toBe('"$"#,##0.00');
    expect(celda(wb, 'Indicadores', 'C2').z).toBe('"$"#,##0.00');
    expect(f.at(-1)).toEqual(['Faltan por comprar (plan de compra, esta semana)', 1500]);
  });
  it('plan de compra con números; OCs por llegar con una fila por artículo', () => {
    expect(filas(wb, 'Plan de compra')[1]).toEqual(['Urgente', 'Café grano', 'INS-CAF-001', 'Prov A', 'CAF', 'PEDIR', 3, 0, 2.3, 12, '', 10, 1500, 0, 0, undefined, '']);
    expect(filas(wb, 'OCs por llegar').slice(1)).toEqual([
      ['COM-OC-1', 'Prov A', '2026-11-30', 'En plazo', 1000, 'INS-CAF-001', 'Café grano', 5, 12, ''],
      ['COM-OC-1', 'Prov A', '2026-11-30', 'En plazo', 1000, 'INS-CAF-002', 'Café molido', 2, 7, 'Sí'],
    ]);
  });
  it('sin plan: la hoja dice por qué', () => {
    const w = leer(hojasTableroCompras(t, { ...opc, plan: null, errorPlan: 'Motor sin datos' }));
    expect(filas(w, 'Plan de compra')).toEqual([['No se pudo leer esta sección'], ['No se pudo calcular el plan de compra: Motor sin datos']]);
  });
});
