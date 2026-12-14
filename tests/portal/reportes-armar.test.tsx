import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { armarHtmlReporte, estilosDelDocumento } from '@/lib/reportes/armar-html';

describe('copia de la vista para el PDF', () => {
  beforeEach(() => {
    // jsdom no trae matchMedia: la pantalla «mide» 1600 px.
    vi.stubGlobal(
      'matchMedia',
      (q: string) =>
        ({ matches: /min-width:\s*(\d+)/.test(q) ? Number(RegExp.$1) <= 1600 : true }) as MediaQueryList,
    );
    document.documentElement.setAttribute('data-luz', 'noche');
    document.body.innerHTML = `
      <header class="encabezado"><nav aria-label="Migas de pan">Sucursales</nav><h1>Tablero de México</h1></header>
      <div id="vista">
        <div role="radiogroup"><button aria-checked="true">Rango</button></div>
        <input type="date" id="desde">
        <label><input type="radio" name="o" id="rappi">Rappi</label>
        <button data-reporte-omitir>Actualizar</button>
        <div role="tooltip">detalle al pasar el cursor</div>
        <p>Venta $24,466</p>
      </div>`;
    (document.getElementById('desde') as HTMLInputElement).value = '2026-12-01';
    (document.getElementById('rappi') as HTMLInputElement).checked = true;
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    document.head.querySelectorAll('style').forEach((s) => s.remove());
    document.documentElement.removeAttribute('data-luz');
  });

  it('lleva el encabezado de la página, la vista con sus filtros y el tema; quita botones de acción y tooltips', async () => {
    const { html } = await armarHtmlReporte(document.getElementById('vista')!, {
      vista: 'Ventas',
      generado: '14 de diciembre de 2026, 10:32',
    });
    expect(html).toMatch(/^<!DOCTYPE html><html [^>]*data-luz="noche"/);
    expect(html).toContain('<h1>Tablero de México</h1>');
    expect(html).not.toContain('Migas de pan');
    expect(html).toContain('<strong>Ventas</strong>');
    expect(html).toContain('Generado el 14 de diciembre de 2026, 10:32');
    // Los valores elegidos viajan como atributos (la copia no conserva el estado de los controles).
    expect(html).toContain('value="2026-12-01"');
    expect(html).toMatch(/id="rappi"[^>]*checked/);
    expect(html).toContain('Venta $24,466');
    expect(html).not.toContain('Actualizar');
    expect(html).not.toContain('detalle al pasar el cursor');
    // La página real no cambia.
    expect(document.querySelector('[data-reporte-omitir]')).not.toBeNull();
  });

  it('resuelve las @media con la pantalla del usuario: quedan las que se cumplen, sin envoltura', async () => {
    const s = document.createElement('style');
    s.textContent =
      '.a{color:red}@media (min-width: 1280px){.b{display:grid}}@media (min-width: 1900px){.c{display:none}}';
    document.head.appendChild(s);
    const css = await estilosDelDocumento();
    expect(css).toContain('.a');
    expect(css).toMatch(/\.b\s*\{\s*display: grid/);
    expect(css).not.toContain('@media');
    expect(css).not.toContain('.c');
  });
});
