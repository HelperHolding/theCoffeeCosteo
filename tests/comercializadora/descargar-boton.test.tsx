// tests/comercializadora/descargar-boton.test.tsx
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { DescargarReporte } from '@/components/comercializadora/reporte-semanal/descargar';
import { Descargar } from '@/components/comercializadora/descargar';

const HTML = '/thecoffee/comercializadora/reporte-semanal/descargar?semana=2026-11-16&formato=html';
// Los formatos viven en el menú «Descargar» (Radix abre con teclado en jsdom).
const abrir = () => { if (!screen.queryByRole('menu')) fireEvent.keyDown(screen.getByRole('button', { name: /Descargar/ }), { key: 'Enter' }); };
const opcion = (n: string) => { abrir(); return screen.getByRole('menuitem', { name: new RegExp(`^${n}`) }); };
const elegir = (n: string) => fireEvent.click(opcion(n));

describe('botón Descargar', () => {
  it('HTML es un enlace directo a la ruta con la semana', () => {
    render(<DescargarReporte semana="2026-11-16" />);
    expect(opcion('HTML').getAttribute('href')).toBe(HTML);
  });
  it('si el PDF falla, muestra el error y ofrece el HTML', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('No se pudo generar el PDF: crash', { status: 502 })));
    render(<DescargarReporte semana="2026-11-16" />);
    elegir('PDF');
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('No se pudo generar el PDF: crash'));
    expect(screen.getByRole('alert').querySelector('a')?.getAttribute('href')).toBe(HTML);
    vi.unstubAllGlobals();
  });
  it('el enlace temporal del PDF se revoca después del clic, no en el mismo instante', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const revocar = vi.fn();
    vi.stubGlobal('fetch', vi.fn(async () => new Response(new Blob(['%PDF']), { status: 200 })));
    vi.stubGlobal('URL', Object.assign(Object.create(URL), { createObjectURL: () => 'blob:x', revokeObjectURL: revocar }));
    const clic = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    render(<DescargarReporte semana="2026-11-16" />);
    elegir('PDF');
    await waitFor(() => expect(clic).toHaveBeenCalled());
    expect(revocar).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1500);
    expect(revocar).toHaveBeenCalledWith('blob:x');
    clic.mockRestore();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });
});

describe('botón Descargar genérico', () => {
  it('agrega formato con & si la base ya trae filtros, o con ? si no', () => {
    const { unmount } = render(<Descargar base="/comercializadora/compras/descargar?periodo=2026-11-16" archivoPdf="compras-2026-11-16-todas.pdf" />);
    expect(opcion('HTML').getAttribute('href')).toBe('/thecoffee/comercializadora/compras/descargar?periodo=2026-11-16&formato=html');
    unmount();
    render(<Descargar base="/comercializadora/compras/descargar" archivoPdf="compras.pdf" />);
    expect(opcion('HTML').getAttribute('href')).toBe('/thecoffee/comercializadora/compras/descargar?formato=html');
  });
  it('el PDF se baja con el nombre que le pasan', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(new Blob(['%PDF']), { status: 200 })));
    vi.stubGlobal('URL', Object.assign(Object.create(URL), { createObjectURL: () => 'blob:x', revokeObjectURL: vi.fn() }));
    let nombre = '';
    const clic = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { nombre = this.download; });
    render(<Descargar base="/comercializadora/compras/descargar?periodo=2026-11-16" archivoPdf="compras-2026-11-16-todas.pdf" />);
    elegir('PDF');
    await waitFor(() => expect(clic).toHaveBeenCalled());
    expect(nombre).toBe('compras-2026-11-16-todas.pdf');
    clic.mockRestore();
    vi.unstubAllGlobals();
  });
  it('el Excel se pide con formato=xlsx y se baja con el nombre del PDF en .xlsx; si falla, muestra el error', async () => {
    const pedidos: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (u: string) => { pedidos.push(u); return new Response(new Blob(['PK']), { status: 200 }); }));
    vi.stubGlobal('URL', Object.assign(Object.create(URL), { createObjectURL: () => 'blob:x', revokeObjectURL: vi.fn() }));
    let nombre = '';
    const clic = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { nombre = this.download; });
    const { unmount } = render(<Descargar base="/comercializadora/compras/descargar?periodo=2026-11-16" archivoPdf="compras-2026-11-16-todas.pdf" />);
    elegir('Excel');
    await waitFor(() => expect(clic).toHaveBeenCalled());
    expect(pedidos).toEqual(['/thecoffee/comercializadora/compras/descargar?periodo=2026-11-16&formato=xlsx']);
    expect(nombre).toBe('compras-2026-11-16-todas.xlsx');
    clic.mockRestore();
    unmount();
    vi.stubGlobal('fetch', vi.fn(async () => new Response('Zoho no respondió', { status: 502 })));
    render(<Descargar base="/comercializadora/compras/descargar" archivoPdf="compras.pdf" />);
    elegir('Excel');
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('Zoho no respondió'));
    vi.unstubAllGlobals();
  });
  it('CSV se baja con el nombre del PDF y extensión .csv', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(new Blob(['a,b']), { status: 200 })));
    vi.stubGlobal('URL', Object.assign(Object.create(URL), { createObjectURL: () => 'blob:x', revokeObjectURL: vi.fn() }));
    const nombres: string[] = [];
    const clic = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { nombres.push(this.download); });
    render(<Descargar base="/comercializadora/compras/descargar" archivoPdf="compras.pdf" />);
    elegir('CSV');
    await waitFor(() => expect(nombres).toEqual(['compras.csv']));
    expect(vi.mocked(fetch).mock.calls[0][0]).toBe('/thecoffee/comercializadora/compras/descargar?formato=csv');
    clic.mockRestore();
    vi.unstubAllGlobals();
  });
  it('el menú trae los cuatro formatos con su nota y el botón muestra lo que se está generando', async () => {
    let soltar: (r: Response) => void = () => {};
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>((r) => { soltar = r; })));
    render(<Descargar base="/comercializadora/compras/descargar" archivoPdf="compras.pdf" />);
    abrir();
    expect(screen.getAllByRole('menuitem').map((m) => m.textContent)).toEqual([
      'HTMLPara abrir en el navegador', 'PDFPara imprimir o enviar', 'ExcelCon montos como números', 'CSVDatos planos',
    ]);
    elegir('Excel');
    await waitFor(() => expect(screen.getByRole('button', { name: /Generando Excel/ }).getAttribute('aria-busy')).toBe('true'));
    soltar(new Response('falló', { status: 500 }));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('falló'));
    vi.unstubAllGlobals();
  });
});
