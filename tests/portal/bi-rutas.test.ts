import { beforeEach, describe, expect, it, vi } from 'vitest';

const s = vi.hoisted(() => ({
  usuario: 'u1' as string | null,
  modulos: [{ modulo: 'bi', nivel: 'lectura' }] as { modulo: string; nivel: string }[],
  companias: [384, 612] as number[],
  llamadas: [] as { fn: string; p: Record<string, unknown>; hora?: number | null }[],
  fallaTablero: false,
  ultimoCorte: null as string | null,
  /** Venta por tienda de bi_kpis (para sumar solo las que se piden); null = la respuesta fija. */
  venta: null as null | ((company: number, desde: string) => number),
  fallaNuevas: false,
  fallaTiendas: false,
}));
vi.mock('server-only', () => ({}));
vi.mock('next/navigation', () => ({ redirect: (p: string) => { throw new Error(`REDIRECT:${p}`); } }));
vi.mock('../../lib/supabase/servidor', () => ({
  servidor: async () => ({
    auth: { getUser: async () => ({ data: { user: s.usuario ? { id: s.usuario } : null }, error: null }) },
    from: (tabla: string) => {
      const filas: Record<string, unknown[]> = {
        perfiles: [{ user_id: 'u1', nombre: 'Seb', rol: 'admin', activo: true }],
        perfil_modulos: s.modulos,
        perfil_sucursales: s.companias.map((company_id) => ({ company_id })),
      };
      const q = { select: () => q, eq: () => q, maybeSingle: async () => ({ data: filas[tabla][0], error: null }),
        then: (r: (x: unknown) => unknown) => r({ data: filas[tabla], error: null }) };
      return q;
    },
    rpc: async (fn: string, args: { p: Record<string, unknown>; p_hora_corte?: number | null }) => {
      s.llamadas.push({ fn, p: args.p, hora: args.p_hora_corte });
      if (fn === 'bi_tablero' && s.fallaTablero) return { data: null, error: { message: 'timeout' } };
      if (fn === 'bi_kpis' && s.venta) {
        const cs = args.p.companias as number[];
        if (s.fallaNuevas && cs.join() === '805') return { data: null, error: { message: 'timeout' } };
        const v = cs.reduce((a, c) => a + s.venta!(c, args.p.desde as string), 0);
        return { data: { kpis: { venta_cent: v, venta_bruta_cent: v, tickets: v / 100, lineas: v / 100, unidades: v / 100 },
          cargas: { esperados: 1, con_carga: 1, incompletos: 0 } }, error: null };
      }
      const datos: Record<string, unknown> = {
        bi_opciones: { tiendas: s.companias.map((c) => ({ company_id: c, store_id: c, nombre: `T${c}`, franquiciatario: null, tipo: 'Franquicia' })),
          franquiciatarios: [], tipos: [], categorias: [], grupos: [], productos: [], pagos: [], semanas: [], ultimo_corte: s.ultimoCorte, tiendas_sin_rappi: 0 },
        bi_tablero: { kpis: { venta_cent: 1 } },
        bi_kpis: { kpis: { venta_cent: 5 }, cargas: { esperados: 1, con_carga: 1, incompletos: 0 } },
        bi_tendencias: { por_mes: [], por_semana: [] },
      };
      return { data: datos[fn], error: null };
    },
  }),
}));

import { GET as tablero } from '@/app/api/bi/tablero/route';
import { GET as tendencias } from '@/app/api/bi/tendencias/route';
vi.mock('@/lib/sucursales/corte-servidor', () => ({
  clienteServicio: () => ({
    from: () => ({
      select: () => ({
        in: async () => (s.fallaTiendas ? { data: null, error: { message: 'timeout' } } : { data: [], error: null }),
      }),
    }),
  }),
}));

import { GET as kpis } from '@/app/api/bi/kpis/route';
import { resumenBi } from '@/lib/inicio/resumenes';
const pedir = (ruta: typeof tablero, q = '') => ruta(new Request(`http://x/api/bi/tablero${q}`));

beforeEach(() => {
  s.usuario = 'u1'; s.modulos = [{ modulo: 'bi', nivel: 'lectura' }]; s.companias = [384, 612];
  s.llamadas = []; s.fallaTablero = false; s.ultimoCorte = null; s.venta = null; s.fallaNuevas = false; s.fallaTiendas = false;
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-06T05:30:00Z')); // 23:30 del 5-nov en CDMX
});

