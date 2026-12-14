// lib/reportes/armar-html.ts
/**
 * Copia de la vista en pantalla como un documento HTML suelto, listo para que el servidor lo imprima en PDF
 * (lib/reportes/pdf.ts, que lo abre sin JavaScript y sin red). Lleva exactamente lo que el usuario está viendo: los
 * filtros elegidos, las gráficas ya dibujadas y el tema (claro u oscuro). Solo corre en el navegador.
 *
 * - Estilos: las reglas de las hojas del portal, con las fuentes incrustadas como data: (el servidor no sale a la red).
 * - Lienzos (el mapa de MapLibre): se cambian por su imagen.
 * - Listas con scroll: se abren completas para que el PDF no corte filas.
 * - Imágenes: se incrustan como data:; la que no se pueda leer queda con su texto alternativo.
 * - Fuera del PDF: botones de acción marcados con data-reporte-omitir, tooltips y controles del mapa.
 */

export type MetaReporte = {
  /** Vista elegida («Ventas», «Consumo»…), va bajo el encabezado de la página. */
  vista: string;
  /** Encabezado de la página que se copia arriba del reporte (por omisión, el de la página: header.encabezado). */
  encabezado?: Element | null;
  /** Fecha y hora de la descarga, ya con formato. */
  generado: string;
};

import { altoHojaPara, rellenoPara } from './hoja';

const MAX_FUENTES = 4 * 1024 * 1024;
const MAX_IMAGENES = 120;

const escapar = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const aDataUrl = (b: Blob) =>
  new Promise<string>((ok, mal) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result));
    r.onerror = () => mal(r.error);
    r.readAsDataURL(b);
  });

async function leerComoDataUrl(url: string, presupuesto?: { restante: number }) {
  const r = await fetch(url, { credentials: 'same-origin' });
  if (!r.ok) throw new Error(String(r.status));
  const b = await r.blob();
  if (presupuesto) {
    if (b.size > presupuesto.restante) throw new Error('sin presupuesto');
    presupuesto.restante -= b.size;
  }
  return aDataUrl(b);
}

type ReglaConHijas = CSSRule & { cssRules?: CSSRuleList };

/**
 * Una regla como texto. Las @media se resuelven con las condiciones de la pantalla del usuario (matchMedia): las que se
 * cumplen quedan sin envoltura y las demás se quitan. Así el PDF, que tiene otro ancho de hoja, usa el mismo acomodo
 * que la pantalla (columnas, tamaños) y no el de papel. Las fuentes de @font-face se marcan para incrustarlas.
 */
