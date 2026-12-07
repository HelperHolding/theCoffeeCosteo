import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
vi.mock('next/link', () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a>,
}));
import { QuePedir } from '../../components/comercializadora/que-pedir';
import {
  filasQuePedir,
  ordenQuePedir,
  proveedoresQuePedir,
  type DatosQuePedir,
} from '../../lib/comercializadora/quepedir';

// Caso real (2026-12-07): los stickers de basura salen en Inventario (con su OC en camino) pero no en Qué pedir,
// porque la simulación ya cuenta lo en camino, no proyecta compra y el filtro "Solo lo que hay que pedir" los ocultaba.
const art = (sku: string, nombre: string, stock: number, vendor: string) => ({
  sku,
  nombre,
  zoho_stock: stock,
  zoho_stock_fisico: null,
  zoho_sync_at: 'x',
  saldo_cedis: 0,
  saldo_yulius: 0,
  costo_unitario: 2,
  zoho_vendor_id: vendor,
  zoho_vendor_name: vendor === 'v1' ? 'Prov Uno' : 'Prov Dos',
});
const datos = {
  catalogo: [
    art('CAFE', 'Café molido', 10, 'v1'),
    art('STK-BAS', 'Stickers de basura', 40, 'v2'),
    art('VASO', 'Vasos', 900, 'v2'),
  ],
  minmax: [
    { sku: 'CAFE', venta_diaria: 2 },
    { sku: 'STK-BAS', venta_diaria: 10 },
    { sku: 'VASO', venta_diaria: 5 },
  ],
  compras: [{ sku: 'CAFE', fecha_oc: '2026-12-07', cantidad: 20, monto: 1000 }],
  camino: { 'STK-BAS': 500 },
  llegadas: { 'STK-BAS': { fecha: '2026-12-12', estimada: false, atrasada: false, mas: 0 } },
  yulius: false,
  resumen: {},
} as unknown as DatosQuePedir;
const HOY = '2026-12-07';

describe('Qué pedir: lo que ya viene en camino', () => {
  it('cada fila trae su estado: pedir, en camino (sin compra) o nada', () => {
    const f = Object.fromEntries(filasQuePedir(datos, 7, HOY).map((x) => [x.sku, x]));
    expect(f.CAFE.estado).toBe('pedir');
    expect(f['STK-BAS'].estado).toBe('en-camino');
    expect(f.VASO.estado).toBe('ok');
  });

  it('si hay que pedir aunque algo venga en camino, el estado es pedir', () => {
    const d = { ...datos, camino: { CAFE: 5 } } as DatosQuePedir;
    expect(filasQuePedir(d, 7, HOY).find((x) => x.sku === 'CAFE')!.estado).toBe('pedir');
  });

  it('orden: primero lo que hay que pedir, luego lo en camino, luego lo demás', () => {
    const orden = filasQuePedir(datos, 7, HOY)
      .sort(ordenQuePedir)
      .map((x) => x.sku);
    expect(orden).toEqual(['CAFE', 'STK-BAS', 'VASO']);
  });

  it('por proveedor: cuenta lo en camino sin pedido y el estado del proveedor', () => {
    const p = Object.fromEntries(proveedoresQuePedir(filasQuePedir(datos, 7, HOY)).map((x) => [x.vendor, x]));
    expect(p.v1.estado).toBe('pedir');
    expect(p.v2.estado).toBe('en-camino');
    expect(p.v2.enCamino).toBe(1);
    expect(p.v2.aPedir).toBe(0);
  });

  it('el insumo en camino sigue a la vista con "Solo lo que hay que pedir", con cantidad y fecha', () => {
    render(<QuePedir datos={datos} hoy={HOY} edadHoras={2} avisos={[]} />);
    expect(screen.getByLabelText('Solo lo que hay que pedir')).toBeChecked();
    const fila = screen.getByText('Stickers de basura').closest('tr')!;
    const estado = within(fila).getByText('En camino', { selector: 'span' });
    expect(estado).toBeInTheDocument();
    expect(fila).toHaveTextContent('500 en camino');
    expect(fila).toHaveTextContent('llega 12 dic');
    // No se confunde con lo que sí hay que pedir: sin "Pedir", sin cantidad ni monto, y fuera del KPI.
    expect(within(fila).queryByText('Pedir')).not.toBeInTheDocument();
    expect(screen.getByText('Artículos a pedir').parentElement!.parentElement).toHaveTextContent('1');
    // Lo que no se pide ni viene en camino sigue oculto con el filtro.
    expect(screen.queryByText('Vasos')).not.toBeInTheDocument();
  });

  it('por proveedor: el proveedor con solo lo en camino sale y su detalle lista el insumo', async () => {
    render(<QuePedir datos={datos} hoy={HOY} edadHoras={2} avisos={[]} />);
    await userEvent.click(screen.getByRole('button', { name: 'Por proveedor' }));
    await userEvent.click(screen.getByRole('button', { name: /Prov Dos/ }));
    const detalle = screen.getByRole('table', { name: 'Artículos a pedir a Prov Dos' });
    expect(within(detalle).getByText('Stickers de basura')).toBeInTheDocument();
    expect(within(detalle).getByText('En camino', { selector: 'span' })).toBeInTheDocument();
    expect(within(detalle).queryByText('Vasos')).not.toBeInTheDocument();
  });

  // Caso real en producción (2026-12-07): MP-OPE-039 Sticker Basura. Contable 46 y físico 0 porque la OC COM-OC-01486
  // (50 pzas) ya está facturada ("billed") pero no ha llegado. Qué pedir deja las facturadas fuera de lo en camino
  // (ya cuentan en el contable), la compra proyectada cae a ~2 meses y la fila quedaba oculta.
  const real = {
    ...datos,
    catalogo: [
      { ...art('MP-OPE-039', 'Sticker Basura', 46, 'v2'), zoho_stock_fisico: 0 },
      art('CAFE', 'Café molido', 10, 'v1'),
    ],
    minmax: [
      { sku: 'MP-OPE-039', venta_diaria: 0.27, lead_time: 14 },
      { sku: 'CAFE', venta_diaria: 2 },
    ],
    compras: [
      { sku: 'CAFE', fecha_oc: HOY, cantidad: 20, monto: 1000 },
      { sku: 'MP-OPE-039', fecha_oc: '2027-02-05', cantidad: 50, monto: 100 },
    ],
    camino: {},
    porRecibir: { 'MP-OPE-039': 50 },
    llegadas: { 'MP-OPE-039': { fecha: '2026-12-15', estimada: true, atrasada: false, mas: 0 } },
  } as unknown as DatosQuePedir;

  it('una OC facturada que no ha llegado también deja el insumo En camino (sin sumarlo a lo en camino)', () => {
    const f = filasQuePedir(real, 7, HOY).find((x) => x.sku === 'MP-OPE-039')!;
    expect(f.estado).toBe('en-camino');
    expect(f.camino).toBe(0);
    expect(f.porRecibir).toBe(50);
  });

  it('Sticker Basura sale en Qué pedir con "50 en camino" y aclara que ya están facturadas', () => {
    render(<QuePedir datos={real} hoy={HOY} edadHoras={2} avisos={[]} />);
    const fila = screen.getByText('Sticker Basura').closest('tr')!;
    expect(within(fila).getByText('En camino', { selector: 'span' })).toBeInTheDocument();
    expect(fila).toHaveTextContent('50 en camino');
    expect(fila).toHaveTextContent('ya facturadas');
    expect(fila).toHaveTextContent('llega 15 dic (estimada)');
  });
});
