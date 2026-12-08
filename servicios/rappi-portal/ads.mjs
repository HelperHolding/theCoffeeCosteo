// RappiAds del portal de Rappi Partners (docs/rappi-portal/10): convierte las búsquedas de Marketing → RappiAds al lote de
// public.rappi_importar_ads. Funciones puras; el lector hace las consultas. SOLO LECTURA: son las mismas búsquedas POST
// que hace el portal al abrir las pestañas Activas, Inactivas y Desempeño. «Crear inversión», «Acciones» (pausar,
// editar, extender) y cualquier otra ruta de ads-partners-gateway no están en ninguna lista del lector.

const numero = (v) =>
  v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v);
const dinero = (v) => (numero(v) === null ? null : Math.round(Number(v) * 100) / 100);
const entero = (v) => (numero(v) === null ? null : Math.round(Number(v)));
const tienda = (id) => (numero(id) === null ? null : `MX${Number(id)}`);

/**
 * Inversiones de `marketing/investments/all` → filas de rappi_ads_inversiones. «ID inversión» del portal =
 * `last_period_id` (cada periodo de una inversión que se renueva es una fila); «ID campaña Ads» = `campaign_v2_id`, que
 * liga con las tiendas de `campaigns/all`. `paga_rappi`: el financiamiento FREE_TRIALS (la co-inversión de Rappi).
 * Sin `creator_email` (dato personal de gente de Rappi).
 */
export function inversionesDe(j, estado) {
  if (!Array.isArray(j?.content)) throw new Error(`Inversiones ${estado}: respuesta sin content.`);
  return j.content
    .filter((x) => numero(x?.last_period_id ?? x?.id) !== null)
    .map((x) => {
      const fondos = Array.isArray(x.funding_products) ? x.funding_products : [];
      const descuento = fondos.find((f) => f?.type === 'DISCOUNT');
      return {
        periodo_id: numero(x.last_period_id ?? x.id),
        inversion_id: numero(x.id),
        campana_id: numero(x.campaign_v2_id),
        nombre: String(x.name ?? x.funding_summary_data?.name ?? '').trim(),
        estado,
        creada: x.investment_start_date ?? null,
        inicio: x.start_date ?? null,
        fin: x.end_date ?? null,
        presupuesto: dinero(x.budget),
        consumido: dinero(x.ads_consumed_budget),
        tipo_presupuesto: x.budget_strategy?.type ?? null,
        financiamiento: [...new Set(fondos.map((f) => f?.type).filter(Boolean))],
        descuento_pct: descuento ? numero(descuento.percentage) : null,
        paga_rappi: fondos.some((f) => f?.type === 'FREE_TRIALS'),
      };
    });
}

/**
 * Campañas de `rappi-ads/v2/campaigns/all` → { campana_id, …, tiendas: [{ tienda, cpc, franjas }] }. Las tiendas salen
 * de `budget_config[].store_id` (numérico, sin MX). `productos`: dónde sale el anuncio (flights: HOME_INDEX,
 * CATEGORIES, REST_SEARCH_INDEX, …), sin micro-zonas.
 */
export function campanasDe(j) {
  if (!Array.isArray(j?.content)) throw new Error('Campañas: respuesta sin content.');
  return j.content
    .filter((c) => numero(c?.campaign_id) !== null)
    .map((c) => {
      const tiendas = new Map();
      for (const b of Array.isArray(c.budget_config) ? c.budget_config : []) {
        const t = tienda(b?.store_id);
        if (!t || tiendas.has(t)) continue;
        tiendas.set(t, {
          tienda: t,
          cpc: dinero(b.cpc),
          franjas: (Array.isArray(b.time_slot_ids) ? b.time_slot_ids : [])
            .map(Number)
            .filter(Number.isFinite),
        });
      }
      return {
        campana_id: numero(c.campaign_id),
        estado: c.state ?? null,
        presupuesto: dinero(c.budget),
        estrategia: c.pricing_strategy ?? null,
        origen: c.origin ?? null,
        inicio: c.start_date ?? null,
        fin: c.end_date ?? null,
        creada: c.created_at ?? null,
        free_trial: c.free_trial === true,
        productos: [
          ...new Set((Array.isArray(c.flights) ? c.flights : []).map((f) => f?.product).filter(Boolean)),
        ].sort(),
        tiendas: [...tiendas.values()],
      };
    });
}

const TIPO_USUARIO = { 1: 'nuevos', 2: 'retenidos', 3: 'reactivados' };

/**
 * Desempeño de UN día → { fecha, marca, tiendas }.
 * - `semana`: rs-ad-exp-reports/v1/reports/weekly-metrics-evolution/stores (resumen y detalle por tienda).
 * - `inversion`: marketing/reports/investment-ads (por tipo de usuario: 1 nuevos, 2 retenidos, 3 reactivados).
 * - `usuarios`: marketing/reports/users-metrics (Prime contra no Prime, en pares x / x_prime).
 * «Directo» = orden tras un clic en el anuncio; «atribuible» = también por verlo. `inversion` = lo que pagó la marca;
 * `inversion_total` = con la co-inversión de Rappi. Sin ROAS: se calcula al leer (ventas / inversión) para poder sumar.
 */
