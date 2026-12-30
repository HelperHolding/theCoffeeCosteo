import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { configDe, type ConfigSucursal } from '../../lib/sucursales/config';
import { __reiniciarParaPruebas } from '../../lib/sucursales/datos';
import { anioAntes, ventanasRapido } from '../../lib/sucursales/periodo-rapido';
import {
  construirPeriodoRapido,
  productosDe,
  type RpcPeriodoSucursal,
} from '../../lib/sucursales/periodo-rapido-servidor';
import { diasEntre, sumarDias } from '../../lib/sucursales/tiempo';
import { filtrosRango, hojasRango } from '../../components/sucursales/ventas-sucursal-excel';
import { apiFalsa, pedido, type PedidoApi } from './sucursales-fixtures';

/** Periodos de calendario de En vivo (docs/sucursales/16): ventanas, sumas de días guardados + hoy y comparación. */
describe('ventanas', () => {
  it('semana: de lunes a hoy contra los mismos días de la anterior', () => {
    // Miércoles 30-dic-2026.
    expect(ventanasRapido('semana', '2026-12-30')).toEqual({
      periodo: { desde: '2026-12-28', hasta: '2026-12-30' },
      base: { desde: '2026-12-21', hasta: '2026-12-23' },
      comparable: { desde: '2026-12-28', hasta: '2026-12-30' },
      parDeHoy: '2026-12-23',
    });
    expect(ventanasRapido('semana', '2026-12-28').periodo.desde).toBe('2026-12-28'); // lunes
    expect(ventanasRapido('semana', '2027-01-03').periodo.desde).toBe('2026-12-28'); // domingo, cruza el año
  });
  it('mes: mismos días del mes anterior; si fue más corto, solo se comparan los suyos', () => {
    expect(ventanasRapido('mes', '2026-12-30')).toMatchObject({
      base: { desde: '2026-11-01', hasta: '2026-11-30' },
      parDeHoy: '2026-11-30',
    });
    expect(ventanasRapido('mes', '2026-12-31')).toEqual({
      periodo: { desde: '2026-12-01', hasta: '2026-12-31' },
      base: { desde: '2026-11-01', hasta: '2026-11-30' },
      comparable: { desde: '2026-12-01', hasta: '2026-12-30' },
      parDeHoy: null,
    });
    expect(ventanasRapido('mes', '2027-01-01').base).toEqual({ desde: '2026-12-01', hasta: '2026-12-01' });
    expect(ventanasRapido('mes', '2027-03-30').comparable).toEqual({
      desde: '2027-03-01',
      hasta: '2027-03-28',
    });
  });
  it('mes anterior: completo contra el completo previo, también en enero', () => {
    expect(ventanasRapido('mes-anterior', '2027-01-15')).toMatchObject({
      periodo: { desde: '2026-12-01', hasta: '2026-12-31' },
      base: { desde: '2026-11-01', hasta: '2026-11-30' },
      parDeHoy: null,
    });
  });
  it('año: días cerrados contra los mismos del año anterior; el 1 de enero no hay', () => {
    expect(ventanasRapido('anio', '2026-12-30')).toEqual({
      periodo: { desde: '2026-01-01', hasta: '2026-12-30' },
      base: { desde: '2025-01-01', hasta: '2025-12-29' },
      comparable: { desde: '2026-01-01', hasta: '2026-12-29' },
      parDeHoy: null,
    });
    expect(ventanasRapido('anio', '2027-01-01').comparable).toBeNull();
    expect(anioAntes('2028-02-29')).toBe('2027-02-28');
  });
});

