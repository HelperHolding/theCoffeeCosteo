// @vitest-environment jsdom
// Pedido del usuario 2026-12-28: el correo diario y la pantalla Qué pedir dicen exactamente lo mismo.
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { QuePedir } from '@/components/comercializadora/que-pedir';
import { correoAlerta, type DatosCorreo } from '@/lib/comercializadora/alertaStockCorreo';
import { opcionesMarca } from '@/lib/comercializadora/marca';
import type { DatosQuePedir } from '@/lib/comercializadora/quepedir';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/comercializadora',
  useSearchParams: () => new URLSearchParams(),
}));
afterEach(cleanup);

const HOY = '2026-12-28';
const art = (sku: string, o: Record<string, unknown> = {}) => ({
  sku, nombre: `Artículo ${sku}`, estatus: 'Compra Recurrente', zoho_stock: 100, zoho_disponible_venta: 100, zoho_stock_fisico: 120,
  zoho_sync_at: '2026-12-28T12:00:00Z', saldo_cedis: 0, saldo_yulius: 0, costo_unitario: 10, zoho_vendor_id: 'v1',
  zoho_vendor_name: 'PROV 1', modelo_negocio: 'The Coffee', ...o,
});
const compra = (sku: string, cantidad: number, fecha_oc = HOY) => ({ sku, fecha_oc, cantidad, monto: cantidad * 10 });
const catalogo = [
  art('AGO', { zoho_disponible_venta: -4 }),
  art('POCO', { zoho_disponible_venta: 35, zoho_vendor_id: 'v2', zoho_vendor_name: 'PROV 2' }),
  art('PED', { estatus: 'Prueba' }),
  art('CAM'),
  art('SINV'),
  art('OK'),
  art('LEJOS'),
  art('KIT', { nombre: 'Kit de Apertura Barra' }),
  art('MAS', { nombre: 'Vaso 12 oz + Tapa' }),
  art('INA', { estatus: 'Inactivo' }),
  art('SPV', { zoho_disponible_venta: 10, zoho_vendor_id: null, zoho_vendor_name: null }),
  art('SPL', { zoho_vendor_id: null, zoho_vendor_name: null }),
  art('DOD', { modelo_negocio: 'Dodo' }),
];
const datos = {
  catalogo,
  minmax: catalogo.map((c) => ({ sku: c.sku, venta_diaria: c.sku === 'SINV' ? 0 : 6.5, lead_time: 2, kits_min: c.sku === 'AGO' ? 48 : 0 })),
  compras: [
    ...['AGO', 'POCO', 'PED', 'SINV', 'KIT', 'MAS', 'INA', 'DOD'].map((s, i) => compra(s, 1000 + i)),
    compra('AGO', 7, '2027-01-02'),
    compra('LEJOS', 50, '2027-01-20'),
  ],
  camino: { CAM: 30, AGO: 5 },
  llegadas: { CAM: { fecha: '2026-12-23', estimada: true, atrasada: true, mas: 0 } },
  yulius: true,
  resumen: {},
} as unknown as DatosQuePedir;
const correo: DatosCorreo = { datos, hoy: HOY, edadHoras: 1, ultimaSync: '2026-12-28T12:30:00Z', maxEdadSyncHoras: 2 };
const AHORA = new Date('2026-12-28T13:00:00Z');

const norma = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, '');
const celdas = (filas: Iterable<Element>) => [...filas].map((tr) => [...tr.querySelectorAll('td')].map((td) => norma(td.textContent)));
const porSku = (a: string[], b: string[]) => a[0].localeCompare(b[0]);

describe('el correo dice lo mismo que Qué pedir', () => {
  it('mismas filas, mismas columnas, mismas celdas y mismos totales', () => {
    render(<QuePedir datos={datos} hoy={HOY} edadHoras={1} avisos={[]} marcas={opcionesMarca(catalogo)} marca="the-coffee" />);
    const pantalla = screen.getByRole('table');
    const doc = new DOMParser().parseFromString(correoAlerta(correo, 'compras', AHORA)!.html, 'text/html');

    const enPantalla = celdas(pantalla.querySelectorAll('tbody tr')).sort(porSku);
    expect(enPantalla).toHaveLength(5);
    expect(celdas(doc.querySelectorAll('tbody tr')).sort(porSku)).toEqual(enPantalla);

    const titulos = [...pantalla.querySelectorAll('th')].map((x) => norma(x.textContent));
    for (const t of doc.querySelectorAll('table')) expect([...t.querySelectorAll('th')].map((x) => norma(x.textContent))).toEqual(titulos);

    const resumen = doc.querySelector('[data-resumen]')!.textContent!;
    for (const k of ['Artículos a pedir', 'Monto a comprar (sin IVA)', 'Proveedores con pedido', 'Con menos de 7 días']) {
      const m = resumen.match(new RegExp(`${k.replace(/[()]/g, '\\$&')}: ([^·]+)`));
      const tarjeta = screen.getByText(k).closest('.grid > *') as HTMLElement;
      expect(within(tarjeta).getByText(m![1].trim())).toBeTruthy();
    }
  });
  it('el mismo aviso de urgentes sin proveedor, sin cantidad a pedir', () => {
    render(<QuePedir datos={datos} hoy={HOY} edadHoras={1} avisos={[]} marcas={opcionesMarca(catalogo)} marca="the-coffee" />);
    const aviso = screen.getByRole('status', { name: 'Urgentes sin proveedor en Zoho' });
    const doc = new DOMParser().parseFromString(correoAlerta(correo, 'compras', AHORA)!.html, 'text/html');
    const enCorreo = doc.querySelector('[data-sin-proveedor]')!;
    const renglones = (e: Element) => [...e.querySelectorAll('li')].map((li) => norma(li.textContent));
    expect(renglones(aviso)).toEqual([norma('Artículo SPV (SPV): 10 disponibles, 1.5 días de inventario')]);
    expect(renglones(enCorreo)).toEqual(renglones(aviso));
    expect(norma(enCorreo.querySelector('p')!.textContent)).toBe(norma(aviso.querySelector('p')!.textContent));
  });
  it('sin kits, inactivos ni otras marcas', () => {
    const { html } = correoAlerta(correo, 'compras', AHORA)!;
    for (const s of ['KIT', 'MAS', 'INA', 'DOD', 'OK', 'LEJOS']) expect(html).not.toContain(`>${s}<`);
  });
});
