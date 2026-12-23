import { describe, expect, it } from 'vitest';
import {
  armarComparativa,
  armarHallazgos,
  armarPanel,
  armarRendimiento,
  periodoDe,
  usaPlataforma,
  type EntradaVista,
  type RappiDia,
} from '@/lib/franquiciatarios/panel/calculos';
import { sucursalesDelFranquiciatario } from '@/lib/franquiciatarios/panel/acceso';
import { gruposFranquicia } from '@/components/portal/navegacion';
import type { SucursalTablero } from '@/lib/sucursales/resumen';
import { sumarDias } from '@/lib/sucursales/tiempo';

const HOY = '2026-12-11';
const cifras = (venta: number, pedidos = 10, rappi = 0) => ({
  mostrador: { pedidos, venta_cent: venta - rappi, descuento_cent: 0, lineas: pedidos },
  ...(rappi ? { rappi: { pedidos: 2, venta_cent: rappi, descuento_cent: 0, lineas: 2 } } : {}),
});
const S = [
  { companyId: 514, nombre: 'Essentia', ubicacion: 'Country Club' },
  { companyId: 384, nombre: 'Ventura', ubicacion: 'Zapopan' },
  { companyId: 459, nombre: 'Legacy', ubicacion: null },
];
const tablero = (id: number, venta: number | null, base?: number): SucursalTablero => ({
  companyId: id,
  nombre: String(id),
  ciudad: 'Guadalajara',
  sinCorte: venta === null,
  completa: false,
  corteSegundo: venta === null ? null : 49_200,
  hoy: venta === null ? {} : cifras(venta),
  comparable: base === undefined || venta === null ? null : { hoy: cifras(venta), base: cifras(base) },
  comparadoA: 49_200,
});
const rappiDia = (id: number, fecha: string, extra: Partial<RappiDia> = {}): RappiDia => ({
  company_id: id,
  tienda: `t${id}`,
  fecha,
  pedidos: 10,
  rech_cbpi: 0,
  rech_cbpr: 0,
  rech_tienda_cerrada: 0,
  rech_sin_stock: 0,
  rech_demora: 0,
  finalizados: 10,
  recl_mal_estado: 0,
  recl_faltante: 0,
  recl_incorrecto: 0,
  disponibilidad: 99,
  indisponibilidad: 1,
  cocina_pedidos: 10,
  cocina_demorada: 0,
  sin_disp_minutos: 0,
  espera_repartidor: 5,
  ...extra,
});

/** 10 días cerrados de diciembre: Essentia vende 10,000/día (meta 9,000), Ventura 5,000 (meta 8,000), Legacy 7,000. */
function entrada(): EntradaVista {
  const dias: EntradaVista['dias'] = [];
  const metasDiarias: EntradaVista['metasDiarias'] = [];
  const rappi: RappiDia[] = [];
  for (let i = 1; i <= 40; i++) {
    const f = sumarDias(HOY, -i);
    dias.push({ company_id: 514, fecha: f, origenes: cifras(1_000_000, 50, 200_000) });
    dias.push({ company_id: 384, fecha: f, origenes: cifras(500_000, 40) });
    dias.push({ company_id: 459, fecha: f, origenes: cifras(700_000, 35) });
    metasDiarias.push({ company_id: 514, fecha: f, venta_cent: 900_000 });
    metasDiarias.push({ company_id: 384, fecha: f, venta_cent: 800_000 });
    if (i <= 7) {
      rappi.push(rappiDia(514, f, { cocina_demorada: 1, espera_repartidor: 4 }));
      rappi.push(rappiDia(384, f, { disponibilidad: 80, cocina_demorada: 3, recl_faltante: 1 }));
    }
  }
  return {
    hoy: HOY,
    sucursales: S,
    tablero: [tablero(514, 400_000, 320_000), tablero(384, 100_000, 200_000), tablero(459, null)],
    dias,
    metas: [
      { company_id: 514, mes: '2026-12-01', venta_cent: 27_900_000 },
      { company_id: 384, mes: '2026-12-01', venta_cent: 24_800_000 },
    ],
    metasDiarias,
    costeo: [
      { company_id: 514, mes: '2026-12-01', completa: false, margen: 0.68 },
      { company_id: 384, mes: '2026-11-01', completa: true, margen: 0.55 },
    ],
    rappi,
    conRappi: [514, 384],
    // «Rosca» apagada en las 3 = de marca; Ventura además apaga 4 propios.
    menu: [
      { company_id: 514, apagados: [{ clave: 'rosca', nombre: 'Rosca de Reyes' }] },
      {
        company_id: 384,
        apagados: ['rosca', 'a', 'b', 'c', 'd'].map((clave) => ({
          clave,
          nombre: clave === 'rosca' ? 'Rosca de Reyes' : clave,
        })),
      },
      { company_id: 459, apagados: [{ clave: 'rosca', nombre: 'Rosca de Reyes' }] },
    ],
    operacion: [
      {
        company_id: 514,
        ultimoRegistro: HOY,
        checklist: Array.from({ length: 10 }, (_, i) => ({
          dia: sumarDias(HOY, -(i + 1)),
          avance: i === 0 ? 0.5 : 1,
        })),
        conteos: Array.from({ length: 9 }, (_, i) => sumarDias(HOY, -(i + 2))),
        hoy: { avisos: 2, avance: 0.4 },
      },
      { company_id: 384, ultimoRegistro: null, checklist: [], conteos: [], hoy: null },
      { company_id: 459, ultimoRegistro: '2026-11-01', checklist: [], conteos: [], hoy: null },
    ],
  };
}

