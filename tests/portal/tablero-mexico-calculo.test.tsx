import { describe, expect, it } from 'vitest';
import { ESTADO_DE_CIUDAD, calcular } from '../../components/sucursales/tablero-mexico';
import { ESTADOS_MX } from '../../components/sucursales/mapa-mexico-trazos';
import { configDe, sucursalesConfiguradas } from '../../lib/sucursales/config';
import type { TableroMexico } from '../../lib/sucursales/contratos';
import type { Origen } from '../../lib/sucursales/normalizar';
import {
  TRAMOS,
  armarHoy,
  armarPeriodo,
  armarRango,
  respuestaRango,
  type DiaHoyRpc,
  type PorOrigen,
  type RpcPeriodo,
  type Serie,
  type TotalesOrigen,
} from '../../lib/sucursales/resumen';
import { leerConsulta, leerPeriodo, ventanasRango } from '../../lib/sucursales/tablero-fechas';

/**
 * Cálculos del Tablero de México (docs/sucursales/16) que se ven en pantalla: el corte de referencia entre zonas, la
 * frase de la comparación, la hora en curso, el aviso de Rappi en el periodo y el top 5 con sus ciudades.
 */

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

const periodoVacio: RpcPeriodo = { dias_leidos: 0, incompletos: 0, semanas: [], dias: [], productos: [] };

