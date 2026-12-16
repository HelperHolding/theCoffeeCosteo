import { beforeEach, describe, expect, it, vi } from 'vitest';

// Sesión con el módulo Sucursales; la RPC responde `rpc` (null = error). Hoy fijo para las fechas.
const sesion = vi.hoisted(() => ({
  ok: true,
  rpc: null as unknown,
  llamadas: [] as { fn: string; args: Record<string, unknown> }[],
}));
vi.mock('server-only', () => ({}));
vi.mock('../../lib/supabase/sesion', () => ({
  accesoSucursales: async () =>
    sesion.ok
      ? {
          ok: true,
          db: {
            rpc: async (fn: string, args: Record<string, unknown>) => {
              sesion.llamadas.push({ fn, args });
              return sesion.rpc === null
                ? { data: null, error: { message: 'x' } }
                : { data: sesion.rpc, error: null };
            },
          },
          perfil: { user_id: 'u1', nombre: 'Carla', rol: 'admin' },
          companias: [612],
        }
      : { ok: false, status: 403, destino: '/', mensaje: 'No tienes acceso a Sucursales.' },
}));

import { GET } from '../../app/api/sucursales/producto-ciudad/route';
import {
  armarProductoCiudad,
  ventanasProducto,
  vistaProducto,
  type RpcProductoCiudad,
} from '../../lib/sucursales/producto-ciudad';
import { leerConsulta } from '../../lib/sucursales/tablero-fechas';
import { sucursalesDeCiudad } from '../../lib/sucursales/alcance';
import { fechasDeTablero } from '../../components/sucursales/venta-producto';

const rpc: RpcProductoCiudad = {
  clave: 'codigo:LAT',
  productos: [
    {
      clave: 'codigo:MOK',
      codigo: 'MOK',
      nombre: 'Moka',
      origen: 'mostrador',
      lineas: '20',
      importe_cent: '200000',
      sucursales: '2',
    },
    {
      clave: 'codigo:LAT',
      codigo: 'LAT',
      nombre: 'Latte',
      origen: 'mostrador',
      lineas: '5',
      importe_cent: '30000',
      sucursales: '2',
    },
    {
      clave: 'codigo:LAT',
      codigo: 'LAT',
      nombre: 'Latte',
      origen: 'rappi',
      lineas: '2',
      importe_cent: '20000',
      sucursales: '2',
    },
    {
      clave: 'codigo:LAT',
      codigo: 'LAT',
      nombre: 'Latte',
      origen: 'desconocido',
      lineas: '1',
      importe_cent: '1000',
      sucursales: '2',
    },
  ],
  dias: [
    { company_id: 513, dias: 2, incompletos: 0, comp: 2, base: 2 },
    { company_id: 514, dias: 2, incompletos: 1, comp: 2, base: 1 },
  ],
  lineas: [
    // Lo que se ve (1–2 dic) y la base (29–30 nov).
    { company_id: 513, fecha: '2026-12-01', origen: 'mostrador', lineas: 3, importe_cent: 18000 },
    { company_id: 513, fecha: '2026-12-01', origen: 'desconocido', lineas: 1, importe_cent: 1000 },
    { company_id: 513, fecha: '2026-12-02', origen: 'rappi', lineas: 2, importe_cent: 20000 },
    { company_id: 514, fecha: '2026-12-02', origen: 'mostrador', lineas: 2, importe_cent: 12000 },
    { company_id: 513, fecha: '2026-11-29', origen: 'mostrador', lineas: 4, importe_cent: 25000 },
    { company_id: 514, fecha: '2026-11-30', origen: 'mostrador', lineas: 9, importe_cent: 90000 },
  ],
};
const pedir = (q: string) => GET(new Request(`http://x/api/sucursales/producto-ciudad?${q}`));

beforeEach(() => {
  sesion.ok = true;
  sesion.rpc = rpc;
  sesion.llamadas = [];
});

describe('ruta de venta por producto', () => {
  it('solo tableros de ciudad, con producto y fechas válidas', async () => {
    expect((await pedir('dia=2026-12-01')).status).toBe(404);
    expect((await pedir('ciudad=monterrey')).status).toBe(404);
    expect((await pedir('ciudad=guadalajara&clave=')).status).toBe(400);
    expect((await pedir(`ciudad=guadalajara&clave=${'x'.repeat(301)}`)).status).toBe(400);
    expect((await pedir('ciudad=guadalajara&dia=2999-01-01')).status).toBe(400);
    expect((await pedir('ciudad=guadalajara&desde=2026-12-02&hasta=2026-12-01')).status).toBe(400);
    expect(sesion.llamadas).toEqual([]);
    sesion.ok = false;
    expect((await pedir('ciudad=guadalajara')).status).toBe(403);
  });

  it('un día se compara con el mismo día de la semana anterior y la RPC va con la sesión', async () => {
    const r = await pedir('ciudad=guadalajara&dia=2026-12-01&clave=codigo:LAT');
    expect(r.status).toBe(200);
    expect(sesion.llamadas).toEqual([
      {
        fn: 'sucursales_ciudad_producto',
        args: {
          p_ciudad: 'guadalajara',
          p_desde: '2026-12-01',
          p_hasta: '2026-12-01',
          p_clave: 'codigo:LAT',
          p_comp_desde: '2026-12-01',
          p_comp_hasta: '2026-12-01',
          p_base_desde: '2026-11-24',
          p_base_hasta: '2026-11-24',
        },
      },
    ]);
    const d = await r.json();
    expect(d.sucursales).toHaveLength(11);
    expect(d.productos.map((p: { clave: string }) => p.clave)).toEqual(['codigo:MOK', 'codigo:LAT']);
    sesion.rpc = null;
    expect((await pedir('ciudad=guadalajara')).status).toBe(503);
  });
});

