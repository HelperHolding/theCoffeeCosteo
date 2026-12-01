// tests/comercializadora/alerta-stock-envio.test.ts
import { describe, expect, it, vi } from 'vitest';
vi.mock('server-only', () => ({}));
import { correrAlertaStock, type DepsAlerta } from '@/lib/comercializadora/alertaStockEnvio';
import type { FilaAlerta } from '@/lib/comercializadora/alertaStock';

const fila = (o: Partial<FilaAlerta>): FilaAlerta => ({
  nivel: 'agotado', sku: 'A', nombre: 'Vaso', estatus: 'Compra Recurrente', proveedor: 'P', categoria: 'DES', disponible: 0, faltante: 0,
  ventaDiaria: 1, dias: 0, enCamino: 0, llega: null, llegaTarde: false, llegaAtrasada: false, minimo: 5, maximo: 10, bajoMinimo: true,
  pedir: 10, monto: 100, sinCosto: false, ...o,
});
const alerta = (filas: FilaAlerta[]) => ({
  alerta: { filas, conteo: { agotado: filas.filter((f) => f.nivel === 'agotado').length, porAgotarse: 0, pedir: filas.filter((f) => f.nivel === 'pedir').length, vigilar: 0 }, montoPedir: 100 },
  ultimaSync: '2026-11-30T12:50:00Z', maxEdadSyncHoras: 2, sinMinimos: false, ventaPlan: null, hoy: '2026-11-30',
});
function deps(o: Partial<DepsAlerta> & { cfg?: unknown } = {}) {
  const d = {
    ahora: () => new Date('2026-11-30T13:00:00Z'),
    config: vi.fn(async () => o.cfg ?? { alerta_stock: { activo: true, compras: ['c@x.com'], ventas: ['c@x.com', 'v@x.com'] }, auto: { correos: ['ti@x.com'] } }),
    leer: vi.fn(async () => alerta([fila({})])),
    enviadoHoy: vi.fn(async () => false),
    fallaAnterior: vi.fn(async () => false),
    enviar: vi.fn(async () => 'enviado' as const),
    bitacora: vi.fn(async () => {}),
    ...o,
  };
  return d as typeof d & DepsAlerta;
}

describe('corrida del correo de la alerta', () => {
  it('apagado: no lee, no envía, no escribe bitácora', async () => {
    const d = deps({ cfg: { alerta_stock: { activo: false, compras: ['c@x.com'], ventas: [] } } });
    expect((await correrAlertaStock(d)).omitida).toBe('El correo diario está apagado en Configuración.');
    expect(d.leer).not.toHaveBeenCalled();
    expect(d.bitacora).not.toHaveBeenCalled();
  });
  it('sin configuración guardada está apagado (los destinatarios iniciales no reciben hasta prenderlo)', async () => {
    const d = deps({ cfg: {} });
    expect((await correrAlertaStock(d)).omitida).toBe('El correo diario está apagado en Configuración.');
  });
  it('manda compras a su lista y ventas solo a quien no está en compras; registra ok', async () => {
    const d = deps();
    const r = await correrAlertaStock(d);
    expect(d.enviar).toHaveBeenCalledTimes(2);
    expect(vi.mocked(d.enviar).mock.calls[0][0]).toEqual(['c@x.com']);
    expect(vi.mocked(d.enviar).mock.calls[1][0]).toEqual(['v@x.com']);
    expect(r.correos.map((c) => [c.tipo, c.para, c.resultado])).toEqual([['compras', 1, 'enviado'], ['ventas', 1, 'enviado']]);
    expect(vi.mocked(d.bitacora).mock.calls[0][0]).toMatchObject({ ok: true, error: null });
  });
  it('ya se envió hoy: se omite; forzar lo vuelve a mandar', async () => {
    const d = deps({ enviadoHoy: vi.fn(async () => true) });
    expect((await correrAlertaStock(d)).omitida).toBe('Ya se envió hoy.');
    expect(d.enviar).not.toHaveBeenCalled();
    await correrAlertaStock(d, { forzar: true });
    expect(d.enviar).toHaveBeenCalled();
  });
  it('simular: arma los correos aunque esté apagado, no envía ni escribe bitácora', async () => {
    const d = deps({ cfg: { alerta_stock: { activo: false, compras: ['c@x.com'], ventas: [] } } });
    const r = await correrAlertaStock(d, { simular: true });
    expect(r.correos.map((c) => c.resultado)).toEqual(['simulado']);
    expect(d.enviar).not.toHaveBeenCalled();
    expect(d.bitacora).not.toHaveBeenCalled();
  });
  it('nada urgente: no se envía, pero la corrida queda ok (no se repite en el día)', async () => {
    const d = deps({ leer: vi.fn(async () => alerta([])) });
    const r = await correrAlertaStock(d);
    expect(r.correos).toEqual([]);
    expect(vi.mocked(d.bitacora).mock.calls[0][0]).toMatchObject({ ok: true });
  });
  it('correo no configurado: queda no ok, sin aviso si la anterior salió bien', async () => {
    const d = deps({ enviar: vi.fn(async () => 'no-configurado' as const) });
    await correrAlertaStock(d);
    expect(vi.mocked(d.bitacora).mock.calls[0][0]).toMatchObject({ ok: false });
    expect(d.enviar).toHaveBeenCalledTimes(2); // los dos correos; ningún aviso
  });
  it('segunda falla seguida: avisa una vez a auto.correos', async () => {
    const enviar = vi.fn(async (para: string[], _asunto: string, _html: string) => (para[0] === 'ti@x.com' ? 'enviado' as const : 'fallo' as const));
    const d = deps({ enviar, fallaAnterior: vi.fn(async () => true) });
    await correrAlertaStock(d);
    const aviso = enviar.mock.calls.find((c) => c[0][0] === 'ti@x.com');
    expect(aviso?.[1]).toBe('⚠ El correo de la alerta de stock falló 2 veces seguidas');
  });
  it('si la lectura truena: bitácora con el error y se relanza', async () => {
    const d = deps({ leer: vi.fn(async () => { throw new Error('motor caído'); }) });
    await expect(correrAlertaStock(d)).rejects.toThrow('motor caído');
    expect(vi.mocked(d.bitacora).mock.calls[0][0]).toMatchObject({ ok: false, error: 'motor caído' });
  });
});
