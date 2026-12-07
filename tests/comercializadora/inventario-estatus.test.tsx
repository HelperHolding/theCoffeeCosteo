import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh() {} }) }));
vi.mock('../../app/(comercializadora)/comercializadora/acciones', () => ({ ajustar3pl: vi.fn() }));
import {
  estatusInicial,
  estatusValido,
  opcionesEstatus,
  pasaEstatus,
  SIN_INACTIVOS,
  TODOS,
} from '../../lib/comercializadora/filtroEstatus';
import { Inventario } from '../../components/comercializadora/inventario';

const fila = (sku: string, nombre: string, estatus: string, inventario: number) => ({
  sku,
  nombre,
  categoria: 'Insumos',
  estatus,
  proveedor: 'Prov',
  fisico: 0,
  contable: inventario,
  inventario,
  comprometido: 0,
  disponible: inventario,
  camino: 0,
  minimo: 0,
  maximo: 0,
  minManual: false,
  maxManual: false,
  venta: 1,
  cobertura: 1,
  estado: 'ok',
  tresPl: 0,
  costo: 1,
});
const FILAS = [
  fila('INS-001', 'Café molido', 'Compra Recurrente', 10),
  fila('INS-002', 'Vasos', 'Compra Recurrente', 0),
  fila('INS-BA-011', 'Cuchara Mezcladora', 'Inactivo', 0),
];
const pantalla = (estatus?: string) =>
  render(
    <Inventario
      filas={FILAS as never}
      valor={{ valor: 0, sinCosto: 0 }}
      viejos={[]}
      ultimoSync={null}
      hoy="2026-12-07"
      editable={false}
      autorizadores={[]}
      saldos3pl={{}}
      ventaAviso={null}
      aperturasMes={0}
      estatus={estatus}
    />,
  );

beforeEach(() => window.history.replaceState(null, '', '/thecoffee/comercializadora/inventario'));

describe('filtro de estatus (lógica)', () => {
  it('?estatus= ausente o que no existe en los datos abre sin inactivos', () => {
    const opciones = opcionesEstatus(FILAS);
    expect(estatusInicial(undefined)).toBe(SIN_INACTIVOS);
    expect(estatusInicial(['todos'])).toBe(TODOS);
    expect(estatusValido(estatusInicial('Inactivo'), opciones)).toBe('Inactivo');
    expect(estatusValido(estatusInicial('Activo'), opciones)).toBe(SIN_INACTIVOS);
    expect(estatusValido(estatusInicial('faltantes'), opciones)).toBe('faltantes');
  });
  it('las opciones son los estatus con artículos: sin «Activo», con «Compra Unica», «Inactivo» al final', () => {
    expect(
      opcionesEstatus([
        { estatus: 'Inactivo' },
        { estatus: 'Prueba' },
        { estatus: 'Compra Unica' },
        { estatus: 'Compra Recurrente' },
        { estatus: 'Nuevo de Zoho' },
        { estatus: '' },
        { estatus: 'Compra Recurrente' },
      ]),
    ).toEqual(['Compra Recurrente', 'Compra Unica', 'Prueba', 'Nuevo de Zoho', 'Inactivo']);
  });
  it('«Solo faltantes» no muestra inactivos, igual que su KPI', () => {
    expect(pasaEstatus({ estatus: 'Inactivo', inventario: 0 }, 'faltantes')).toBe(false);
    expect(pasaEstatus({ estatus: 'Prueba', inventario: 0 }, 'faltantes')).toBe(true);
    expect(pasaEstatus({ estatus: 'Inactivo', inventario: 0 }, TODOS)).toBe(true);
  });
});

describe('Inventario: inactivos', () => {
  it('por omisión los oculta; «Inactivo» los muestra y queda en la URL', async () => {
    pantalla();
    expect(screen.getByLabelText('Estatus')).toHaveValue(SIN_INACTIVOS);
    expect(screen.getByText('Café molido')).toBeInTheDocument();
    expect(screen.queryByText('Cuchara Mezcladora')).not.toBeInTheDocument();

    await userEvent.selectOptions(screen.getByLabelText('Estatus'), 'Inactivo');
    expect(screen.getByText('Cuchara Mezcladora')).toBeInTheDocument();
    expect(screen.queryByText('Café molido')).not.toBeInTheDocument();
    expect(window.location.search).toBe('?estatus=Inactivo');

    await userEvent.selectOptions(screen.getByLabelText('Estatus'), TODOS);
    expect(screen.getByText('Cuchara Mezcladora')).toBeInTheDocument();
    expect(screen.getByText('Café molido')).toBeInTheDocument();

    await userEvent.selectOptions(screen.getByLabelText('Estatus'), SIN_INACTIVOS);
    expect(screen.queryByText('Cuchara Mezcladora')).not.toBeInTheDocument();
    expect(window.location.search).toBe('');
  });
  it('abre con el estatus que trae la URL', () => {
    pantalla('Inactivo');
    expect(screen.getByText('Cuchara Mezcladora')).toBeInTheDocument();
    expect(screen.queryByText('Café molido')).not.toBeInTheDocument();
  });
  it('no ofrece «Activo» (Zoho no lo usa) y un ?estatus=Activo viejo abre sin inactivos', () => {
    pantalla('Activo');
    expect(screen.getByLabelText('Estatus')).toHaveValue(SIN_INACTIVOS);
    expect(screen.queryByRole('option', { name: 'Activo' })).not.toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Compra Recurrente' })).toBeInTheDocument();
    expect(screen.getByText('Café molido')).toBeInTheDocument();
  });
  it('«Solo faltantes» deja fuera lo inactivo', async () => {
    pantalla();
    await userEvent.selectOptions(screen.getByLabelText('Estatus'), 'faltantes');
    expect(screen.getByText('Vasos')).toBeInTheDocument();
    expect(screen.queryByText('Cuchara Mezcladora')).not.toBeInTheDocument();
  });
});
