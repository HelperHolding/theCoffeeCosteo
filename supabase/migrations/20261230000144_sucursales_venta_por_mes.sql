-- 144. Venta por mes en el Tablero de México y el de ciudad (docs/sucursales/16 y 19): botón «Por mes», como en Zoho
-- Analytics. No cambia tablas ni funciones existentes.
--
-- Fuentes por día y origen: sucursales_resumen_dia (POS desde octubre de 2025; Rappi del portal desde octubre de 2026) y,
-- donde ese día no hay Rappi del portal, el Rappi de Zoho que ya guarda el BI (bi_lineas, fuente zoho_rappi).
--
-- Sumar quince meses de productos y líneas en cada lectura pasa de los 8 s que tiene una sesión del portal. Por eso los
-- meses cerrados se guardan ya sumados en sucursales_mes (se rehace completa cada madrugada, después del cierre de las
-- 5:35) y solo se suma al momento lo reciente: el mes en curso y, los primeros días, el anterior.

create table public.sucursales_mes (
  company_id integer not null check (company_id > 0),
  mes date not null check (extract(day from mes) = 1),
  origen text not null,
  pedidos bigint not null,
  venta_cent bigint not null,
  -- Días con venta en ese origen.
  dias integer not null,
  -- Por día de la semana, de domingo (0) a sábado (6): {"0": [pedidos, venta_cent], …}.
  semana jsonb not null,
  -- Por grupo de producto de Zoho (Bebida, Comida, Combo, Merch, Otros): {"Bebida": [lineas, importe_cent], …}.
  grupos jsonb not null,
  actualizado_en timestamptz not null default now(),
  primary key (company_id, mes, origen)
);
create index sucursales_mes_mes on public.sucursales_mes (mes);
alter table public.sucursales_mes enable row level security;
revoke all on public.sucursales_mes from anon, authenticated;

-- 1. Venta por sucursal, día y origen. El Rappi de Zoho solo cuenta si ese día no hay Rappi del portal.
create function public.sucursales_venta_dias(p_companias integer[], p_desde date, p_hasta date)
returns table (company_id integer, fecha date, origen text, pedidos bigint, venta_cent bigint)
language sql stable security definer set search_path = public, pg_temp as $$
  select r.company_id, r.fecha, o.key, (o.value->>'pedidos')::bigint, (o.value->>'venta_cent')::bigint
  from public.sucursales_resumen_dia r, jsonb_each(r.origenes) o
  where r.company_id = any (p_companias) and r.fecha between p_desde and p_hasta
  union all
  select l.company_id, l.fecha, 'rappi', count(distinct l.pedido), sum(coalesce(l.importe_neto_cent, l.importe_cent))
  from public.bi_lineas l
  where l.fuente = 'zoho_rappi' and l.company_id = any (p_companias) and l.fecha between p_desde and p_hasta
    and not exists (select 1 from public.sucursales_resumen_dia r
      where r.company_id = l.company_id and r.fecha = l.fecha and r.origenes ? 'rappi')
    and not exists (select 1 from public.bi_cargas k where k.fuente = 'pos' and k.company_id = l.company_id
      and k.fecha = l.fecha and k.rappi_en_pos)
  group by 1, 2
$$;

-- 2. Los meses que toca un periodo, sumados. `p_abierto` (hoy) cuenta en la venta del mes pero no en los días de la
--    semana: un día a medias bajaría su promedio.
create function public.sucursales_mes_sumar(p_companias integer[], p_desde date, p_hasta date, p_abierto date)
returns table (company_id integer, mes date, origen text, pedidos bigint, venta_cent bigint, dias integer,
  semana jsonb, grupos jsonb)