describe('ventanas', () => {
  const consulta = (q: string) => {
    const c = leerConsulta(new URLSearchParams(q), '2026-12-15', '2026-12-16');
    if ('error' in c) throw new Error(c.error);
    return c;
  };
  it('hoy sin cambio; un rango cerrado contra los mismos días antes; con hoy, solo los cerrados', () => {
    expect(ventanasProducto(consulta(''), '2026-12-16')).toEqual({
      modo: 'vivo',
      desde: '2026-12-16',
      hasta: '2026-12-16',
      comparacion: null,
    });
    expect(ventanasProducto(consulta('desde=2026-12-01&hasta=2026-12-07'), '2026-12-16').comparacion).toEqual(
      {
        desde: '2026-12-01',
        hasta: '2026-12-07',
        baseDesde: '2026-11-24',
        baseHasta: '2026-11-30',
      },
    );
    expect(ventanasProducto(consulta('desde=2026-12-14&hasta=2026-12-16'), '2026-12-16').comparacion).toEqual(
      {
        desde: '2026-12-14',
        hasta: '2026-12-15',
        baseDesde: '2026-12-12',
        baseHasta: '2026-12-13',
      },
    );
    expect(
      ventanasProducto(consulta('desde=2026-12-16&hasta=2026-12-16'), '2026-12-16').comparacion,
    ).toBeNull();
  });
  it('las fechas del tablero pasan tal cual a la ruta', () => {
    expect(fechasDeTablero({ modo: 'vivo' })).toBe('');
    expect(fechasDeTablero({ modo: 'dia', fecha: '2026-12-01' })).toBe('&dia=2026-12-01');
    expect(
      fechasDeTablero({ modo: 'rango', rango: { desde: '2026-12-01', hasta: '2026-12-07' } } as Parameters<
        typeof fechasDeTablero
      >[0]),
    ).toBe('&desde=2026-12-01&hasta=2026-12-07');
  });
});

describe('vista del producto', () => {
  const d = armarProductoCiudad(
    rpc,
    {
      modo: 'rango',
      desde: '2026-12-01',
      hasta: '2026-12-02',
      comparacion: {
        desde: '2026-12-01',
        hasta: '2026-12-02',
        baseDesde: '2026-11-29',
        baseHasta: '2026-11-30',
      },
    },
    sucursalesDeCiudad('guadalajara'),
    'ahora',
  );

  it('suma lo que se ve, compara solo las sucursales con todos los días y ordena por venta', () => {
    const v = vistaProducto(d, 'todos');
    expect(v.producto?.nombre).toBe('Latte');
    expect([v.venta, v.unidades, v.conVenta, v.total, v.sinOrigen]).toEqual([51000, 8, 2, 11, 1000]);
    // 514 no tiene un día de la base: solo 513 compara (39,000 contra 25,000). La venta sin origen cuenta en «Todo».
    expect(v.cambio).toEqual({ venta: 0.56, unidades: 0.5, comparables: 1 });
    expect(v.lugar).toEqual({ n: 2, de: 2 });
    expect(v.participacion).toBeCloseTo(51000 / 251000);
    expect(v.porSucursal.slice(0, 2).map((s) => [s.companyId, s.venta, s.delta, s.incompleta])).toEqual([
      [513, 39000, 0.56, false],
      [514, 12000, null, true],
    ]);
    expect(v.porSucursal[2]).toMatchObject({ venta: 0, sinDatos: true });
    expect(v.porDia?.map((x) => [x.fecha, x.por])).toEqual([
      ['2026-12-01', { mostrador: 18000, desconocido: 1000 }],
      ['2026-12-02', { rappi: 20000, mostrador: 12000 }],
    ]);
  });

  it('el filtro de origen cambia la venta, la participación y el lugar; sin origen solo cuenta en «Todo»', () => {
    const v = vistaProducto(d, 'rappi');
    expect([v.venta, v.unidades, v.conVenta, v.sinOrigen]).toEqual([20000, 2, 1, 0]);
    expect(v.lugar).toEqual({ n: 1, de: 1 });
    expect(v.participacion).toBe(1);
    expect(v.porOrigen).toEqual([{ origen: 'rappi', venta: 20000, unidades: 2 }]);
    expect(v.cambio).toEqual({ venta: null, unidades: null, comparables: 1 });
  });
});
