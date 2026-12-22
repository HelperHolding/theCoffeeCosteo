import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const bd = vi.hoisted(() => ({
  aperturas: null as null | { company_id: number; fecha_apertura: string | null }[],
  rpc: [] as { fn: string; companias: number[]; desde?: string; hasta?: string }[],
  /** Venta por día de cada sucursal que devuelve la RPC del periodo. */
  venta: (() => 0) as (company: number, fecha: string) => number,
}));
vi.mock('server-only', () => ({}));
vi.mock('next/navigation', () => ({ usePathname: () => '/', useSearchParams: () => new URLSearchParams() }));
vi.mock('../../lib/sucursales/corte-servidor', async (original) => ({
  ...(await original<typeof import('../../lib/sucursales/corte-servidor')>()),
  clienteServicio: () =>
    bd.aperturas && {
      from: () => ({ select: () => ({ in: async () => ({ data: bd.aperturas, error: null }) }) }),
    },
}));
vi.mock('../../lib/supabase/sesion', async (original) => ({
  ...(await original<typeof import('../../lib/supabase/sesion')>()),
  accesoSucursales: async () => ({
    ok: true,
    companias: [513, 805],
    perfil: { rol: 'admin' },
    db: {
      rpc: async (fn: string, a: { p_companias: number[]; p_desde: string; p_hasta: string }) => {
        bd.rpc.push({ fn, companias: a.p_companias, desde: a.p_desde, hasta: a.p_hasta });
        return { data: periodoRpc(a.p_companias, a.p_desde, a.p_hasta), error: null };
      },
    },
  }),
}));

import { GET as tableroGet } from '../../app/api/sucursales/tablero/route';
import { calcular } from '../../components/sucursales/tablero-mexico';
import { infoTendencias } from '../../components/sucursales/info-tableros';
import { hojasRango } from '../../components/sucursales/ventas-sucursal-excel';
import { VistaBi } from '../../components/inicio/vistas';
import { separarPorApertura } from '../../lib/bi/aperturas-servidor';
import { estadoComparacion } from '../../lib/bi/bloques';
import {
  armarComparativa,
  armarRendimiento,
  type EntradaVista,
} from '../../lib/franquiciatarios/panel/calculos';
import { configDe } from '../../lib/sucursales/config';
import type { TableroMexico } from '../../lib/sucursales/contratos';
import {
  __reiniciarParaPruebas,
  construirRango,
  construirTendencias,
  construirVivo,
} from '../../lib/sucursales/datos';
import { diaLunes } from '../../lib/sucursales/metricas';
import {
  TRAMOS,
  armarHoy,
  armarPeriodo,
  gruposSinBase,
  type DiaHoyRpc,
  type RpcPeriodo,
  type Serie,
} from '../../lib/sucursales/resumen';
import { sumarDias } from '../../lib/sucursales/tiempo';
import { apiFalsa, pedido } from './sucursales-fixtures';

/**
 * Una apertura no es crecimiento: el cambio contra el periodo anterior solo suma las sucursales que ya habían abierto
 * cuando ese periodo empezó. La venta que se ve sigue siendo la de todas.
 */
const VIEJA = configDe(513)!;
const NUEVA = configDe(805)!; // Kauma, abrió el jueves 2026-12-17.
const CFGS = [VIEJA, NUEVA];

/** Lo que responde la RPC del periodo con la venta de `bd.venta`, un pedido de mostrador por día con venta. */
function periodoRpc(companias: number[], desde: string, hasta: string): RpcPeriodo {
  const semanas = new Map<string, RpcPeriodo['semanas'][number]>();
  const dias: RpcPeriodo['dias'] = [];
  for (let f = desde; f <= hasta; f = sumarDias(f, 1)) {
    let suma = 0;
    for (const c of companias) {
      const v = bd.venta(c, f);
      if (!v) continue;
      suma += v;
      const semana = sumarDias(f, -diaLunes(f));
      const s = semanas.get(`${c}|${semana}`) ?? {
        company_id: c,
        semana,
        origen: 'mostrador' as const,
        pedidos: 0,
        venta_cent: 0,
        descuento_cent: 0,
        lineas: 0,
        dias: 0,
      };
      s.pedidos++;
      s.venta_cent += v;
      s.dias++;
      semanas.set(`${c}|${semana}`, s);
    }
    if (suma) dias.push({ fecha: f, origen: 'mostrador', pedidos: 1, venta_cent: suma });
  }
  return { dias_leidos: 0, incompletos: 0, semanas: [...semanas.values()], dias, productos: [] };
}