export function desempenoDia(fecha, semana, inversion, usuarios) {
  const r = semana?.resume;
  if (!r || !Array.isArray(semana?.details))
    throw new Error(`Desempeño ${fecha}: respuesta sin resume/details.`);
  const tipos = (Array.isArray(inversion?.user_types) ? inversion.user_types : []).map((u) => ({
    tipo: TIPO_USUARIO[u.user_type] ?? String(u.user_type),
    inversion: dinero(u.paid_ads ?? u.invested),
    clics: entero(u.ads_clicks),
    ordenes: entero(u.orders),
    ventas: dinero(u.sales),
    ordenes_atrib: entero(u.ads_orders_attributable),
    ventas_atrib: dinero(u.ads_sales_attributable),
  }));
  const prime = usuarios
    ? Object.fromEntries(
        ['prime', 'no_prime'].map((k) => {
          const s = k === 'prime' ? '_prime' : '';
          return [
            k,
            {
              inversion: dinero(usuarios[`invested${s}`]),
              clics: entero(usuarios[`ads_clicks${s}`]),
              ordenes: entero(usuarios[`ads_orders${s}`]),
              ventas: dinero(usuarios[`ads_gross_sales${s}`]),
              ordenes_atrib: entero(usuarios[`ads_orders_attributable${s}`]),
              ventas_atrib: dinero(usuarios[`ads_sales_attributable${s}`]),
            },
          ];
        }),
      )
    : null;
  return {
    fecha,
    marca: {
      inversion: dinero(r.total_ads_invested ?? r.marketing_investment),
      inversion_total: dinero(r.total_invested),
      coinversion: dinero(r.total_co_investment),
      clics: entero(r.ads_clicks),
      ordenes: entero(r.orders),
      ventas: dinero(r.gross_sales),
      ordenes_atrib: entero(r.ads_orders_attributable),
      ventas_atrib: dinero(r.ads_sales_attributable),
      tipos,
      prime,
    },
    tiendas: semana.details
      .filter((d) => tienda(d?.store_id))
      .map((d) => ({
        tienda: tienda(d.store_id),
        inversion: dinero(d.marketing_investment),
        clics: entero(d.ads_clicks),
        ordenes: entero(d.orders),
        ventas: dinero(d.gross_sales),
        ordenes_atrib: entero(d.ads_orders_attributable),
        ventas_atrib: dinero(d.ads_sales_attributable),
      })),
  };
}

/** Días de `desde` a `hasta` (YYYY-MM-DD), inclusive. */
const diasDe = (desde, hasta) => {
  const dias = [];
  for (
    let d = new Date(`${desde}T12:00:00Z`);
    d <= new Date(`${hasta}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + 1)
  )
    dias.push(d.toISOString().slice(0, 10));
  return dias;
};
const restar = (fecha, n) => {
  const d = new Date(`${fecha}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
};

/** Días de desempeño que se releen cada mañana: Rappi corrige la atribución unos días después. */
export const DIAS_RELECTURA_ADS = 7;
/** Días de desempeño por corrida manual (3 consultas por día, ~1–3 s cada una). */
export const MAX_DIAS_ADS = 31;

/**
 * ¿Esta corrida lee RappiAds, y qué? (hora de México)
 * - En vivo, en la corrida de las 7:27 y la de las 19:27 (no las de :17, que leen el menú): inversiones activas e
 *   inactivas y campañas activas. En la de las 7:27, además, el desempeño de los últimos 7 días hasta ayer (hoy viene
 *   en ceros).
 * - En manual, solo si se pide (`ads`): inversiones y campañas, y el desempeño de `adsDesde` a `adsHasta` (sin hoy;
 *   aparte de la ventana de pedidos, para cargar la historia sin releer meses de pedidos).
 *   `adsCampanasTodas` lee también las campañas cerradas (pesado: ~4 MB por cada 200; para cargar la historia).
 * Devuelve null si no toca.
 * @param {{ tipo: string, hora: number, minuto: number, hoy: string, adsDesde?: string | null,
 *   adsHasta?: string | null, ads?: boolean, adsCampanasTodas?: boolean }} opciones
 */
export function planAds({
  tipo,
  hora,
  minuto,
  hoy,
  adsDesde = null,
  adsHasta = null,
  ads = false,
  adsCampanasTodas = false,
}) {
  const ayer = restar(hoy, 1);
  if (tipo === 'vivo') {
    if (!((hora === 7 || hora === 19) && minuto >= 20 && minuto < 30)) return null;
    return {
      inversiones: true,
      campanas: 'activas',
      dias: hora === 7 ? diasDe(restar(hoy, DIAS_RELECTURA_ADS), ayer) : [],
    };
  }
  if (tipo !== 'manual' || !ads) return null;
  const fin = adsHasta && adsHasta < hoy ? adsHasta : ayer;
  return {
    inversiones: true,
    campanas: adsCampanasTodas ? 'todas' : 'activas',
    dias: adsDesde && adsDesde <= fin ? diasDe(adsDesde, fin) : [],
  };
}
