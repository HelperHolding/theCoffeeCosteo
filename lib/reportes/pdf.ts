// lib/reportes/pdf.ts
import 'server-only';
import { opcionesServidor } from '@/lib/comercializadora/exportar/pdf';
import { escalaPara } from './hoja';

/**
 * PDF de un tablero tal como se ve en pantalla. El navegador del usuario manda una copia del HTML de la vista (con sus
 * estilos y las gráficas ya dibujadas, ver lib/reportes/armar-html.ts) y aquí Chromium la imprime en vectores.
 *
 * Candados (el HTML viene del navegador, no se confía en él):
 * - sin JavaScript en la página;
 * - sin red: el navegador ya mete las fuentes y las imágenes como data:, y cualquier otra petición (otros hosts, /api,
 *   rutas internas) se aborta, así el HTML no puede usar el servidor para leer nada;
 * - tamaño máximo del HTML y ancho acotado.
 */

type Peticion = {
  url(): string;
  isInterceptResolutionHandled?(): boolean;
  abort(): Promise<void>;
  continue(): Promise<void>;
};
type Pagina = {
  setJavaScriptEnabled(v: boolean): Promise<void>;
  setRequestInterception(v: boolean): Promise<void>;
  on(evento: 'request', f: (p: Peticion) => void): unknown;
  setViewport(v: { width: number; height: number; deviceScaleFactor: number }): Promise<void>;
  setContent(html: string, o: { waitUntil: 'networkidle0'; timeout: number }): Promise<unknown>;
  pdf(o: object): Promise<Uint8Array>;
};
type Navegador = { newPage(): Promise<Pagina>; close(): Promise<void> };
export type LanzadorReporte = () => Promise<Navegador>;

export const MAX_HTML = 20 * 1024 * 1024;
export const ANCHO_MIN = 720;
export const ANCHO_MAX = 1920;

export const MENSAJE_FALLA = 'No se pudo armar el PDF. Intenta de nuevo en un momento.';

/** Ancho de la vista en pantalla, dentro de los límites; el PDF se escala para que quepa entera en la hoja. */
export const anchoSeguro = (ancho: unknown) => {
  const n = typeof ancho === 'number' && Number.isFinite(ancho) ? Math.round(ancho) : 1280;
  return Math.min(ANCHO_MAX, Math.max(ANCHO_MIN, n));
};
export { escalaPara };

/** Solo data: (fuentes e imágenes ya incrustadas por el navegador). */
export const permitida = (url: string) => url.startsWith('data:') || url === 'about:blank';

/** Quita scripts y manejadores en línea: la página ya va sin JavaScript, esto es una segunda barrera. */
export function limpiarHtml(html: string) {
  return html
    .replace(/<script\b[\s\S]*?<\/script\s*>/gi, '')
    .replace(/<script\b[^>]*\/?>/gi, '')
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/<(iframe|object|embed|frameset)\b[\s\S]*?<\/\1\s*>/gi, '')
    .replace(/<\/?(iframe|object|embed|frame|frameset|meta|link)\b[^>]*>/gi, '');
}

const escaparHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export function opcionesPdf(ancho: number, pie: string) {
  return {
    format: 'letter' as const,
    landscape: true,
    printBackground: true,
    scale: escalaPara(ancho),
    // Sin margen de página: el relleno del body hace de margen y lleva el fondo del tema (lib/reportes/hoja.ts).
    margin: { top: 0, bottom: 0, left: 0, right: 0 },
    displayHeaderFooter: true,
    headerTemplate: '<span></span>',
    footerTemplate: `<div style="font-size:8px;color:#888;width:100%;padding:0 10mm 4mm;display:flex;justify-content:space-between;font-family:sans-serif"><span>${escaparHtml(pie)}</span><span><span class="pageNumber"></span> / <span class="totalPages"></span></span></div>`,
  };
}

const lanzarReal: LanzadorReporte = async () => {
  const puppeteer = (await import('puppeteer-core')).default;
  const local = process.env.CHROMIUM_PATH;
  if (local)
    return (await puppeteer.launch({ executablePath: local, headless: 'shell' })) as unknown as Navegador;
  const chromium = (await import('@sparticuz/chromium')).default;
  return (await puppeteer.launch(
    await opcionesServidor(chromium, (o) => puppeteer.defaultArgs(o)),
  )) as unknown as Navegador;
};

export async function reporteAPdf(
  entrada: { html: string; ancho: number; pie: string },
  deps: { lanzar?: LanzadorReporte } = {},
): Promise<Uint8Array> {
  const ancho = anchoSeguro(entrada.ancho);
  const html = limpiarHtml(entrada.html);
  let nav: Navegador | null = null;
  try {
    nav = await (deps.lanzar ?? lanzarReal)();
    const pagina = await nav.newPage();
    await pagina.setJavaScriptEnabled(false);
    await pagina.setRequestInterception(true);
    pagina.on('request', (p) => {
      if (p.isInterceptResolutionHandled?.()) return;
      void (permitida(p.url()) ? p.continue() : p.abort()).catch(() => {});
    });
    await pagina.setViewport({ width: ancho, height: 900, deviceScaleFactor: 1 });
    await pagina.setContent(html, { waitUntil: 'networkidle0', timeout: 30_000 });
    return await pagina.pdf(opcionesPdf(ancho, entrada.pie));
  } catch (e) {
    // El detalle solo va al registro; al usuario, un mensaje fijo.
    console.error('[reportes] pdf', e instanceof Error ? e.message : e);
    throw new Error(MENSAJE_FALLA);
  } finally {
    await nav?.close().catch(() => {});
  }
}

/** Nombre de archivo sin caracteres que rompan la cabecera; el acento va en filename*. */
export function cabeceraArchivo(nombre: string) {
  const limpio =
    nombre
      .replace(/[\r\n"\\/:*?<>|]+/g, ' ')
      .trim()
      .slice(0, 150) || 'Reporte';
  const archivo = limpio.toLowerCase().endsWith('.pdf') ? limpio : `${limpio}.pdf`;
  const ascii = archivo.normalize('NFD').replace(/[^\x20-\x7e]/g, '');
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(archivo)}`;
}