describe('periodos (días cerrados, hasta ayer)', () => {
  it('mes en curso contra los mismos días del mes anterior; el día 1 cae en el mes anterior completo', () => {
    expect(periodoDe('mes', HOY)).toMatchObject({
      desde: '2026-12-01',
      hasta: '2026-12-10',
      anteriorDesde: '2026-11-01',
      anteriorHasta: '2026-11-10',
      etiqueta: '1–10 dic',
    });
    expect(periodoDe('mes', '2026-12-01')).toMatchObject({ desde: '2026-11-01', hasta: '2026-11-30' });
    // 31 de marzo contra febrero: se recorta al fin de febrero.
    expect(periodoDe('mes', '2027-04-01')).toMatchObject({
      desde: '2027-03-01',
      hasta: '2027-03-31',
      anteriorDesde: '2027-02-01',
      anteriorHasta: '2027-02-28',
    });
    expect(periodoDe('7d', HOY)).toMatchObject({
      desde: '2026-12-04',
      hasta: '2026-12-10',
      anteriorDesde: '2026-11-27',
      anteriorHasta: '2026-12-03',
    });
  });

  it('usa la plataforma = checklist o conteo en los últimos 14 días', () => {
    expect(usaPlataforma(HOY, HOY)).toBe(true);
    expect(usaPlataforma('2026-11-28', HOY)).toBe(true);
    expect(usaPlataforma('2026-11-27', HOY)).toBe(false);
    expect(usaPlataforma(null, HOY)).toBe(false);
  });
});