describe('Tablero de México: lo que se pinta', () => {
  // Dos de Guadalajara (corte 16:10) y una de Cancún (17:10 en su hora local).
  const cfgs = [configDe(513)!, configDe(384)!, configDe(552)!];
  const rpc = {
    ultimo_corte: '2026-11-15T22:10:00Z',
    dias: [
      dia(513, '2026-11-15', true, 16 * 3600 + 10 * 60),
      dia(384, '2026-11-15', true, 16 * 3600 + 10 * 60),
      dia(552, '2026-11-15', true, 17 * 3600 + 10 * 60),
      dia(513, '2026-11-08', false, 86400, 50_00),
      dia(384, '2026-11-08', false, 86400, 50_00),
      dia(552, '2026-11-08', false, 86400, 50_00),
    ],
  };
  const hoy = armarHoy(rpc, cfgs);
  const tablero: TableroMexico = {
    generadoEn: '2026-11-15T22:12:00Z',
    semanas: 8,
    hoy,
    periodo: armarPeriodo(periodoVacio, '2026-09-14', '2026-11-08', cfgs),
  };

  it('la curva se corta en el corte más común; Cancún no deja una cola de una hora', () => {
    expect(hoy.curva.hastaTramo).toBe(97);
    // Hoy y la semana pasada, cortados en el mismo tramo de cada sucursal y nunca después del 97.
    const hoyM = hoy.curva.hoy.mostrador!;
    const baseHasta = hoy.curva.baseHasta.mostrador!;
    expect(hoyM[0][96]).toBe(3);
    expect(hoyM[0][97]).toBe(0);
    expect(baseHasta[0][96]).toBe(3);
    expect(baseHasta[0][97]).toBe(0);
    // La semana pasada completa sigue como referencia del resto del día.
    expect(hoy.curva.base.mostrador![0][120]).toBe(3);
  });

  it('la frase de la comparación lleva una hora real, y «hora local» si hay otra zona', () => {
    const v = calcular(tablero, 'todos');
    expect(v.comparable!.sufijo).toBe('vs el domingo 8 nov a las 16:10 (hora local)');
    expect(v.comparable!.sufijo).not.toMatch(/la misma hora local/);
    // Hoy a $100 por tramo contra $50 la semana pasada, hasta el mismo tramo de cada una: +100 %.
    expect(v.comparable!.venta).toBeCloseTo(1);
  });

  it('hora en curso: el corte de las 16:10 deja la hora 16 en curso y la última hora completa es 15:00 a 16:00', () => {
    const v = calcular(tablero, 'todos');
    expect(v.horaEnCurso).toBe(16);
    expect(v.ultimaHoraConDatos).toBe(16);
    expect(v.ultimaHora!.etiqueta).toBe('15:00 a 16:00');
    // 6 tramos × 3 sucursales × $100.
    expect(v.ultimaHora!.venta).toBe(1_800_00);
    expect(v.ultimaHora!.delta).toBeCloseTo(1);
    // La semana pasada en la hora en curso llega solo hasta el mismo corte (1 tramo por sucursal).
    expect(v.baseHastaPedidosHora![16]).toBe(3);
    expect(v.basePedidosHora![16]).toBe(18);
  });

  it('con el corte justo en la hora no hay hora en curso', () => {
    const r = armarHoy({ ultimo_corte: rpc.ultimo_corte, dias: [dia(513, '2026-11-15', true, 16 * 3600)] }, [
      configDe(513)!,
    ]);
    const v = calcular({ ...tablero, hoy: r }, 'todos');
    expect(v.horaEnCurso).toBeNull();
    expect(v.ultimaHoraConDatos).toBe(15);
  });

  it('top 5 y ciudades: de más a menos venta, con todas las sucursales de cada ciudad', () => {
    const v = calcular(tablero, 'todos');
    expect(v.top.map((s) => s.companyId)).toEqual([552, 513, 384]); // Empate de venta: por nombre (Namóra antes que Ventura).
    expect(v.ciudades.map((c) => c.ciudad)).toEqual(['Guadalajara', 'Cancún']);
    expect(v.ciudades[0].sucursales).toHaveLength(2);
    expect(v.ciudades[0].venta).toBe(v.ciudades[0].sucursales.reduce((a, s) => a + s.venta, 0));
  });

  it('Rappi en el periodo: se marca la semana en que empieza y solo con Todo o Rappi', () => {
    const periodo = armarPeriodo(
      {
        dias_leidos: 3,
        incompletos: 0,
        semanas: [],
        dias: [
          { fecha: '2026-09-30', origen: 'mostrador', pedidos: 10, venta_cent: 1_000_00 },
          { fecha: '2026-10-01', origen: 'mostrador', pedidos: 10, venta_cent: 1_000_00 },
          { fecha: '2026-10-01', origen: 'rappi', pedidos: 2, venta_cent: 400_00 },
        ],
        productos: [],
      },
      '2026-09-14',
      '2026-11-08',
      cfgs,
    );
    const t = { ...tablero, periodo };
    expect(calcular(t, 'todos').rappi).toEqual({ desde: '2026-10-01', semana: '2026-09-28' });
    expect(calcular(t, 'rappi').rappi).toEqual({ desde: '2026-10-01', semana: '2026-09-28' });
    expect(calcular(t, 'mostrador').rappi).toBeNull();
  });

  // Periodo con fechas propias: del jueves 5 al viernes 20 de noviembre (orillas de 4 y 5 días).
  const periodoCon = (dias: [semana: string, dias: number, venta: number][]) =>
    armarPeriodo(
      {
        dias_leidos: 0,
        incompletos: 0,
        semanas: dias.map(([semana, d, venta]) => ({
          company_id: 513,
          semana,
          origen: 'mostrador' as Origen,
          pedidos: d,
          venta_cent: venta,
          descuento_cent: 0,
          lineas: d,
          dias: d,
        })),
        dias: [],
        productos: [],
      },
      '2026-11-05',
      '2026-11-20',
      cfgs,
    );

  it('periodo con fechas propias: las semanas de las orillas cuentan solo sus días y no llevan cambio', () => {
    const v = calcular(
      {
        ...tablero,
        periodo: periodoCon([
          ['2026-11-02', 4, 400_00],
          ['2026-11-09', 7, 700_00],
          ['2026-11-16', 5, 500_00],
        ]),
      },
      'todos',
    );
    expect(v.semanas.map((w) => w.etiqueta)).toEqual(['5 nov', '9 nov', '16 nov']);
    // Ninguna va rayada: a las orillas no les faltan días guardados.
    expect(v.semanas.map((w) => w.parcial)).toEqual([false, false, false]);
    expect(v.semanas.map((w) => w.delta)).toEqual([null, null, null]);
    expect(v.periodo).toMatchObject({ orillas: true, lunes: '2026-11-02', columnas: 3 });
    // 16 días: el promedio por semana es por 7 días, no por las 3 columnas.
    expect(v.periodo.porSemana).toBeCloseTo(1_600_00 / (16 / 7));
    // Sin dos semanas completas, la tendencia por sucursal usa todas.
    expect(v.tabla[0].serie).toEqual([400_00, 700_00, 500_00]);
  });

  it('periodo con fechas propias: una semana a la que le faltan días guardados sí va rayada', () => {
    const v = calcular(
      {
        ...tablero,
        periodo: periodoCon([
          ['2026-11-02', 4, 400_00],
          ['2026-11-09', 6, 600_00],
          ['2026-11-16', 3, 300_00],
        ]),
      },
      'todos',
    );
    expect(v.semanas.map((w) => w.parcial)).toEqual([false, true, true]);
  });

  it('las últimas semanas completas siguen igual: sin orillas', () => {
    const v = calcular(tablero, 'todos');
    expect(v.periodo).toMatchObject({ orillas: false, lunes: '2026-09-14', columnas: 8 });
  });
});