// Sin fecha de apertura: la real de Cd. Juárez (feb 2026) cambiaría la comparación del año.
const cfg: ConfigSucursal = { ...configDe(612)!, apertura: undefined };
// Jueves 22-oct-2026, 12:00 en Cd. Juárez.
const AHORA = Date.UTC(2026, 9, 22, 18, 0, 0);
const VACIO: RpcPeriodoSucursal = {
  primera: '2025-10-01',
  abiertos: [],
  rappi_zoho: null,
  dias: [],
  horas: [],
  productos: [],
  pagos: [],
};
type Dia = { mostrador?: number; app?: number; rappi?: number; descuento?: number };
/** Base falsa: un pedido por origen y día, a las 9:00. Los días de la lista `abiertos` no están cerrados. */
const base =
  (dias: Record<string, Dia>, abiertos: string[] = [], extra: Partial<RpcPeriodoSucursal> = {}) =>
  async (desde: string, hasta: string, detalle: boolean): Promise<RpcPeriodoSucursal> => {
    const r: RpcPeriodoSucursal = { ...structuredClone(VACIO), ...extra };
    r.abiertos = abiertos.filter((f) => f >= desde && f <= hasta);
    for (const [f, d] of Object.entries(dias)) {
      if (f < desde || f > hasta) continue;
      for (const o of ['mostrador', 'app', 'rappi'] as const) {
        const v = d[o];
        if (!v) continue;
        r.dias.push([f, o, 1, v, d.descuento ?? 0, 1]);
        r.horas.push([o, 9, 1, v]);
        if (detalle) {
          r.productos.push(['codigo:4MIL', '4MIL', 'Matcha Iced Latte', o, 1, v]);
          r.pagos.push([o, o === 'rappi' ? 'RAPPI' : 'CARTAO', 1, v]);
        }
      }
    }
    return r;
  };
let urls: string[];
const montar = (porFecha: Record<string, PedidoApi[]>, falla = false) => {
  const api = apiFalsa(porFecha);
  urls = [];
  __reiniciarParaPruebas({
    fetch: async (u, i) => {
      if (!String(u).includes('/company/list')) urls.push(String(u));
      if (falla && !String(u).includes('/company/list')) return new Response('x', { status: 500 });
      return api.fetch(u, i);
    },
    esperar: async () => {},
    ahora: () => AHORA,
    token: () => 't',
  });
};
beforeEach(() => montar({}));

