-- RappiAds (docs/rappi-portal/10): inversiones, campañas con sus tiendas y desempeño por día de Marketing → RappiAds del
-- portal de Partners, de las dos marcas de la cuenta (The Coffee 575472 y The Coffee - Turbo 622404). Las lee el mismo
-- lector, SOLO con las búsquedas que hace el portal al abrir Activas, Inactivas y Desempeño (nunca «Crear inversión» ni
-- «Acciones»). Columnas acordadas con «Módulo Sucursales», que hace las lecturas (migración 107) y el apartado «Ads» del
-- Tablero de México. Los escribe n8n con la llave de servicio por rappi_importar_ads; las tablas quedan cerradas para
-- anon y authenticated.
-- Rappi solo guarda ~3 meses de desempeño (el 8-dic-2026 lo más viejo era el 7-sep): la historia larga es la nuestra.

-- 1. Inversiones (pestañas Activas e Inactivas). Una fila por periodo: «ID inversión» del portal = periodo_id
--    (last_period_id); una inversión que se renueva cada semana deja una fila por periodo. «ID campaña Ads» =
--    campana_id, que liga con las tiendas. `paga_rappi`: financiamiento FREE_TRIALS (la co-inversión de Rappi, p. ej.
--    «ADS Rappi»); `descuento_pct`: el DISCOUNT ligado a la promoción de la marca. `estado` lo da la pestaña donde vino;
--    una activa que deja de venir (con las dos listas completas) pasa a inactiva.
create table public.rappi_ads_inversiones (
  periodo_id bigint primary key,
  marca_id bigint not null,
  inversion_id bigint,
  campana_id bigint,
  nombre text not null default '',
  estado text not null check (estado in ('activa', 'inactiva')),
  creada timestamptz,
  inicio timestamptz,
  fin timestamptz,
  presupuesto numeric(14, 2),
  consumido numeric(14, 2),
  tipo_presupuesto text,
  financiamiento text[] not null default '{}',
  descuento_pct numeric(6, 2),
  paga_rappi boolean not null default false,
  visto_en timestamptz not null
);
create index rappi_ads_inversiones_campana on public.rappi_ads_inversiones (campana_id);
create index rappi_ads_inversiones_inicio on public.rappi_ads_inversiones (inicio desc);

-- 2. Campañas (rappi-ads/v2/campaigns/all): estado de la campaña (ACTIVE, PAUSED_BY_BUDGET, FINISHED, CANCELED; no
--    siempre igual al de la inversión: una que agotó presupuesto sale PAUSED_BY_BUDGET y la inversión sigue en Activas),
--    estrategia de cobro y dónde sale el anuncio (`productos`: HOME_INDEX, CATEGORIES, REST_SEARCH_INDEX, …). A diario
--    se leen las activas; las cerradas, una vez al cargar la historia. Rappi también tiene campañas propias sin
--    inversión (origen MANAGER_GROWTH_SUITE / MERCHANDISING): se guardan, pero no salen en Activas.
create table public.rappi_ads_campanas (
  campana_id bigint primary key,
  marca_id bigint not null,
  estado text,
  presupuesto numeric(16, 2),
  estrategia text,
  origen text,
  inicio timestamptz,
  fin timestamptz,
  creada timestamptz,
  free_trial boolean not null default false,
  productos text[] not null default '{}',
  visto_en timestamptz not null
);

-- 3. Tiendas de cada campaña (budget_config): rappi_tienda_id con MX, como en rappi_tiendas. Sin llave foránea: Rappi
--    también lista copias de menú y tiendas sin alta; las lecturas las cruzan con rappi_tiendas.
create table public.rappi_ads_campana_tiendas (
  campana_id bigint not null references public.rappi_ads_campanas (campana_id) on delete cascade,
  rappi_tienda_id text not null,
  cpc numeric(12, 2),
  franjas integer[] not null default '{}',
  primary key (campana_id, rappi_tienda_id)
);
create index rappi_ads_campana_tiendas_tienda on public.rappi_ads_campana_tiendas (rappi_tienda_id);

-- 4. Desempeño por día y tienda. «Directo» = orden tras un clic en el anuncio; «atribuible» = también por verlo.
--    `inversion` = lo que pagó la marca en esa tienda. Sin ROAS: se calcula al leer (ventas / inversión) para poder sumar
--    días y tiendas. Un día releído reemplaza sus filas (Rappi corrige la atribución unos días después).
create table public.rappi_ads_desempeno (
  fecha date not null,
  rappi_tienda_id text not null,
  marca_id bigint not null,
  inversion numeric(14, 2) not null default 0,
  clics integer not null default 0,
  ordenes integer not null default 0,
  ventas numeric(14, 2) not null default 0,
  ordenes_atrib integer not null default 0,
  ventas_atrib numeric(14, 2) not null default 0,
  leido_en timestamptz not null,
  primary key (fecha, rappi_tienda_id)
);
create index rappi_ads_desempeno_tienda on public.rappi_ads_desempeno (rappi_tienda_id, fecha);

