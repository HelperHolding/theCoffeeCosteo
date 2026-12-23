import { describe, expect, it } from 'vitest';
import { campanasDe, desempenoDia, inversionesDe, planAds } from '../../servicios/rappi-portal/ads.mjs';

// Formas de las búsquedas de RappiAds vistas el 2026-12-08 en solo lectura (docs/rappi-portal/10), recortadas.
const inversiones = {
  content: [
    {
      id: 1794540,
      last_period_id: 5422824,
      campaign_v2_id: 27940858,
      name: 'ADS Rappi',
      investment_start_date: '2026-11-20T07:15:45Z',
      start_date: '2026-12-04T08:40:31.709143Z',
      end_date: '2026-12-11T08:40:31.709143Z',
      budget: 40000,
      ads_consumed_budget: 38320.706,
      budget_strategy: { type: 'NOMINAL' },
      funding_products: [{ type: 'FREE_TRIALS' }],
      creator_email: 'alguien@rappi.com',
    },
    {
      id: 1857356,
      last_period_id: 5438477,
      campaign_v2_id: 27956164,
      name: 'ADS Cumbres',
      budget: 1500,
      ads_consumed_budget: 181.53,
      budget_strategy: { type: 'NOMINAL' },
      funding_products: [{ type: 'DISCOUNT', percentage: 50 }],
    },
  ],
  last: true,
};
const campanas = {
  content: [
    {
      campaign_id: 27956164,
      state: 'PAUSED_BY_BUDGET',
      budget: 1500,
      pricing_strategy: 'FLEXIBLE_CPC',
      origin: 'PARTNERS',
      free_trial: false,
      flights: [{ product: 'HOME_INDEX' }, { product: 'CATEGORIES' }, { product: 'HOME_INDEX' }],
      budget_config: [
        { store_id: 1930270777, cpc: 4.5, time_slot_ids: [2, 3] },
        { store_id: 1930270777, cpc: 9 },
        { store_id: null },
      ],
    },
  ],
};
const semana = {
  resume: {
    marketing_investment: 1251.17,
    total_ads_invested: 1251.17,
    total_invested: 13739.98,
    total_co_investment: 12488.81,
    ads_clicks: 1460,
    orders: 110,
    gross_sales: 21483.339999999999984,
    ads_orders_attributable: 182,
    ads_sales_attributable: 34859.48,
  },
  details: [
    { store_id: 1930213018, marketing_investment: 0, ads_clicks: 0, orders: 1, gross_sales: 179 },
    { store_id: 1930270777, marketing_investment: 120.255, ads_clicks: 40, orders: 3, gross_sales: 600 },
  ],
};
const porTipo = {
  user_types: [
    { user_type: '1', invested: 1051.0372, paid_ads: 1051.0372, ads_clicks: 1246, orders: 88, sales: 16745 },
    { user_type: '3', invested: 200.1335, ads_clicks: 214, orders: 22, sales: 4738.34 },
  ],
};
const prime = {
  ads_clicks: 614,
  ads_clicks_prime: 846,
  ads_orders: 42,
  ads_orders_prime: 68,
  ads_gross_sales: 7007.6,
  ads_gross_sales_prime: 14475.739999999999984,
  invested: 550.25,
  invested_prime: 700.92,
};

