// tests/comercializadora/alerta-stock-envio.test.ts
import { describe, expect, it, vi } from 'vitest';
vi.mock('server-only', () => ({}));
import { correrAlertaStock, type DepsAlerta } from '@/lib/comercializadora/alertaStockEnvio';
import type { DatosCorreo } from '@/lib/comercializadora/alertaStockCorreo';
import { datosCorreo } from './correo-fixture';

const conAlerta = (): DatosCorreo => datosCorreo([{ sku: 'A', inventario: 0, pedir: 10 }]);
const sinAlerta = (): DatosCorreo => datosCorreo([]);
const libre = { ok: false, enCurso: false, enviadosA: [] as string[] };
function deps(o: Partial<DepsAlerta> & { cfg?: unknown } = {}) {
  const d = {
    ahora: () => new Date('2026-11-30T13:00:00Z'),
    config: vi.fn(async () => o.cfg ?? { alerta_stock: { activo: true, compras: ['c@x.com'], ventas: ['c@x.com', 'v@x.com'] }, auto: { correos: ['ti@x.com'] } }),
    leer: vi.fn(async () => conAlerta()),
    estadoHoy: vi.fn(async () => libre),
    iniciar: vi.fn(async () => 7),
    fallaAnterior: vi.fn(async () => false),
    enviar: vi.fn(async (_para: string[], _asunto: string, _html: string) => 'enviado' as const),
    bitacora: vi.fn(async () => {}),
    ...o,
  };
  return d as typeof d & DepsAlerta;
}
const cierre = (d: DepsAlerta) => vi.mocked(d.bitacora).mock.calls[0];

describe('corrida del correo de la alerta', () => {
  it('apagado: no lee, no envía, no escribe bitácora', async () => {
    const d = deps({ cfg: { alerta_stock: { activo: false, compras: ['c@x.com'], ventas: [] } } });
    expect((await correrAlertaStock(d)).omitida).toBe('El correo diario está apagado en Configuración.');
    expect(d.leer).not.toHaveBeenCalled();
    expect(d.iniciar).not.toHaveBeenCalled();
    expect(d.bitacora).not.toHaveBeenCalled();
  });
  it('sin configuración guardada está apagado (los destinatarios iniciales no reciben hasta prenderlo)', async () => {
    const d = deps({ cfg: {} });
    expect((await correrAlertaStock(d)).omitida).toBe('El correo diario está apagado en Configuración.');
  });
  it('manda compras a su lista y ventas solo a quien no está en compras; registra ok en la fila abierta', async () => {
    const d = deps();
    const r = await correrAlertaStock(d);
    expect(d.enviar).toHaveBeenCalledTimes(2);
    expect(vi.mocked(d.enviar).mock.calls[0][0]).toEqual(['c@x.com']);
    expect(vi.mocked(d.enviar).mock.calls[1][0]).toEqual(['v@x.com']);
    expect(r.correos.map((c) => [c.tipo, c.para, c.resultado, c.enviadosA])).toEqual([['compras', 1, 'enviado', ['c@x.com']], ['ventas', 1, 'enviado', ['v@x.com']]]);
    expect(cierre(d)[0]).toBe(7);
    expect(cierre(d)[1]).toMatchObject({ ok: true, error: null });
  });
  it('abre la corrida en la bitácora antes de leer (una segunda corrida simultánea la ve)', async () => {
    const orden: string[] = [];
    const d = deps({ iniciar: vi.fn(async () => { orden.push('iniciar'); return 7; }), leer: vi.fn(async () => { orden.push('leer'); return conAlerta(); }) });
    await correrAlertaStock(d);
    expect(orden).toEqual(['iniciar', 'leer']);
  });
  it('ya se envió hoy: se omite; forzar lo vuelve a mandar', async () => {
    const d = deps({ estadoHoy: vi.fn(async () => ({ ...libre, ok: true })) });
    expect((await correrAlertaStock(d)).omitida).toBe('Ya se envió hoy.');
    expect(d.enviar).not.toHaveBeenCalled();
    await correrAlertaStock(d, { forzar: true });
    expect(d.enviar).toHaveBeenCalled();
  });
  it('otra corrida en curso (cron entregado dos veces): se omite sin abrir fila ni enviar', async () => {
    const d = deps({ estadoHoy: vi.fn(async () => ({ ...libre, enCurso: true })) });
    expect((await correrAlertaStock(d)).omitida).toBe('Hay otra corrida en curso.');
    expect(d.iniciar).not.toHaveBeenCalled();
    expect(d.enviar).not.toHaveBeenCalled();
  });
  it('reintento el mismo día tras una falla parcial: solo a quien no lo recibió', async () => {
    const d = deps({
      cfg: { alerta_stock: { activo: true, compras: ['a@x.com', 'b@x.com'], ventas: ['v@x.com'] } },
      estadoHoy: vi.fn(async () => ({ ...libre, enviadosA: ['a@x.com', 'v@x.com'] })),
    });
    await correrAlertaStock(d);
    expect(vi.mocked(d.enviar).mock.calls.map((c) => c[0])).toEqual([['b@x.com']]);
  });
  it('envía y registra por destinatario: si uno falla, los demás quedan como enviados', async () => {
    const enviar = vi.fn(async (para: string[], _a: string, _h: string) => (para[0] === 'b@x.com' ? 'fallo' as const : 'enviado' as const));
    const d = deps({ enviar, cfg: { alerta_stock: { activo: true, compras: ['a@x.com', 'b@x.com'], ventas: [] } } });
    const r = await correrAlertaStock(d);
    expect(r.correos[0]).toMatchObject({ tipo: 'compras', para: 2, resultado: 'fallo', enviadosA: ['a@x.com'] });
    expect(cierre(d)[1]).toMatchObject({ ok: false });
  });
  it('si no se puede leer la bitácora del día: no envía (falla cerrada)', async () => {
    const d = deps({ estadoHoy: vi.fn(async () => { throw new Error('bitácora ilegible'); }) });
    await expect(correrAlertaStock(d)).rejects.toThrow('bitácora ilegible');
    expect(d.enviar).not.toHaveBeenCalled();
  });
  it('simular: arma los correos aunque esté apagado, no envía ni escribe bitácora', async () => {
    const d = deps({ cfg: { alerta_stock: { activo: false, compras: ['c@x.com'], ventas: [] } } });
    const r = await correrAlertaStock(d, { simular: true });
    expect(r.correos.map((c) => c.resultado)).toEqual(['simulado']);
    expect(d.enviar).not.toHaveBeenCalled();
    expect(d.iniciar).not.toHaveBeenCalled();
    expect(d.bitacora).not.toHaveBeenCalled();
  });
  it('nada urgente: no se envía, pero la corrida queda ok (no se repite en el día)', async () => {
    const d = deps({ leer: vi.fn(async () => sinAlerta()) });
    const r = await correrAlertaStock(d);
    expect(r.correos).toEqual([]);
    expect(cierre(d)[1]).toMatchObject({ ok: true });
  });
  it('correo no configurado: queda no ok, sin aviso si la anterior salió bien', async () => {
    const d = deps({ enviar: vi.fn(async () => 'no-configurado' as const) });
    await correrAlertaStock(d);
    expect(cierre(d)[1]).toMatchObject({ ok: false });
    expect(d.enviar).toHaveBeenCalledTimes(2); // un destinatario por correo; ningún aviso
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
    expect(cierre(d)[1]).toMatchObject({ ok: false, error: 'motor caído' });
  });
});