-- 5. Desempeño por día y marca: totales como en el portal (incluye tiendas que no leemos), co-inversión de Rappi,
--    `tipos` = [{tipo: nuevos|retenidos|reactivados, inversion, clics, ordenes, ventas, ordenes_atrib, ventas_atrib}] y
--    `prime` = {prime: {…}, no_prime: {…}} con las mismas métricas.
create table public.rappi_ads_desempeno_marca (
  fecha date not null,
  marca_id bigint not null,
  inversion numeric(14, 2) not null default 0,
  inversion_total numeric(14, 2) not null default 0,
  coinversion numeric(14, 2) not null default 0,
  clics integer not null default 0,
  ordenes integer not null default 0,
  ventas numeric(14, 2) not null default 0,
  ordenes_atrib integer not null default 0,
  ventas_atrib numeric(14, 2) not null default 0,
  tipos jsonb not null default '[]',
  prime jsonb,
  leido_en timestamptz not null,
  primary key (fecha, marca_id)
);

-- 6. Cada lectura de Ads: para «última lectura hace X» y para saber si vino completa.
create table public.rappi_ads_corridas (
  id bigint generated always as identity primary key,
  inicio timestamptz not null,
  fin timestamptz not null default now(),
  marcas integer not null default 0,
  inversiones integer not null default 0,
  campanas integer not null default 0,
  dias integer not null default 0,
  completa boolean not null default false,
  detalle jsonb
);
create index rappi_ads_corridas_inicio on public.rappi_ads_corridas (inicio desc);

-- 7. Inversión → tiendas (la liga que pidió Sucursales): por la campaña del periodo. Una inversión sin tiendas en su
--    campaña (o cuya campaña no se ha leído) no tiene filas: «toda la marca».
create view public.rappi_ads_inversion_tiendas with (security_invoker = true) as
select i.periodo_id, i.marca_id, c.rappi_tienda_id, c.cpc, c.franjas
from public.rappi_ads_inversiones i
join public.rappi_ads_campana_tiendas c on c.campana_id = i.campana_id;

do $$
declare t text;
begin
  foreach t in array array['rappi_ads_inversiones', 'rappi_ads_campanas', 'rappi_ads_campana_tiendas',
    'rappi_ads_desempeno', 'rappi_ads_desempeno_marca', 'rappi_ads_corridas']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;
revoke all on public.rappi_ads_inversion_tiendas from anon, authenticated;

-- 8. Importación de una lectura (solo service_role, desde n8n). Formato (el `ads` del lector):
--    { momento, fallas: [texto],
--      marcas: [{ marca, inversiones: [...] | null, inversiones_completas, campanas: [...] | null,
--                 desempeno: [{ fecha, marca: {...}, tiendas: [{ tienda, ... }] }] }] }
--    Lo que no vino (null) no cambia. Una foto más vieja que la guardada no pisa la nueva.
create function public.rappi_importar_ads(p jsonb) returns jsonb
language plpgsql security invoker set search_path = public, pg_temp as $$
declare
  v_momento timestamptz := coalesce((p->>'momento')::timestamptz, now());
  v_fallas integer := coalesce(jsonb_array_length(p->'fallas'), 0);
  v_marcas integer := coalesce(jsonb_array_length(p->'marcas'), 0);
  v_inversiones integer := 0;
  v_cerradas integer := 0;
  v_campanas integer := 0;
  v_tiendas integer := 0;
  v_dias integer := 0;
  v_filas integer := 0;
  v_completas boolean := true;
  v_n integer;