describe('Tablero de México: fechas de la URL', () => {
  const q = (s: string, ayer = '2026-11-14') => leerConsulta(new URLSearchParams(s), ayer);

  it('sin fechas es hoy en vivo; un día cerrado del historial a ayer', () => {
    expect(q('semanas=8')).toEqual({ modo: 'vivo' });
    expect(q('dia=2026-11-14')).toEqual({ modo: 'dia', dia: '2026-11-14' });
    expect(q('dia=2026-11-15')).toHaveProperty('error'); // hoy todavía no cierra
    expect(q('dia=2026-08-09')).toHaveProperty('error'); // antes del historial
    expect(q('dia=2026-02-30')).toHaveProperty('error');
  });

  it('un rango se compara con los mismos días justo antes y tiene hasta 120 días', () => {
    expect(q('desde=2026-11-02&hasta=2026-11-08')).toEqual({
      modo: 'rango',
      desde: '2026-11-02',
      hasta: '2026-11-08',
      previoDesde: '2026-10-26',
      previoHasta: '2026-11-01',
      barrasDesde: '2026-10-26',
      dias: 7,
      cerrados: 7,
      enCurso: null,
    });
    expect(q('desde=2026-11-08&hasta=2026-11-02')).toHaveProperty('error');
    expect(q('desde=2026-11-02')).toHaveProperty('error');
    expect(q('desde=2026-08-10&hasta=2026-12-07', '2026-12-31')).toHaveProperty('dias', 120);
    expect(q('desde=2026-08-10&hasta=2026-12-08', '2026-12-31')).toHaveProperty('error');
  });

  it('un rango puede llegar a hoy: el cambio compara solo los días cerrados contra otros tantos de antes', () => {
    const h = (s: string, hoy = '2026-12-03', ayer = '2026-12-02') =>
      leerConsulta(new URLSearchParams(s), ayer, hoy);
    expect(h('desde=2026-12-01&hasta=2026-12-03')).toEqual({
      modo: 'rango',
      desde: '2026-12-01',
      hasta: '2026-12-03',
      previoDesde: '2026-11-29',
      previoHasta: '2026-11-30',
      barrasDesde: '2026-11-28',
      dias: 3,
      cerrados: 2,
      enCurso: '2026-12-03',
    });
    // Solo hoy: sin días cerrados no hay cambio; el periodo de antes queda para las barras.
    expect(h('desde=2026-12-03&hasta=2026-12-03')).toMatchObject({
      cerrados: 0,
      enCurso: '2026-12-03',
      previoDesde: '2026-12-02',
      previoHasta: '2026-12-02',
    });
    // Hasta ayer, igual que antes.
    expect(h('desde=2026-12-01&hasta=2026-12-02')).toMatchObject({ cerrados: 2, enCurso: null });
    expect(h('desde=2026-12-01&hasta=2026-12-04')).toHaveProperty('error'); // mañana
    expect(h('dia=2026-12-03')).toHaveProperty('error'); // un día sigue siendo cerrado: hoy es «Hoy»
    // Cancún ya pasó la medianoche y el centro no: el 3 sigue en curso en el centro, el 4 ya es hoy en Cancún.
    expect(h('desde=2026-12-01&hasta=2026-12-04', '2026-12-04', '2026-12-02')).toMatchObject({
      dias: 4,
      cerrados: 2,
      enCurso: '2026-12-03',
    });
    // Sin `hoy` (llamadas viejas), el último día sigue siendo ayer.
    expect(
      leerConsulta(new URLSearchParams('desde=2026-12-01&hasta=2026-12-03'), '2026-12-02'),
    ).toHaveProperty('error');
  });

  it('el periodo de abajo con fechas propias: días cerrados del historial a ayer, hasta 120 días', () => {
    const p = (s: string) => leerPeriodo(new URLSearchParams(s), '2026-12-02');
    expect(p('semanas=8')).toBeNull();
    expect(p('pdesde=2026-11-05&phasta=2026-11-20')).toEqual({ desde: '2026-11-05', hasta: '2026-11-20' });
    expect(p('pdesde=2026-11-05')).toHaveProperty('error');
    expect(p('pdesde=2026-11-20&phasta=2026-11-05')).toHaveProperty('error');
    expect(p('pdesde=2026-11-05&phasta=2026-12-03')).toHaveProperty('error'); // hoy todavía no cierra
    expect(p('pdesde=2026-08-09&phasta=2026-08-20')).toHaveProperty('error');
    expect(leerPeriodo(new URLSearchParams('pdesde=2026-08-10&phasta=2026-12-08'), '2026-12-31')).toHaveProperty('error'); // 121 días
    // Alrededor de la medianoche el «ayer» del navegador puede ir un día adelante: se recorta, no falla.
    expect(leerPeriodo(new URLSearchParams('pdesde=2026-11-05&phasta=2026-12-03'), '2026-12-02', '2026-12-03')).toEqual({
      desde: '2026-11-05',
      hasta: '2026-12-02',
    });
    expect(leerPeriodo(new URLSearchParams('pdesde=2026-12-03&phasta=2026-12-03'), '2026-12-02', '2026-12-03')).toHaveProperty('error');
    expect(leerPeriodo(new URLSearchParams('pdesde=2026-11-05&phasta=2026-12-04'), '2026-12-02', '2026-12-03')).toHaveProperty('error');
    expect(leerPeriodo(new URLSearchParams('pdesde=2026-08-10&phasta=2026-12-07'), '2026-12-31')).toEqual({
      desde: '2026-08-10',
      hasta: '2026-12-07',
    });
  });

  it('ventanasRango: las barras siempre con los mismos días de antes; aparte, solo si llega a hoy con días cerrados', () => {
    const r = (s: string) => {
      const c = leerConsulta(new URLSearchParams(s), '2026-12-02', '2026-12-03');
      if ('error' in c || c.modo !== 'rango') throw new Error('rango');
      return ventanasRango(c);
    };
    expect(r('desde=2026-11-27&hasta=2026-12-03')).toEqual({
      barras: ['2026-11-20', '2026-11-26'],
      base: ['2026-11-21', '2026-11-26'],
      cerrados: ['2026-11-27', '2026-12-02'],
    });
    expect(r('desde=2026-12-01&hasta=2026-12-02')).toEqual({
      barras: ['2026-11-29', '2026-11-30'],
      base: null,
      cerrados: null,
    });
    expect(r('desde=2026-12-03&hasta=2026-12-03')).toEqual({
      barras: ['2026-12-02', '2026-12-02'],
      base: null,
      cerrados: null,
    });
  });
});

