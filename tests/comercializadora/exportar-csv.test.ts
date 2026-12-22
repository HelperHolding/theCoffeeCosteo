import { describe, expect, it, vi } from 'vitest';
vi.mock('server-only', () => ({}));
import { hojasACsv } from '@/lib/comercializadora/exportar/csv';
import { parametrosDescarga, respuestaArchivo } from '@/lib/comercializadora/exportar/descarga';

describe('CSV de los reportes', () => {
  it('una hoja: sus filas tal cual, con BOM, comillas escapadas y fin de línea CRLF', () => {
    const csv = hojasACsv([{ nombre: 'Faltantes', filas: [['SKU', 'Nombre', 'Monto'], ['INS-DES-026', 'Vaso "12 oz", manga', 2800.5], ['X', null, 0]] }]);
    expect(csv).toBe('\uFEFFSKU,Nombre,Monto\r\nINS-DES-026,"Vaso ""12 oz"", manga",2800.5\r\nX,,0\r\n');
  });
  it('varias hojas: cada una con su título y una línea en blanco entre ellas', () => {
    const csv = hojasACsv([{ nombre: 'Resumen', filas: [['Concepto', 'Valor'], ['Venta', 10]] }, { nombre: 'Detalle', filas: [['A'], [1]] }]);
    expect(csv).toBe('\uFEFF# Resumen\r\nConcepto,Valor\r\nVenta,10\r\n\r\n# Detalle\r\nA\r\n1\r\n');
  });
  it('formato csv en la URL y su tipo de archivo', () => {
    expect(parametrosDescarga('http://x/d?semana=2026-11-16&formato=csv', '2026-11-25').formato).toBe('csv');
    expect(respuestaArchivo('a', 'r.csv', 'csv').headers.get('content-type')).toBe('text/csv; charset=utf-8');
  });
});
