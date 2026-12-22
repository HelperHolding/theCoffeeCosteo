import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
const leer = vi.fn();
const pdf = vi.fn();
const sesion = vi.fn();
vi.mock('@/lib/supabase/sesion', () => ({ sesionComercializadora: (...a: unknown[]) => sesion(...a) }));
vi.mock('@/lib/comercializadora/fechas', async (o) => ({ ...(await o<object>()), hoyCdmx: () => '2026-11-18' }));
vi.mock('@/lib/comercializadora/abasto/armar', () => ({ leerAbasto: (...a: unknown[]) => leer(...a) }));
vi.mock('@/lib/comercializadora/exportar/pdf', () => ({ htmlAPdf: (...a: unknown[]) => pdf(...a), MENSAJE_FALLA_PDF: 'No se pudo generar el PDF. Baja el HTML.' }));

import { GET } from '@/app/(comercializadora)/comercializadora/abasto-vs-venta/descargar/route';

const datos = { ok: true, datos: { semana: '2026-11-09', aviso: null, venta: 100, surtido: null, k: null, choque: { ok: true, datos: { filas: [], conteo: [], sinDetalle: [] } } } };
const url = (q: string) => new Request(`http://x/comercializadora/abasto-vs-venta/descargar?${q}`);

describe('ruta de descarga de Abasto vs Venta', () => {
  beforeEach(() => { leer.mockReset(); pdf.mockReset(); sesion.mockResolvedValue({ db: {} }); });
  it('lee la semana de la URL (sin forzar) y entrega cada formato con su nombre', async () => {
    leer.mockResolvedValue(datos);
    pdf.mockResolvedValue(new Uint8Array([37, 80, 68, 70]));
    for (const [f, tipo] of [['html', 'text/html'], ['xlsx', 'spreadsheetml'], ['csv', 'text/csv'], ['pdf', 'application/pdf']] as const) {
      const r = await GET(url(`semana=2026-11-09&formato=${f}`));
      expect(r.status).toBe(200);
      expect(r.headers.get('Content-Type')).toContain(tipo);
      expect(r.headers.get('Content-Disposition')).toBe(`attachment; filename="abasto-vs-venta-2026-11-09.${f}"`);
    }
    expect(leer).toHaveBeenCalledWith({}, '2026-11-09', '2026-11-18', false);
  });
  it('si el reporte falla, 502 con su mensaje; si Chromium falla, el mensaje fijo; sin sesión, 401', async () => {
    leer.mockResolvedValueOnce({ ok: false, error: 'Zoho no respondió' });
    let r = await GET(url('semana=2026-11-09&formato=html'));
    expect(r.status).toBe(502);
    expect(await r.text()).toBe('Zoho no respondió');
    leer.mockResolvedValue(datos);
    pdf.mockRejectedValueOnce(new Error('crash'));
    r = await GET(url('semana=2026-11-09&formato=pdf'));
    expect(r.status).toBe(502);
    expect(await r.text()).toBe('No se pudo generar el PDF. Baja el HTML.');
    sesion.mockRejectedValueOnce(new Error('Tu sesión venció'));
    expect((await GET(url('formato=html'))).status).toBe(401);
  });
});
