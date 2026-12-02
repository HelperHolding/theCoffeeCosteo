import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
vi.mock('server-only', () => ({}));
import { tiendasRappi } from '@/lib/sucursales/rappi-tiendas';
import { IdsRappi } from '@/components/sucursales/ids-rappi';

const dbCon = (respuesta: { data: unknown; error: unknown }) => {
  const llamadas: { fn: string; args: Record<string, unknown> }[] = [];
  const db = {
    rpc: async (fn: string, args: Record<string, unknown>) => {
      llamadas.push({ fn, args });
      return respuesta;
    },
  };
  return { db: db as never, llamadas };
};

describe('tiendasRappi', () => {
  it('lee las tiendas activas de la sucursal con sucursales_rappi_portal, normal primero', async () => {
    const { db, llamadas } = dbCon({
      data: {
        tiendas: [
          { id: 'MX1930301156', nombre: 'The Coffee Namóra - Turbo', canal: 'turbo' },
          { id: 'MX1930270777', nombre: 'The Coffee Namóra', canal: 'normal' },
        ],
        pedidos: [],
      },
      error: null,
    });
    expect(await tiendasRappi(db, 513, '2026-12-02')).toEqual([
      { id: 'MX1930270777', canal: 'normal' },
      { id: 'MX1930301156', canal: 'turbo' },
    ]);
    expect(llamadas).toEqual([
      { fn: 'sucursales_rappi_portal', args: { p_company: 513, p_desde: '2026-12-02', p_hasta: '2026-12-02' } },
    ]);
  });

  it('sin tiendas: lista vacía; error o sin acceso: null (la página no se rompe)', async () => {
    expect(await tiendasRappi(dbCon({ data: { tiendas: [] }, error: null }).db, 1, '2026-12-02')).toEqual([]);
    expect(await tiendasRappi(dbCon({ data: null, error: { message: 'x' } }).db, 1, '2026-12-02')).toBeNull();
    expect(await tiendasRappi(dbCon({ data: null, error: null }).db, 1, '2026-12-02')).toBeNull();
  });
});

describe('<IdsRappi>', () => {
  it('muestra Rappi y Turbo, y cada ID se copia con un clic', () => {
    const copiar = vi.fn(async () => {});
    Object.assign(navigator, { clipboard: { writeText: copiar } });
    render(
      <IdsRappi
        tiendas={[
          { id: 'MX1930270777', canal: 'normal' },
          { id: 'MX1930301156', canal: 'turbo' },
        ]}
      />,
    );
    expect(screen.getByText('Rappi')).toBeTruthy();
    expect(screen.getByText('Turbo')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Copiar ID de Rappi Turbo MX1930301156' }));
    expect(copiar).toHaveBeenCalledWith('MX1930301156');
  });

  it('solo tienda normal', () => {
    render(<IdsRappi tiendas={[{ id: 'MX1', canal: 'normal' }]} />);
    expect(screen.getByRole('button', { name: 'Copiar ID de Rappi MX1' })).toBeTruthy();
    expect(screen.queryByText('Turbo')).toBeNull();
  });

  it('sin tiendas dice «sin tienda de Rappi»; si no se pudo leer, no muestra nada', () => {
    const { container, rerender } = render(<IdsRappi tiendas={[]} />);
    expect(screen.getByText(/sin tienda de Rappi/)).toBeTruthy();
    rerender(<IdsRappi tiendas={null} />);
    expect(container.textContent).toBe('');
  });
});
