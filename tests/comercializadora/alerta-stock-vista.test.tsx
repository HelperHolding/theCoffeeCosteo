// tests/comercializadora/alerta-stock-vista.test.tsx
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';

const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));

import { FiltrosAlertaVista, TablaAlerta, TarjetasAlerta } from '@/components/comercializadora/alerta-stock';
import type { FilaAlerta } from '@/lib/comercializadora/alertaStock';

const fila = (o: Partial<FilaAlerta>): FilaAlerta => ({
  nivel: 'agotado', sku: 'INS-DES-001', nombre: 'Vaso 12 oz', estatus: 'Compra Recurrente', proveedor: 'Prov A', categoria: 'DES',
  disponible: -4, fisico: null, faltante: 4, ventaDiaria: 5, dias: 0, enCamino: 10, llega: '2026-12-10', llegaTarde: true, llegaAtrasada: false,
  minimo: 50, maximo: 200, bajoMinimo: true, pedir: 194, monto: 1940, sinCosto: false, alta: null, nuevo: false, ...o,
});
const sinFiltros = { nivel: null, proveedor: null, categoria: null };

describe('pantalla de la alerta de stock', () => {
  it('tarjetas con conteos, monto por pedir y enlace que filtra por nivel', () => {
    render(<TarjetasAlerta conteo={{ agotado: 3, porAgotarse: 2, pedir: 5, vigilar: 1, sinVenta: 2 }} montoPedir={12345.5} filtros={sinFiltros} />);
    const pedir = screen.getByRole('link', { name: /Pedir ya/ });
    expect(pedir.getAttribute('href')).toBe('/comercializadora/alerta-stock?nivel=pedir');
    expect(pedir.textContent).toContain('5');
    expect(pedir.textContent).toContain('$12,345.50');
  });
  it('la tabla marca lo que falta surtir y la llegada tardía', () => {
    render(<TablaAlerta filas={[fila({})]} />);
    expect(screen.getByText('faltan 4 por surtir')).toBeTruthy();
    expect(document.querySelector('td span.text-bad')?.textContent).toBeTruthy();
    expect(screen.getByText('Agotado')).toBeTruthy();
    expect(screen.getByText('$1,940.00')).toBeTruthy();
  });
  it('una OC con llegada vencida dice «atrasada»', () => {
    render(<TablaAlerta filas={[fila({ llega: '2026-11-20', llegaTarde: false, llegaAtrasada: true })]} />);
    expect(screen.getByText('(atrasada)')).toBeTruthy();
  });
  it('sin filas: mensaje claro', () => {
    render(<TablaAlerta filas={[]} />);
    expect(screen.getByText('Ningún SKU con estos filtros')).toBeTruthy();
  });
  it('cambiar el nivel lleva a la URL con el filtro', () => {
    render(<FiltrosAlertaVista filtros={sinFiltros} opciones={{ proveedores: ['Prov A'], categorias: ['DES'] }} />);
    fireEvent.change(screen.getByLabelText('Nivel'), { target: { value: 'porAgotarse' } });
    expect(push).toHaveBeenCalledWith('/comercializadora/alerta-stock?nivel=porAgotarse');
    expect(screen.getByRole('link', { name: 'Restablecer filtros' }).getAttribute('href')).toBe('/comercializadora/alerta-stock');
  });
});