describe('/api/bi/tablero', () => {
  it('401 sin sesión y 403 sin módulo bi', async () => {
    s.usuario = null;
    expect((await pedir(tablero)).status).toBe(401);
    s.usuario = 'u1'; s.modulos = [{ modulo: 'sucursales', nivel: 'lectura' }];
    expect((await pedir(tablero)).status).toBe(403);
  });

  it('por omisión: Esta semana con hoy de CDMX y todas las tiendas con acceso', async () => {
    const r = await pedir(tablero);
    expect(r.status).toBe(200);
    expect(r.headers.get('Cache-Control')).toBe('private, no-store');
    const cuerpo = await r.json();
    expect(cuerpo.periodo).toEqual({ desde: '2026-11-02', hasta: '2026-11-05' });
    const p = s.llamadas.find((l) => l.fn === 'bi_tablero')!.p;
    expect(p).toMatchObject({ desde: '2026-11-02', hasta: '2026-11-05', hoy: '2026-11-05', companias: [384, 612] });
  });

  it('el filtro de tiendas se cruza con el acceso; si no queda ninguna, responde vacío sin llamar la RPC', async () => {
    await pedir(tablero, '?tiendas=612,999');
    expect(s.llamadas.find((l) => l.fn === 'bi_tablero')!.p.companias).toEqual([612]);
    s.llamadas = [];
    const r = await pedir(tablero, '?tiendas=999');
    expect(r.status).toBe(200);
    expect((await r.json()).tablero).toBeNull();
    expect(s.llamadas.some((l) => l.fn === 'bi_tablero')).toBe(false);
  });

  it('400 con periodo inválido, sin tocar la base', async () => {
    const r = await pedir(tablero, '?desde=2026-10-07&hasta=2026-10-01');
    expect(r.status).toBe(400);
    expect(s.llamadas).toEqual([]);
  });

  it('503 si la RPC falla', async () => {
    s.fallaTablero = true;
    expect((await pedir(tablero)).status).toBe(503);
  });
});

describe('/api/bi/tendencias', () => {
  it('ignora fechas y semanas; pasa los demás filtros', async () => {
    const r = await pedir(tendencias, '?desde=2026-10-01&hasta=2026-10-07&sem=W40%202026&cafe=si');
    expect(r.status).toBe(200);
    const p = s.llamadas.find((l) => l.fn === 'bi_tendencias')!.p;
    expect(p).toMatchObject({ cafe: ['Sí'], hoy: '2026-11-05', companias: [384, 612] });
    expect(p.semanas).toBeUndefined();
  });

  it('lee las tiendas con acceso con bi_opciones de hoy, no del año (con el año pasaba de 8 s)', async () => {
    await pedir(tendencias);
    const o = s.llamadas.find((l) => l.fn === 'bi_opciones')!.p;
    expect(o).toEqual({ desde: '2026-11-05', hasta: '2026-11-05' });
  });
});

describe('/api/bi/kpis', () => {
  // Reloj de las pruebas: 2026-11-06T05:30Z = 23:30 del 5-nov en CDMX (hoy = 2026-11-05, jueves).
  it('401 sin sesión, 403 sin módulo bi y 400 con periodo inválido sin tocar la base', async () => {
    s.usuario = null;
    expect((await pedir(kpis)).status).toBe(401);
    s.usuario = 'u1'; s.modulos = [{ modulo: 'sucursales', nivel: 'lectura' }];
    expect((await pedir(kpis)).status).toBe(403);
    s.modulos = [{ modulo: 'bi', nivel: 'lectura' }]; s.llamadas = [];
    expect((await pedir(kpis, '?desde=2026-10-07&hasta=2026-10-01')).status).toBe(400);
    expect(s.llamadas).toEqual([]);
  });

  it('Esta semana (lun 2 – jue 5) se compara con lun 26 – jue 29 oct y las mismas tiendas', async () => {
    const r = await pedir(kpis, '?tiendas=612,999');
    expect(r.status).toBe(200);
    expect(r.headers.get('Cache-Control')).toBe('private, no-store');
    const cuerpo = await r.json();
    expect(cuerpo.periodo).toEqual({ desde: '2026-10-26', hasta: '2026-10-29' });
    const l = s.llamadas.find((x) => x.fn === 'bi_kpis')!;
    expect(l.p).toMatchObject({ desde: '2026-10-26', hasta: '2026-10-29', hoy: '2026-11-05', companias: [612] });
  });

  it('recorta por hora solo si el periodo termina hoy y el corte es de hoy (también con rango libre)', async () => {
    s.ultimoCorte = '2026-11-05T17:30:00Z'; // 11:30 en CDMX
    await pedir(kpis);
    expect(s.llamadas.find((x) => x.fn === 'bi_kpis')!.hora).toBe(11);
    s.llamadas = [];
    await pedir(kpis, '?desde=2026-11-01&hasta=2026-11-05');
    expect(s.llamadas.find((x) => x.fn === 'bi_kpis')!.hora).toBe(11);
    s.llamadas = [];
    await pedir(kpis, '?fr=semana-anterior');
    expect(s.llamadas.find((x) => x.fn === 'bi_kpis')!.hora).toBeNull();
  });

  it('sin corte de hoy y con el periodo terminando hoy, la hora de corte es 0', async () => {
    s.ultimoCorte = null;
    await pedir(kpis);
    expect(s.llamadas.find((x) => x.fn === 'bi_kpis')!.hora).toBe(0);
    s.llamadas = [];
    await pedir(kpis, '?fr=semana-anterior');
    expect(s.llamadas.find((x) => x.fn === 'bi_kpis')!.hora).toBeNull();
  });

  it('con filtro de semanas no compara ni consulta', async () => {
    const r = await pedir(kpis, '?sem=W45%202026');
    expect(await r.json()).toEqual({ sinComparacion: 'semanas' });
    expect(s.llamadas.some((x) => x.fn === 'bi_kpis')).toBe(false);
  });

  it('sin tiendas con acceso responde kpis null sin llamar bi_kpis', async () => {
    const r = await pedir(kpis, '?tiendas=999');
    expect((await r.json()).kpis).toBeNull();
    expect(s.llamadas.some((x) => x.fn === 'bi_kpis')).toBe(false);
  });
});

