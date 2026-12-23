// tests/comercializadora/alerta-stock-ruta.test.ts
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('server-only', () => ({}));
const m = vi.hoisted(() => ({ correr: vi.fn(), cliente: vi.fn((): object | null => ({})) }));
vi.mock('@/lib/comercializadora/alertaStockEnvio', () => ({ correrAlertaStock: m.correr, depsReales: () => ({}) }));
vi.mock('@/lib/sucursales/corte-servidor', () => ({ clienteServicio: m.cliente }));
import { GET } from '@/app/api/comercializadora/alerta-stock/route';

const req = (q = '', auth = 'Bearer secreto-cron') => new Request(`http://x/api/comercializadora/alerta-stock${q}`, { headers: auth ? { Authorization: auth } : {} });

describe('ruta del correo de la alerta de stock', () => {
  beforeEach(() => { vi.stubEnv('CRON_SECRET', 'secreto-cron'); m.correr.mockReset(); m.cliente.mockReset(); m.cliente.mockReturnValue({}); });
  it('sin el secreto del cron: 401 y no corre', async () => {
    expect((await GET(req('', 'Bearer otro'))).status).toBe(401);
    vi.stubEnv('CRON_SECRET', '');
    expect((await GET(req())).status).toBe(401);
    expect(m.correr).not.toHaveBeenCalled();
  });
  it('sin llave de servicio: 503', async () => {
    m.cliente.mockReturnValue(null);
    expect((await GET(req())).status).toBe(503);
  });
  it('corre y pasa forzar y simular de la URL', async () => {
    m.correr.mockResolvedValue({ correos: [], conteo: null });
    const r = await GET(req('?forzar=1&simular=1'));
    expect(r.status).toBe(200);
    expect(m.correr.mock.calls[0][1]).toEqual({ forzar: true, simular: true });
  });
  it('si la corrida truena: 500 genérico, sin el detalle', async () => {
    m.correr.mockRejectedValue(new Error('detalle interno'));
    const r = await GET(req());
    expect(r.status).toBe(500);
    expect(await r.text()).not.toContain('detalle interno');
  });
  it('el cron de Vercel la llama a las 13:00 UTC (07:00 CDMX) de lunes a sábado', () => {
    const v = JSON.parse(readFileSync('vercel.json', 'utf8')) as { crons: { path: string; schedule: string }[] };
    expect(v.crons).toContainEqual({ path: '/thecoffee/api/comercializadora/alerta-stock', schedule: '0 13 * * 1-6' });
  });
});
