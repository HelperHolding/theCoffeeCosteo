import { beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('server-only', () => ({}));
import { sucursalesConfiguradas } from '../../lib/sucursales/config';
import { __reiniciarParaPruebas, leerVentana } from '../../lib/sucursales/datos';
import {
  __reiniciarLecturas,
  leerPedidosCompartidos,
  restoIntervalo,
  type Compartida,
} from '../../lib/sucursales/lectura';
import type { LecturaCruda } from '../../lib/sucursales/proveedor';
import { apiFalsa, pedido } from './sucursales-fixtures';

const DIA = '2026-10-21';
let t: number;
let fetchSpy: ReturnType<typeof vi.fn<typeof fetch>>;
const deps = () => ({ fetch: fetchSpy, esperar: async () => {}, ahora: () => t, token: () => 'tk' });
const aOrders = () => fetchSpy.mock.calls.filter(([u]) => String(u).includes('/order/company/')).length;
const avanzar = (ms: number) => {
  t += ms;
  vi.setSystemTime(t);
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  t = Date.parse('2026-10-21T18:00:00Z');
  vi.setSystemTime(t);
  fetchSpy = vi.fn<typeof fetch>(
    apiFalsa({
      [DIA]: [
        {
          ...pedido(DIA, '09:00:00', { paymentMethod: 'CARD', refundId: 'uuid-secreto' }),
          ...{ cliente: 'dato-ajeno' },
        },
        pedido(DIA, '09:01:00', { paymentMethod: 'RAPPI', refundId: '1234567890' }),
      ],
    }).fetch,
  );
  __reiniciarLecturas();
  return () => vi.useRealTimers();
});

describe('intervalo mínimo de 60 s con el POS', () => {
  it('la misma sucursal y día se pide una vez por minuto', async () => {
    const leer = () => leerPedidosCompartidos(612, DIA, DIA, deps());
    await Promise.all([leer(), leer()]);
    avanzar(59_000);
    await leer();
    expect(aOrders()).toBe(1);
    avanzar(1_000);
    await leer();
    expect(aOrders()).toBe(2);
    await leerPedidosCompartidos(612, '2026-10-20', '2026-10-20', deps());
    expect(aOrders()).toBe(3);
  });

  it('una lectura con error también espera el minuto', async () => {
    fetchSpy = vi.fn<typeof fetch>(async () => new Response('{}', { status: 401 }));
    const leer = () => leerPedidosCompartidos(612, DIA, DIA, deps());
    expect((await leer()).errores[0].codigo).toBe('credenciales-proveedor');
    avanzar(30_000);
    await leer();
    expect(aOrders()).toBe(1);
    avanzar(30_000);
    await leer();
    expect(aOrders()).toBe(2);
  });

  it('«Actualizar» (forzar) no se salta el minuto, y los datos no pasan de un minuto de viejos', async () => {
    __reiniciarParaPruebas(deps());
    const cfg = sucursalesConfiguradas.find((s) => s.companyId === 612)!;
    const l = await leerVentana(cfg, DIA, DIA);
    expect(l).toMatchObject({ estado: 'completa' });
    expect(l.pedidos).toHaveLength(2);
    avanzar(40_000);
    expect((await leerVentana(cfg, DIA, DIA, { forzar: true })).leidoEn).toBe(l.leidoEn);
    expect(aOrders()).toBe(1);
    // Volver a guardarla no le alarga la vida: vence al minuto de la lectura, no de la última consulta.
    avanzar(20_000);
    expect((await leerVentana(cfg, DIA, DIA)).leidoEn).toBe(t);
    expect(aOrders()).toBe(2);
  });

  it('leída antes de medianoche y pedida después: vence al minuto, no a los 10 de un día cerrado', async () => {
    __reiniciarParaPruebas(deps());
    const cfg = sucursalesConfiguradas.find((s) => s.companyId === 612)!;
    // 23:59:30 del 21 en Ciudad Juárez (UTC−6 en octubre).
    avanzar(Date.parse('2026-10-22T05:59:30Z') - t);
    await leerPedidosCompartidos(612, DIA, DIA, deps());
    avanzar(40_000);
    await leerVentana(cfg, DIA, DIA);
    expect(aOrders()).toBe(1);
    avanzar(20_000);
    expect((await leerVentana(cfg, DIA, DIA)).leidoEn).toBe(t);
    expect(aOrders()).toBe(2);
    // Ya leída con el día cerrado, sí dura.
    avanzar(300_000);
    await leerVentana(cfg, DIA, DIA);
    expect(aOrders()).toBe(2);
  });

  it('resto del intervalo', () => {
    expect([0, 45_000, 60_000, 90_000, -5_000].map((x) => restoIntervalo(1_000_000, 1_000_000 + x))).toEqual([
      60_000, 15_000, 0, 0, 60_000,
    ]);
  });
});

describe('caché compartida entre instancias', () => {
  const falsa = () => {
    const datos = new Map<string, string>();
    return {
      datos,
      leer: vi.fn<Compartida['leer']>(async (k) => JSON.parse(datos.get(k) ?? 'null')),
      guardar: vi.fn<Compartida['guardar']>(async (k, v) => void datos.set(k, JSON.stringify(v))),
    };
  };
  const leer = () => leerPedidosCompartidos(612, DIA, DIA, deps());

  it('otra instancia recibe la misma lectura sin volver al POS, hasta cumplir el minuto', async () => {
    const c = falsa();
    __reiniciarLecturas(c);
    const a = await leer();
    __reiniciarLecturas(c);
    avanzar(50_000);
    expect(await leer()).toEqual(a);
    expect(aOrders()).toBe(1);
    // Aunque la caché la siga entregando vencida, no se usa; y en esta instancia venció a los 10 s, no a los 60.
    avanzar(10_000);
    expect((await leer()).leidoEn).toBe(t);
    expect(aOrders()).toBe(2);
  });

  it('guarda solo lo que usa el portal: sin UUID de transacción ni campos de más', async () => {
    const c = falsa();
    __reiniciarLecturas(c);
    await leer();
    const texto = [...c.datos.values()].join();
    expect(texto).not.toContain('uuid-secreto');
    expect(texto).not.toContain('dato-ajeno');
    const v = JSON.parse(texto) as LecturaCruda;
    expect(v.registros.map((r) => r.refundId).sort()).toEqual(['1234567890', null]);
  });

  it('si falla o entrega algo raro, se lee el POS normal', async () => {
    const aviso = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const mal = async () => {
      throw new Error('caída');
    };
    const caida = { leer: vi.fn(mal), guardar: vi.fn(mal) };
    __reiniciarLecturas(caida);
    expect((await leer()).completo).toBe(true);
    // Tras un fallo se deja de usar un rato: el cierre no paga la espera en cada lectura.
    avanzar(60_000);
    expect((await leer()).completo).toBe(true);
    expect(caida.leer).toHaveBeenCalledTimes(1);
    expect(aviso).toHaveBeenCalledTimes(1);
    __reiniciarLecturas({ leer: async () => ({ leidoEn: t }), guardar: async () => {} });
    expect((await leer()).completo).toBe(true);
    expect(aOrders()).toBe(3);
    aviso.mockRestore();
  });
});