describe('panel de inicio', () => {
  const p = armarPanel(entrada());
  const t = (id: number) => p.tarjetas.find((x) => x.companyId === id)!;

  it('venta de hoy (sin corte = null, no cero) y cambio contra la semana pasada al mismo tramo', () => {
    expect(t(514).ventaHoyCent).toBe(400_000);
    expect(t(514).cambioHoy).toBeCloseTo(0.25);
    expect(t(459).ventaHoyCent).toBeNull();
    expect(t(459).cambioHoy).toBeNull();
    expect(p.ventaHoyCent).toBe(500_000);
    // Solo las que tienen base: (400k+100k) contra (320k+200k).
    expect(p.cambioHoy).toBeCloseTo(500 / 520 - 1);
  });

  it('mes = días cerrados + hoy; ritmo contra la meta acumulada a ayer', () => {
    expect(t(514).ventaMesCent).toBe(10 * 1_000_000 + 400_000);
    expect(t(514).ritmo).toBeCloseTo(1_000_000 / 900_000);
    expect(t(384).ritmo).toBeCloseTo(500_000 / 800_000);
    expect(t(459).metaMesCent).toBeNull();
    expect(t(459).avanceMes).toBeNull();
    expect(p.metaMesCent).toBe(27_900_000 + 24_800_000);
  });

  it('apertura a medio mes con meta de mes completo: la meta del mes suma solo los días abiertos', () => {
    const e = entrada();
    const diciembre = Array.from({ length: 31 }, (_, i) => `2026-12-${String(i + 1).padStart(2, '0')}`);
    e.metasDiarias = [
      ...e.metasDiarias.filter((m) => m.company_id !== 384),
      ...diciembre.map((fecha, i) => ({ company_id: 384, fecha, venta_cent: i + 1 >= 5 ? 800_000 : 0 })),
    ];
    const q = armarPanel(e);
    const v = q.tarjetas.find((x) => x.companyId === 384)!;
    expect(v.metaMesCent).toBe(27 * 800_000);
    expect(v.esperadoMes).toBeCloseTo(6 / 27); // Del 5 al 10.
    expect(q.metaMesCent).toBe(27_900_000 + 27 * 800_000);
  });

  it('insignias: meta en riesgo y Rappi primero; «sin plataforma» neutra; máximo 4; las urgentes arriba', () => {
    expect(t(384).insignias.map((i) => i.texto)).toEqual([
      'Meta en riesgo · 63 %',
      'Rappi disponible 80 %',
      '4 productos apagados en Rappi',
      'Reclamos Rappi 10.0 %',
    ]);
    expect(t(514).insignias.map((i) => i.tono)).toEqual(['warn']);
    expect(t(514).insignias[0].texto).toBe('2 avisos del checklist');
    expect(t(459).insignias).toEqual([{ tono: 'neutro', texto: 'Sin plataforma' }]);
    expect(p.tarjetas[0].companyId).toBe(384);
    expect(p.sinPlataforma).toBe(2);
    expect(t(514).serie).toHaveLength(14);
    expect(t(514).serie.every((v) => v === 1_000_000)).toBe(true);
  });
});