describe('Tablero de México: un día cerrado y un rango', () => {
  const cfgs = [configDe(513)!, configDe(384)!];
  // Día cerrado de hace más de 8 días: sin tramos, solo horas. Un pedido de mostrador por hora de 7 a 21 y, si se
  // pide, uno de Rappi a las 13.
  function cerrado(companyId: number, fecha: string, hoy: boolean, porPedido: number, rappi = 0): DiaHoyRpc {
    const p = Array<number>(24).fill(0);
    const v = Array<number>(24).fill(0);
    for (let h = 7; h < 21; h++) {
      p[h] = 1;
      v[h] = porPedido;
    }
    const horas: PorOrigen<Serie> = { mostrador: [p, v] };
    const origenes: PorOrigen<TotalesOrigen> = {
      mostrador: { pedidos: 14, venta_cent: 14 * porPedido, descuento_cent: 0, lineas: 14 },
    };
    if (rappi) {
      const pr = Array<number>(24).fill(0);
      const vr = Array<number>(24).fill(0);
      pr[13] = 1;
      vr[13] = rappi;
      horas.rappi = [pr, vr];
      origenes.rappi = { pedidos: 1, venta_cent: rappi, descuento_cent: 0, lineas: 1 };
    }
    return {
      company_id: companyId,
      fecha,
      hoy,
      leido_en: '2026-10-04T08:00:00Z',
      corte_segundo: 86400,
      completa: true,
      origenes,
      horas,
      tramos: null,
    };
  }
  const hoy = armarHoy(
    {
      ultimo_corte: null,
      dias: [
        cerrado(513, '2026-10-03', true, 200_00, 300_00),
        cerrado(384, '2026-10-03', true, 200_00, 300_00),
        cerrado(513, '2026-09-26', false, 100_00),
        cerrado(384, '2026-09-26', false, 100_00),
      ],
    },
    cfgs,
  );
  const tablero: TableroMexico = {
    generadoEn: '2026-11-15T22:12:00Z',
    semanas: 8,
    modo: 'dia',
    fecha: '2026-10-03',
    hoy,
    periodo: armarPeriodo(periodoVacio, '2026-09-14', '2026-11-08', cfgs),
  };

  it('sin tramos, la curva sale de las horas (por hora) y se compara el día completo', () => {
    expect(hoy.curva.paso).toBe(6);
    expect(hoy.curva.hastaTramo).toBe(144);
    // Cada hora en su último tramo: el acumulado es exacto en cada hora en punto.
    expect(hoy.curva.hoy.mostrador![1][13 * 6 + 5]).toBe(400_00);
    expect(hoy.curva.hoy.rappi![1][13 * 6 + 5]).toBe(600_00);
    expect(hoy.curva.hoy.mostrador![1][13 * 6]).toBe(0);
    expect(hoy.sucursales[0].comparable!.hoy).toEqual(hoy.sucursales[0].hoy);
    expect(hoy.sucursales[0].comparable!.base.mostrador!.venta_cent).toBe(14 * 100_00);
  });

  it('textos del día, hora pico y aviso cuando la base no tiene Rappi', () => {
    const v = calcular(tablero, 'todos');
    expect(v.titulo).toBe('Venta del sábado 3 oct');
    expect(v.momento.cuando).toBe('el sábado 3 oct');
    expect(v.comparable!.sufijo).toBe('vs el sábado 26 sep, día completo');
    expect(v.ultimaHora).toBeNull();
    expect(v.horaEnCurso).toBeNull();
    expect(v.pico).toEqual({ hora: 13, pedidos: 4, venta: 1_000_00 });
    expect(v.pedidosHora.mostrador[7]).toBe(2);
    expect(v.avisos.some((a) => /no tiene venta de Rappi del portal/.test(a))).toBe(true);
    expect(calcular(tablero, 'mostrador').avisos.some((a) => /Rappi del portal/.test(a))).toBe(false);
  });

  it('rango: total por sucursal, cambio contra los días de antes y cada día contra la semana anterior', () => {
    const c = leerConsulta(new URLSearchParams('desde=2026-11-02&hasta=2026-11-08'), '2026-11-14');
    if ('error' in c || c.modo !== 'rango') throw new Error('rango');
    const rpc = (dias: [string, number, Origen][]): RpcPeriodo => ({
      dias_leidos: dias.length,
      incompletos: 0,
      semanas: dias.map(([f, v, o]) => ({
        company_id: 513,
        semana: f < '2026-11-02' ? '2026-10-26' : '2026-11-02',
        origen: o,
        pedidos: 1,
        venta_cent: v,
        descuento_cent: 0,
        lineas: 1,
        dias: 1,
      })),
      dias: dias.map(([f, v, o]) => ({ fecha: f, origen: o, pedidos: 1, venta_cent: v })),
      productos: [],
    });
    // 4 de noviembre sin venta; Rappi solo el 8.
    const actual = armarPeriodo(
      rpc([
        ['2026-11-02', 100_00, 'mostrador'],
        ['2026-11-03', 100_00, 'mostrador'],
        ['2026-11-05', 100_00, 'mostrador'],
        ['2026-11-06', 100_00, 'mostrador'],
        ['2026-11-07', 100_00, 'mostrador'],
        ['2026-11-08', 100_00, 'mostrador'],
        ['2026-11-08', 50_00, 'rappi'],
      ]),
      c.desde,
      c.hasta,
      cfgs,
    );
    const antes = [
      '2026-10-26',
      '2026-10-27',
      '2026-10-28',
      '2026-10-29',
      '2026-10-30',
      '2026-10-31',
      '2026-11-01',
    ];
    const previo = armarPeriodo(
      rpc(antes.map((f): [string, number, Origen] => [f, 80_00, 'mostrador'])),
      c.previoDesde,
      c.previoHasta,
      cfgs,
    );
    const t: TableroMexico = {
      ...tablero,
      modo: 'rango',
      fecha: undefined,
      rango: {
        desde: c.desde,
        hasta: c.hasta,
        previoDesde: c.previoDesde,
        previoHasta: c.previoHasta,
        dias: actual.dias,
        diasPrevio: previo.dias,
        productos: [],
        diasLeidos: actual.diasLeidos,
        incompletos: 0,
      },
      hoy: armarRango(actual, previo, cfgs),
    };
    const v = calcular(t, 'todos');
    expect(v.titulo).toBe('Venta del 2 nov al 8 nov');
    // 384 no vendió en ninguno de los dos: no entra en la comparación y la frase lo dice.
    expect(v.comparable!.sufijo).toBe('vs los 7 días anteriores (26 oct – 1 nov), 1 de 2 sucursales');
    expect(v.hoy.venta).toBe(650_00);
    expect(v.comparable!.venta).toBeCloseTo(650 / 560 - 1);
    // 384 no vendió en el rango: cuenta como sin venta, no se pierde.
    expect(v.total).toBe(2);
    expect(v.conVenta).toBe(1);
    expect(v.rango!.columnas).toHaveLength(7);
    expect(v.rango!.columnas[2]).toMatchObject({ clave: '2026-11-04', delta: -1 });
    expect(v.rango!.columnas[0].delta).toBeCloseTo(0.25);
    expect(v.rango!.porDia).toBeCloseTo(650_00 / 7);
    expect(v.ultimaHora).toBeNull();
    expect(v.avisos.some((a) => /no tienen venta de Rappi del portal/.test(a))).toBe(true);
  });

  // Un periodo con la venta de mostrador de 513 por día (y la de 384, si se da).
  const periodoDe = (desde: string, hasta: string, dias: [string, number, number?][]) => {
    const filas = dias.flatMap(([f, v513, v384]) => [
      [513, f, v513] as const,
      ...(v384 ? [[384, f, v384] as const] : []),
    ]);
    const rpc: RpcPeriodo = {
      dias_leidos: filas.length,
      incompletos: 0,
      semanas: filas.map(([c, f, v]) => ({
        company_id: c,
        semana: f,
        origen: 'mostrador' as Origen,
        pedidos: 1,
        venta_cent: v,
        descuento_cent: 0,
        lineas: 1,
        dias: 1,
      })),
      dias: dias.map(([f, a, b]) => ({
        fecha: f,
        origen: 'mostrador' as Origen,
        pedidos: b ? 2 : 1,
        venta_cent: a + (b ?? 0),
      })),
      productos: [],
    };
    return armarPeriodo(rpc, desde, hasta, cfgs);
  };
  const rangoHoy = (
    s: string,
    leer: (d: string, h: string) => ReturnType<typeof periodoDe>,
    { ayer = '2026-12-02', hoy = '2026-12-03', generadoEn = '2026-12-03T18:00:00Z' } = {},
  ) => {
    const c = leerConsulta(new URLSearchParams(s), ayer, hoy);
    if ('error' in c || c.modo !== 'rango') throw new Error('rango');
    const w = ventanasRango(c);
    const o = (x: [string, string] | null) => (x ? leer(x[0], x[1]) : null);
    const t: TableroMexico = {
      ...tablero,
      generadoEn, // por omisión, 12:00 del 3 de diciembre en la Ciudad de México
      fecha: undefined,
      ...respuestaRango(
        c,
        leer(c.desde, c.hasta),
        leer(...w.barras),
        o(w.base),
        o(w.cerrados),
        cfgs,
      ),
    };
    return calcular(t, 'todos');
  };
  // Del 24 de noviembre a hoy: 513 vende $100 diarios y hoy, a medias, $30; 384 solo vendió el 1 de diciembre.
  const ventas: [string, number, number?][] = [
    ['2026-11-20', 70_00],
    ['2026-11-24', 90_00],
    ['2026-11-25', 90_00],
    ['2026-11-26', 90_00],
    ['2026-11-27', 90_00],
    ['2026-11-29', 80_00],
    ['2026-11-30', 80_00],
    ['2026-12-01', 100_00, 40_00],
    ['2026-12-02', 100_00],
    ['2026-12-03', 30_00],
  ];
  const leer = (d: string, h: string) =>
    periodoDe(
      d,
      h,
      ventas.filter(([f]) => f >= d && f <= h),
    );

  it('rango que llega a hoy: el total incluye hoy, el cambio y el promedio solo los días cerrados', () => {
    const v = rangoHoy('desde=2026-12-01&hasta=2026-12-03', leer);
    expect(v.titulo).toBe('Venta del 1 dic a hoy');
    // Total con hoy a medias: 100 + 40 + 100 + 30.
    expect(v.hoy.venta).toBe(270_00);
    // El cambio, solo de 513 (384 no vendió antes): 1 y 2 de diciembre (200) contra 29 y 30 de noviembre (160).
    expect(v.comparable!.venta).toBeCloseTo(200 / 160 - 1);
    expect(v.comparable!.sufijo).toBe(
      'vs los 2 días anteriores (29–30 nov), sin hoy, que va en curso, 1 de 2 sucursales',
    );
    expect(v.rango!.columnas.map((x) => x.etiqueta)).toEqual(['1 dic', '2 dic', 'hoy']);
    // Hoy no lleva cambio contra un día completo.
    expect(v.rango!.columnas[2].delta).toBeNull();
    expect(v.rango!.enCurso).toBe('2026-12-03');
    expect(v.rango!.diasPromedio).toBe(2);
    expect(v.rango!.porDia).toBeCloseTo(240_00 / 2);
  });

  it('una semana que llega a hoy: la primera barra conserva su cambio (las barras leen los días de antes)', () => {
    const v = rangoHoy('desde=2026-11-27&hasta=2026-12-03', leer);
    expect(v.rango!.columnas[0]).toMatchObject({ clave: '2026-11-27' });
    expect(v.rango!.columnas[0].delta).toBeCloseTo(90 / 70 - 1);
    // El cambio de arriba, de los 6 días cerrados contra los 6 de antes (21–26 nov).
    expect(v.comparable!.sufijo).toMatch(/^vs los 6 días anteriores \(21–26 nov\), sin hoy, que va en curso/);
  });

  it('con un solo día cerrado la frase va en singular', () => {
    const v = rangoHoy('desde=2026-12-02&hasta=2026-12-03', leer);
    expect(v.comparable!.sufijo).toMatch(/^vs el día anterior \(\S+ 1 dic\), sin hoy, que va en curso$/);
  });

  it('pasada la medianoche, si otra zona sigue en el día anterior, ese día no se llama «hoy»', () => {
    // 00:30 del 4 de diciembre en el centro; Tijuana sigue en el 3: el último día cerrado en todas es el 2.
    const v = rangoHoy('desde=2026-11-27&hasta=2026-12-03', leer, {
      ayer: '2026-12-02',
      hoy: '2026-12-04',
      generadoEn: '2026-12-04T06:30:00Z',
    });
    expect(v.rango!.enCurso).toBe('2026-12-03');
    expect(v.comparable!.sufijo).toContain('sin el 3 dic, que aún no cierra en todas las zonas');
    expect(v.rango!.columnas.at(-1)).toMatchObject({ etiqueta: '3 dic', delta: null });
    expect(v.rango!.notaEnCurso).toMatch(/^Desde el 3 dic va en curso/);
  });

  it('rango de solo hoy: sin cambio y el promedio es el día', () => {
    const v = rangoHoy('desde=2026-12-03&hasta=2026-12-03', leer);
    expect(v.titulo).toBe('Venta de hoy');
    expect(v.hoy.venta).toBe(30_00);
    expect(v.comparable).toBeNull();
    expect(v.rango!.columnas).toEqual([expect.objectContaining({ etiqueta: 'hoy', delta: null })]);
    expect(v.rango!.porDia).toBe(30_00);
    expect(v.rango!.diasPromedio).toBe(1);
  });

  it('un rango ya cerrado sigue igual: título con fecha y cambio de todos sus días', () => {
    const v = rangoHoy('desde=2026-12-01&hasta=2026-12-02', leer);
    expect(v.titulo).toBe('Venta del 1 dic al 2 dic');
    expect(v.rango!.enCurso).toBeNull();
    expect(v.comparable!.sufijo).toBe('vs los 2 días anteriores (29–30 nov), 1 de 2 sucursales');
    expect(v.rango!.porDia).toBeCloseTo(240_00 / 2);
  });

  it('respuestas viejas sin cerrados ni enCurso: se comparan todos los días', () => {
    const actual = leer('2026-12-01', '2026-12-02');
    const previo = leer('2026-11-29', '2026-11-30');
    const t: TableroMexico = {
      ...tablero,
      generadoEn: '2026-12-03T18:00:00Z',
      modo: 'rango',
      rango: {
        desde: '2026-12-01',
        hasta: '2026-12-02',
        previoDesde: '2026-11-29',
        previoHasta: '2026-11-30',
        dias: actual.dias,
        diasPrevio: previo.dias,
        productos: [],
        diasLeidos: actual.diasLeidos,
        incompletos: 0,
      },
      hoy: armarRango(actual, previo, cfgs),
    };
    const v = calcular(t, 'todos');
    expect(v.comparable!.venta).toBeCloseTo(200 / 160 - 1);
    expect(v.rango!.diasPromedio).toBe(2);
  });
});