beforeEach(() => {
  bd.aperturas = null;
  bd.rpc = [];
  // La vieja sube de 100 a 110 desde el 14-dic. La nueva vende 500 desde que abre, y antes tuvo un pedido de prueba.
  bd.venta = (c, f) =>
    c === 513 ? (f >= '2026-12-14' ? 110 : 100) : f >= '2026-12-17' ? 500 : f === '2026-12-12' ? 5 : 0;
});

describe('Tablero de México', () => {
  const vacio = armarHoy({ ultimo_corte: null, dias: [] }, CFGS);

  it('por semana: la apertura no cuenta hasta tener una semana anterior completa', () => {
    const desde = '2026-12-07';
    const hasta = '2027-01-03';
    const d: TableroMexico = {
      generadoEn: '2027-01-04T18:00:00Z',
      semanas: 4,
      hoy: vacio,
      periodo: armarPeriodo(periodoRpc([513, 805], desde, hasta), desde, hasta, CFGS),
    };
    const v = calcular(d, 'todos');
    // 7-dic (antes de abrir), 14-dic (abre a media semana), 21-dic (su base es la semana en que abrió) y 28-dic.
    expect(v.semanas.map((s) => s.delta)).toEqual([null, expect.closeTo(0.1), 0, 0]);
    // La venta visible sigue siendo la de todas.
    expect(v.semanas[1].por.mostrador).toBe(7 * 110 + 4 * 500);
    expect(v.periodo.ultimaVsAnterior).toBe(0);
    expect(v.tabla.find((s) => s.companyId === 805)!.delta).toBe(0);
    expect(v.periodo.conAperturas).toBe(true);
  });

  it('por semana: la fila de la sucursal nueva va sin cambio y el ticket solo compara las mismas', () => {
    const desde = '2026-12-14';
    const hasta = '2026-12-27';
    const v = calcular(
      {
        generadoEn: '2026-12-28T18:00:00Z',
        semanas: 4,
        hoy: vacio,
        periodo: armarPeriodo(periodoRpc([513, 805], desde, hasta), desde, hasta, CFGS),
      },
      'todos',
    );
    expect(v.tabla.find((s) => s.companyId === 805)!.delta).toBeNull();
    expect(v.tabla.find((s) => s.companyId === 513)!.delta).toBe(0);
    expect(v.periodo.ultimaVsAnterior).toBe(0);
    expect(v.periodo.ticketVsAnterior).toBe(0);
    expect(v.periodo.ultima).toBe(7 * 610);
  });

  it('gruposSinBase: una lectura por fecha de apertura, y ninguna si ya abría la semana anterior', () => {
    const s = (companyId: number, apertura?: string) => ({ companyId, apertura });
    const todas = [s(1), s(2, '2026-12-17'), s(3, '2026-12-17'), s(4, '2026-12-01'), s(5, '2026-12-30')];
    expect(gruposSinBase('2026-12-14', '2026-12-27', todas)).toEqual([
      { companias: [2, 3], desde: '2026-12-07', hasta: '2026-12-23' },
      { companias: [5], desde: '2026-12-07', hasta: '2026-12-27' },
    ]);
    expect(gruposSinBase('2026-12-24', '2026-12-27', todas).map((g) => g.companias)).toEqual([[5]]);
    // El primer día del rango del 23 se compara con el 16, cuando aún no abrían.
    expect(gruposSinBase('2026-12-23', '2026-12-27', todas)[0]).toMatchObject({ companias: [2, 3] });
    // La RPC no lee más de 120 días.
    const [g] = gruposSinBase('2026-08-20', '2026-12-17', [s(2, '2026-12-17')]);
    expect(g).toMatchObject({ desde: '2026-08-20', hasta: '2026-12-17' });
  });

  it('rango: cada barra se compara sin la sucursal que ese día de la semana anterior no abría (ruta y vista)', async () => {
    __reiniciarParaPruebas({
      fetch: async () => new Response('no', { status: 404 }),
      esperar: async () => {},
      ahora: () => Date.parse('2026-12-28T18:00:00Z'),
      token: () => 'tk-prueba',
    });
    const r = await tableroGet(
      new Request('http://x/api/sucursales/tablero?semanas=4&desde=2026-12-14&hasta=2026-12-27'),
    );
    expect(r.status).toBe(200);
    const d = (await r.json()) as TableroMexico;
    expect(bd.rpc.filter((x) => x.companias.length === 1)).toEqual([
      {
        fn: 'sucursales_tablero_periodo',
        companias: [805],
        desde: '2026-12-07',
        hasta: '2026-12-23',
      },
    ]);
    const v = calcular(d, 'todos').rango!;
    const delta = Object.fromEntries(v.columnas.map((c) => [c.clave, c.delta]));
    expect(delta['2026-12-17']).toBeCloseTo(0.1); // Abre: antes salía +510 %.
    expect(delta['2026-12-19']).toBeCloseTo(0.1); // Contra el 12, que tuvo su pedido de prueba.
    expect(delta['2026-12-23']).toBe(0); // Todavía contra el 16: solo la vieja.
    expect(delta['2026-12-24']).toBe(0); // Contra el 17: ya entran las dos.
    expect(v.columnas.find((c) => c.clave === '2026-12-17')!.por.mostrador).toBe(610);
    expect(v.conAperturas).toBe(true);
  });

  it('en vivo: la última hora se compara sin la nueva; su venta sí se ve', () => {
    const dia = (company_id: number, fecha: string, hoy: boolean, porTramo: number): DiaHoyRpc => {
      const s: Serie = [Array<number>(TRAMOS).fill(1), Array<number>(TRAMOS).fill(porTramo)];
      return {
        company_id,
        fecha,
        hoy,
        leido_en: `${fecha}T18:00:00Z`,
        corte_segundo: hoy ? 12 * 3600 : 86_400,
        completa: true,
        origenes: {},
        horas: {},
        tramos: { mostrador: s },
      };
    };
    const hoy = armarHoy(
      {
        ultimo_corte: null,
        dias: [
          dia(513, '2026-12-22', true, 110),
          dia(513, '2026-12-15', false, 100),
          dia(805, '2026-12-22', true, 500),
          dia(805, '2026-12-15', false, 5),
        ],
      },
      CFGS,
    );
    const v = calcular(
      {
        generadoEn: '2026-12-22T18:00:00Z',
        semanas: 4,
        hoy,
        periodo: armarPeriodo(periodoRpc([], '2026-12-14', '2026-12-20'), '2026-12-14', '2026-12-20', CFGS),
      },
      'todos',
    );
    expect(v.ultimaHora!.venta).toBe(6 * 610);
    expect(v.ultimaHora!.delta).toBeCloseTo(0.1);
  });
});