function serializar(regla: ReglaConHijas, base: string, fuentes: Map<string, string>): string {
  if (typeof CSSMediaRule !== 'undefined' && regla instanceof CSSMediaRule) {
    const condicion = regla.conditionText || regla.media.mediaText;
    if (!window.matchMedia(condicion).matches) return '';
    return Array.from(regla.cssRules)
      .map((r) => serializar(r as ReglaConHijas, base, fuentes))
      .join('\n');
  }
  if (typeof CSSImportRule !== 'undefined' && regla instanceof CSSImportRule) {
    try {
      const hoja = regla.styleSheet;
      if (!hoja || !window.matchMedia(regla.media.mediaText || 'all').matches) return '';
      return Array.from(hoja.cssRules)
        .map((r) => serializar(r as ReglaConHijas, hoja.href ?? base, fuentes))
        .join('\n');
    } catch {
      return '';
    }
  }
  if (typeof CSSFontFaceRule !== 'undefined' && regla instanceof CSSFontFaceRule) {
    return regla.cssText.replace(/url\((['"]?)([^'")]+)\1\)/g, (m, _c, u: string) => {
      if (u.startsWith('data:')) return m;
      const abs = new URL(u, base).href;
      fuentes.set(abs, '');
      return `url("__FUENTE__${abs}__")`;
    });
  }
  const hijas = regla.cssRules;
  if (hijas && hijas.length) {
    const dentro = Array.from(hijas)
      .map((r) => serializar(r as ReglaConHijas, base, fuentes))
      .join('\n');
    if (typeof CSSStyleRule !== 'undefined' && regla instanceof CSSStyleRule)
      return `${regla.selectorText} { ${regla.style.cssText} ${dentro} }`;
    const preludio = regla.cssText.slice(0, regla.cssText.indexOf('{')).trim();
    return `${preludio} { ${dentro} }`;
  }
  return regla.cssText;
}

/** Reglas de todas las hojas legibles (las del portal), con las fuentes de @font-face como data:. */
export async function estilosDelDocumento(doc: Document = document) {
  const bloques: string[] = [];
  const fuentes = new Map<string, string>();
  for (const hoja of Array.from(doc.styleSheets)) {
    let reglas: CSSRuleList;
    try {
      reglas = hoja.cssRules;
    } catch {
      continue; // hoja de otro origen: no se puede leer
    }
    const base = hoja.href ?? doc.baseURI;
    for (const regla of Array.from(reglas)) bloques.push(serializar(regla as ReglaConHijas, base, fuentes));
  }
  const presupuesto = { restante: MAX_FUENTES };
  await Promise.all(
    [...fuentes.keys()].map(async (u) => {
      try {
        fuentes.set(u, await leerComoDataUrl(u, presupuesto));
      } catch {
        fuentes.delete(u);
      }
    }),
  );
  return bloques.join('\n').replace(/url\("__FUENTE__(.+?)__"\)/g, (_m, u: string) => {
    const d = fuentes.get(u);
    return d ? `url("${d}")` : 'url("data:,")';
  });
}

/** Ajusta la copia para papel: lienzos a imagen, valores de formularios, scroll abierto e imágenes incrustadas. */
async function prepararCopia(original: HTMLElement, copia: HTMLElement, altoHoja: number) {
  const origs = [original, ...Array.from(original.querySelectorAll<HTMLElement>('*'))];
  const copias = [copia, ...Array.from(copia.querySelectorAll<HTMLElement>('*'))];
  const imagenes: Promise<void>[] = [];
  const quitar: Element[] = [];
  const expandidos: { o: HTMLElement; extra: number }[] = [];
  origs.forEach((o, i) => {
    const c = copias[i];
    if (!c || o.tagName !== c.tagName) return;
    if (o.hasAttribute('data-reporte-omitir') || o.getAttribute('role') === 'tooltip') {
      quitar.push(c);
      return;
    }
    if (o instanceof HTMLCanvasElement) {
      const caja = o.getBoundingClientRect();
      const img = document.createElement('img');
      try {
        img.src = o.toDataURL('image/png');
      } catch {
        img.alt = 'Imagen no disponible en el PDF';
      }
      img.setAttribute(
        'style',
        `${c.getAttribute('style') ?? ''};width:${caja.width}px;height:${caja.height}px;`,
      );
      img.className = c.className;
      c.replaceWith(img);
      return;
    }
    if (o instanceof HTMLInputElement) {
      if (o.type === 'checkbox' || o.type === 'radio') {
        if (o.checked) c.setAttribute('checked', '');
        else c.removeAttribute('checked');
      } else c.setAttribute('value', o.value);
    } else if (o instanceof HTMLTextAreaElement) {
      c.textContent = o.value;
    } else if (o instanceof HTMLSelectElement) {
      Array.from(c.querySelectorAll('option')).forEach((op, j) => {
        if (o.options[j]?.selected) op.setAttribute('selected', '');
        else op.removeAttribute('selected');
      });
    } else if (o instanceof HTMLImageElement && o.currentSrc && !o.currentSrc.startsWith('data:')) {
      if (imagenes.length < MAX_IMAGENES)
        imagenes.push(
          leerComoDataUrl(o.currentSrc)
            .then((d) => {
              c.setAttribute('src', d);
              c.removeAttribute('srcset');
              c.removeAttribute('loading');
            })
            .catch(() => c.removeAttribute('src')),
        );
      else c.removeAttribute('src');
    }
    // Listas y tablas con scroll vertical: completas en el PDF.
    if (o.scrollHeight > o.clientHeight + 1 && o.clientHeight > 0) {
      const e = getComputedStyle(o);
      if (/(auto|scroll)/.test(e.overflowY)) {
        c.style.overflowY = 'visible';
        c.style.maxHeight = 'none';
        c.style.height = 'auto';
        expandidos.push({ o, extra: o.scrollHeight - o.clientHeight });
      }
    }
  });
  // Piezas (gráficas, filas, figuras) que caben en una hoja no se parten. Las tarjetas solo si ocupan menos de media hoja:
  // una tarjeta grande que no cabe en lo que queda de la hoja se parte entre sus piezas en vez de dejar la hoja vacía.
  // El alto cuenta las listas ya abiertas. Si la tarjeta sí se parte, su título no queda solo al pie.
  origs.forEach((o, i) => {
    const c = copias[i];
    if (!c || o.tagName !== c.tagName) return;
    const pieza = o.matches(PIEZAS);
    if (!pieza && !o.matches(TARJETAS)) return;
    const alto =
      o.getBoundingClientRect().height +
      expandidos.reduce((t, x) => (o === x.o || o.contains(x.o) ? t + x.extra : t), 0);
    if (alto > 0 && alto <= altoHoja * (pieza ? 0.92 : 0.45)) c.setAttribute('data-reporte-junto', '');
    else if (
      !pieza &&
      c.firstElementChild &&
      o.firstElementChild &&
      o.firstElementChild.getBoundingClientRect().height <= altoHoja * 0.15
    )
      // Solo un encabezado corto se queda pegado a lo que sigue; un bloque grande podría arrastrar media hoja.
      c.firstElementChild.setAttribute('data-reporte-titulo', '');
  });
  // Una gráfica va con su título: se junta con el contenedor más grande que la rodea dentro de su tarjeta (la tarjeta
  // completa ya se decidió arriba), que mide hasta 70 % de una hoja y no incluye otra gráfica.
  const copiaDe = new Map(origs.map((o, i) => [o, copias[i]] as const));
  const altoAbierto = (e: Element) =>
    e.getBoundingClientRect().height +
    expandidos.reduce((t, x) => (e === x.o || e.contains(x.o) ? t + x.extra : t), 0);
  const graficas = Array.from(original.querySelectorAll('svg')).filter(
    (g) => g.getBoundingClientRect().height >= 80,
  );
  for (const g of graficas) {
    let mejor: Element | null = null;
    for (let a = g.parentElement; a && a !== original; a = a.parentElement) {
      if (
        a.matches(TARJETAS) ||
        altoAbierto(a) > altoHoja * 0.7 ||
        graficas.some((x) => x !== g && a.contains(x))
      )
        break;
      mejor = a;
    }
    if (mejor) copiaDe.get(mejor as HTMLElement)?.setAttribute('data-reporte-junto', '');
  }
  for (const q of quitar) q.remove();
  copia.querySelectorAll('.maplibregl-control-container').forEach((x) => x.remove());
  await Promise.all(imagenes);
}

const PIEZAS = 'figure, table, thead, tr, li, svg';
const TARJETAS = 'section, article, .shadow-card, [class*="rounded-2xl"], [class*="rounded-xl"]';

const CSS_REPORTE = (ancho: number) => `
@page { margin: 0; }
html { margin: 0 !important; padding: 0 !important; }
body { margin: 0 auto !important; }
html { background: var(--color-paper) !important; }
body { width: ${ancho}px; box-sizing: content-box !important; padding: ${rellenoPara(ancho)} !important;
  box-decoration-break: clone; -webkit-box-decoration-break: clone;
  height: auto !important; min-height: 0 !important; background: var(--color-paper) !important; }
*, *::before, *::after { animation: none !important; transition: none !important; caret-color: transparent; }
.reporte { display: flex; flex-direction: column; gap: 20px; }
.reporte-cabecera { display: flex; flex-direction: column; gap: 12px; padding-bottom: 4px; }
.reporte-vista { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 8px 24px;
  border-top: 1px solid var(--color-line); padding-top: 12px; }
.reporte-vista strong { font-family: var(--font-display, inherit); font-size: 20px; color: var(--color-ink); }
.reporte-vista span { font-size: 12px; color: var(--color-muted-foreground); }
[data-reporte-junto] { break-inside: avoid; }
[data-reporte-titulo] { break-after: avoid; break-inside: avoid; }
h1, h2, h3, h4 { break-after: avoid; }
`;

/** El documento completo del reporte y el ancho (px) al que se ve igual que en pantalla. */
export async function armarHtmlReporte(raiz: HTMLElement, meta: MetaReporte) {
  const ancho = Math.round(raiz.getBoundingClientRect().width) || 1280;
  const copia = raiz.cloneNode(true) as HTMLElement;
  const [css] = await Promise.all([estilosDelDocumento(), prepararCopia(raiz, copia, altoHojaPara(ancho))]);

  const enc = meta.encabezado === undefined ? document.querySelector('header.encabezado') : meta.encabezado;
  const copiaEnc = enc ? (enc.cloneNode(true) as HTMLElement) : null;
  copiaEnc
    ?.querySelectorAll('[data-reporte-omitir], nav[aria-label="Migas de pan"]')
    .forEach((x) => x.remove());

  const html = document.documentElement;
  const atributos = Array.from(html.attributes)
    .map((a) => `${a.name}="${escapar(a.value)}"`)
    .join(' ');
  const cuerpo = `<div class="reporte"><div class="reporte-cabecera">${copiaEnc?.outerHTML ?? ''}<div class="reporte-vista"><strong>${escapar(meta.vista)}</strong><span>Generado el ${escapar(meta.generado)}</span></div></div>${copia.outerHTML}</div>`;
  const documento = `<!DOCTYPE html><html ${atributos}><head><title>${escapar(meta.vista)}</title><style>${css}</style><style>${CSS_REPORTE(ancho)}</style></head><body class="${escapar(document.body.className)}">${cuerpo}</body></html>`;
  return { html: documento, ancho };
}

/** gzip en el navegador (CompressionStream): el HTML con fuentes pesa varios MB y se comprime bien. */
export async function comprimir(texto: string): Promise<Blob> {
  const flujo = new Blob([texto]).stream().pipeThrough(new CompressionStream('gzip'));
  return new Response(flujo).blob();
}