describe('rendimiento, qué revisar y comparativa', () => {
  const e = entrada();
  const periodo = periodoDe('mes', HOY);

  it('filas del periodo: venta, crecimiento, ticket, mezcla, meta, margen y operación solo si usa la plataforma', () => {
    const r = armarRendimiento(e, periodo);
    const f = (id: number) => r.filas.find((x) => x.companyId === id)!;
    expect(f(514)).toMatchObject({ ventaCent: 10_000_000, pedidos: 520, crecimiento: 0, margen: 0.68 });
    expect(f(514).ticketCent).toBe(Math.round(10_000_000 / 520));
    expect(f(514).mezcla.rappi).toBeCloseTo(0.2);
    expect(f(514).cumplimiento).toBeCloseTo(10 / 9);
    expect(f(514).checklist).toBeCloseTo(9.5 / 10);
    expect(f(514).conteos).toBeCloseTo(9 / 10);
    // Ventura: margen de noviembre (último calculado a la fecha del periodo), sin operación = null, no 0.
    expect(f(384).margen).toBe(0.55);
    expect(f(384).checklist).toBeNull();
    expect(f(384).rappi).toMatchObject({ apagados: 4 });
    expect(f(384).rappi!.disponibilidad).toBeCloseTo(0.8);
    expect(f(384).rappi!.cocina).toBeCloseTo(0.3);
    expect(f(459).rappi).toBeNull();
    expect(r.total.ventaCent).toBe(22_000_000);
  });

  it('hallazgos agrupados por tipo, en orden de severidad, con enlace por sucursal', () => {
    const h = armarHallazgos(e);
    expect(h.map((x) => x.id)).toEqual([
      'meta',
      'disponibilidad',
      'checklist-ayer',
      'checklist-hoy',
      'conteo',
      'bajo-meta',
      'cocina',
      'reclamos',
      'apagados',
      'margen',
      'plataforma',
      'apagados-marca',
    ]);
    expect(h.find((x) => x.id === 'apagados-marca')!.titulo).toBe(
      '1 producto apagado en todas las tiendas de Rappi',
    );
    expect(h.find((x) => x.id === 'apagados')!.sucursales).toMatchObject([
      { companyId: 384, dato: '4 productos' },
    ]);
    expect(h.find((x) => x.id === 'checklist-ayer')!.sucursales[0].dato).toBe('50 % hecho');
    expect(h.find((x) => x.id === 'plataforma')!.sucursales.map((s) => s.nombre)).toEqual([
      'Ventura',
      'Legacy',
    ]);
    expect(h.find((x) => x.id === 'meta')!.sucursales[0]).toMatchObject({
      companyId: 384,
      href: '/franquiciatarios/384/pyl',
    });
    expect(h.find((x) => x.id === 'bajo-meta')!.sucursales[0].dato).toBe('31 días');
    // Essentia: ayer sin terminar y sin conteo ayer.
    expect(h.find((x) => x.id === 'checklist-ayer')!.sucursales.map((s) => s.companyId)).toEqual([514]);
  });

  it('comparativa: top 5 con criterio, «N de total» y aviso cuando casi nadie tiene datos', () => {
    const c = armarComparativa(e, periodo);
    const r = (id: string) => c.rankings.find((x) => x.id === id)!;
    expect(r('ventas').filas.map((f) => f.companyId)).toEqual([514, 459, 384]);
    expect(r('tiempos').filas.map((f) => f.companyId)).toEqual([514, 384]);
    expect(r('tiempos').conDatos).toBe(2);
    expect(r('tiempos').filas[0].detalle).toBe('Espera del repartidor 4.0 min');
    expect(r('tiempos').aviso).toMatch(/solo de pedidos de Rappi/);
    expect(r('checklist')).toMatchObject({ conDatos: 1, total: 3, sinDatos: ['Legacy', 'Ventura'] });
    expect(r('checklist').aviso).toBe('Solo 1 de 3 tiene datos en el periodo.');
    expect(r('margen').filas.map((f) => f.texto)).toEqual(['68.0 %', '55.0 %']);
    expect(r('crecimiento').filas[0].texto).toBe('+0.0 %');
    // Rappi (normal + Turbo, del portal): solo quien vendió en Rappi; ya no hay ranking de inventario.
    expect(r('ventas-rappi')).toMatchObject({ conDatos: 1, total: 3, sinDatos: ['Legacy', 'Ventura'] });
    expect(r('ventas-rappi').filas[0]).toMatchObject({ companyId: 514 });
    expect(r('ventas-rappi').filas[0].detalle).toMatch(/pedidos · 20 % de su venta$/);
    expect(c.rankings.some((x) => x.id === 'inventario')).toBe(false);
  });
});

describe('acceso a la vista del franquiciatario', () => {
  it('solo franquiciatario o admin con 2+ sucursales; gerente y barista no la ven', () => {
    const r = sucursalesDelFranquiciatario(
      new Map([
        [514, 'franquiciatario'],
        [384, 'franquiciatario'],
        [459, 'gerente'],
      ] as const),
    );
    expect(r?.sucursales.map((s) => s.nombre)).toEqual(['Essentia', 'Ventura']);
    expect(sucursalesDelFranquiciatario(new Map([[514, 'franquiciatario']]))).toBeNull();
    expect(
      sucursalesDelFranquiciatario(
        new Map([
          [514, 'gerente'],
          [384, 'gerente'],
        ]),
      ),
    ).toBeNull();
    expect(
      sucursalesDelFranquiciatario(
        new Map([
          [514, 'barista'],
          [384, 'barista'],
        ]),
      ),
    ).toBeNull();
    // Admin («Ver como» admin o franquiciatario) ve todas las configuradas; ids que no existen no cuentan.
    expect(
      sucursalesDelFranquiciatario(
        new Map([
          [514, 'admin'],
          [999_999, 'admin'],
        ]),
      ),
    ).toBeNull();
  });
});