describe('por sucursal', () => {
  const conApi = (ahora: string, cfg = NUEVA) => {
    const dias: Record<string, ReturnType<typeof pedido>[]> = {};
    for (let f = '2026-12-12'; f <= '2027-01-10'; f = sumarDias(f, 1))
      if (f >= '2026-12-17' || f === '2026-12-12' || f === '2026-12-15')
        dias[f] = [pedido(f, '09:00:00', { companyId: cfg.companyId, lookerStoreId: cfg.lookerStoreId })];
    __reiniciarParaPruebas({
      fetch: apiFalsa(dias, { id: cfg.companyId, name: cfg.nombre, lookerStoreId: cfg.lookerStoreId }).fetch,
      esperar: async () => {},
      ahora: () => Date.parse(ahora),
      token: () => 'tk-prueba',
    });
  };

  it('rango: sin cambio si abrió dentro del periodo anterior; las cifras de ese periodo se siguen viendo', async () => {
    conApi('2027-01-10T18:00:00Z');
    const r = await construirRango(NUEVA, 'todos', '2026-12-21', '2026-12-27'); // base: 14 al 20
    expect(r.comparativo).toEqual({ venta: null, pedidos: null, ticket: null });
    expect(r.kpisBase!.pedidos).toBe(5);
    // La base empieza justo el día que abrió, o después: ya hay cambio.
    const b = await construirRango(NUEVA, 'todos', '2026-12-20', '2026-12-22'); // base: 17 al 19
    expect(b.comparativo!.venta).toBe(0);
    // El Excel sigue la misma regla en cada día: el 18 y el 19 se comparan contra el 15 y el 16, antes de abrir.
    const x = await construirRango(NUEVA, 'todos', '2026-12-18', '2026-12-20'); // base: 15 al 17
    const cambios = hojasRango(x).find((h) => h.nombre === 'Por día')!.filas;
    expect(cambios.map((f) => f['Cambio de venta (%)'])).toEqual([null, null, 0]);
    expect(cambios[0]['Pedidos comparación']).toBe(1);
    // Una sucursal sin fecha de apertura se compara siempre.
    conApi('2027-01-10T18:00:00Z', VIEJA);
    const v = await construirRango(VIEJA, 'todos', '2026-12-21', '2026-12-27');
    expect(v.comparativo!.pedidos).toBeCloseTo(7 / 5 - 1);
  });

  it('tendencias: la semana de la apertura no es base de la siguiente', async () => {
    conApi('2027-01-04T18:00:00Z');
    const t = await construirTendencias(NUEVA, 4, 'todos');
    expect(t.semanas.map((s) => [s.desde, s.variacionVenta])).toEqual([
      ['2026-12-07', null],
      ['2026-12-14', null],
      ['2026-12-21', null],
      ['2026-12-28', 0],
    ]);
    // «Primera contra última» del recuadro: desde la primera semana completa, no desde la que abrió a medias.
    const info = infoTendencias(
      t,
      t.semanas.map((s) => ({ ...s, etiqueta: s.desde })),
    );
    expect(info.ventaSemana.cifras!.find((c) => c.etiqueta === 'Primera contra última')!.valor).toMatch(
      /^\D*0\.0/,
    );
  });

  it('en vivo: un pedido de prueba de la semana pasada no da cambio ni frase', async () => {
    conApi('2026-12-22T18:00:00Z');
    const r = await construirVivo(NUEVA, 'todos');
    expect(r.kpisBase!.pedidos).toBe(1);
    expect(r.comparativo).toEqual({ venta: null, pedidos: null, ticket: null });
    expect(r.insights.some((i) => i.id === 'comparativo')).toBe(false);
  });
});

