import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { anclaDe, mesesVigentes, metasPorGuardar, sincronizarMetas } from '@/lib/bi/metas-sincronizar';

const m = vi.hoisted(() => ({ cliente: vi.fn() }));
vi.mock('server-only', () => ({}));
vi.mock('@/lib/sucursales/corte-servidor', () => ({ clienteServicio: m.cliente }));

const CSV = (filas: string[]) =>
  [
    'Sucursal,Año,MesNum,MetaMensualVentas,MetaMensualTickets,MetaMensualTicketPromedio,FechaApertura',
    ...filas,
  ].join('\n');
const ZOHO = CSV([
  'Essentia,2026,11,"$314,691.00",3000,$104.90,', // mes pasado: nunca se toca
  'Essentia,2026,12,"$285,000.00",2800,$101.79,',
  'Galerías,2026,12,"$200,000.00",2000,$100.00,',
  'Essentia,2027,1,"$290,000.00",2850,$101.75,',
  'Plaza Nueva,2026,12,"$100,000.00",900,$111.11,', // sin tienda en el BI
]);
const HOY = new Date('2026-12-15T18:00:00Z');

/** Base falsa: bi_tiendas, bi_metas (lectura y upsert) y bi_recalcular_metas, con registro de lo escrito. */
function baseFalsa(guardadas: Record<string, unknown>[]) {
  const escrito: { upsert: Record<string, unknown>[][]; rpc: string[] } = { upsert: [], rpc: [] };
  const db = {
    from: (t: string) => {
      if (t === 'bi_tiendas')
        return {
          select: () => ({
            order: async () => ({
              data: [
                { company_id: 514, nombre: 'Essentia' },
                { company_id: 515, nombre: 'Galerias' },
              ],
              error: null,
            }),
          }),
        };
      return {
        select: () => ({
          in: async (_c: string, meses: string[]) => ({
            data: guardadas.filter((g) => meses.includes(String(g.mes))),
            error: null,
          }),
        }),
        upsert: async (filas: Record<string, unknown>[]) => {
          escrito.upsert.push(filas);
          return { error: null };
        },
      };
    },
    rpc: async (_f: string, a: { p_mes: string }) => {
      escrito.rpc.push(a.p_mes);
      return { data: 31, error: null };
    },
  } as unknown as SupabaseClient;
  return { db, escrito };
}

describe('meses vigentes', () => {
  it('mes en curso y el siguiente en hora de CDMX (cambio de año incluido)', () => {
    expect(mesesVigentes(HOY)).toEqual(['2026-12-01', '2027-01-01']);
    // 1-ene 03:00 UTC = 31-dic 21:00 en CDMX
    expect(mesesVigentes(new Date('2027-01-01T03:00:00Z'))).toEqual(['2026-12-01', '2027-01-01']);
    expect(mesesVigentes(new Date('2027-01-01T07:00:00Z'))).toEqual(['2027-01-01', '2027-02-01']);
  });
});

describe('metas por guardar', () => {
  const nueva = {
    sucursal: 'Essentia',
    mes: '2026-12-01',
    ventaCent: 28500000,
    tickets: 2800,
    ticketPromedioCent: 10179,
    fechaApertura: null,
    companyId: 514,
  };
  const igual = {
    company_id: 514,
    mes: '2026-12-01',
    venta_cent: 28500000,
    tickets: 2800,
    ticket_promedio_cent: 10179,
    fecha_apertura: null,
  };
  it('nueva o cambiada sí; igual no', () => {
    expect(metasPorGuardar([nueva], [])).toHaveLength(1);
    expect(metasPorGuardar([nueva], [igual])).toHaveLength(0);
    expect(metasPorGuardar([nueva], [{ ...igual, venta_cent: 1 }])).toHaveLength(1);
    expect(metasPorGuardar([nueva], [{ ...igual, fecha_apertura: '2026-12-05' }])).toHaveLength(1);
  });
});

/** Zoho falso por tabla: la de 2026 siempre; la de 2027 solo si se pasa. */
const zoho =
  (t2026: string, t2027?: string) =>
  async (sql: string): Promise<string> => {
    if (sql.includes('2026')) return t2026;
    if (t2027 !== undefined && sql.includes('2027')) return t2027;
    throw new Error('Zoho 400: tabla no encontrada');
  };
const GUARDADAS = [
  {
    company_id: 514,
    mes: '2026-12-01',
    venta_cent: 28500000,
    tickets: 2800,
    ticket_promedio_cent: 10179,
    fecha_apertura: null,
  },
  {
    company_id: 515,
    mes: '2026-12-01',
    venta_cent: 20000000,
    tickets: 2000,
    ticket_promedio_cent: 10000,
    fecha_apertura: null,
  },
  {
    company_id: 514,
    mes: '2027-01-01',
    venta_cent: 29000000,
    tickets: 2850,
    ticket_promedio_cent: 10175,
    fecha_apertura: null,
  },
];

