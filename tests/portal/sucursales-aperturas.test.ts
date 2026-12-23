import { describe, expect, it } from 'vitest';
import { abiertaDesde, configDe, sucursalesConfiguradas } from '../../lib/sucursales/config';
import { vistaProducto, type VentaProductoCiudad } from '../../lib/sucursales/producto-ciudad';
import {
  armarHoy,
  armarPeriodo,
  armarRango,
  type DiaHoyRpc,
  type RpcPeriodo,
} from '../../lib/sucursales/resumen';

/** Una sucursal recién abierta no infla el cambio: su periodo anterior, sin venta o con un pedido de prueba, no es base. */
const VIEJA = configDe(513)!;
const NUEVA = configDe(805)!; // Kauma, abrió el 2026-12-17.
const totales = (venta: number) => ({
  pedidos: 1,
  venta_cent: venta,
  descuento_cent: 0,
  lineas: 1,
});

const dia = (company_id: number, fecha: string, hoy: boolean, venta: number): DiaHoyRpc => ({
  company_id,
  fecha,
  hoy,
  leido_en: `${fecha}T18:00:00Z`,
  corte_segundo: 86400,
  completa: true,
  origenes: venta ? { mostrador: totales(venta) } : {},
  horas: {},
  tramos: null,
});

const periodo = (desde: string, hasta: string, ventas: [number, number][]) =>
  armarPeriodo(
    {
      dias_leidos: 5,
      incompletos: 0,
      semanas: ventas.map(([company_id, v]) => ({
        semana: desde,
        company_id,
        origen: 'mostrador',
        dias: 5,
        ...totales(v),
      })),
      dias: [],
      productos: [],
    } as unknown as RpcPeriodo,
    desde,
    hasta,
    [VIEJA, NUEVA],
  );

describe('aperturas y comparación', () => {
  it('cada fecha de apertura es un día válido y solo la llevan las recientes', () => {
    const con = sucursalesConfiguradas.filter((s) => s.apertura);
    expect(con).toHaveLength(57);
    for (const s of con) expect(s.apertura, s.nombre).toMatch(/^(2025-1[0-2]|2026-(0[1-9]|1[0-2]))-\d\d$/);
    expect(abiertaDesde(VIEJA, '2020-01-01')).toBe(true);
    expect(abiertaDesde(NUEVA, '2026-12-16')).toBe(false);
    expect(abiertaDesde(NUEVA, '2026-12-17')).toBe(true);
  });

  it('un día: sin cambio si la semana anterior aún no abría; con cambio desde la segunda semana', () => {
    const de = (fecha: string, base: string) =>
      armarHoy(
        {
          ultimo_corte: null,
          dias: [
            dia(513, fecha, true, 200),
            dia(513, base, false, 100),
            dia(805, fecha, true, 300),
            dia(805, base, false, 0),
          ],
        },
        [VIEJA, NUEVA],
      ).sucursales.map((s) => !!s.comparable);
    expect(de('2026-12-21', '2026-12-14')).toEqual([true, false]);
    expect(de('2026-12-28', '2026-12-21')).toEqual([true, true]);
  });

  it('un rango: el pedido de prueba de antes de abrir no la hace comparable', () => {
    const actual = periodo('2026-12-17', '2026-12-21', [
      [513, 500],
      [805, 113_286],
    ]);
    const previo = periodo('2026-12-12', '2026-12-16', [
      [513, 400],
      [805, 54],
    ]);
    const r = armarRango(actual, previo, [VIEJA, NUEVA]);
    expect(r.sucursales.map((s) => !!s.comparable)).toEqual([true, false]);
    expect(r.sucursales[1].hoy.mostrador?.venta_cent).toBe(113_286); // Su venta sí cuenta en el total.
  });

  it('venta por producto: la sucursal nueva no entra en el cambio', () => {
    const suc = (companyId: number, nombre: string) => ({
      companyId,
      nombre,
      dias: 1,
      incompletos: 0,
      comp: 1,
      base: 1,
    });
    const linea = (companyId: number, fecha: string, cent: number) => ({
      companyId,
      fecha,
      origen: 'mostrador' as const,
      lineas: 1,
      cent,
    });
    const v = vistaProducto(
      {
        modo: 'dia',
        desde: '2026-12-21',
        hasta: '2026-12-21',
        comparacion: {
          desde: '2026-12-21',
          hasta: '2026-12-21',
          baseDesde: '2026-12-14',
          baseHasta: '2026-12-14',
        },
        clave: 'codigo:LAT',
        productos: [],
        sucursales: [suc(513, 'Vieja'), suc(808, 'Plaza Sania')],
        lineas: [linea(513, '2026-12-14', 100), linea(513, '2026-12-21', 110), linea(808, '2026-12-21', 500)],
      } as unknown as VentaProductoCiudad,
      'todos',
    );
    expect(v.cambio?.comparables).toBe(1);
    expect(v.cambio?.venta).toBeCloseTo(0.1);
  });
});