describe('Franquiciatarios: rendimiento y comparativa', () => {
  const entrada = (): EntradaVista => ({
    hoy: '2026-12-28',
    sucursales: CFGS.map((c) => ({ companyId: c.companyId, nombre: c.nombre, ubicacion: null })),
    tablero: [],
    dias: CFGS.flatMap((c) =>
      Array.from({ length: 28 }, (_, i) => sumarDias('2026-11-30', i))
        .filter((f) => bd.venta(c.companyId, f))
        .map((fecha) => ({
          company_id: c.companyId,
          fecha,
          origenes: {
            mostrador: {
              pedidos: 1,
              venta_cent: bd.venta(c.companyId, fecha),
              descuento_cent: 0,
              lineas: 1,
            },
          },
        })),
    ),
    metas: [],
    metasDiarias: [],
    costeo: [],
    rappi: [],
    conRappi: [],
    menu: [],
    operacion: [],
  });
  const periodo = (desde: string, hasta: string, anteriorDesde: string, anteriorHasta: string) => ({
    clave: '7d' as const,
    desde,
    hasta,
    anteriorDesde,
    anteriorHasta,
    etiqueta: '',
  });

  it('la que abrió dentro del periodo anterior va sin cambio, fuera del total y del ranking', () => {
    const p = periodo('2026-12-21', '2026-12-27', '2026-12-14', '2026-12-20');
    const r = armarRendimiento(entrada(), p);
    expect(r.filas.find((f) => f.companyId === 805)).toMatchObject({
      crecimiento: null,
      ventaAnteriorCent: 4 * 500,
    });
    expect(r.total).toMatchObject({ ventaCent: 7 * 610, crecimiento: 0, sinBase: 1 });
    const k = armarComparativa(entrada(), p).rankings.find((x) => x.id === 'crecimiento')!;
    expect(k.todas.map((f) => f.companyId)).toEqual([513]);
    expect(k.sinDatos).toEqual([NUEVA.nombre]);
    expect(k.aviso).toBe('Solo 1 de 2 tiene periodo anterior completo para comparar.');
  });

  it('desde que el periodo anterior empieza el día que abrió, cuenta', () => {
    const r = armarRendimiento(entrada(), periodo('2026-12-22', '2026-12-26', '2026-12-17', '2026-12-21'));
    expect(r.filas.find((f) => f.companyId === 805)!.crecimiento).toBe(0);
    expect(r.total.sinBase).toBe(0);
  });
});

