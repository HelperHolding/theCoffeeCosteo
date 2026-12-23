import type { PedidoVista } from './contratos';
import { etiquetaOrigen } from './metricas';

/**
 * Etiqueta de pedido para pegar en el vaso o la bolsa (una por producto: el POS manda una línea por unidad).
 * Diseño aprobado por Carlos (2026-12-10, «Etiqueta bebidas.pdf»): horizontal de 80 × 50 mm (el mismo rollo de antes,
 * girado), franja de marca a la derecha («ザ・コーヒー» arriba y «the coffee.» abajo, de abajo hacia arriba), y en el
 * cuerpo: «Pedido #… • fecha • hora», el producto en grande, el tamaño, una personalización por renglón y «PARA» con
 * el canal. Sin precios. Textos tal cual los manda el POS (sin traducir). El POS no trae el nombre del cliente
 * (comprobado en la API el 2026-11-20): «Pedido» lleva los últimos 4 del ticket o la orden de Rappi.
 * Para que el diseño se respete siempre, el HTML trae un ajuste (ajustarEtiquetas) que reduce la letra de cada
 * etiqueta hasta que todo cabe, y si aun así no cabe pasa las personalizaciones a dos columnas.
 * El HTML se arma aquí (puro, probado) y la impresión vive en components/sucursales/etiqueta.tsx.
 */
export const ETIQUETA_MM = { ancho: 80, alto: 50 } as const;

/** Roboto (texto, como el diseño) y Zen Kaku Gothic New (marca de la franja). */
export const FUENTES_ETIQUETA =
  'https://fonts.googleapis.com/css2?family=Roboto:wght@400;500;700&family=Zen+Kaku+Gothic+New:wght@700;900&display=block';

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** Personalización que es el vaso o el tamaño («Regular - 440ml», «Large - 600ml»): va en su renglón aparte. */
const ES_TAMANO = /^(regular|large|grande|chica|tradicional|mediano)\b/i;

export interface DatosEtiqueta {
  /** «Pedido #7956 • 20 de Nov • 05:15 pm» (en Rappi, la orden de Rappi). */
  encabezado: string;
  producto: string;
  /** «REGULAR • 440 mL» (sin ml si el POS no lo trae). */
  tamano: string | null;
  opciones: string[];
  /** Canal: «Rappi», «Punto de Venta» o «App The Coffee». */
  para: string;
}

const MESES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];

const PARA: Record<PedidoVista['origen'], string> = {
  rappi: 'Rappi',
  mostrador: 'Punto de Venta',
  app: etiquetaOrigen.app,
  desconocido: etiquetaOrigen.desconocido,
};

function formatoTamano(t: string): string {
  const m = /^([^-–]+?)\s*[-–]\s*(\d+)\s*ml/i.exec(t);
  return m ? `${m[1].trim().toUpperCase()} • ${m[2]} mL` : t.trim().toUpperCase();
}

/** «17:15:36» → «05:15 pm». */
function hora12(h: string): string {
  const [hh, mm] = h.split(':').map(Number);
  if (!Number.isFinite(hh) || !Number.isFinite(mm)) return h.slice(0, 5);
  const h12 = hh % 12 === 0 ? 12 : hh % 12;
  return `${String(h12).padStart(2, '0')}:${String(mm).padStart(2, '0')} ${hh < 12 ? 'am' : 'pm'}`;
}

/** Una etiqueta por línea del pedido (o solo las de `indices`). */
export function datosEtiquetas(p: PedidoVista, indices?: number[]): DatosEtiqueta[] {
  const cuales = indices ?? p.lineas.map((_, i) => i);
  const [, mes, dia] = p.fecha.split('-').map(Number);
  const numero = p.origen === 'rappi' ? (p.numeroPedidoRappi ?? String(p.id)) : String(p.id).slice(-4);
  const encabezado = `Pedido #${numero} • ${dia} de ${MESES[mes - 1] ?? ''} • ${hora12(p.hora)}`;
  return cuales
    .filter((i) => p.lineas[i])
    .map((i) => {
      const l = p.lineas[i];
      const tamano = l.customs.find((c) => ES_TAMANO.test(c.nombre))?.nombre ?? null;
      return {
        encabezado,
        producto: l.nombre,
        tamano: tamano ? formatoTamano(tamano) : null,
        opciones: l.customs.map((c) => c.nombre).filter((n) => n !== tamano),
        para: PARA[p.origen] ?? etiquetaOrigen.desconocido,
      };
    });
}

/**
 * Reduce la letra de cada etiqueta (variable --k, de 1 a 0.72) hasta que nada se salga; si a 0.72 todavía no cabe,
 * pasa las personalizaciones a dos columnas y vuelve a probar. Solo la lista puede recortarse (encabezado, producto,
 * tamaño y «PARA» siempre quedan visibles): si ni así cabe, las últimas personalizaciones se cambian por «+N más (ver
 * el pedido)» para que nunca falte algo sin aviso. Corre al cargar, cuando llegan las fuentes y antes de imprimir; cada
 * vez parte de la lista original.
 */
