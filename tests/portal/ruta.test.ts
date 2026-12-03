import { describe, expect, it } from 'vitest';
import { BASE, publica } from '@/lib/ruta';

describe('publica: rutas internas bajo /thecoffee', () => {
  it('prefija rutas de la app y de public/', () => {
    expect(publica('/api/bi/kpis?x=1')).toBe(`${BASE}/api/bi/kpis?x=1`);
    expect(publica('/productos/pos/123.webp')).toBe(`${BASE}/productos/pos/123.webp`);
  });
  it('no prefija dos veces', () => {
    expect(publica(`${BASE}/costeo`)).toBe(`${BASE}/costeo`);
    expect(publica(BASE)).toBe(BASE);
  });
  it('deja igual URL completas, protocolo relativo, blob:, data:, query y anclas', () => {
    for (const u of [
      'https://x.supabase.co/storage/v1/f.webp',
      '//cdn.x/f.png',
      'blob:abc',
      'data:image/png;base64,AA',
      '?pagina=2',
      '#pie',
    ])
      expect(publica(u)).toBe(u);
  });
  it('deja pasar vacíos', () => {
    expect(publica('')).toBe('');
    expect(publica(undefined)).toBeUndefined();
    expect(publica(null)).toBeNull();
  });
});
