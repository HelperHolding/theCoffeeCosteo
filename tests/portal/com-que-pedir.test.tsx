import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
vi.mock('next/link', () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a>,
}));
import { QuePedir } from '../../components/comercializadora/que-pedir';

const datos = {
  catalogo: [
    {
      sku: 'A',
      nombre: 'Café molido',
      zoho_stock: 10,
      zoho_stock_fisico: null,
      zoho_sync_at: 'x',
      saldo_cedis: 0,
      saldo_yulius: 0,
      costo_unitario: 50,
      zoho_vendor_id: 'v1',
      zoho_vendor_name: 'Prov Uno',
    },
    {
      sku: 'B',
      nombre: 'Vasos',
      zoho_stock: 500,
      zoho_stock_fisico: null,
      zoho_sync_at: 'x',
      saldo_cedis: 0,
      saldo_yulius: 0,
      costo_unitario: 1,
      zoho_vendor_id: 'v2',
      zoho_vendor_name: 'Prov Dos',
    },
  ],
  minmax: [
    { sku: 'A', venta_diaria: 2 },
    { sku: 'B', venta_diaria: 5 },
  ],
  compras: [{ sku: 'A', fecha_oc: '2026-11-13', cantidad: 20, monto: 1000 }],
  camino: {},
  yulius: true,
  resumen: {},
};

describe('Qué pedir', () => {
  it('muestra KPIs y por omisión solo lo que hay que pedir; el filtro muestra todo', async () => {
    render(<QuePedir datos={datos} hoy="2026-11-13" edadHoras={2} avisos={[]} />);
    // Kpi: la etiqueta va en el encabezado; el valor, en la tarjeta (el abuelo de la etiqueta).
    expect(screen.getByText('Artículos a pedir').parentElement!.parentElement).toHaveTextContent('1');
    expect(screen.getByText('Café molido')).toBeInTheDocument();
    expect(screen.queryByText('Vasos')).not.toBeInTheDocument();
    await userEvent.click(screen.getByLabelText('Solo lo que hay que pedir'));
    expect(screen.getByText('Vasos')).toBeInTheDocument();
  });
  it('lead time: columna por SKU y, por proveedor, el de sus artículos (pedido del usuario 2026-12-03)', async () => {
    const conLt = {
      ...datos,
      catalogo: [...datos.catalogo, { ...datos.catalogo[0], sku: 'C', nombre: 'Café grano' }],
      minmax: [
        { sku: 'A', venta_diaria: 2, lead_time: 3 },
        { sku: 'B', venta_diaria: 5 },
        { sku: 'C', venta_diaria: 1, lead_time: 7 },
      ],
    };
    render(<QuePedir datos={conLt} hoy="2026-11-13" edadHoras={2} avisos={[]} />);
    await userEvent.click(screen.getByLabelText('Solo lo que hay que pedir'));
    const encabezados = screen.getAllByRole('columnheader').map((h) => h.textContent);
    expect(encabezados).toContain('Lead time');
    const celda = (texto: string) => {
      const fila = screen.getByText(texto).closest('tr')!;
      const i = encabezados.indexOf('Lead time');
      return fila.querySelectorAll('td')[i].textContent;
    };
    expect(celda('Café molido')).toBe('3 días');
    expect(celda('Vasos')).toBe('—');
    await userEvent.click(screen.getByRole('button', { name: 'Por proveedor' }));
    const provs = screen.getAllByRole('columnheader').map((h) => h.textContent);
    const iLt = provs.indexOf('Lead time');
    expect(iLt).toBeGreaterThan(0);
    const filaProv = (nombre: string) =>
      screen.getByRole('button', { name: `Ver los artículos de ${nombre}` }).closest('tr')!;
    expect(filaProv('Prov Uno').querySelectorAll('td')[iLt].textContent).toBe('3–7 días');
    expect(filaProv('Prov Dos').querySelectorAll('td')[iLt].textContent).toBe('—');
  });
  it('avisa cuando la simulación tiene más de 36 horas', () => {
    render(<QuePedir datos={datos} hoy="2026-11-13" edadHoras={40} avisos={[]} />);
    expect(screen.getByRole('status')).toHaveTextContent(/hace más de 36 horas/);
  });
  it('vista por proveedor agrupa en pesos', async () => {
    render(<QuePedir datos={datos} hoy="2026-11-13" edadHoras={2} avisos={[]} />);
    await userEvent.click(screen.getByRole('button', { name: 'Por proveedor' }));
    expect(screen.getByRole('cell', { name: /Prov Uno/ })).toBeInTheDocument(); // también está en el selector de proveedor
  });
});

