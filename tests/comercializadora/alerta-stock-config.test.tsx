// tests/comercializadora/alerta-stock-config.test.tsx
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

const guardar = vi.fn(async () => ({ ok: true as const }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('@/app/(comercializadora)/comercializadora/acciones', () => ({ guardarAlertaStock: (...a: unknown[]) => guardar(...(a as [])) }));

import { AlertaStockConfig } from '@/components/comercializadora/alerta-stock-config';

describe('configuración del correo de la alerta', () => {
  it('muestra el estado y las listas; guarda lo editado', async () => {
    render(<AlertaStockConfig config={{ activo: false, compras: ['a@x.com'], ventas: ['b@x.com', 'c@x.com'] }} editable />);
    expect((screen.getByRole('checkbox', { name: 'Enviar el correo diario' }) as HTMLInputElement).checked).toBe(false);
    expect((screen.getByLabelText('Correos de ventas') as HTMLTextAreaElement).value).toBe('b@x.com, c@x.com');
    expect(screen.getByRole('link', { name: 'Ver cómo llega el correo de hoy' }).getAttribute('href')).toBe('/comercializadora/alerta-stock/correo');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Enviar el correo diario' }));
    fireEvent.change(screen.getByLabelText('Correos de compras'), { target: { value: 'a@x.com, d@x.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar correo de la alerta' }));
    await waitFor(() => expect(guardar).toHaveBeenCalledWith(true, 'a@x.com, d@x.com', 'b@x.com, c@x.com'));
    expect(await screen.findByText('Guardado.')).toBeTruthy();
  });
  it('solo lectura: sin botón y con campos deshabilitados', () => {
    render(<AlertaStockConfig config={{ activo: true, compras: [], ventas: [] }} editable={false} />);
    expect(screen.queryByRole('button', { name: 'Guardar correo de la alerta' })).toBeNull();
    expect((screen.getByLabelText('Correos de compras') as HTMLTextAreaElement).disabled).toBe(true);
  });
});
