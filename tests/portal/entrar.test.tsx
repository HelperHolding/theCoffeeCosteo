import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import Entrar from '@/app/(auth)/entrar/page';

// /entrar vive en helperholding.com/entrar (la puerta la reescribe a /thecoffee/entrar). Sus enlaces son rutas de la
// puerta, no del portal: no deben llevar el prefijo /thecoffee de más ni pasar por next/link.
describe('/entrar: selector de marca', () => {
  it('lleva a cada marca a su inicio de sesión', () => {
    render(<Entrar />);
    const destino = (nombre: RegExp) => screen.getByRole('link', { name: nombre }).getAttribute('href');
    expect(destino(/The Coffee/)).toBe('/thecoffee/login');
    expect(destino(/Comercializadora/)).toBe('/thecoffee/login?next=/comercializadora');
    expect(destino(/Dodo Pizza/)).toBe('/dodopizza/login');
    expect(destino(/Louis Crepe/)).toBe('/louiscrepe/ingresar');
  });
  it('tiene solo esas cuatro marcas y un regreso a la portada', () => {
    render(<Entrar />);
    const enlaces = screen.getAllByRole('link').map((a) => a.getAttribute('href'));
    expect(enlaces.filter((h) => h !== '/')).toHaveLength(4);
    expect(enlaces).toContain('/');
  });
});