describe('Qué pedir: correcciones I5 e I6', () => {
  const conTres = {
    ...datos,
    catalogo: [
      ...datos.catalogo,
      {
        sku: 'C',
        nombre: 'Azúcar',
        zoho_stock: 1,
        zoho_stock_fisico: null,
        zoho_sync_at: 'x',
        saldo_cedis: 0,
        saldo_yulius: 0,
        costo_unitario: 10,
        zoho_vendor_id: 'v1',
        zoho_vendor_name: 'Prov Uno',
      },
    ],
    minmax: [...datos.minmax, { sku: 'C', venta_diaria: 1 }],
  };
  it('la vista por proveedor cuenta todos sus artículos aunque solo muestre a quien hay que pedirle', async () => {
    render(<QuePedir datos={conTres} hoy="2026-11-13" edadHoras={2} avisos={[]} />);
    await userEvent.click(screen.getByRole('button', { name: 'Por proveedor' }));
    expect(screen.getByRole('row', { name: /Prov Uno/ })).toHaveTextContent('1 de 2');
    expect(screen.queryByRole('row', { name: /Prov Dos/ })).not.toBeInTheDocument();
  });
  it('los KPIs siguen al filtro de proveedor; el horizonte inicial es 7 días', async () => {
    render(<QuePedir datos={conTres} hoy="2026-11-13" edadHoras={2} avisos={[]} />);
    expect(screen.getByRole('button', { name: '7 días' })).toHaveAttribute('aria-pressed', 'true');
    await userEvent.selectOptions(screen.getByLabelText('Proveedor'), 'v2');
    expect(screen.getByText('Artículos a pedir').parentElement!.parentElement).toHaveTextContent('0');
  });
  it('"Con menos de N días" usa el horizonte elegido', async () => {
    render(<QuePedir datos={conTres} hoy="2026-11-13" edadHoras={2} avisos={[]} />);
    // A: 10/2 = 5 días; C: 1/1 = 1 día; B: 500/5 = 100 días.
    expect(screen.getByText(/Con menos de 7 días/).parentElement!.parentElement).toHaveTextContent('2');
    await userEvent.click(screen.getByRole('button', { name: '30 días' }));
    expect(screen.getByText(/Con menos de 30 días/).parentElement!.parentElement).toHaveTextContent('2');
  });
});

describe('Qué pedir: llegada de lo en camino (pedido del usuario 2026-11-25)', () => {
  it('debajo de En camino dice cuándo llega, si es estimada o si está atrasada', () => {
    render(
      <QuePedir
        datos={{
          ...datos,
          camino: { A: 30 },
          llegadas: { A: { fecha: '2026-12-03', estimada: true, atrasada: false, mas: 0 } },
        }}
        hoy="2026-11-25"
        edadHoras={2}
        avisos={[]}
      />,
    );
    const fila = screen.getByRole('row', { name: /Café molido/ });
    expect(fila).toHaveTextContent('llega 3 dic (estimada)');
  });
  it('atrasada', () => {
    render(
      <QuePedir
        datos={{
          ...datos,
          camino: { A: 30 },
          llegadas: { A: { fecha: '2026-11-20', estimada: false, atrasada: true, mas: 0 } },
        }}
        hoy="2026-11-25"
        edadHoras={2}
        avisos={[]}
      />,
    );
    expect(screen.getByRole('row', { name: /Café molido/ })).toHaveTextContent('atrasada desde 20 nov');
  });
});
