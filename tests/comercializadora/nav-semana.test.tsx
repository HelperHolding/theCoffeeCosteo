import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
import { NavSemana } from '@/components/comercializadora/reporte-semanal/nav-semana';
import { ActualizarReporte } from '@/components/comercializadora/reporte-semanal/actualizar';

describe('navegación de semana', () => {
  it('anterior y siguiente como botones de icono con la semana en medio', () => {
    render(<NavSemana semana="2026-12-07" hoy="2026-12-21" />);
    expect(screen.getByRole('navigation', { name: 'Semana' }).textContent).toContain('7 dic – 13 dic');
    expect(screen.getByRole('link', { name: 'Semana anterior' }).getAttribute('href')).toBe('?semana=2026-11-30');
    expect(screen.getByRole('link', { name: 'Semana siguiente' }).getAttribute('href')).toBe('?semana=2026-12-14');
  });
  it('la semana en curso deja «siguiente» deshabilitado (no desaparece)', () => {
    render(<NavSemana semana="2026-12-21" hoy="2026-12-22" />);
    expect(screen.queryByRole('link', { name: 'Semana siguiente' })).toBeNull();
    expect((screen.getByRole('button', { name: 'Semana siguiente' }) as HTMLButtonElement).disabled).toBe(true);
  });
  it('Actualizar es un botón con borde', () => {
    render(<ActualizarReporte semana="2026-12-07" />);
    expect(screen.getByRole('button', { name: 'Actualizar' }).getAttribute('data-variant')).toBe('outline');
  });
});