describe('sincronizar metas', () => {
  it('ancla: lunes de la semana del día 1', () => {
    expect(anclaDe('2027-01-01')).toBe('2026-12-28'); // viernes
    expect(anclaDe('2026-06-01')).toBe('2026-06-01'); // lunes
  });

  it('guarda el mes en curso y el siguiente; nunca los anteriores', async () => {
    const { db, escrito } = baseFalsa([]);
    const r = await sincronizarMetas(db, zoho(ZOHO), HOY);
    const meses = escrito.upsert.flat().map((f) => `${f.company_id}|${f.mes}`);
    expect(meses.sort()).toEqual(['514|2026-12-01', '514|2027-01-01', '515|2026-12-01']);
    expect(r).toMatchObject({
      guardadas: 3,
      enZoho: { '2026-12-01': 2, '2027-01-01': 1 },
      sinTienda: ['Plaza Nueva'],
    });
  });

  it('reparte el mes en curso siempre (aunque no cambie: repone un reparto fallido) y el siguiente solo con su ventana completa', async () => {
    const a = baseFalsa(GUARDADAS);
    expect((await sincronizarMetas(a.db, zoho(ZOHO), HOY)).guardadas).toBe(0);
    expect(a.escrito.upsert).toEqual([]);
    expect(a.escrito.rpc).toEqual(['2026-12-01']); // 15-dic: la ventana de enero termina el 27-dic
    const b = baseFalsa(GUARDADAS);
    await sincronizarMetas(b.db, zoho(ZOHO), new Date('2026-12-28T18:00:00Z'));
    expect(b.escrito.rpc).toEqual(['2026-12-01', '2027-01-01']);
  });

  it('la tabla del año manda; sin ella se usa la de 2026 con un aviso', async () => {
    const t2027 = CSV(['Essentia,2027,1,"$300,000.00",2900,$103.45,']);
    const a = baseFalsa(GUARDADAS);
    const r = await sincronizarMetas(a.db, zoho(ZOHO, t2027), HOY);
    expect(a.escrito.upsert.flat()).toMatchObject([
      { company_id: 514, mes: '2027-01-01', venta_cent: 30000000 },
    ]);
    expect(r.avisos).toEqual([]);
    const b = baseFalsa(GUARDADAS);
    expect((await sincronizarMetas(b.db, zoho(ZOHO), HOY)).avisos).toEqual([
      'Sin tabla «Metas Mensuales 2027 (Ventas Tickets TP)» en Zoho todavía.',
    ]);
  });

  it('un renglón roto de otro mes no detiene la carga', async () => {
    const { db } = baseFalsa([]);
    const roto = ZOHO + '\nEssentia,2026,3,"no es dinero",1,1,';
    expect((await sincronizarMetas(db, zoho(roto), HOY)).guardadas).toBe(3);
  });

  it('sin metas del mes en curso en Zoho: guarda lo demás y termina en error', async () => {
    const { db, escrito } = baseFalsa([]);
    const soloEnero = CSV(['Essentia,2027,1,"$290,000.00",2850,$101.75,']);
    await expect(sincronizarMetas(db, zoho(soloEnero), HOY)).rejects.toThrow(/no tiene metas de 2026-12/);
    expect(escrito.upsert.flat()).toHaveLength(1);
  });

  it('un export vacío es error y no escribe nada', async () => {
    const { db, escrito } = baseFalsa([]);
    await expect(sincronizarMetas(db, zoho(CSV([])), HOY)).rejects.toThrow(/vacío/);
    expect(escrito.upsert).toEqual([]);
    expect(escrito.rpc).toEqual([]);
  });
});

describe('GET /api/bi/metas', () => {
  beforeEach(() => {
    vi.stubEnv('CRON_SECRET', 'secreto-cron');
    m.cliente.mockReturnValue(baseFalsa([]).db);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });
  const pedir = (auth?: string) =>
    new Request('https://portal.example/api/bi/metas', { headers: auth ? { authorization: auth } : {} });

  it('401 sin el secreto del cron; 503 sin llave de servicio', async () => {
    const { GET } = await import('@/app/api/bi/metas/route');
    expect((await GET(pedir('Bearer otro'))).status).toBe(401);
    m.cliente.mockReturnValue(null);
    expect((await GET(pedir('Bearer secreto-cron'))).status).toBe(503);
  });

  it('500 sin detalles si Zoho falla (sin llaves configuradas)', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubEnv('ZOHO_ANALYTICS_REFRESH_TOKEN', '');
    const { GET } = await import('@/app/api/bi/metas/route');
    const r = await GET(pedir('Bearer secreto-cron'));
    expect(r.status).toBe(500);
    expect(JSON.stringify(await r.json())).not.toMatch(/ZOHO_|token|Falta/);
  });

  it('el cron de Vercel la llama diario a las 13:00 UTC (07:00 CDMX)', () => {
    const v = JSON.parse(readFileSync('vercel.json', 'utf8')) as {
      crons: { path: string; schedule: string }[];
    };
    expect(v.crons).toContainEqual({ path: '/thecoffee/api/bi/metas', schedule: '0 13 * * *' });
  });
});