const AJUSTE = `
window.ajustarEtiquetas = function () {
  var etiquetas = document.querySelectorAll('.et');
  for (var i = 0; i < etiquetas.length; i++) {
    var et = etiquetas[i];
    var cuerpo = et.querySelector('.cu');
    var lista = et.querySelector('ul');
    if (lista.dataset.original === undefined) lista.dataset.original = lista.innerHTML;
    lista.innerHTML = lista.dataset.original;
    var listaSale = function () { return lista.scrollHeight > lista.clientHeight + 0.5; };
    var sale = function () {
      if (cuerpo.scrollHeight > cuerpo.clientHeight + 0.5 || listaSale()) return true;
      var anchos = cuerpo.querySelectorAll('.en, h1, li, .tm, .pa');
      for (var j = 0; j < anchos.length; j++) if (anchos[j].scrollWidth > anchos[j].clientWidth + 0.5) return true;
      return false;
    };
    et.classList.remove('dos');
    for (var vuelta = 0; vuelta < 2; vuelta++) {
      var k = 1;
      et.style.setProperty('--k', '1');
      while (sale() && k > 0.72) {
        k = Math.round((k - 0.04) * 100) / 100;
        et.style.setProperty('--k', String(k));
      }
      if (!sale() || lista.children.length < 2) break;
      et.classList.add('dos');
    }
    var mas = null;
    var quitadas = 0;
    while (listaSale()) {
      var ultima = mas ? mas.previousElementSibling : lista.lastElementChild;
      if (!ultima || (!mas && lista.children.length < 2)) break;
      lista.removeChild(ultima);
      quitadas++;
      if (!mas) {
        mas = document.createElement('li');
        mas.className = 'mas';
        lista.appendChild(mas);
      }
      mas.textContent = '+' + quitadas + ' más (ver el pedido)';
    }
  }
};
window.ajustarEtiquetas();
if (document.fonts && document.fonts.ready) document.fonts.ready.then(window.ajustarEtiquetas);`;

export function htmlEtiquetas(etiquetas: DatosEtiqueta[]): string {
  const { ancho, alto } = ETIQUETA_MM;
  const una = (e: DatosEtiqueta) => `
<section class="et">
  <div class="cu">
    <p class="en">${esc(e.encabezado)}</p>
    <h1>${esc(e.producto)}</h1>
    ${e.tamano ? `<p class="tm">${esc(e.tamano)}</p>` : ''}
    ${
      e.opciones.length
        ? `<ul>${e.opciones.map((o) => `<li>${esc(o)}</li>`).join('')}</ul>`
        : '<ul><li>Sin modificaciones</li></ul>'
    }
    <p class="pa"><span>PARA</span> ${esc(e.para)}</p>
  </div>
  <div class="fr" aria-hidden="true"><span class="jp">ザ・コーヒー</span><span class="mk">the coffee.</span></div>
</section>`;
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Etiquetas</title>
<link rel="stylesheet" href="${FUENTES_ETIQUETA}">
<style>
@page { size: ${ancho}mm ${alto}mm; margin: 0; }
* { box-sizing: border-box; margin: 0; padding: 0; }
html, body { background: #fff; color: #000; font-family: Roboto, "Helvetica Neue", Arial, sans-serif;
  -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.et { --k: 1; width: ${ancho}mm; height: ${alto}mm; display: flex; page-break-after: always; break-after: page;
  overflow: hidden; }
.et:last-of-type { page-break-after: auto; break-after: auto; }
.cu { flex: 1; min-width: 0; height: 100%; display: flex; flex-direction: column; overflow: hidden;
  padding: 2.6mm 2.6mm 2.4mm 3.2mm; }
.cu > * { flex-shrink: 0; }
.cu > ul { flex-shrink: 1; min-height: 0; overflow: hidden; }
.en { font-size: calc(2.45mm * var(--k)); white-space: nowrap; overflow: hidden; }
h1 { font-weight: 700; font-size: calc(6.6mm * var(--k)); line-height: 1.08; letter-spacing: -0.05mm;
  margin-top: calc(1.6mm * var(--k)); overflow-wrap: anywhere; }
.tm { font-weight: 700; font-size: calc(2.75mm * var(--k)); margin-top: calc(1.9mm * var(--k)); white-space: nowrap;
  overflow: hidden; }
ul { list-style: none; display: flex; flex-direction: column; gap: calc(1.25mm * var(--k));
  margin-top: calc(1.6mm * var(--k)); font-weight: 700; font-size: calc(2.75mm * var(--k)); line-height: 1.15; }
.dos ul { display: grid; grid-template-columns: 1fr 1fr; column-gap: 2mm; }
li { overflow-wrap: anywhere; }
.mas { font-weight: 500; font-style: italic; }
.pa { margin-top: auto; padding-top: calc(1.4mm * var(--k)); font-size: calc(5.4mm * var(--k)); line-height: 1;
  white-space: nowrap; overflow: hidden; }
.pa span { font-size: calc(2.2mm * var(--k)); font-weight: 500; letter-spacing: 0.1mm; margin-right: 0.8mm; }
.fr { flex: none; width: 9.4mm; height: 100%; border-left: 0.25mm solid #000; display: flex; flex-direction: column;
  justify-content: space-between; align-items: center; padding: 2.2mm 0; }
.fr span { writing-mode: vertical-rl; text-orientation: sideways; transform: rotate(180deg); font-family: "Zen Kaku Gothic New", sans-serif;
  line-height: 1; white-space: nowrap; }
.jp { font-weight: 900; font-size: 3.1mm; letter-spacing: -0.05mm; }
.mk { font-weight: 900; font-size: 3.9mm; letter-spacing: -0.1mm; }
</style></head><body>${etiquetas.map(una).join('')}<script>${AJUSTE}</script></body></html>`;
}
