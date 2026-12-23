import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
vi.mock('next/link', () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a>,
}));
import { QuePedir } from '../../components/comercializadora/que-pedir';
import {
  filasQuePedir,
  ocsPorCerrar,
  ordenQuePedir,
  proveedoresQuePedir,
  type DatosQuePedir,
} from '../../lib/comercializadora/quepedir';
import { opcionesMarca } from '../../lib/comercializadora/marca';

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

  // Producción, 2026-12-07 (después de #251): OCs de Zoho facturadas por completo ("billed") que nunca se cerraron y
  // cuya recepción no se registró. Su pendiente real (pedido − facturado) es 0: ya están en el contable. No deben
  // marcar "En camino" ni dejar el renglón a la vista; se avisan aparte como órdenes por cerrar en Zoho.
  // Casos: DOD-ABA-001 azúcar (Dodo, 6 pzas, OC de octubre) y MP-OPE-039 Sticker Basura (COM-OC-01486, 50 pzas).
  const viejas = {
    ...datos,
    catalogo: [
      { ...art('DOD-ABA-001', 'Azúcar', 6, 'v2'), zoho_stock_fisico: 6 },
      { ...art('MP-OPE-039', 'Sticker Basura', 46, 'v2'), zoho_stock_fisico: 0 },
      art('CAFE', 'Café molido', 10, 'v1'),
    ],
    minmax: [
      { sku: 'DOD-ABA-001', venta_diaria: 0 },
      { sku: 'MP-OPE-039', venta_diaria: 0.27, lead_time: 14 },
      { sku: 'CAFE', venta_diaria: 2 },
    ],
    compras: [{ sku: 'CAFE', fecha_oc: HOY, cantidad: 20, monto: 1000 }],
    camino: {},
    llegadas: {},
    porCerrar: [
      { po_number: 'DOD-OC-00031', sku: 'DOD-ABA-001', pendiente: 6, fecha_oc: '2026-10-01' },
      { po_number: 'COM-OC-01486', sku: 'MP-OPE-039', pendiente: 50, fecha_oc: '2026-11-20' },
    ],
  } as unknown as DatosQuePedir;

  it('una OC facturada por completo no pone "En camino": la fila queda en "No"', () => {
    const f = Object.fromEntries(filasQuePedir(viejas, 7, HOY).map((x) => [x.sku, x]));
    expect(f['DOD-ABA-001'].estado).toBe('ok');
    expect(f['MP-OPE-039'].estado).toBe('ok');
  });

  it('con "Solo lo que hay que pedir" no salen, y un aviso aparte lista las órdenes por cerrar en Zoho', async () => {
    render(<QuePedir datos={viejas} hoy={HOY} edadHoras={2} avisos={[]} />);
    const aviso = screen.getByRole('status', { name: /por cerrar en Zoho/ });
    // Solo salen dentro del aviso, no como renglones de la tabla.
    for (const t of ['Azúcar', 'Sticker Basura'])
      expect(screen.getAllByText(t).every((e) => aviso.contains(e))).toBe(true);
    expect(aviso).toHaveTextContent('2 órdenes facturadas');
    await userEvent.click(within(aviso).getByText(/Ver órdenes/));
    expect(aviso).toHaveTextContent('DOD-OC-00031');
    expect(aviso).toHaveTextContent('COM-OC-01486');
    expect(aviso).toHaveTextContent('Sticker Basura');
  });

  it('el aviso respeta la marca elegida', () => {
    const conMarca = {
      ...viejas,
      catalogo: viejas.catalogo.map((c) => ({
        ...c,
        modelo_negocio: c.sku.startsWith('DOD') ? 'Dodo' : 'The Coffee',
      })),
    } as unknown as DatosQuePedir;
    render(
      <QuePedir
        datos={conMarca}
        hoy={HOY}
        edadHoras={2}
        avisos={[]}
        marcas={opcionesMarca(conMarca.catalogo)}
        marca="dodo"
      />,
    );
    const aviso = screen.getByRole('status', { name: /por cerrar en Zoho/ });
    expect(aviso).toHaveTextContent('1 orden facturada');
  });

  it('sin órdenes por cerrar no hay aviso', () => {
    render(<QuePedir datos={datos} hoy={HOY} edadHoras={2} avisos={[]} />);
    expect(screen.queryByRole('status', { name: /por cerrar en Zoho/ })).not.toBeInTheDocument();
  });
});

describe('ocsPorCerrar', () => {
  const l = (po: string, sku: string, status: string, cantidad: number, recibida: number) => ({
    po_number: po,
    zoho_po_id: po,
    sku,
    status,
    cantidad,
    cantidad_recibida: recibida,
    fecha_oc: '2026-10-01',
  });
  it('solo las facturadas con recepción pendiente; ni emitidas, ni borradores, ni cerradas, ni el marcador', () => {
    const r = ocsPorCerrar([
      l('A', 'X', 'billed', 6, 0),
      l('B', 'X', 'billed', 10, 10),
      l('C', 'Y', 'issued', 5, 0),
      l('D', 'Y', 'draft', 5, 0),
      l('E', 'Y', 'closed', 5, 0),
      l('F', '(sin-sku)', 'billed', 5, 0),
      l('G', 'Z', 'Billed', 3, 1),
    ]);
    expect(r).toEqual([
      { po_number: 'A', sku: 'X', pendiente: 6, fecha_oc: '2026-10-01' },
      { po_number: 'G', sku: 'Z', pendiente: 2, fecha_oc: '2026-10-01' },
    ]);
  });
  it('lo facturado no la saca: sigue avisando lo que Zoho marca por recibir', () => {
    expect(ocsPorCerrar([{ ...l('H', 'X', 'billed', 6, 1), cantidad_facturada: 6 }])).toEqual([
      { po_number: 'H', sku: 'X', pendiente: 5, fecha_oc: '2026-10-01' },
    ]);
  });
});