begin
  -- Las corridas que no leen Ads (casi todas) mandan {"p": null}: no son una lectura, no se registran.
  if p is null or jsonb_typeof(p) <> 'object' or (v_marcas = 0 and v_fallas = 0) then
    return jsonb_build_object('sin_ads', true);
  end if;

  -- Inversiones.
  insert into public.rappi_ads_inversiones as r (periodo_id, marca_id, inversion_id, campana_id, nombre, estado, creada,
    inicio, fin, presupuesto, consumido, tipo_presupuesto, financiamiento, descuento_pct, paga_rappi, visto_en)
  select distinct on (y.periodo_id) y.periodo_id, (m->>'marca')::bigint, y.inversion_id, y.campana_id,
    coalesce(y.nombre, ''), y.estado, y.creada, y.inicio, y.fin, y.presupuesto, y.consumido, y.tipo_presupuesto,
    coalesce(y.financiamiento, '{}'), y.descuento_pct, coalesce(y.paga_rappi, false), v_momento
  from jsonb_array_elements(coalesce(p->'marcas', '[]')) m,
    jsonb_to_recordset(case when jsonb_typeof(m->'inversiones') = 'array' then m->'inversiones' else '[]' end)
      as y(periodo_id bigint, inversion_id bigint, campana_id bigint, nombre text, estado text, creada timestamptz,
        inicio timestamptz, fin timestamptz, presupuesto numeric, consumido numeric, tipo_presupuesto text,
        financiamiento text[], descuento_pct numeric, paga_rappi boolean)
  where y.periodo_id is not null and y.estado in ('activa', 'inactiva')
  -- Si un periodo viene en las dos listas (pasa al cerrarse), gana «activa» solo si no vino como inactiva.
  order by y.periodo_id, (y.estado = 'inactiva') desc
  on conflict (periodo_id) do update set marca_id = excluded.marca_id, inversion_id = excluded.inversion_id,
    campana_id = excluded.campana_id, nombre = excluded.nombre, estado = excluded.estado, creada = excluded.creada,
    inicio = excluded.inicio, fin = excluded.fin, presupuesto = excluded.presupuesto, consumido = excluded.consumido,
    tipo_presupuesto = excluded.tipo_presupuesto, financiamiento = excluded.financiamiento,
    descuento_pct = excluded.descuento_pct, paga_rappi = excluded.paga_rappi, visto_en = excluded.visto_en
  where r.visto_en <= excluded.visto_en;
  get diagnostics v_inversiones = row_count;

  -- Una activa que ya no vino en ninguna lista de su marca (leídas completas) se da por cerrada.
  update public.rappi_ads_inversiones r set estado = 'inactiva'
  from jsonb_array_elements(coalesce(p->'marcas', '[]')) m
  where jsonb_typeof(m->'inversiones') = 'array' and coalesce((m->>'inversiones_completas')::boolean, false)
    and r.marca_id = (m->>'marca')::bigint and r.estado = 'activa' and r.visto_en < v_momento;
  get diagnostics v_cerradas = row_count;

  -- Campañas y sus tiendas (las tiendas de una campaña leída se reemplazan).
  insert into public.rappi_ads_campanas as r (campana_id, marca_id, estado, presupuesto, estrategia, origen, inicio,
    fin, creada, free_trial, productos, visto_en)
  select distinct on (y.campana_id) y.campana_id, (m->>'marca')::bigint, y.estado, y.presupuesto, y.estrategia,
    y.origen, y.inicio, y.fin, y.creada, coalesce(y.free_trial, false), coalesce(y.productos, '{}'), v_momento
  from jsonb_array_elements(coalesce(p->'marcas', '[]')) m,
    jsonb_to_recordset(case when jsonb_typeof(m->'campanas') = 'array' then m->'campanas' else '[]' end)
      as y(campana_id bigint, estado text, presupuesto numeric, estrategia text, origen text, inicio timestamptz,
        fin timestamptz, creada timestamptz, free_trial boolean, productos text[])
  where y.campana_id is not null
  order by y.campana_id
  on conflict (campana_id) do update set marca_id = excluded.marca_id, estado = excluded.estado,
    presupuesto = excluded.presupuesto, estrategia = excluded.estrategia, origen = excluded.origen,
    inicio = excluded.inicio, fin = excluded.fin, creada = excluded.creada, free_trial = excluded.free_trial,
    productos = excluded.productos, visto_en = excluded.visto_en
  where r.visto_en <= excluded.visto_en;
  get diagnostics v_campanas = row_count;

  delete from public.rappi_ads_campana_tiendas t
  using public.rappi_ads_campanas c
  where c.campana_id = t.campana_id and c.visto_en = v_momento;
  insert into public.rappi_ads_campana_tiendas (campana_id, rappi_tienda_id, cpc, franjas)
  select distinct on ((c->>'campana_id')::bigint, y.tienda) (c->>'campana_id')::bigint, y.tienda, y.cpc,
    coalesce(y.franjas, '{}')
  from jsonb_array_elements(coalesce(p->'marcas', '[]')) m,
    jsonb_array_elements(case when jsonb_typeof(m->'campanas') = 'array' then m->'campanas' else '[]' end) c,
    jsonb_to_recordset(coalesce(c->'tiendas', '[]')) as y(tienda text, cpc numeric, franjas integer[])
  where y.tienda ~ '^MX\d+$'
    and exists (select 1 from public.rappi_ads_campanas r
      where r.campana_id = (c->>'campana_id')::bigint and r.visto_en = v_momento)
  order by (c->>'campana_id')::bigint, y.tienda;
  get diagnostics v_tiendas = row_count;

  -- Desempeño: cada día leído de una marca reemplaza sus filas (salvo que ya haya una lectura más nueva).
  create temporary table _ads_dias on commit drop as
  select distinct on ((m->>'marca')::bigint, (d->>'fecha')::date) (m->>'marca')::bigint as marca_id,
    (d->>'fecha')::date as fecha, d
  from jsonb_array_elements(coalesce(p->'marcas', '[]')) m,
    jsonb_array_elements(case when jsonb_typeof(m->'desempeno') = 'array' then m->'desempeno' else '[]' end) d
  where d->>'fecha' ~ '^\d{4}-\d{2}-\d{2}$'
  order by (m->>'marca')::bigint, (d->>'fecha')::date;
  delete from _ads_dias x
  where exists (select 1 from public.rappi_ads_desempeno_marca r
    where r.marca_id = x.marca_id and r.fecha = x.fecha and r.leido_en > v_momento);
  get diagnostics v_n = row_count;

  insert into public.rappi_ads_desempeno_marca as r (fecha, marca_id, inversion, inversion_total, coinversion, clics,
    ordenes, ventas, ordenes_atrib, ventas_atrib, tipos, prime, leido_en)
  select x.fecha, x.marca_id, coalesce(y.inversion, 0), coalesce(y.inversion_total, 0), coalesce(y.coinversion, 0),
    coalesce(y.clics, 0), coalesce(y.ordenes, 0), coalesce(y.ventas, 0), coalesce(y.ordenes_atrib, 0),
    coalesce(y.ventas_atrib, 0), coalesce(x.d->'marca'->'tipos', '[]'), x.d->'marca'->'prime', v_momento
  from _ads_dias x,
    jsonb_to_record(coalesce(x.d->'marca', '{}')) as y(inversion numeric, inversion_total numeric,
      coinversion numeric, clics integer, ordenes integer, ventas numeric, ordenes_atrib integer, ventas_atrib numeric)
  on conflict (fecha, marca_id) do update set inversion = excluded.inversion,
    inversion_total = excluded.inversion_total, coinversion = excluded.coinversion, clics = excluded.clics,
    ordenes = excluded.ordenes, ventas = excluded.ventas, ordenes_atrib = excluded.ordenes_atrib,
    ventas_atrib = excluded.ventas_atrib, tipos = excluded.tipos, prime = excluded.prime, leido_en = excluded.leido_en;
  get diagnostics v_dias = row_count;

  delete from public.rappi_ads_desempeno t
  using _ads_dias x
  where t.marca_id = x.marca_id and t.fecha = x.fecha;
  insert into public.rappi_ads_desempeno (fecha, rappi_tienda_id, marca_id, inversion, clics, ordenes, ventas,
    ordenes_atrib, ventas_atrib, leido_en)
  select distinct on (x.fecha, y.tienda) x.fecha, y.tienda, x.marca_id, coalesce(y.inversion, 0), coalesce(y.clics, 0),
    coalesce(y.ordenes, 0), coalesce(y.ventas, 0), coalesce(y.ordenes_atrib, 0), coalesce(y.ventas_atrib, 0), v_momento
  from _ads_dias x,
    jsonb_to_recordset(coalesce(x.d->'tiendas', '[]')) as y(tienda text, inversion numeric, clics integer,
      ordenes integer, ventas numeric, ordenes_atrib integer, ventas_atrib numeric)
  where y.tienda ~ '^MX\d+$'
  order by x.fecha, y.tienda
  on conflict (fecha, rappi_tienda_id) do update set marca_id = excluded.marca_id, inversion = excluded.inversion,
    clics = excluded.clics, ordenes = excluded.ordenes, ventas = excluded.ventas,
    ordenes_atrib = excluded.ordenes_atrib, ventas_atrib = excluded.ventas_atrib, leido_en = excluded.leido_en;
  get diagnostics v_filas = row_count;

  select coalesce(bool_and(jsonb_typeof(m->'inversiones') <> 'array'
    or coalesce((m->>'inversiones_completas')::boolean, false)), true)
  into v_completas from jsonb_array_elements(coalesce(p->'marcas', '[]')) m;

  insert into public.rappi_ads_corridas (inicio, fin, marcas, inversiones, campanas, dias, completa, detalle)
  values (v_momento, now(), v_marcas, v_inversiones, v_campanas, v_dias, v_fallas = 0 and v_completas,
    jsonb_build_object('fallas', coalesce(p->'fallas', '[]'), 'cerradas', v_cerradas, 'tiendas_campana', v_tiendas,
      'filas_tienda', v_filas, 'dias_viejos', v_n));

  return jsonb_build_object('marcas', v_marcas, 'inversiones', v_inversiones, 'cerradas', v_cerradas,
    'campanas', v_campanas, 'tiendas_campana', v_tiendas, 'dias', v_dias, 'filas_tienda', v_filas,
    'dias_viejos', v_n, 'fallas', v_fallas);
end $$;

revoke all on function public.rappi_importar_ads(jsonb) from public, anon, authenticated;
grant execute on function public.rappi_importar_ads(jsonb) to service_role;