language sql stable security definer set search_path = public, pg_temp as $$
  with d as materialized (
    select v.*, date_trunc('month', v.fecha)::date as mes
    from public.sucursales_venta_dias(p_companias, p_desde, p_hasta) v),
  t as (
    select d.company_id, d.mes, d.origen, sum(d.pedidos)::bigint as pedidos, sum(d.venta_cent)::bigint as venta_cent,
      (count(*) filter (where d.pedidos > 0))::integer as dias
    from d group by 1, 2, 3),
  s as (
    select x.company_id, x.mes, x.origen, jsonb_object_agg(x.dow, jsonb_build_array(x.pedidos, x.venta_cent)) as semana
    from (
      select d.company_id, d.mes, d.origen, extract(dow from d.fecha)::integer as dow, sum(d.pedidos) as pedidos,
        sum(d.venta_cent) as venta_cent
      from d where p_abierto is null or d.fecha < p_abierto
      group by 1, 2, 3, 4) x
    group by 1, 2, 3),
  -- Productos por código y mes: primero se suman, para clasificar cada código una sola vez.
  p as (
    select r.company_id, date_trunc('month', r.fecha)::date as mes, o.key as origen, q.value->>1 as codigo,
      sum((o.value->>0)::bigint) as lineas, sum((o.value->>1)::bigint) as importe_cent
    from public.sucursales_resumen_dia r, jsonb_array_elements(r.productos) q, jsonb_each(q.value->3) o
    where r.company_id = any (p_companias) and r.fecha between p_desde and p_hasta
    group by 1, 2, 3, 4
    union all
    select l.company_id, date_trunc('month', l.fecha)::date, 'rappi', l.codigo, count(*),
      sum(coalesce(l.importe_neto_cent, l.importe_cent))
    from public.bi_lineas l
    where l.fuente = 'zoho_rappi' and l.company_id = any (p_companias) and l.fecha between p_desde and p_hasta
      and not exists (select 1 from public.sucursales_resumen_dia r
        where r.company_id = l.company_id and r.fecha = l.fecha and r.origenes ? 'rappi')
      and not exists (select 1 from public.bi_cargas k where k.fuente = 'pos' and k.company_id = l.company_id
        and k.fecha = l.fecha and k.rappi_en_pos)
    group by 1, 2, 4),
  -- La misma clasificación del BI: por código normalizado (bi_codigo; el resumen lo guarda como llegó), con o sin el
  -- prefijo de Rappi, vigente al cierre del mes.
  c as (
    select k.codigo, k.mes, coalesce(cl.grupo, 'Otros') as grupo
    from (select distinct p.codigo, p.mes, public.bi_codigo(p.codigo) as norma from p) k
    left join lateral (
      select b.grupo from public.bi_clasificacion_producto b
      where b.codigo in (k.norma, regexp_replace(k.norma, '^RAPPI(-COMBO)?:', ''))
        and b.vigente_desde <= (k.mes + interval '1 month' - interval '1 day')::date
      order by (b.codigo = k.norma) desc, b.vigente_desde desc limit 1) cl on true),
  g as (
    select x.company_id, x.mes, x.origen, jsonb_object_agg(x.grupo, jsonb_build_array(x.lineas, x.importe_cent)) as grupos
    from (
      select p.company_id, p.mes, p.origen, c.grupo, sum(p.lineas) as lineas, sum(p.importe_cent) as importe_cent
      from p join c on c.mes = p.mes and c.codigo is not distinct from p.codigo
      group by 1, 2, 3, 4) x
    group by 1, 2, 3)
  select t.company_id, t.mes, t.origen, t.pedidos, t.venta_cent, t.dias, coalesce(s.semana, '{}'), coalesce(g.grupos, '{}')
  from t
  left join s using (company_id, mes, origen)
  left join g using (company_id, mes, origen)
$$;

-- 3. Guarda los meses ya sumados, de todas las sucursales. Mes por mes, para no juntar todo el historial en memoria.
create function public.sucursales_mes_refrescar(p_desde date default null, p_hasta date default null) returns integer
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_hoy date := (now() at time zone 'America/Mexico_City')::date;
  v_mes date := date_trunc('month', coalesce(p_desde, (select min(fecha) from public.sucursales_resumen_dia)))::date;
  v_fin date := date_trunc('month', coalesce(p_hasta, v_hoy))::date;
  v_companias integer[] := array(select distinct r.company_id from public.sucursales_resumen_dia r);
  n integer := 0;
  k integer;
