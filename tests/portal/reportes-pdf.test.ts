import { describe, expect, it, vi } from 'vitest';
vi.mock('server-only', () => ({}));
import {
  anchoSeguro,
  cabeceraArchivo,
  escalaPara,
  limpiarHtml,
  MENSAJE_FALLA,
  opcionesPdf,
  permitida,
  reporteAPdf,
  type LanzadorReporte,
} from '@/lib/reportes/pdf';
import { ALTO_UTIL_PX, ANCHO_UTIL_PX, altoHojaPara, rellenoPara } from '@/lib/reportes/hoja';
import config from '../../next.config';

describe('PDF de los tableros: candados del servidor', () => {
  it('solo deja pasar data: (sin red: ni otros hosts ni rutas internas)', () => {
    expect(permitida('data:font/woff2;base64,AAAA')).toBe(true);
    expect(permitida('about:blank')).toBe(true);
    expect(permitida('https://portal.thecoffeemexico.com/thecoffee/api/sucursales/tablero')).toBe(false);
    expect(permitida('http://169.254.169.254/latest/meta-data')).toBe(false);
    expect(permitida('file:///etc/passwd')).toBe(false);
  });

  it('quita scripts, manejadores en línea, iframes y links aunque la página ya vaya sin JavaScript', () => {
    const sucio =
      '<div onclick="x()" class="a"><script>alert(1)</script><script src="//x/y.js"/><iframe src="https://x"></iframe><link rel="stylesheet" href="https://x/a.css"><img src="data:," onerror=\'x()\'>Venta</div>';
    const limpio = limpiarHtml(sucio);
    expect(limpio).not.toMatch(/script|onclick|onerror|iframe|<link/i);
    expect(limpio).toContain('class="a"');
    expect(limpio).toContain('Venta');
  });

  it('acota el ancho y escala la vista para que quepa a lo ancho de la hoja carta horizontal', () => {
    expect(anchoSeguro(1273.4)).toBe(1273);
    expect(anchoSeguro(100)).toBe(720);
    expect(anchoSeguro(99999)).toBe(1920);
    expect(anchoSeguro('x')).toBe(1280);
    expect(escalaPara(ANCHO_UTIL_PX)).toBe(1);
    expect(escalaPara(1273)).toBeCloseTo(ANCHO_UTIL_PX / 1273, 5);
    // Una hoja mide, en px de la vista, el alto útil entre la escala.
    expect(altoHojaPara(1273)).toBeCloseTo(ALTO_UTIL_PX / escalaPara(1273), 5);
    // 10 mm a los lados: 37.8 px de papel, más grandes en px de la vista porque luego se escalan.
    const [arriba, lados, abajo] = rellenoPara(1273).split(' ').map(parseFloat);
    expect(lados * escalaPara(1273)).toBeCloseTo((10 / 25.4) * 96, 1);
    expect(abajo).toBeGreaterThan(arriba);
  });

  it('el PDF va sin margen de página (el fondo del tema llega a la orilla) y con pie numerado y escapado', () => {
    const o = opcionesPdf(1273, 'Tablero <México>');
    expect(o).toMatchObject({ format: 'letter', landscape: true, printBackground: true });
    expect(o.margin).toEqual({ top: 0, bottom: 0, left: 0, right: 0 });
    expect(o.footerTemplate).toContain('pageNumber');
    expect(o.footerTemplate).toContain('Tablero &lt;México&gt;');
  });

  it('el nombre del archivo conserva acentos en filename* y no rompe la cabecera', () => {
    const c = cabeceraArchivo('Tablero de México - Ventas\r\n"x"/y');
    expect(c).not.toMatch(/[\r\n]/);
    expect(c).toContain('filename="Tablero de Mexico - Ventas x y.pdf"');
    expect(c).toContain(`filename*=UTF-8''${encodeURIComponent('Tablero de México - Ventas x y.pdf')}`);
  });

  it('abre la página sin JavaScript, aborta toda petición que no sea data: e imprime con la escala del ancho', async () => {
    const pasos: string[] = [];
    let alPedir: ((p: { url(): string; abort(): Promise<void>; continue(): Promise<void> }) => void) | null =
      null;
    const lanzar: LanzadorReporte = async () => ({
      newPage: async () => ({
        setJavaScriptEnabled: async (v) => void pasos.push(`js:${v}`),
        setRequestInterception: async (v) => void pasos.push(`intercepta:${v}`),
        on: (_e, f) => {
          alPedir = f;
        },
        setViewport: async (v) => void pasos.push(`ancho:${v.width}`),
        setContent: async (h) => {
          pasos.push(`script:${/<script/i.test(h)}`);
          for (const url of ['https://otro.host/x.png', 'data:image/png;base64,AA'])
            alPedir!({
              url: () => url,
              abort: async () => void pasos.push(`aborta:${url.slice(0, 5)}`),
              continue: async () => void pasos.push(`pasa:${url.slice(0, 5)}`),
            });
        },
        pdf: async (o: object) => {
          pasos.push(`escala:${(o as { scale: number }).scale.toFixed(3)}`);
          return new Uint8Array([37, 80, 68, 70]);
        },
      }),
      close: async () => void pasos.push('cerrado'),
    });
    const pdf = await reporteAPdf(
      { html: '<html><head></head><body><script>x</script>Hola</body></html>', ancho: 1273, pie: 'p' },
      { lanzar },
    );
    expect(Array.from(pdf)).toEqual([37, 80, 68, 70]);
    await new Promise((r) => setTimeout(r, 0));
    expect(pasos).toEqual([
      'js:false',
      'intercepta:true',
      'ancho:1273',
      'script:false',
      'aborta:https',
      'pasa:data:',
      `escala:${escalaPara(1273).toFixed(3)}`,
      'cerrado',
    ]);
  });

  it('si Chromium falla, cierra y responde un mensaje fijo sin detalles del servidor', async () => {
    let cerrado = false;
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const lanzar = (async () => ({
      newPage: async () => {
        throw new Error('crash en /var/task libnss3.so');
      },
      close: async () => {
        cerrado = true;
      },
    })) as unknown as LanzadorReporte;
    const e = await reporteAPdf({ html: '<p>x</p>', ancho: 1000, pie: '' }, { lanzar }).catch(
      (x: Error) => x,
    );
    expect((e as Error).message).toBe(MENSAJE_FALLA);
    expect(cerrado).toBe(true);
    log.mockRestore();
  });

  it('la ruta del PDF lleva los binarios de @sparticuz/chromium en Vercel', () => {
    expect(config.outputFileTracingIncludes?.['/api/sucursales/reporte-pdf'] ?? []).toContain(
      './node_modules/@sparticuz/chromium/bin/**/*',
    );
  });
});
