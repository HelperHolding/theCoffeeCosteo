import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { CambiarMarca } from '@/components/portal/cambiar-marca';
import { SELECTOR_MARCAS } from '@/lib/ruta';

// Regreso al selector de marca de helperholding.com. Va con URL completa para que también funcione desde
// portal.thecoffeemexico.com, donde /entrar no existe. No cierra sesión.
describe('CambiarMarca', () => {
  it('apunta al selector de helperholding.com', () => {
    expect(SELECTOR_MARCAS).toBe('https://www.helperholding.com/entrar');
  });
  it('como ícono, junto a «Cerrar sesión»', () => {
    render(<CambiarMarca />);
    expect(screen.getByRole('link', { name: 'Cambiar de marca' }).getAttribute('href')).toBe(SELECTOR_MARCAS);
  });
  it('como texto, en el inicio de sesión', () => {
    render(<CambiarMarca variante="texto" />);
    expect(screen.getByRole('link', { name: /Elegir otra marca/ }).getAttribute('href')).toBe(
      SELECTOR_MARCAS,
    );
  });
});