begin
  perform pg_advisory_xact_lock(hashtext('sucursales_mes_refrescar'));
  while v_mes <= v_fin loop
    delete from public.sucursales_mes where mes = v_mes;
    insert into public.sucursales_mes (company_id, mes, origen, pedidos, venta_cent, dias, semana, grupos)
    select x.* from public.sucursales_mes_sumar(v_companias, v_mes, (v_mes + interval '1 month' - interval '1 day')::date,
      v_hoy) x;
    get diagnostics k = row_count;
    n := n + k;
    v_mes := (v_mes + interval '1 month')::date;
  end loop;
  return n;
end $$;

-- 4. Lectura: el año pedido y el anterior (para el cambio de enero y el «contra el año pasado»).
--    `p_hoy` es la fecha en curso y `p_corte`, el último día cerrado en todas las sucursales pedidas.
--    `p_metas`: sucursales de las que se devuelve la meta (las del BI, que es donde vive).
create function public.sucursales_tablero_meses_base(p_companias integer[], p_metas integer[], p_anio integer,
  p_hoy date, p_corte date) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v integer[] := coalesce(p_companias, '{}');
  v_ini date := make_date(p_anio - 1, 1, 1);
  v_fin date := least(make_date(p_anio, 12, 31), p_hoy);
  -- El cierre vuelve a leer los últimos 8 días: hasta entonces el mes anterior también se suma al momento.
  v_vivo date := date_trunc('month', p_hoy - 8)::date;
  v_mes date := date_trunc('month', p_corte)::date;
  -- Los mismos días en los dos meses: el 30 de marzo se compara hasta el 28, que es lo que tuvo febrero.
  v_igual date := least(p_corte, v_mes + (v_mes - (v_mes - interval '1 month')::date) - 1);
begin
  if p_anio is null or p_anio not between 2025 and 2100 or p_hoy is null or p_corte is null
    or p_corte > p_hoy or p_hoy - p_corte > 7 or cardinality(v) > 400 then
    raise exception 'Año o fechas inválidas.';
  end if;
  return (
    with m as materialized (
      select x.company_id, x.mes, x.origen, x.pedidos, x.venta_cent, x.dias, x.semana, x.grupos
      from public.sucursales_mes x
      where x.company_id = any (v) and x.mes between v_ini and v_fin and x.mes < v_vivo
      union all
      select y.* from public.sucursales_mes_sumar(v, v_vivo, v_fin, p_hoy) y where v_vivo <= v_fin),
    -- Mes en curso: todos sus días cerrados (para la meta) y los que se comparan contra los mismos días del mes
    -- anterior y del año anterior.
    ventanas(clave, d, h) as (
      select 'cerrado', v_mes, p_corte
      union all
      select 'actual', v_mes, v_igual
      union all
      select 'previo', (v_mes - interval '1 month')::date, (v_mes - interval '1 month')::date + (v_igual - v_mes)
      union all
      select 'anio', (v_mes - interval '1 year')::date, (v_igual - interval '1 year')::date)
    select jsonb_build_object(
      -- Última vez que se guardaron los meses cerrados: si se atrasa, la pantalla avisa.
      'guardado_en', (select max(x.actualizado_en) from public.sucursales_mes x),
      'meses', coalesce((select jsonb_agg(jsonb_build_array(m.company_id, to_char(m.mes, 'YYYY-MM'), m.origen, m.pedidos,
          m.venta_cent, m.dias) order by m.mes, m.company_id, m.origen) from m), '[]'),
      'semana', coalesce((select jsonb_agg(jsonb_build_array(z.mes, z.origen, z.dow, z.pedidos, z.venta_cent)
          order by z.mes, z.origen, z.dow)
        from (select to_char(m.mes, 'YYYY-MM') as mes, m.origen, e.key::integer as dow,
            sum((e.value->>0)::bigint) as pedidos, sum((e.value->>1)::bigint) as venta_cent
          from m, jsonb_each(m.semana) e where m.mes >= make_date(p_anio, 1, 1) group by 1, 2, 3) z), '[]'),
      'grupos', coalesce((select jsonb_agg(jsonb_build_array(z.mes, z.origen, z.grupo, z.lineas, z.importe_cent)
          order by z.mes, z.origen, z.grupo)
        from (select to_char(m.mes, 'YYYY-MM') as mes, m.origen, e.key as grupo,
            sum((e.value->>0)::bigint) as lineas, sum((e.value->>1)::bigint) as importe_cent
          from m, jsonb_each(m.grupos) e where m.mes >= make_date(p_anio, 1, 1) group by 1, 2, 3) z), '[]'),
      'al_dia', case when extract(year from p_corte) = p_anio then coalesce((
        select jsonb_agg(jsonb_build_array(z.clave, z.company_id, z.origen, z.pedidos, z.venta_cent)
          order by z.clave, z.company_id, z.origen)
        from (select w.clave, x.company_id, x.origen, sum(x.pedidos) as pedidos, sum(x.venta_cent) as venta_cent
          from ventanas w, public.sucursales_venta_dias(v, w.d, w.h) x group by 1, 2, 3) z), '[]') else '[]' end,
      'metas', coalesce((select jsonb_agg(jsonb_build_array(b.company_id, to_char(b.mes, 'YYYY-MM'), b.venta_cent,
          (select sum(q.venta_cent) from public.bi_metas_diarias q
            where q.company_id = b.company_id and q.fecha between b.mes and least(p_corte,
              (b.mes + interval '1 month' - interval '1 day')::date))) order by b.mes, b.company_id)
        from public.bi_metas b
        where b.company_id = any (v) and b.company_id = any (coalesce(p_metas, '{}')) and b.venta_cent > 0
          and b.mes between make_date(p_anio, 1, 1) and v_fin), '[]')));
