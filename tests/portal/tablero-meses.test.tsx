import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { VentaPorMes } from '../../components/sucursales/venta-por-mes';
import { hojasMeses } from '../../components/sucursales/venta-por-mes-excel';
import {
  aniosDisponibles,
  calcularMeses,
  leerAnio,
  mesesDelAnio,
  type TableroMeses,
} from '../../lib/sucursales/tablero-meses';

/** Venta por mes (docs/sucursales/16): cambios sin aperturas, mes en curso a los mismos días, meta y día de la semana. */
const datos: TableroMeses = {
  generadoEn: '2026-12-29T18:00:00Z',
  guardadoEn: '2026-12-29T12:10:00Z',
  anio: 2026,
  anios: [2025, 2026],
  hoy: '2026-12-29',
  corte: '2026-12-28',
  sucursales: [
    { companyId: 1, nombre: 'Vieja', ciudad: 'Puebla', apertura: null },
    { companyId: 2, nombre: 'Nueva', ciudad: 'Puebla', apertura: '2026-11-10' },
  ],
  meses: [
    [1, '2025-12', 'mostrador', 8, 80000, 31],
    [1, '2026-09', 'rappi', 1, 5000, 1],
    [1, '2026-10', 'mostrador', 10, 100000, 31],
    [1, '2026-11', 'mostrador', 10, 90000, 30],
    [1, '2026-11', 'rappi', 2, 20000, 10],
    [2, '2026-11', 'mostrador', 5, 50000, 20],
    [1, '2026-12', 'mostrador', 12, 120000, 29],
    [2, '2026-12', 'mostrador', 7, 70000, 29],
  ],
  semana: [
    ['2026-12', 'mostrador', 1, 4, 40000],
    ['2026-12', 'mostrador', 0, 3, 30000],
  ],
  grupos: [
    ['2026-12', 'mostrador', 'Bebida', 10, 150000],
    ['2026-12', 'mostrador', 'Raro', 1, 40000],
  ],
  alDia: [
    ['cerrado', 1, 'mostrador', 11, 110000],
    ['actual', 1, 'mostrador', 11, 110000],
    ['actual', 2, 'mostrador', 6, 60000],
    ['previo', 1, 'mostrador', 10, 100000],
    ['previo', 2, 'mostrador', 4, 40000],
    ['anio', 1, 'mostrador', 8, 88000],
  ],
  metas: [
    [1, '2026-11', 100000, 100000],
    [1, '2026-12', 200000, 100000],
  ],
};
const mes = (v: ReturnType<typeof calcularMeses>, m: string) => v.meses.find((x) => x.mes === m)!;