describe('menú «Mis sucursales»', () => {
  const titulos = (g: ReturnType<typeof gruposFranquicia>) => g.map((x) => x.titulo);
  const base = { companyId: 514, nombre: 'Essentia', gestor: true, varias: true };
  it('franquiciatario: Panel, Rendimiento y Comparativa; gerente con varias: la lista de siempre', () => {
    expect(titulos(gruposFranquicia({ panel: true }))).toEqual(['Mis sucursales']);
    const f = gruposFranquicia({ ...base, panel: true });
    expect(titulos(f)).toEqual(['Essentia', 'Gerencia', 'Mis sucursales']);
    expect(f.at(-1)!.enlaces.map((e) => e.href)).toEqual([
      '/franquiciatarios',
      '/franquiciatarios/mis-sucursales',
      '/franquiciatarios/comparativa',
    ]);
    expect(titulos(gruposFranquicia(base))).toEqual(['Essentia', 'Gerencia', 'Sucursales']);
    expect(titulos(gruposFranquicia({ ...base, gestor: false, varias: false }))).toEqual(['Essentia']);
  });

  it('Inventario: una vez para cada quien; la cuenta de baristas no lleva Existencias ni lo demás de gerencia', () => {
    const rutas = (gestor: boolean) =>
      gruposFranquicia({ ...base, gestor, varias: false }).flatMap((g) => g.enlaces.map((e) => e.href));
    for (const gestor of [true, false])
      expect(rutas(gestor).filter((h) => h === '/franquiciatarios/514/inventario')).toHaveLength(1);
    for (const r of ['existencias', 'compras', 'proveedores', 'pyl'])
      expect(rutas(false)).not.toContain(`/franquiciatarios/514/${r}`);
  });

  it('P&L y metas: solo con pyl (franquiciatario o admin); la gerencia conserva el resto de su grupo', () => {
    const gerencia = (f: Parameters<typeof gruposFranquicia>[0]) =>
      gruposFranquicia(f)
        .find((g) => g.titulo === 'Gerencia')!
        .enlaces.map((e) => e.href);
    expect(gerencia(base)).not.toContain('/franquiciatarios/514/pyl');
    expect(gerencia(base)).toContain('/franquiciatarios/514/compras');
    expect(gerencia({ ...base, pyl: true })).toContain('/franquiciatarios/514/pyl');
  });
});

describe('correcciones de la revisión', () => {
  it('avance del mes del total: solo la venta de las que tienen meta (Legacy no tiene)', () => {
    const p = armarPanel(entrada());
    const conMeta = p.tarjetas.filter((t) => t.metaMesCent !== null).reduce((s, t) => s + t.ventaMesCent, 0);
    expect(p.avanceMes).toBeCloseTo(conMeta / (27_900_000 + 24_800_000));
    expect(p.ventaMesCent).toBeGreaterThan(conMeta);
  });

  it('entre 00:00 y 4:00 el «ayer» del checklist y el conteo es el del día de operación', () => {
    const e = { ...entrada(), diaOperacion: sumarDias(HOY, -1) };
    // Día de operación 10-dic: «ayer» = 9-dic, completo (avance 1) y con conteo.
    const h = armarHallazgos(e);
    expect(h.find((x) => x.id === 'checklist-ayer')).toBeUndefined();
    expect(h.find((x) => x.id === 'conteo')).toBeUndefined();
  });

  it('espera del repartidor en 0.00 (sin dato) no baja el promedio', () => {
    const e = entrada();
    e.rappi = e.rappi.map((r, i) =>
      r.company_id === 514 && i % 4 === 0 ? { ...r, espera_repartidor: 0 } : r,
    );
    const f = armarRendimiento(e, periodoDe('7d', HOY)).filas.find((x) => x.companyId === 514)!;
    expect(f.rappi!.espera).toBe(4);
  });
});