end $$;

-- La de México: las sucursales asignadas al usuario. La meta, solo de las que ve en el BI (no abre nada nuevo).
create function public.sucursales_tablero_meses(p_companias integer[], p_anio integer, p_hoy date, p_corte date)
returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v integer[] := array(select c from unnest(coalesce(p_companias, '{}')) c where public.sucursales_acceso(c));
begin
  return public.sucursales_tablero_meses_base(v, array(select c from unnest(v) c where public.bi_acceso(c)), p_anio,
    p_hoy, p_corte);
end $$;

-- La de una ciudad: las que ese usuario ve en el tablero de la ciudad (migraciones 99 y 138).
create function public.sucursales_ciudad_tablero_meses(p_ciudad text, p_companias integer[], p_anio integer, p_hoy date,
  p_corte date) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_ciudad integer[] := public.sucursales_ciudad_companias(p_ciudad);
  v integer[] := array(select c from unnest(coalesce(p_companias, '{}')) c where c = any (v_ciudad));
begin
  return public.sucursales_tablero_meses_base(v, array(select c from unnest(v) c where public.bi_acceso(c)), p_anio,
    p_hoy, p_corte);
end $$;

revoke all on function public.sucursales_venta_dias(integer[], date, date),
  public.sucursales_mes_sumar(integer[], date, date, date), public.sucursales_mes_refrescar(date, date),
  public.sucursales_tablero_meses_base(integer[], integer[], integer, date, date) from public, anon, authenticated;
grant execute on function public.sucursales_venta_dias(integer[], date, date),
  public.sucursales_mes_sumar(integer[], date, date, date), public.sucursales_mes_refrescar(date, date),
  public.sucursales_tablero_meses_base(integer[], integer[], integer, date, date) to service_role;
revoke all on function public.sucursales_tablero_meses(integer[], integer, date, date),
  public.sucursales_ciudad_tablero_meses(text, integer[], integer, date, date) from public, anon;
grant execute on function public.sucursales_tablero_meses(integer[], integer, date, date),
  public.sucursales_ciudad_tablero_meses(text, integer[], integer, date, date) to authenticated;

-- 5. El historial de una vez y, cada madrugada a las 6:10 de la Ciudad de México (12:10 UTC), completo otra vez: así
--    toma recálculos, cargas del BI y sucursales nuevas con venta anterior a su alta. pg_cron no existe en PGlite.
select public.sucursales_mes_refrescar();
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    perform cron.schedule('sucursales-mes', '10 12 * * *',
      $c$ set statement_timeout = '5min'; select public.sucursales_mes_refrescar() $c$);
  end if;
end $$;
