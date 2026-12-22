import { beforeEach, describe, expect, it, vi } from 'vitest';

// Sesión con el módulo Sucursales; la RPC del rango responde `rpc` (null = error).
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

import { GET } from '../../app/api/sucursales/consumo-nacional/rango/route';
import { armarConsumoRango, vistaConsumo, type RpcConsumoRango } from '../../lib/sucursales/consumo-nacional';
import { hojasConsumo } from '../../lib/sucursales/consumo-excel';
import { sucursalesDeCiudad } from '../../lib/sucursales/alcance';
import { coincideInsumo } from '../../components/sucursales/buscador-insumo';
import { textoRango } from '../../components/sucursales/consumo-nacional';

const LECHE = '00000000-0000-0000-0000-000000000001';
const rpc: RpcConsumoRango = {
  meses: [],
  primer_dia: '2026-10-01',
  sucursales: [
    {
      company_id: 513,
      calculado_en: 'x',
      recetas_leidas_en: 'y',
      completa: true,
      dias: 2,
      cobertura: {},
      sin_receta: {},
    },
    {
      company_id: 514,
      calculado_en: 'x',
      recetas_leidas_en: 'y',
      completa: false,
      dias: 1,
      cobertura: {},
      sin_receta: {},
    },
  ],
  insumos: [
    {
      insumo_id: LECHE,
      insumo: 'LECHE ENTERA',
      unidad: 'ml',
      categoria: 'LECHE',
      presentacion: '1000',
      origen: 'mostrador',
      cantidad: '1500',
    },
  ],
  desglose: [
    { company_id: 513, insumo_id: LECHE, origen: 'mostrador', cantidad: '500' },
    { company_id: 514, insumo_id: LECHE, origen: 'mostrador', cantidad: '1000' },
  ],
  anterior: [{ insumo_id: LECHE, origen: 'mostrador', cantidad: '400' }],
  actual_comun: [{ insumo_id: LECHE, origen: 'mostrador', cantidad: '500' }],
  sucursales_anterior: 1,
};
const pedir = (q: string) => GET(new Request(`http://x/api/sucursales/consumo-nacional/rango?${q}`));

beforeEach(() => {
  sesion.ok = true;
  sesion.rpc = rpc;
  sesion.llamadas = [];
});

describe('ruta del consumo por rango', () => {
  it('solo tableros de ciudad, con fechas válidas de hasta 93 días y hasta hoy', async () => {
    expect((await pedir('desde=2026-12-01&hasta=2026-12-02')).status).toBe(404);
    expect((await pedir('ciudad=monterrey&desde=2026-12-01&hasta=2026-12-02')).status).toBe(404);
    expect((await pedir('ciudad=guadalajara&desde=2026-12-02&hasta=2026-12-01')).status).toBe(400);
    expect((await pedir('ciudad=guadalajara&desde=2026-12-1&hasta=2026-12-02')).status).toBe(400);
    expect((await pedir('ciudad=guadalajara&desde=2026-08-01&hasta=2026-12-01')).status).toBe(400);
    expect((await pedir('ciudad=guadalajara&desde=2026-12-01&hasta=2999-01-01')).status).toBe(400);
    expect(sesion.llamadas).toEqual([]);
    sesion.ok = false;
    expect((await pedir('ciudad=guadalajara&desde=2026-12-01&hasta=2026-12-02')).status).toBe(403);
  });

  it('pide la RPC de la ciudad con la sesión y arma el consumo con su desglose', async () => {
    const r = await pedir('ciudad=guadalajara&desde=2026-12-01&hasta=2026-12-02');
    expect(r.status).toBe(200);
    expect(sesion.llamadas).toEqual([
      {
        fn: 'sucursales_ciudad_consumo_rango',
        args: { p_ciudad: 'guadalajara', p_desde: '2026-12-01', p_hasta: '2026-12-02' },
      },
    ]);
    const d = await r.json();
    expect(d.rango).toEqual({
      desde: '2026-12-01',
      hasta: '2026-12-02',
      primerDia: '2026-10-01',
      dias: { 513: 2, 514: 1 },
    });
    expect(d.desglose).toEqual([
      { companyId: 513, insumoId: LECHE, origen: 'mostrador', cantidad: 500 },
      { companyId: 514, insumoId: LECHE, origen: 'mostrador', cantidad: 1000 },
    ]);
    expect(d.sucursalesEsperadas).toBe(11); // Plaza Sania abrió el 17-dic: no se espera.
    sesion.rpc = null;
    expect((await pedir('ciudad=guadalajara&desde=2026-12-01&hasta=2026-12-02')).status).toBe(503);
  });
});

describe('armado y textos del rango', () => {
  const d = armarConsumoRango(rpc, '2026-12-01', '2026-12-02', sucursalesDeCiudad('guadalajara'), 'ahora');

  it('la vista suma, compara con el periodo anterior y cuenta las incompletas', () => {
    const v = vistaConsumo(d, 'todos');
    const leche = v.categorias[0].filas[0];
    expect([leche.cantidad, leche.presentaciones, leche.cambio]).toEqual([1500, 1.5, 0.25]);
    expect([v.sucursales, v.incompletas]).toEqual([2, 1]);
  });

  it('el Excel nombra el rango y su columna de cambio', () => {
    const h = hojasConsumo({
      datos: d,
      origen: 'todos',
      filas: vistaConsumo(d, 'todos').categorias[0].filas,
      desglose: d.desglose!,
    });
    expect(h.nombreArchivo).toBe('consumo-nacional-2026-12-01_2026-12-02-todos.xlsx');
    expect(h.resumen[0]).toHaveProperty('Vs periodo anterior (%)', 25);
    expect(h.porSucursal.map((x) => x.Consumo)).toEqual([1000, 500]);
  });

  it('textos del periodo', () => {
    expect(textoRango('2026-12-03', '2026-12-03')).toBe('3 dic 2026');
    expect(textoRango('2026-12-01', '2026-12-15')).toBe('1 – 15 dic 2026');
    expect(textoRango('2026-11-16', '2026-12-15')).toBe('16 nov – 15 dic 2026');
    expect(textoRango('2025-12-20', '2026-01-05')).toBe('20 dic 2025 – 5 ene 2026');
  });
});

describe('buscador de ingrediente', () => {
  const pal = ['CAFÉ TOSTADO EN GRANO KRAFT 1.5 KG', 'CAFÉ'];
  it('cada palabra, sin acentos ni mayúsculas, en el nombre o la categoría', () => {
    expect(coincideInsumo('id', 'cafe gra', pal)).toBe(1);
    expect(coincideInsumo('id', 'GRANO café', pal)).toBe(1);
    expect(coincideInsumo('id', '', pal)).toBe(1);
    expect(coincideInsumo('id', 'leche', pal)).toBe(0);
    expect(coincideInsumo('0000-cafe', 'cafe', ['LECHE ENTERA', 'LECHE'])).toBe(0);
  });
});