describe('construirPeriodoRapido', () => {
  it('semana: días guardados + hoy de la API, y la base cortada a la misma hora', async () => {
    montar({
      '2026-10-22': [pedido('2026-10-22', '11:00:00'), pedido('2026-10-22', '13:00:00')],
      '2026-10-15': [pedido('2026-10-15', '10:00:00'), pedido('2026-10-15', '20:00:00')],
    });
    const leer = vi.fn(
      base({
        '2026-10-19': { mostrador: 10000 },
        '2026-10-21': { app: 5000 },
        '2026-10-12': { mostrador: 8000 },
      }),
    );
    const d = (await construirPeriodoRapido(cfg, 'todos', 'semana', { leer }))!;
    expect(leer.mock.calls).toEqual([
      ['2026-10-19', '2026-10-21', true],
      ['2026-10-12', '2026-10-14', false],
    ]);
    expect(d.periodo).toEqual({ desde: '2026-10-19', hasta: '2026-10-22', dias: 4, incluyeHoy: true });
    // Hoy: el de las 11:00 (165.00); el de las 13:00 todavía no pasa.
    expect(d.kpis).toMatchObject({ pedidos: 3, ventaCent: 31500 });
    // Base: 80.00 + el de las 10:00 del jueves pasado; el de las 20:00 no.
    expect(d.kpisBase).toMatchObject({ pedidos: 2, ventaCent: 24500 });
    expect(d.comparativo!.venta).toBeCloseTo(7000 / 24500);
    expect(d.porDia.map((x) => [x.fecha, x.ventaCent, x.base?.ventaCent])).toEqual([
      ['2026-10-19', 10000, 8000],
      ['2026-10-20', 0, 0],
      ['2026-10-21', 5000, 0],
      ['2026-10-22', 16500, 16500],
    ]);
    expect(d.lecturas.periodo.estado).toBe('completa');
    expect(d.conciliacion.diferenciaCent).toBe(0);
    expect(d.productosTop[0]).toMatchObject({ codigo: '4MIL', importeCent: 24000, lineas: 3 });
    expect(d.pagos.reduce((s, p) => s + p.ventaCent, 0)).toBe(31500);
    expect(d.porHora.periodo[9].pedidos).toBe(2);
    expect(d.porHora.periodo[11].pedidos).toBe(1);
    // Solo hoy y su par: dos días a la API, no toda la semana.
    expect(new Set(urls.map((u) => u.match(/2026-\d\d-\d\d/)?.[0]))).toEqual(
      new Set(['2026-10-22', '2026-10-15']),
    );
  });

  it('el filtro de origen aplica a todo menos al desglose por origen', async () => {
    const leer = base({ '2026-10-05': { mostrador: 10000, rappi: 6000, descuento: 500 } });
    const d = (await construirPeriodoRapido(cfg, 'rappi', 'mes', { leer }))!;
    expect(d.kpis).toMatchObject({ pedidos: 1, ventaCent: 6000, descuentoCent: 500, brutoCent: 6500 });
    expect(d.pagos.map((p) => p.metodo)).toEqual(['RAPPI']);
    expect(d.origenes.map((o) => [o.origen, o.ventaCent])).toEqual([
      ['mostrador', 10000],
      ['rappi', 6000],
    ]);
  });

  it('ayer sin cierre se lee de la API; un día viejo sin lectura se avisa y no se compara', async () => {
    montar({ '2026-10-21': [pedido('2026-10-21', '20:00:00')] });
    const d = (await construirPeriodoRapido(cfg, 'todos', 'mes', {
      leer: base({ '2026-10-05': { mostrador: 1000 } }, ['2026-10-21']),
    }))!;
    expect(d.kpis.ventaCent).toBe(17500);
    expect(d.lecturas.periodo.estado).toBe('completa');
    const m = (await construirPeriodoRapido(cfg, 'todos', 'mes', {
      leer: base({ '2026-10-05': { mostrador: 1000 } }, ['2026-10-10']),
    }))!;
    expect(m.lecturas.periodo).toMatchObject({ estado: 'parcial' });
    expect(m.lecturas.periodo.avisos[0]).toMatch(/1 día sin lectura completa/);
    expect(m.comparativo).toBeNull();
  });

  it('si la API falla hoy, quedan los días cerrados y se avisa; si no hay nada, es error y no venta cero', async () => {
    montar({}, true);
    const d = (await construirPeriodoRapido(cfg, 'todos', 'mes', {
      leer: base({ '2026-10-05': { mostrador: 1000 } }),
    }))!;
    expect(d.kpis.ventaCent).toBe(1000);
    expect(d.lecturas.periodo.estado).toBe('parcial');
    expect(d.lecturas.periodo.avisos.join(' ')).toMatch(/No se pudo leer hoy/);
    expect(d.comparativo).toBeNull();
    const n = (await construirPeriodoRapido(cfg, 'todos', 'mes', { leer: base({}) }))!;
    expect(n.lecturas.periodo.estado).toBe('error');
  });

  it('si la base no contesta, null (nunca ceros)', async () => {
    expect(await construirPeriodoRapido(cfg, 'todos', 'anio', { leer: async () => null })).toBeNull();
  });

  it('mes anterior no toca la API', async () => {
    const d = (await construirPeriodoRapido(cfg, 'todos', 'mes-anterior', {
      leer: base({ '2026-09-01': { mostrador: 2000 }, '2026-08-31': { mostrador: 1000 } }),
    }))!;
    expect(urls).toEqual([]);
    expect(d.periodo).toMatchObject({ desde: '2026-09-01', hasta: '2026-09-30', incluyeHoy: false });
    // Agosto tiene 31 días: el 31 cuenta en el total aunque no tenga par en la gráfica.
    expect(d.kpisBase!.ventaCent).toBe(1000);
    expect(d.comparativo!.venta).toBeCloseTo(1);
  });

  it('año: por mes, sin comparar si el año anterior no está guardado completo', async () => {
    const dias: Record<string, Dia> = {};
    for (let f = '2025-10-01'; f <= '2026-10-21'; f = sumarDias(f, 1)) dias[f] = { mostrador: 100 };
    const d = (await construirPeriodoRapido(cfg, 'todos', 'anio', { leer: base(dias) }))!;
    expect(d.kpis.ventaCent).toBe((diasEntre('2026-01-01', '2026-10-21') + 1) * 100);
    expect(d.rapido!.sinBase).toEqual({ motivo: 'historial', fecha: '2025-10-01' });
    expect(d.kpisBase).toBeNull();
    expect(d.comparativo).toEqual({ venta: null, pedidos: null, ticket: null });
    const meses = d.rapido!.porMes!;
    expect(meses).toHaveLength(10);
    expect(meses[8]).toMatchObject({ mes: '2026-09', ventaCent: 3000, base: null });
    // Octubre en curso: 21 días cerrados contra los mismos 21 de 2025.
    expect(meses[9].base).toEqual({ desde: '2025-10-01', hasta: '2025-10-21', pedidos: 21, ventaCent: 2100 });
  });

  it('año con el anterior completo: hoy cuenta en la venta y no en el cambio', async () => {
    montar({ '2026-10-22': [pedido('2026-10-22', '11:00:00')] });
    const dias: Record<string, Dia> = {};
    for (let f = '2025-01-01'; f <= '2026-10-21'; f = sumarDias(f, 1))
      dias[f] = { mostrador: f < '2026' ? 100 : 150 };
    const d = (await construirPeriodoRapido(cfg, 'todos', 'anio', {
      leer: base(dias, [], { primera: '2024-01-01' }),
    }))!;
    expect(d.rapido!.sinBase).toBeNull();
    expect(d.kpis.ventaCent).toBe(294 * 150 + 16500);
    expect(d.comparativo!.venta).toBeCloseTo(0.5);
  });

  it('sucursal recién abierta: sin comparación y sin contar como faltantes los días antes de abrir', async () => {
    const nueva: ConfigSucursal = { ...cfg, apertura: '2026-10-20' };
    const d = (await construirPeriodoRapido(nueva, 'todos', 'mes', {
      leer: base({ '2026-10-20': { mostrador: 1000 } }, ['2026-10-01', '2026-10-19'], {
        primera: '2026-10-20',
      }),
    }))!;
    expect(d.lecturas.periodo.estado).toBe('completa');
    expect(d.rapido!.sinBase).toEqual({ motivo: 'apertura', fecha: '2026-10-20' });
    expect(d.kpisBase).toBeNull();
  });

  it('Excel: por mes en el año, sin columnas que la base no guarda', async () => {
    const d = (await construirPeriodoRapido(cfg, 'todos', 'anio', {
      leer: base({ '2026-03-05': { mostrador: 1000 } }, [], { rappi_zoho: '2026-09-30' }),
    }))!;
    expect(filtrosRango(d)[0][0]).toBe('Este año');
    const hojas = hojasRango(d);
    expect(hojas.map((h) => h.nombre)).toContain('Por mes');
    const datos = hojas[0].filas.map((f) => String(f.Dato));
    expect(datos).not.toContain('Pedidos con descuento');
    expect(datos).toContain('Rappi hasta el 2026-09-30');
    expect(Object.keys(hojas.find((h) => h.nombre === 'Lo más vendido')!.filas[0])).not.toContain('Pedidos');
  });
});