describe('datos de la tarjeta y de las gráficas', () => {
  const e = entrada();
  const p = armarPanel(e);
  const t = (id: number) => p.tarjetas.find((x) => x.companyId === id)!;
  it('14 días con meta, promedio, días en meta, canales y ticket del mes', () => {
    expect(t(514).dias).toHaveLength(14);
    expect(t(514).dias[13]).toEqual({ fecha: '2026-12-10', ventaCent: 1_000_000, metaCent: 900_000 });
    expect(t(514).promedio14Cent).toBe(1_000_000);
    expect(t(514)).toMatchObject({ diasEnMeta: 14, diasConMeta: 14 });
    expect(t(384)).toMatchObject({ diasEnMeta: 0, diasConMeta: 14 });
    expect(t(459).diasConMeta).toBe(0);
    expect(t(514).mezclaMes.rappi).toBeCloseTo((10 * 200_000) / (10 * 1_000_000 + 400_000));
    expect(t(514).pedidosMes).toBe(10 * 52 + 10);
  });
  it('checklist: semana de operación (sin checklist = null), conteo de ayer; sin plataforma = null', () => {
    const op = t(514).operacion!;
    expect(op.semana.map((d) => d.avance)).toEqual([1, 1, 1, 1, 1, 1, 0.5]);
    expect(op.hoy).toMatchObject({ avance: 0.4, avisos: 2 });
    expect(op.conteoAyer).toBe(false);
    expect(op.ultimoConteo).toBe('2026-12-09');
    expect(t(384).operacion).toBeNull();
    expect(t(514).rappi7).toMatchObject({ pedidos: 70 });
  });
  it('rendimiento diario y comparativa: todas en orden y puntaje general', () => {
    const r = armarRendimiento(e, periodoDe('mes', HOY));
    expect(r.filas[0].diario).toHaveLength(10);
    // Gran Plaza (459) no tiene meta: la del grupo no se compara contra una meta parcial.
    expect(r.total.diario[0]).toEqual({ fecha: '2026-12-01', ventaCent: 2_200_000, metaCent: null });
    const conMeta = armarRendimiento(
      { ...e, sucursales: e.sucursales.filter((x) => x.companyId !== 459) },
      periodoDe('mes', HOY),
    );
    expect(conMeta.total.diario[0].metaCent).toBe(1_700_000);
    const c = armarComparativa(e, periodoDe('mes', HOY));
    expect(c.rankings.find((x) => x.id === 'ventas')!.todas.map((x) => x.companyId)).toEqual([514, 459, 384]);
    expect(c.general[0].companyId).toBe(514);
    expect(c.general.every((g) => g.puntaje >= 0 && g.puntaje <= 1)).toBe(true);
  });
});

describe('revisión: empates y menú de la marca', () => {
  it('empate en un ranking: mismo puntaje y las dos cuentan como primer lugar', () => {
    const e = entrada();
    // Mismo margen para 514 y 384.
    const c = armarComparativa(
      { ...e, costeo: e.costeo.map((x) => ({ ...x, margen: 0.6 })) },
      periodoDe('mes', HOY),
    );
    const margen = c.rankings.find((r) => r.id === 'margen')!;
    expect(margen.todas.map((x) => x.valor)).toEqual([0.6, 0.6]);
    const g = (id: number) => c.general.find((x) => x.companyId === id)!;
    expect(g(514).primeros).toBeGreaterThanOrEqual(1);
    expect(g(384).primeros).toBeGreaterThanOrEqual(1);
  });
  it('sucursal con menú leído y sin apagados cuenta en el denominador de «marca»', () => {
    const e = entrada();
    // 4 menús leídos, «rosca» apagada solo en 3: 3 < ceil(4 × 0.8) = 4, ya no es de marca.
    const h = armarHallazgos({ ...e, menu: [...e.menu, { company_id: 515, apagados: [] }] });
    expect(h.some((x) => x.id === 'apagados-marca')).toBe(false);
    // Tiendas sin menú leído no cuentan: 5 con Rappi, 3 menús leídos y «rosca» en los 3 = de marca.
    const h2 = armarHallazgos({ ...e, conRappi: [514, 384, 459, 515, 516] });
    expect(h2.some((x) => x.id === 'apagados-marca')).toBe(true);
  });
});
