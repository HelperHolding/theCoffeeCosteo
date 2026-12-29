// KPI de entregas a tiempo de Tres Guerras (HD-4) en pantalla, HTML/PDF y Excel.
import { render, screen } from '@testing-library/react';
import * as XLSX from 'xlsx';
import { describe, expect, it } from 'vitest';
import { EntregasVista } from '@/components/comercializadora/reporte-semanal/entregas';
import { htmlReporteVentas } from '@/lib/comercializadora/exportar/reporteVentas';
import { hojasReporteVentas } from '@/lib/comercializadora/exportar/excelVentas';
import { libroXlsx } from '@/lib/comercializadora/exportar/excel';
import type { Reporte } from '../../supabase/functions/_shared/reporte/reporte.ts';
import { base } from './reporte-fixture';

const opc = { excluidasSucursales: [], aviso: null };
const con = (entregas: Reporte['entregas']): Reporte => ({ ...base(), entregas });
const ok = { ok: true as const, datos: { valor: 0.875, aTiempo: 35, universo: 40 } };
const falla = { ok: false as const, error: 'Zoho no respondió: 500' };
const surtidoXlsx = (r: Reporte) =>
  XLSX.utils.sheet_to_json<unknown[]>(XLSX.read(libroXlsx(hojasReporteVentas(r, opc)), { type: 'array' }).Sheets.Surtido, { header: 1 });

describe('Entregas a tiempo en pantalla', () => {
  it('muestra el porcentaje y las guías que lo forman', () => {
    render(<EntregasVista e={ok} />);
    expect(screen.getByText('Entregas a tiempo · Tres Guerras')).toBeTruthy();
    expect(screen.getByText('87.5%')).toBeTruthy();
    expect(screen.getByText(/^35 de 40 guías/)).toBeTruthy();
  });
  it('sin guías vencidas no inventa un porcentaje', () => {
    render(<EntregasVista e={{ ok: true, datos: { valor: null, aTiempo: 0, universo: 0 } }} />);
    expect(screen.getByText('—')).toBeTruthy();
    expect(screen.getByText('Sin guías con entrega estimada ya vencida en la semana.')).toBeTruthy();
  });
  it('muestra el error de lectura; un reporte en caché sin el dato no pinta nada', () => {
    const { container, rerender } = render(<EntregasVista e={falla} />);
    expect(screen.getByRole('alert').textContent).toContain('Zoho no respondió: 500');
    rerender(<EntregasVista e={undefined} />);
    expect(container.innerHTML).toBe('');
  });
});

describe('Entregas a tiempo en las descargas', () => {
  it('HTML/PDF: tarjeta, error y reporte viejo', () => {
    const h = htmlReporteVentas(con(ok), opc);
    expect(h).toContain('Entregas a tiempo · Tres Guerras');
    expect(h).toContain('87.5%');
    expect(h).toContain('35 de 40 guías');
    expect(htmlReporteVentas(con(falla), opc)).toContain('Zoho no respondió: 500');
    expect(htmlReporteVentas(base(), opc)).not.toContain('Tres Guerras');
  });
  it('Excel: fila en Surtido con valor, entregas a tiempo y guías', () => {
    expect(surtidoXlsx(con(ok))[6]).toEqual(['Entregas a tiempo Tres Guerras (guías)', 0.875, undefined, undefined, 35, 40]);
    expect(surtidoXlsx(con(falla))[6]).toEqual(['Entregas a tiempo Tres Guerras (guías)', 'No se pudo leer: Zoho no respondió: 500']);
    expect(surtidoXlsx(base()).flat()).not.toContain('Entregas a tiempo Tres Guerras (guías)');
  });
});
