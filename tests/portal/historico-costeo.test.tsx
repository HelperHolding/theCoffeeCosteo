import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import type { Corte } from '@/lib/recetas/cortes';

const accion = vi.hoisted(() => vi.fn());
vi.mock('@/app/(portal)/costeo/historico/actions', () => ({ guardarCorte: accion }));
import { HistoricoCosteo } from '@/components/recetas/historico-costeo';

const corte = (id: number, fecha: string, nombre: string | null = null): Corte => ({
  id,
  fecha,
  nombre,
  creado_en: `${fecha}T18:00:00Z`,
  origen: nombre ? 'manual' : 'automatico',
});
const cortes = [corte(3, '2027-01-08'), corte(2, '2027-01-05', 'Antes del alza'), corte(1, '2027-01-05')];
const boton = () => screen.queryByRole('link', { name: 'Descargar Excel' });
const elegir = (f: string) => fireEvent.change(screen.getByLabelText('Fecha'), { target: { value: f } });

it('hoy baja los datos de ahora; otra fecha, el último corte guardado hasta ese día', () => {
  render(<HistoricoCosteo cortes={cortes} hoy="2027-01-10" />);
  expect(boton()!.getAttribute('href')).toMatch(/\/exportar\/excel$/);
  elegir('2027-01-05');
  expect(boton()!.getAttribute('href')).toMatch(/\?corte=2$/);
  elegir('2027-01-07');
  expect(boton()!.getAttribute('href')).toMatch(/\?corte=2$/);
  expect(screen.getByText('Sin cambios desde el corte del 5 de enero de 2027.')).toBeInTheDocument();
});

it('antes del primer corte no ofrece descarga y dice desde cuándo hay datos', () => {
  render(<HistoricoCosteo cortes={cortes} hoy="2027-01-10" />);
  elegir('2026-12-01');
  expect(boton()).toBeNull();
  expect(screen.getByText(/el histórico empieza el 5 de enero de 2027/)).toBeInTheDocument();
});

it('guarda un corte con nombre y muestra el error de la base', async () => {
  render(<HistoricoCosteo cortes={[]} hoy="2027-01-10" />);
  accion.mockResolvedValueOnce({ error: 'Sin permiso.' }).mockResolvedValueOnce({});
  const campo = screen.getByLabelText('Nombre');
  fireEvent.change(campo, { target: { value: 'Cierre de enero' } });
  fireEvent.submit(campo.closest('form')!);
  expect(await screen.findByRole('alert')).toHaveTextContent('Sin permiso.');
  expect(campo).toHaveValue('Cierre de enero');
  fireEvent.submit(campo.closest('form')!);
  await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Corte guardado.'));
  expect(accion).toHaveBeenLastCalledWith('Cierre de enero');
  expect(campo).toHaveValue('');
});
