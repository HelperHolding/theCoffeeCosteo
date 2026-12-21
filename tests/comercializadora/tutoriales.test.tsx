// tests/comercializadora/tutoriales.test.tsx
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';

vi.mock('server-only', () => ({}));
const sesion = vi.fn();
const firmar = vi.fn();
vi.mock('@/lib/supabase/sesion', () => ({ sesionComercializadora: (...a: unknown[]) => sesion(...a) }));

import { capituloEn, reloj, TUTORIALES, tutorialPorSlug, vttCapitulos } from '@/lib/comercializadora/tutoriales';
import { Tutoriales } from '@/components/comercializadora/tutoriales';
import { GET } from '@/app/(comercializadora)/comercializadora/tutoriales/capitulos/[slug]/route';
import TutorialesPagina from '@/app/(comercializadora)/comercializadora/tutoriales/page';

const t = tutorialPorSlug('forecast')!;

describe('catálogo de tutoriales', () => {
  it('cada tutorial: capítulos en orden, desde el segundo 0 y dentro de la duración; slugs únicos', () => {
    expect(new Set(TUTORIALES.map((x) => x.slug)).size).toBe(TUTORIALES.length);
    for (const x of TUTORIALES) {
      expect(x.capitulos[0].inicio).toBe(0);
      x.capitulos.forEach((c, i) => { if (i) expect(c.inicio).toBeGreaterThan(x.capitulos[i - 1].inicio); });
      expect(x.capitulos.at(-1)!.inicio).toBeLessThan(x.duracion);
      for (const c of x.capitulos) if (c.href) expect(c.href).toMatch(/^\/comercializadora(\/|$)/);
    }
  });
  it('el forecast trae el capítulo del reporte de Compras', () => {
    expect(t.capitulos.find((c) => c.titulo === 'Reporte de Compras')).toEqual({ inicio: 268.16, titulo: 'Reporte de Compras', href: '/comercializadora/compras' });
  });
  it('reloj y capítulo en curso', () => {
    expect([0, 67.98, 371.68, 3725].map(reloj)).toEqual(['0:00', '1:07', '6:11', '1:02:05']);
    expect([0, 22.77, 22.78, 300, 400].map((s) => capituloEn(t, s))).toEqual([0, 0, 1, 5, 7]);
  });
  it('WebVTT de capítulos: cada uno termina donde empieza el siguiente y el último en la duración', () => {
    const v = vttCapitulos(t);
    expect(v.startsWith('WEBVTT\n\n1\n00:00:00.000 --> 00:00:22.780\nEl caso\n')).toBe(true);
    expect(v).toContain('6\n00:04:28.160 --> 00:05:15.750\nReporte de Compras\n');
    expect(v.trimEnd().endsWith('00:05:51.070 --> 00:06:11.680\nDe regreso a Zoho')).toBe(true);
  });
});

describe('ruta de capítulos', () => {
  const pedir = (slug: string) => GET(new Request(`http://x/comercializadora/tutoriales/capitulos/${slug}`), { params: Promise.resolve({ slug }) });
  it('con acceso: text/vtt', async () => {
    sesion.mockResolvedValue({ db: {} });
    const r = await pedir('forecast');
    expect(r.status).toBe(200);
    expect(r.headers.get('content-type')).toBe('text/vtt; charset=utf-8');
    expect(await r.text()).toContain('Reporte de Compras');
  });
  it('sin acceso a Comercializadora: 403; slug que no existe: 404', async () => {
    sesion.mockRejectedValueOnce(new Error('No tienes acceso a Comercializadora'));
    expect((await pedir('forecast')).status).toBe(403);
    sesion.mockResolvedValue({ db: {} });
    expect((await pedir('nada')).status).toBe(404);
  });
});

describe('pantalla de tutoriales', () => {
  it('capítulos: saltan al minuto, enlazan a su pantalla y la pista de capítulos lleva el prefijo del portal', () => {
    const { container } = render(<Tutoriales tutorial={t} lista={TUTORIALES} video="https://s/v.mp4" portada="https://s/p.jpg" />);
    const v = container.querySelector('video')!;
    const play = vi.fn(() => Promise.resolve());
    Object.defineProperty(v, 'play', { value: play });
    fireEvent.click(screen.getByRole('button', { name: /Reporte de Compras/ }));
    expect(v.currentTime).toBe(268.16);
    expect(play).toHaveBeenCalled();
    expect(screen.getByRole('link', { name: 'Ir a la pantalla de Reporte de Compras' }).getAttribute('href')).toBe('/comercializadora/compras');
    expect(container.querySelector('track')!.getAttribute('src')).toBe('/thecoffee/comercializadora/tutoriales/capitulos/forecast');
    expect(v.getAttribute('poster')).toBe('https://s/p.jpg');
  });
  it('sin URL firmada: aviso en lugar del reproductor', () => {
    render(<Tutoriales tutorial={t} lista={TUTORIALES} video={null} portada={null} />);
    expect(screen.getByRole('alert').textContent).toContain('No se pudo cargar el video');
  });
  it('la página firma el video y la portada del bucket com-tutoriales', async () => {
    const from = vi.fn(() => ({ createSignedUrls: firmar }));
    firmar.mockResolvedValue({ data: [{ signedUrl: 'https://s/v.mp4' }, { signedUrl: 'https://s/p.jpg' }], error: null });
    sesion.mockResolvedValue({ db: { storage: { from } } });
    render(await TutorialesPagina({ searchParams: Promise.resolve({}) }));
    expect(from).toHaveBeenCalledWith('com-tutoriales');
    expect(firmar).toHaveBeenCalledWith(['forecast/forecast-compras-v2.mp4', 'forecast/portada.jpg'], 14400);
    expect(screen.getByRole('heading', { name: 'Forecast de compras' })).toBeTruthy();
  });
});