describe('BI', () => {
  it('separarPorApertura: la fecha más tardía entre bi_tiendas y la config; sin fecha, abierta', async () => {
    expect(await separarPorApertura([384, 805], '2026-12-14')).toBeNull(); // Sin poder leer bi_tiendas no se adivina.
    bd.aperturas = [];
    expect(await separarPorApertura([384, 805], '2026-12-14')).toEqual({ abiertas: [384], nuevas: [805] });
    bd.aperturas = [
      { company_id: 384, fecha_apertura: '2024-01-02' }, // Inicio del histórico de Zoho, no su apertura.
      { company_id: 612, fecha_apertura: '2026-03-10' },
      { company_id: 805, fecha_apertura: '2026-12-10' }, // Prueba registrada como primera venta.
    ];
    expect(await separarPorApertura([384, 612, 805], '2026-12-14')).toEqual({
      abiertas: [384, 612],
      nuevas: [805],
    });
    expect((await separarPorApertura([384, 612], '2024-01-01'))!.nuevas).toEqual([612]);
    expect((await separarPorApertura([384], '2023-04-30'))!.nuevas).toEqual([384]); // Antes no hay datos.
    expect((await separarPorApertura([384, 612], '2026-03-10'))!.nuevas).toEqual([]);
  });

  const k = (v: number) => ({ venta_cent: v, venta_bruta_cent: v, tickets: v, lineas: v, unidades: v });
  const cargas = { esperados: 1, con_carga: 1, incompletos: 0 };
  const periodo = { desde: '2026-12-14', hasta: '2026-12-15' };

  it('estadoComparacion resta las nuevas del total; solo aperturas = sin comparación', () => {
    const c = estadoComparacion(
      { periodo, horaCorte: null, kpis: k(100), cargas, fuera: k(50) },
      false,
      k(160),
    );
    expect(c).toMatchObject({
      estado: 'ok',
      anterior: { ventaCent: 100 },
      actual: { ventaCent: 110, tickets: 110 },
    });
    expect(estadoComparacion({ sinComparacion: 'aperturas' }, false)).toEqual({ estado: 'aperturas' });
  });

  it('Inicio: la cifra es de todas; el cambio, de las mismas tiendas', () => {
    const kpi = (ventaCent: number) => ({ ventaCent, tickets: 10, ticketCent: ventaCent / 10, upt: 1 });
    render(
      <VistaBi
        d={{
          desde: '2026-12-21',
          hasta: '2026-12-22',
          tiendas: 2,
          actual: kpi(160_000_00),
          comparable: kpi(110_000_00),
          anterior: kpi(100_000_00),
        }}
      />,
    );
    expect(screen.getByText('$160,000')).toBeInTheDocument();
    expect(screen.getAllByText(/10\.0 %/).length).toBeGreaterThan(0);
    expect(screen.queryByText(/60\.0 %/)).toBeNull();
    expect(screen.getByText(/sin tiendas nuevas/)).toBeInTheDocument();
  });
});
