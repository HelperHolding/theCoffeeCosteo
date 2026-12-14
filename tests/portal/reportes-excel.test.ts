import { describe, expect, it } from 'vitest';
import { columnasDe, formatoDe, hojasDelLibro, nombresUnicos, pct, pesos } from '../../lib/reportes/excel';
import { calcular, periodoDeVista } from '../../components/sucursales/tablero-mexico';
import { hojasTablero, filtrosTablero } from '../../components/sucursales/tablero-mexico-excel';
import { configDe } from '../../lib/sucursales/config';
import type { TableroMexico } from '../../lib/sucursales/contratos';
import type { Origen } from '../../lib/sucursales/normalizar';
import {
  TRAMOS,
  armarHoy,
  armarPeriodo,
  type DiaHoyRpc,
  type RpcPeriodo,
  type Serie,
  type TotalesOrigen,
} from '../../lib/sucursales/resumen';

/** Excel de las vistas de Sucursales: armado del libro, periodo de abajo con las fechas de arriba y hojas del Tablero. */

describe('Excel: armado del libro', () => {
  it('nombres de hoja válidos: sin caracteres prohibidos, hasta 31 y sin repetir', () => {
    const n = nombresUnicos(['Ventas/día', 'Ventas/día', 'x'.repeat(40), 'X'.repeat(40), '']);
    expect(n[0]).toBe('Ventas día');
    expect(n[1]).toBe('Ventas día (2)');
    expect(n[2]).toHaveLength(31);
    expect(n[3]).toHaveLength(31);
    expect(n[3].endsWith('(2)')).toBe(true);
    expect(n[4]).toBe('Hoja');
  });

  it('primero la hoja Filtros con lo que se descargó; una hoja vacía lo dice', () => {
    const hojas = hojasDelLibro([{ nombre: 'Resumen', filas: [] }], {
      titulo: 'Tablero de México',
      vista: 'Ventas',
      generado: '14 de diciembre de 2026, 10:30',
      filtros: [['Origen', 'Rappi']],
    });
    expect(hojas.map((h) => h.nombre)).toEqual(['Filtros', 'Resumen']);
    expect(hojas[0].filas).toEqual([
      { Campo: 'Reporte', Valor: 'Tablero de México' },
      { Campo: 'Vista', Valor: 'Ventas' },
      { Campo: 'Origen', Valor: 'Rappi' },
      { Campo: 'Generado', Valor: '14 de diciembre de 2026, 10:30' },
    ]);
    expect(hojas[1].filas).toEqual([{ Aviso: 'Sin datos' }]);
  });

  it('centavos a pesos, fracción a %, formato por columna y columnas en orden de aparición', () => {
    expect(pesos(12345)).toBe(123.45);
    expect(pesos(null)).toBeNull();
    expect(pct(0.1234)).toBe(12.3);
    expect(pct(Number.NaN)).toBeNull();
    expect(formatoDe('Venta (MXN)')).toContain('$');
    expect(formatoDe('Cambio (%)')).toBe('0.0');
    expect(formatoDe('Consumo (g)')).toBe('#,##0.##');
    expect(formatoDe('Pedidos')).toBeNull();
    expect(columnasDe([{ a: 1 }, { b: 2, a: 3 }])).toEqual(['a', 'b']);
  });
});

describe('Tablero: el periodo de abajo sigue a las fechas de arriba', () => {
  const ayer = '2026-12-13';
  it('un rango pone el mismo rango; si llega a hoy, se corta en ayer', () => {
    expect(periodoDeVista({ modo: 'rango', desde: '2026-12-07', hasta: '2026-12-13' }, ayer)).toEqual({
      desde: '2026-12-07',
      hasta: '2026-12-13',
    });
    expect(periodoDeVista({ modo: 'rango', desde: '2026-12-07', hasta: '2026-12-14' }, ayer)).toEqual({
      desde: '2026-12-07',
      hasta: '2026-12-13',
    });
  });
  it('un día pone ese día; hoy en vivo (o un rango de solo hoy) vuelve a las últimas semanas', () => {
    expect(periodoDeVista({ modo: 'dia', dia: '2026-12-10' }, ayer)).toEqual({
      desde: '2026-12-10',
      hasta: '2026-12-10',
    });
    expect(periodoDeVista({ modo: 'vivo' }, ayer)).toBeNull();
    expect(periodoDeVista({ modo: 'rango', desde: '2026-12-14', hasta: '2026-12-14' }, ayer)).toBeNull();
  });
});