describe('Tablero de México: estado de cada ciudad en el mapa', () => {
  it('cada ciudad configurada tiene un estado que existe en el mapa (un lote nuevo no se queda fuera)', () => {
    const claves = new Set(ESTADOS_MX.map((e) => e.clave));
    const sinEstado = sucursalesConfiguradas
      .filter((s) => !claves.has(ESTADO_DE_CIUDAD[s.ciudad] ?? ''))
      .map((s) => `${s.companyId} ${s.nombre} (${s.ciudad})`);
    expect(sinEstado).toEqual([]);
  });

  it('Los Cabos va en Baja California Sur', () => {
    expect(ESTADO_DE_CIUDAD['Los Cabos']).toBe('BCS');
  });

  it('una ciudad sin estado se avisa arriba y bajo el mapa, y su venta cuenta en los totales', () => {
    const cfg = { ...configDe(513)!, ciudad: 'Ciudad Nueva' };
    const hoy = armarHoy(
      { ultimo_corte: '2026-11-15T22:10:00Z', dias: [dia(513, '2026-11-15', true, 16 * 3600)] },
      [cfg],
    );
    const v = calcular(
      {
        generadoEn: '2026-11-15T22:12:00Z',
        semanas: 8,
        hoy,
        periodo: armarPeriodo(periodoVacio, '2026-09-14', '2026-11-08', [cfg]),
      },
      'todos',
    );
    expect(v.sinEstado).toEqual(['Ciudad Nueva']);
    expect(v.avisos).toContain(
      'Ciudad Nueva no tiene estado en el mapa: su venta cuenta en los totales, pero no se pinta.',
    );
    expect(v.hoy.venta).toBeGreaterThan(0);
  });
});