describe('calcularMeses', () => {
  const v = calcularMeses(datos, 'todos');

  it('el cambio no cuenta la que aún no abría y sí cuenta Rappi', () => {
    // Noviembre contra octubre: solo «Vieja» (110,000 / 100,000).
    expect(mes(v, '2026-11').cambio!.venta).toBeCloseTo(0.1);
    expect(mes(v, '2026-11').venta).toBe(160000);
    expect(mes(v, '2026-11').sucursales).toBe(2);
  });

  it('el mes en curso compara días cerrados; «Nueva» abrió el 10 de noviembre y no entra', () => {
    const d = mes(v, '2026-12');
    expect(d.abierto).toBe(true);
    expect(d.cambio!.venta).toBeCloseTo(0.1);
    expect(d.cambioAnio!.venta).toBeCloseTo(0.25);
  });

  it('el primer día del mes, el mes en curso va sin cambio', () => {
    const x = calcularMeses({ ...datos, hoy: '2026-12-01', corte: '2026-11-30' }, 'todos');
    expect(mes(x, '2026-12').cambio).toBeNull();
    expect(mes(x, '2026-11').cambio!.venta).toBeCloseTo(0.1);
  });

  it('la meta compara solo las sucursales con meta y se quita con un filtro de origen', () => {
    expect(mes(v, '2026-11').meta).toMatchObject({ venta: 100000, comparada: 110000, avance: 1.1 });
    expect(mes(v, '2026-12').meta!.alCorte).toBeCloseTo(1.1);
    expect(mes(calcularMeses(datos, 'mostrador'), '2026-11').meta).toBeNull();
  });

  it('el filtro de origen aplica a todo', () => {
    const r = calcularMeses(datos, 'rappi');
    expect(r.total).toEqual({ pedidos: 3, venta: 25000 });
    expect(r.sucursales.map((s) => s.nombre)).toEqual(['Vieja']);
    expect(r.rappiZoho).toBe(true);
    expect(calcularMeses(datos, 'mostrador').rappiZoho).toBe(false);
  });

  it('con un origen elegido no compara contra el mes en que apenas empezaba', () => {
    // Rappi de «Vieja» empezó en septiembre: octubre no se compara contra ese mes a medias.
    const con = {
      ...datos,
      meses: [...datos.meses, [1, '2026-10', 'rappi', 2, 40000, 31] as (typeof datos.meses)[0]],
    };
    const r = calcularMeses(con, 'rappi');
    expect(mes(r, '2026-10').cambio).toBeNull();
    expect(mes(r, '2026-11').cambio!.venta).toBeCloseTo(-0.5);
  });

  it('avisa si los meses cerrados llevan más de 30 h sin guardarse', () => {
    expect(v.atrasado).toBe(false);
    expect(calcularMeses({ ...datos, guardadoEn: '2026-12-28T11:00:00Z' }, 'todos').atrasado).toBe(true);
  });

  it('día de la semana: empieza en lunes y no cuenta hoy (martes 29)', () => {
    expect(v.semana[0]).toMatchObject({ dia: 0, venta: 40000 });
    expect(v.semana[6]).toMatchObject({ dia: 6, venta: 30000 });
    expect(v.semana.reduce((a, s) => a + s.dias, 0)).toBe(362);
  });

  it('un grupo desconocido va a «Otros» y el promedio usa meses cerrados', () => {
    expect(mes(v, '2026-12').grupos).toEqual({ Bebida: 150000, Otros: 40000 });
    expect(v.promedio).toBeCloseTo((0 * 8 + 5000 + 100000 + 160000) / 11);
  });

  it('el Excel trae todas las vistas', () => {
    expect(hojasMeses(v).map((h) => h.nombre)).toEqual([
      'Por mes',
      'Sucursales por mes',
      'Categorías por mes',
      'Día de la semana',
    ]);
  });
});

describe('años', () => {
  it('2025 empieza en octubre y el año en curso llega al mes de hoy', () => {
    expect(mesesDelAnio(2025, '2026-12-29')).toEqual(['2025-10', '2025-11', '2025-12']);
    expect(mesesDelAnio(2026, '2026-03-02')).toEqual(['2026-01', '2026-02', '2026-03']);
    expect(aniosDisponibles('2027-01-01')).toEqual([2025, 2026, 2027]);
  });
  it('sin año es el actual; uno fuera de rango es error', () => {
    expect(leerAnio(new URLSearchParams(), '2026-12-29')).toBe(2026);
    expect(leerAnio(new URLSearchParams('anio=2025'), '2026-12-29')).toBe(2025);
    for (const x of ['2024', '2027', 'x', ''])
      expect(leerAnio(new URLSearchParams({ anio: x }), '2026-12-29')).toHaveProperty('error');
  });
});

describe('<VentaPorMes>', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });
  it('sin acceso a metas no sale el botón, aunque se filtre un origen', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ ...datos, metas: [] })),
    );
    render(<VentaPorMes anio={2026} origen="mostrador" />);
    await screen.findByText('Venta por mes');
    expect(screen.queryByRole('radio', { name: 'Contra la meta' })).toBeNull();
  });
  it('los botones llevan directo a cada vista', async () => {
    const pedir = vi.fn(async () => Response.json(datos));
    vi.stubGlobal('fetch', pedir);
    render(<VentaPorMes anio={2026} origen="todos" />);
    expect(await screen.findByText('Venta por mes')).toBeTruthy();
    expect(String((pedir.mock.calls[0] as unknown[])[0])).toContain(
      '/api/sucursales/tablero-meses?anio=2026',
    );
    const botones = within(screen.getByRole('radiogroup', { name: 'Vista por mes' }));
    for (const [boton, titulo] of [
      ['Tickets', 'Ticket promedio por mes'],
      ['Categorías', 'Categorías por mes'],
      ['Día de la semana', 'Venta por día de la semana'],
      ['Contra la meta', 'Venta contra la meta'],
      ['Sucursales', 'Venta por sucursal y mes'],
    ]) {
      fireEvent.click(botones.getByRole('radio', { name: boton }));
      expect(screen.getByRole('heading', { name: titulo })).toBeTruthy();
    }
    expect(pedir).toHaveBeenCalledTimes(1);
  });
});
