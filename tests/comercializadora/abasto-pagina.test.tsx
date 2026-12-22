import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

vi.mock('server-only', () => ({}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
const sesion = vi.fn(); const reporte = vi.fn(); const compras = vi.fn(); const estatus = vi.fn();
vi.mock('@/lib/supabase/sesion', () => ({ sesionComercializadora: (...a: unknown[]) => sesion(...a) }));
vi.mock('@/lib/comercializadora/fechas', async (o) => ({ ...(await o<object>()), hoyCdmx: () => '2026-11-18' }));
vi.mock('@/lib/comercializadora/reporteSemanal', async (o) => ({ ...(await o<object>()), leerReporteSemanal: (...a: unknown[]) => reporte(...a) }));
vi.mock('@/lib/comercializadora/compras/datos', () => ({ leerDatosCompras: (...a: unknown[]) => compras(...a) }));
vi.mock('@/lib/comercializadora/abasto/datos', () => ({ leerEstatusSku: (...a: unknown[]) => estatus(...a) }));

import AbastoPagina from '@/app/(comercializadora)/comercializadora/abasto-vs-venta/page';

const ok = <T,>(datos: T) => ({ ok: true as const, datos });
const ind = (valor: number, meta: number, cumple: boolean) => ({ valor, meta, cumple });
const rep = (extra: object = {}) => ({
  ok: true, cache: false, aviso: null,
  reporte: {
    lunes: '2026-11-09', ventas: ok({ total: 1240470 }),
    surtido: ok({ fill: ind(0.683, 98, false), stock: ind(0.302, 1, false), casos: { stock: 1 } }),
    faltantes: ok([{ ov: 'COM-OV-04765', sucursal: 'Ciudad Juárez', cliente: 'C', fecha: '2026-11-11', descripcion: '', leido: true,
      lineas: [{ sku: 'INS-DES-025', nombre: '240 ML KRAFT', pedido: 5, enviado: 4, precio: 1000 }] }]),
    ...extra,
  },
});
const datosCompras = { ocs: [], recepciones: [], ventas: [{ semana: '2026-11-09', venta_total_ci: 1000, por_categoria_ci: {} }], lineas: [], leadTimes: {} };

beforeEach(() => {
  sesion.mockResolvedValue({ db: {} });
  reporte.mockResolvedValue(rep());
  compras.mockResolvedValue({ datos: datosCompras, ultimaSync: null });
  estatus.mockResolvedValue({ 'INS-DES-025': 'Compra Recurrente' });
});

describe('página Abasto vs Venta', () => {
  it('semana pasada por omisión; arma la tabla con causa', async () => {
    render(await AbastoPagina({ searchParams: Promise.resolve({}) }));
    expect(reporte).toHaveBeenCalledWith('2026-11-09', false);
    expect(screen.getByRole('heading', { name: 'Abasto vs Venta' })).toBeTruthy();
    expect(screen.getByText('240 ML KRAFT')).toBeTruthy();
    expect(screen.getAllByText(/No se pidió/).length).toBeGreaterThan(0);
  });
  it('forzar=1 se pasa al reporte', async () => {
    await AbastoPagina({ searchParams: Promise.resolve({ semana: '2026-11-02', forzar: '1' }) });
    expect(reporte).toHaveBeenCalledWith('2026-11-02', true);
  });
  it('reporte en caché sin faltantes: pide actualizar, el resumen se ve', async () => {
    reporte.mockResolvedValue(rep({ faltantes: undefined }));
    render(await AbastoPagina({ searchParams: Promise.resolve({}) }));
    expect(screen.getByText(/Actualiza el reporte para ver el faltante por artículo/)).toBeTruthy();
    expect(screen.getByText('68.3%')).toBeTruthy();
  });
  it('Compras no carga: error en la sección de causas, el resumen de ventas sigue', async () => {
    compras.mockRejectedValue(new Error('No se pudo leer com_compras_oc'));
    render(await AbastoPagina({ searchParams: Promise.resolve({}) }));
    expect(screen.getByText(/No se pudo leer com_compras_oc/)).toBeTruthy();
    expect(screen.getByText('68.3%')).toBeTruthy();
  });
  it('el reporte falla: aviso y nada más', async () => {
    reporte.mockResolvedValue({ ok: false, error: 'Zoho no respondió' });
    render(await AbastoPagina({ searchParams: Promise.resolve({}) }));
    expect(screen.getByRole('alert').textContent).toContain('Zoho no respondió');
  });
});

describe('menú', () => {
  it('Abasto vs Venta va después de Compras', async () => {
    const fuente = (await import('node:fs')).readFileSync('components/portal/navegacion.tsx', 'utf8');
    expect(fuente.indexOf("'/comercializadora/abasto-vs-venta'")).toBeGreaterThan(fuente.indexOf("'/comercializadora/compras'"));
  });
});