describe('Tablero de México: filtro Rappi y sucursales sin tienda en Rappi', () => {
  // Namóra (Guadalajara) con tienda en Rappi; Puerto Paraíso (Los Cabos) todavía sin tienda.
  const conTienda = { ...configDe(513)!, rappiPortal: true };
  const sinTienda = { ...configDe(690)!, rappiPortal: false };
  const cfgs = [conTienda, sinTienda];
  const fila = (companyId: number, rappi: number): DiaHoyRpc => {
    const r = dia(companyId, '2026-11-15', true, 16 * 3600);
    if (rappi) r.origenes.rappi = { pedidos: 1, venta_cent: rappi, descuento_cent: 0, lineas: 1 };
    return r;
  };
  const tablero: TableroMexico = {
    generadoEn: '2026-11-15T22:12:00Z',
    semanas: 8,
    hoy: armarHoy({ ultimo_corte: '2026-11-15T22:10:00Z', dias: [fila(513, 250_00), fila(690, 0)] }, cfgs),
    periodo: armarPeriodo(periodoVacio, '2026-09-14', '2026-11-08', cfgs),
  };

  it('cada sucursal sabe si tiene tienda en Rappi', () => {
    expect(tablero.hoy.sucursales.map((s) => [s.companyId, s.rappi])).toEqual([
      [513, true],
      [690, false],
    ]);
  });

  it('con Rappi, la que no tiene tienda no cuenta como «sin venta» y su estado va aparte', () => {
    const v = calcular(tablero, 'rappi');
    expect(v.total).toBe(1);
    expect(v.conVenta).toBe(1);
    expect(v.sinVenta).toEqual([]);
    expect(v.sinTienda.map((s) => s.companyId)).toEqual([690]);
    expect(v.hoy.venta).toBe(250_00);
    const bcs = v.estados.find((e) => e.clave === 'BCS')!;
    expect(bcs).toMatchObject({ sucursales: 0, venta: 0, sinCanal: 1, nombresSinCanal: ['Puerto Paraíso'] });
    expect(v.estados.find((e) => e.clave === 'JAL')).toMatchObject({ sucursales: 1, venta: 250_00 });
    expect(v.ciudades.map((c) => c.ciudad)).toEqual(['Guadalajara']);
    expect(v.avisos).toContain(
      '1 sucursal no tiene tienda en el portal de Rappi y no cuenta en este filtro: Puerto Paraíso.',
    );
  });

  it('con Todo cuentan todas y no hay aviso de Rappi', () => {
    const v = calcular(tablero, 'todos');
    expect(v.total).toBe(2);
    expect(v.sinTienda).toEqual([]);
    expect(v.estados.find((e) => e.clave === 'BCS')).toMatchObject({ sucursales: 1 });
    expect(v.avisos.some((a) => /tienda en el portal de Rappi/.test(a))).toBe(false);
  });

  it('una respuesta sin el campo rappi (de antes) cuenta todas, como antes', () => {
    const viejo: TableroMexico = {
      ...tablero,
      hoy: {
        ...tablero.hoy,
        sucursales: tablero.hoy.sucursales.map(({ rappi: _r, ...s }) => s),
      },
    };
    expect(calcular(viejo, 'rappi').total).toBe(2);
  });
});