// Un pedido de $100 por tramo de 10 min entre las 7:00 y el corte, solo de mostrador.
function dia(companyId: number, fecha: string, hoy: boolean, corte: number, porTramo = 100_00): DiaHoyRpc {
  const k = Math.floor(corte / 600);
  const s: Serie = [Array<number>(TRAMOS).fill(0), Array<number>(TRAMOS).fill(0)];
  for (let j = 42; j < k; j++) {
    s[0][j] = 1;
    s[1][j] = porTramo;
  }
  const pedidos = s[0].reduce((a, b) => a + b, 0);
  const origenes: Partial<Record<Origen, TotalesOrigen>> = {
    mostrador: { pedidos, venta_cent: pedidos * porTramo, descuento_cent: 0, lineas: pedidos },
  };
  return {
    company_id: companyId,
    fecha,
    hoy,
    leido_en: '2026-11-15T22:10:00Z',
    corte_segundo: corte,
    completa: true,
    origenes,
    horas: {},
    tramos: { mostrador: s },
  };
}

describe('Tablero: hojas del Excel de Ventas', () => {
  const cfgs = [configDe(513)!, configDe(384)!, configDe(552)!];
  const corte = 16 * 3600 + 10 * 60;
  const rpc = {
    ultimo_corte: '2026-11-15T22:10:00Z',
    dias: [
      dia(513, '2026-11-15', true, corte),
      dia(384, '2026-11-15', true, corte, 50_00),
      dia(552, '2026-11-15', true, corte),
      dia(513, '2026-11-08', false, 86400, 50_00),
      dia(384, '2026-11-08', false, 86400, 50_00),
      dia(552, '2026-11-08', false, 86400, 50_00),
    ],
  };
  const periodo: RpcPeriodo = {
    dias_leidos: 3,
    incompletos: 0,
    semanas: [],
    dias: [],
    productos: [
      {
        clave: 'a',
        codigo: '1',
        nombre: 'Latte',
        origen: 'mostrador',
        lineas: 3,
        importe_cent: 300_00,
        sucursales: 2,
      },
      {
        clave: 'b',
        codigo: '2',
        nombre: 'Mocha',
        origen: 'mostrador',
        lineas: 1,
        importe_cent: 100_00,
        sucursales: 1,
      },
    ],
  } as unknown as RpcPeriodo;
  const datos: TableroMexico = {
    generadoEn: '2026-11-15T22:12:00Z',
    semanas: 8,
    hoy: armarHoy(rpc, cfgs),
    periodo: armarPeriodo(periodo, '2026-09-14', '2026-11-08', cfgs),
  };
  const v = calcular(datos, 'todos');
  const hojas = hojasTablero(datos, v, 'todos');
  const hoja = (n: string) => hojas.find((h) => h.nombre === n)!;

  it('trae el resumen, la hora, los orígenes, las ciudades con cada sucursal y el periodo', () => {
    expect(hojas.map((h) => h.nombre)).toEqual([
      'Resumen',
      'Por hora',
      'Por origen',
      'Por ciudad',
      'Sucursales por ciudad',
      'Por estado',
      'Periodo por semana',
      'Periodo por día',
      'Periodo por sucursal',
      'Periodo más vendidos',
    ]);
  });

  it('la venta del resumen y la suma de las sucursales cuadran, en pesos', () => {
    const total = hoja('Resumen').filas[0].Valor as number;
    expect(total).toBe(v.hoy.venta / 100);
    const sucursales = hoja('Sucursales por ciudad').filas;
    expect(sucursales).toHaveLength(3);
    expect(sucursales.reduce((a, f) => a + (f['Venta (MXN)'] as number), 0)).toBeCloseTo(total, 2);
    // Cada sucursal con su ciudad: el detalle que en pantalla va plegado.
    expect(new Set(sucursales.map((f) => f.Ciudad)).size).toBe(v.ciudades.length);
  });

  it('las ciudades, de más a menos venta, con el número de sucursales', () => {
    const ciudades = hoja('Por ciudad').filas;
    expect(ciudades.map((f) => f.Ciudad)).toEqual(v.ciudades.map((g) => g.ciudad));
    expect(ciudades.reduce((a, f) => a + (f.Sucursales as number), 0)).toBe(3);
  });

  it('los más vendidos del periodo van completos, con su parte', () => {
    const p = hoja('Periodo más vendidos').filas;
    expect(p.map((f) => f.Producto)).toEqual(['Latte', 'Mocha']);
    expect(p[0]['Parte (%)']).toBe(75);
  });

  it('con un filtro de origen solo salen sus columnas y la hoja Filtros lo dice', () => {
    const rappi = hojasTablero(datos, calcular(datos, 'rappi'), 'rappi');
    const ciudades = rappi.find((h) => h.nombre === 'Por ciudad')!.filas;
    expect(Object.keys(ciudades[0] ?? {}).some((k) => k.includes('Mostrador'))).toBe(false);
    expect(filtrosTablero(datos, v, 'rappi')).toContainEqual(['Origen', 'Rappi']);
  });
});