describe('RappiAds: búsquedas → lote', () => {
  it('inversiones: «ID inversión» = periodo, Rappi paga las FREE_TRIALS y no se guarda el correo', () => {
    const [rappi, cumbres] = inversionesDe(inversiones, 'activa');
    expect(rappi).toMatchObject({
      periodo_id: 5422824,
      inversion_id: 1794540,
      campana_id: 27940858,
      estado: 'activa',
      consumido: 38320.71,
      financiamiento: ['FREE_TRIALS'],
      paga_rappi: true,
      descuento_pct: null,
    });
    expect(JSON.stringify(rappi)).not.toContain('rappi.com');
    expect(cumbres).toMatchObject({ descuento_pct: 50, paga_rappi: false, creada: null });
    expect(() => inversionesDe({}, 'activa')).toThrow(/sin content/);
  });

  it('campañas: tiendas con MX, sin repetir, y dónde sale el anuncio', () => {
    const [c] = campanasDe(campanas);
    expect(c).toMatchObject({ campana_id: 27956164, estado: 'PAUSED_BY_BUDGET', estrategia: 'FLEXIBLE_CPC' });
    expect(c.productos).toEqual(['CATEGORIES', 'HOME_INDEX']);
    expect(c.tiendas).toEqual([{ tienda: 'MX1930270777', cpc: 4.5, franjas: [2, 3] }]);
  });

  it('desempeño de un día: marca, tipos de usuario, Prime y tiendas', () => {
    const d = desempenoDia('2026-12-07', semana, porTipo, prime);
    expect(d.marca).toMatchObject({
      inversion: 1251.17,
      inversion_total: 13739.98,
      coinversion: 12488.81,
      ventas: 21483.34,
    });
    expect(
      d.marca.tipos.map((t: { tipo: string; inversion: number | null }) => [t.tipo, t.inversion]),
    ).toEqual([
      ['nuevos', 1051.04],
      ['reactivados', 200.13],
    ]);
    expect(d.marca.prime).toMatchObject({
      prime: { inversion: 700.92, ordenes: 68, ventas: 14475.74 },
      no_prime: { inversion: 550.25, clics: 614 },
    });
    expect(d.tiendas[1]).toMatchObject({ tienda: 'MX1930270777', inversion: 120.26, clics: 40 });
    // Sin las búsquedas secundarias el día se guarda igual.
    expect(desempenoDia('2026-12-07', semana, null, null).marca).toMatchObject({ tipos: [], prime: null });
    expect(() => desempenoDia('2026-12-07', {}, null, null)).toThrow(/resume/);
  });
});

describe('RappiAds: cuándo se lee', () => {
  const hoy = '2026-12-08';
  it('en vivo solo a las 7:2x (con 7 días de desempeño) y 19:2x (sin desempeño)', () => {
    expect(planAds({ tipo: 'vivo', hora: 7, minuto: 27, hoy })).toEqual({
      inversiones: true,
      campanas: 'activas',
      dias: [
        '2026-12-01',
        '2026-12-02',
        '2026-12-03',
        '2026-12-04',
        '2026-12-05',
        '2026-12-06',
        '2026-12-07',
      ],
    });
    expect(planAds({ tipo: 'vivo', hora: 19, minuto: 27, hoy })).toMatchObject({ dias: [] });
    expect(planAds({ tipo: 'vivo', hora: 7, minuto: 17, hoy })).toBeNull();
    expect(planAds({ tipo: 'vivo', hora: 8, minuto: 27, hoy })).toBeNull();
    expect(planAds({ tipo: 'cierre', hora: 7, minuto: 27, hoy })).toBeNull();
  });
  it('en manual solo si se pide, sin hoy, y con campañas cerradas si se pide', () => {
    expect(
      planAds({ tipo: 'manual', hora: 3, minuto: 0, hoy, adsDesde: '2026-12-06', adsHasta: '2026-12-08' }),
    ).toBeNull();
    expect(
      planAds({
        tipo: 'manual',
        hora: 3,
        minuto: 0,
        hoy,
        adsDesde: '2026-12-06',
        adsHasta: '2026-12-08',
        ads: true,
        adsCampanasTodas: true,
      }),
    ).toEqual({ inversiones: true, campanas: 'todas', dias: ['2026-12-06', '2026-12-07'] });
    expect(
      planAds({
        tipo: 'manual',
        hora: 3,
        minuto: 0,
        hoy,
        adsDesde: '2026-12-08',
        adsHasta: '2026-12-08',
        ads: true,
      }),
    ).toMatchObject({ campanas: 'activas', dias: [] });
  });
});