describe('aperturas: se comparan las mismas tiendas', () => {
  // Martes 22-dic-2026. Kauma (805) abrió el 17-dic: el lunes 14 todavía no.
  beforeEach(() => {
    vi.setSystemTime(new Date('2026-12-22T18:00:00Z'));
    s.companias = [384, 805];
    s.venta = (c, desde) => (c === 805 ? 50_00 : desde === '2026-12-21' ? 110_00 : 100_00);
  });
  const pedidas = () => s.llamadas.filter((x) => x.fn === 'bi_kpis').map((x) => [x.p.desde, x.p.companias, x.hora]);

  it('kpis: el periodo anterior sin la nueva, y su venta de este periodo aparte (completa, sin recorte de hora)', async () => {
    s.ultimoCorte = '2026-12-22T17:30:00Z';
    const r = await (await pedir(kpis)).json();
    expect(pedidas()).toEqual([['2026-12-14', [384], 11], ['2026-12-21', [805], null]]);
    expect(r.kpis.venta_cent).toBe(100_00);
    expect(r.fuera.venta_cent).toBe(50_00);
  });

  it('kpis: desde que el periodo anterior empieza el día que abrió, ya se compara', async () => {
    const r = await (await pedir(kpis, '?desde=2026-12-18&hasta=2026-12-18')).json();
    expect(pedidas()).toEqual([['2026-12-17', [384, 805], null]]);
    expect(r.fuera).toBeNull();
  });

  it('kpis: con puras tiendas nuevas no consulta y lo dice; si falla la lectura de las nuevas o de sus aperturas, 503', async () => {
    expect(await (await pedir(kpis, '?tiendas=805')).json()).toEqual({ sinComparacion: 'aperturas' });
    expect(pedidas()).toEqual([]);
    s.fallaNuevas = true;
    expect((await pedir(kpis)).status).toBe(503);
    s.fallaNuevas = false;
    expect((await pedir(kpis)).status).toBe(200);
    s.fallaTiendas = true;
    expect((await pedir(kpis)).status).toBe(503);
  });

  it('Inicio: la cifra es de todas y el cambio de las mismas; sin poder restar las nuevas, sin cambio', async () => {
    const r = await resumenBi();
    expect(r).toMatchObject({
      ok: true,
      datos: { actual: { ventaCent: 160_00 }, comparable: { ventaCent: 110_00 }, anterior: { ventaCent: 100_00 } },
    });
    for (const falla of ['fallaNuevas', 'fallaTiendas'] as const) {
      s.fallaNuevas = s.fallaTiendas = false;
      s[falla] = true;
      const sin = await resumenBi();
      expect(sin).toMatchObject({ ok: true, datos: { actual: { ventaCent: 160_00 }, anterior: null } });
      expect(sin.ok && sin.datos.comparable).toBeUndefined();
    }
  });
});