describe('días sin leer y bordes del calendario', () => {
  const alDia = (fecha: string, hora = 18) => {
    const api = apiFalsa({});
    return (falla = false) =>
      __reiniciarParaPruebas({
        fetch: async (u, i) =>
          falla && !String(u).includes('/company/list')
            ? new Response('x', { status: 500 })
            : api.fetch(u, i),
        esperar: async () => {},
        ahora: () => Date.parse(`${fecha}T${hora}:00:00Z`),
        token: () => 't',
      });
  };
  const todos = (desde: string, hasta: string, cent = 100) => {
    const x: Record<string, Dia> = {};
    for (let f = desde; f <= hasta; f = sumarDias(f, 1)) x[f] = { mostrador: cent };
    return x;
  };

  it('un día sin lectura no sale como venta cero y deja a su mes sin base', async () => {
    alDia('2026-12-30')();
    const dias = todos('2025-10-01', '2026-12-29');
    delete dias['2026-10-10'];
    const d = (await construirPeriodoRapido(cfg, 'todos', 'anio', { leer: base(dias, ['2026-10-10']) }))!;
    expect(d.porDia.find((x) => x.fecha === '2026-10-10')).toMatchObject({ incompleto: 'sin-lectura' });
    const [oct, nov] = d.rapido!.porMes!.slice(9, 11);
    expect(oct).toMatchObject({ ventaCent: 3000, sinLeer: 1, base: null });
    expect(nov).toMatchObject({ ventaCent: 3000, sinLeer: 0, base: { ventaCent: 3000 } });
    const fila = hojasRango(d)
      .find((h) => h.nombre === 'Por día')!
      .filas.find((f) => f.Fecha === '2026-10-10')!;
    expect([fila.Pedidos, fila['Venta (MXN)'], fila['Cambio de venta (%)']]).toEqual([
      null,
      'Sin lectura',
      null,
    ]);
  });

  it('sin un solo día leído es error, no venta cero (mes sin cierres, sucursal sin nada guardado)', async () => {
    alDia('2026-12-30')();
    const nov = Array.from({ length: 30 }, (_, i) => sumarDias('2026-11-01', i));
    for (const primera of ['2025-10-01', null]) {
      const d = (await construirPeriodoRapido(cfg, 'todos', 'mes-anterior', {
        leer: base({}, nov, { primera }),
      }))!;
      expect(d.lecturas.periodo.estado).toBe('error');
    }
  });

  it('día 1 con la API caída: ese mes dice «Sin lectura» en la gráfica y en el Excel', async () => {
    alDia('2026-12-01')(true);
    const d = (await construirPeriodoRapido(cfg, 'todos', 'anio', {
      leer: base(todos('2025-10-01', '2026-11-30')),
    }))!;
    expect(d.rapido!.porMes!.at(-1)).toMatchObject({ mes: '2026-12', sinLectura: true });
    const hojas = hojasRango(d);
    expect(hojas.find((h) => h.nombre === 'Por mes')!.filas.at(-1)).toMatchObject({
      Pedidos: null,
      'Venta (MXN)': 'Sin lectura',
    });
    expect(hojas[0].filas.find((f) => f.Dato === 'Días con venta')!.Unidad).toBe('de 334 leídos');
    expect(hojas[0].filas.find((f) => f.Dato === 'Comparativo')!.Valor).toMatch(/ventas guardadas desde/);
  });

  it('filtro Rappi: si solo falla el portal de Rappi, hoy queda sin lectura y no en cero', async () => {
    alDia('2026-12-30')();
    const leer = base(todos('2026-12-01', '2026-12-29'));
    const hoy = async (o: 'rappi' | 'todos') =>
      (await construirPeriodoRapido(cfg, o, 'semana', { leer, rappi: async () => null }))!.porDia.at(-1)!
        .incompleto;
    expect(await hoy('rappi')).toBe('sin-lectura');
    expect(await hoy('todos')).toBe('parcial');
  });

  it('abierta pero sin guardar los primeros días: esos días se avisan', async () => {
    alDia('2026-12-30')();
    const abiertos = Array.from({ length: 14 }, (_, i) => sumarDias('2026-12-01', i));
    const d = (await construirPeriodoRapido({ ...cfg, apertura: '2026-12-05' }, 'todos', 'mes', {
      leer: base(todos('2026-12-15', '2026-12-29'), abiertos, { primera: '2026-12-15' }),
    }))!;
    expect(d.lecturas.periodo.estado).toBe('parcial');
    expect(d.porDia.filter((x) => x.incompleto).map((x) => x.fecha)).toEqual(abiertos.slice(4));
  });

  it('31 de diciembre: si solo falla hoy, el cambio de los 30 días comparables se conserva', async () => {
    alDia('2026-12-31')(true);
    const leer = base({ ...todos('2026-11-01', '2026-11-30'), ...todos('2026-12-01', '2026-12-30', 150) });
    const d = (await construirPeriodoRapido(cfg, 'todos', 'mes', { leer }))!;
    expect(d.lecturas.periodo.estado).toBe('parcial');
    expect(d.comparativo!.venta).toBeCloseTo(0.5);
    expect(d.porDia.at(-1)).toMatchObject({ fecha: '2026-12-31', incompleto: 'sin-lectura', base: null });
  });

  it('año bisiesto y el siguiente: las bases por mes suman lo mismo que la del año', async () => {
    for (const [hoy, febrero] of [
      ['2028-03-10', { desde: '2027-02-01', hasta: '2027-02-28', ventaCent: 2800 }],
      ['2029-03-10', { desde: '2028-02-01', hasta: '2028-02-29', ventaCent: 2900 }],
    ] as const) {
      alDia(hoy)();
      const leer = base(todos('2026-01-01', sumarDias(hoy, -1)));
      const d = (await construirPeriodoRapido(cfg, 'todos', 'anio', { leer }))!;
      expect(d.rapido!.porMes![1].base).toMatchObject(febrero);
      expect(d.rapido!.porMes!.reduce((s, x) => s + x.base!.ventaCent, 0)).toBe(d.kpisBase!.ventaCent);
    }
  });

  it('1 de enero: hoy a medias no se compara con el día entero del año pasado', async () => {
    alDia('2027-01-01')();
    const leer = base(todos('2025-10-01', '2026-12-31'));
    const nueva = { ...cfg, apertura: '2026-12-17' };
    expect((await construirPeriodoRapido(nueva, 'todos', 'anio', { leer }))!.rapido!.sinBase).toEqual({
      motivo: 'apertura',
      fecha: '2026-12-17',
    });
    const d = (await construirPeriodoRapido(cfg, 'todos', 'anio', { leer }))!;
    expect(d.rapido!.sinBase?.motivo).toBe('primer-dia');
    expect(d.porDia).toHaveLength(1);
    expect(d.porDia[0].base).toBeNull();
    expect(d.rapido!.porMes![0].base).toBeNull();
  });

  it('con Rappi de Zoho no hay descuentos en el Excel; con el filtro Mostrador sí', async () => {
    const leer = base({ '2026-10-05': { mostrador: 1000, descuento: 50 } }, [], { rappi_zoho: '2026-09-30' });
    const datos = async (o: 'todos' | 'mostrador') => {
      const d = (await construirPeriodoRapido(cfg, o, 'anio', { leer }))!;
      return hojasRango(d)[0].filas.map((f) => String(f.Dato));
    };
    expect(await datos('todos')).not.toContain('Descuento otorgado');
    expect(await datos('mostrador')).toContain('Descuento otorgado');
  });
});

it('el Rappi de Zoho se une por nombre a su código solo si ese nombre tiene uno', () => {
  const ps = productosDe(
    [
      ['codigo:ICL', 'ICL', 'Iced Latte', 'mostrador', 2, 1000],
      [null, null, 'ICED LATTE', 'rappi', 1, 700],
      ['codigo:A', 'A', 'Generic', 'mostrador', 1, 100],
      ['codigo:B', 'B', 'Generic', 'app', 1, 100],
      [null, null, 'GENERIC', 'rappi', 1, 50],
    ],
    () => true,
  );
  expect(ps.map((p) => [p.clave, p.nombre, p.importeCent])).toEqual([
    ['codigo:ICL', 'Iced Latte', 1700],
    ['codigo:A', 'Generic', 100],
    ['codigo:B', 'Generic', 100],
    ['nombre:generic', 'GENERIC', 50],
  ]);
  expect(ps.reduce((s, p) => s + p.participacion!, 0)).toBeCloseTo(1);
  // Dos nombres del catálogo que solo cambian en mayúsculas, con códigos distintos: ambiguo, queda aparte.
  const catalogo = new Map([
    ['Iced Latte', 'A'],
    ['Iced latte', 'B'],
  ]);
  expect(productosDe([[null, null, 'ICED LATTE', 'rappi', 1, 700]], () => true, catalogo)[0].clave).toBe(
    'nombre:iced latte',
  );
});
