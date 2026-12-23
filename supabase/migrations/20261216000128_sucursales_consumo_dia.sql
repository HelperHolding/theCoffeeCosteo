-- Consumo por día de las sucursales con tablero de ciudad (Tablero Guadalajara · Consumo por rango de fechas).
--
-- El consumo por mes (migración 38) solo sirve meses cerrados y calcularlo al momento tarda ~12 s por sucursal y mes
-- (medido el 2026-12-16 con las 11 de GDL). El corte de Vercel ya lee cada día de cada sucursal: con esa misma lectura
-- guarda aquí el consumo del día (mismo cálculo que la sección Consumo, separado por origen) y el rango solo suma.
-- Solo las sucursales de sucursales_ciudades (las 11 de GDL): el corte no escribe las demás.

-- 1. Tablas (cerradas: solo las funciones de abajo las leen o escriben)
create table public.sucursales_consumo_dia (
  fecha date not null,
  company_id integer not null check (company_id > 0),
  origen text not null check (origen in ('mostrador', 'app', 'rappi', 'desconocido')),
  -- Sin FK, como el mes: el renglón sobrevive si el insumo se desactiva; nombre, unidad y categoría van copiados.
  insumo_id uuid not null,
  insumo text not null,
  unidad text not null,
  categoria text not null,
  cantidad numeric not null check (cantidad >= 0),
  primary key (fecha, company_id, origen, insumo_id)
);

create table public.sucursales_consumo_dia_sucursal (
  fecha date not null,
  company_id integer not null check (company_id > 0),
  calculado_en timestamptz not null default now(),
  recetas_leidas_en timestamptz not null,
  completa boolean not null,
  -- Por origen: {lineas, incluidas, generico, sinCodigo, sinEnlace}, como en el mes.
  cobertura jsonb not null,
  -- Por origen: [{nombre, unidades, sinCodigo}], como en el mes.
  sin_receta jsonb not null,
  primary key (fecha, company_id)
);

alter table public.sucursales_consumo_dia enable row level security;
alter table public.sucursales_consumo_dia_sucursal enable row level security;
revoke all on public.sucursales_consumo_dia, public.sucursales_consumo_dia_sucursal from anon, authenticated;

-- 2. Guardado atómico de un día de una sucursal (reemplaza lo anterior: hoy se recalcula en cada corte). Solo service_role.
create function public.sucursales_guardar_consumo_dia(p_fecha date, p_company integer, p_meta jsonb, p_insumos jsonb)
returns integer
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  n integer;
begin
  if not exists (select 1 from public.sucursales_ciudades where company_id = p_company) then
    raise exception 'La sucursal % no tiene tablero de ciudad: su consumo diario no se guarda.', p_company;
  end if;
  delete from public.sucursales_consumo_dia where fecha = p_fecha and company_id = p_company;
  insert into public.sucursales_consumo_dia (fecha, company_id, origen, insumo_id, insumo, unidad, categoria, cantidad)
  select p_fecha, p_company, x.origen, x.insumo_id, x.insumo, x.unidad, x.categoria, x.cantidad
  from jsonb_to_recordset(p_insumos)
    as x(origen text, insumo_id uuid, insumo text, unidad text, categoria text, cantidad numeric);
  get diagnostics n = row_count;
  insert into public.sucursales_consumo_dia_sucursal
    (fecha, company_id, calculado_en, recetas_leidas_en, completa, cobertura, sin_receta)
  values (p_fecha, p_company, now(), (p_meta->>'recetas_leidas_en')::timestamptz, (p_meta->>'completa')::boolean,
    coalesce(p_meta->'cobertura', '{}'), coalesce(p_meta->'sin_receta', '{}'))
  on conflict (fecha, company_id) do update set calculado_en = excluded.calculado_en,
    recetas_leidas_en = excluded.recetas_leidas_en, completa = excluded.completa,
    cobertura = excluded.cobertura, sin_receta = excluded.sin_receta;
  return n;
end $$;

revoke all on function public.sucursales_guardar_consumo_dia(date, integer, jsonb, jsonb)
  from public, anon, authenticated;
grant execute on function public.sucursales_guardar_consumo_dia(date, integer, jsonb, jsonb) to service_role;

-- 3. Rango de una ciudad para quien tiene el módulo Sucursales (sucursales_ciudad_companias, migración 99; sin el
--    módulo, vacío). Misma forma que sucursales_consumo_nacional para armarlo igual, más:
--    · 'desglose': por sucursal, insumo y origen (el mapa y el desglose no hacen otra lectura);
--    · 'dias' por sucursal y 'primer_dia' (desde cuándo hay consumo diario);
--    · el periodo anterior es el de la misma duración justo antes; 'anterior' y 'actual_comun' suman SOLO las
--      sucursales con TODOS los días de ambos periodos (igual que el mes: mismo conjunto en los dos lados).
create function public.sucursales_ciudad_consumo_rango(p_ciudad text, p_desde date, p_hasta date) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v integer[] := public.sucursales_ciudad_companias(p_ciudad);
  n integer := p_hasta - p_desde + 1;
  ant_desde date := p_desde - (p_hasta - p_desde + 1);
  ant_hasta date := p_desde - 1;
  comunes integer[];
begin
  if p_desde is null or p_hasta is null or p_hasta < p_desde then
    raise exception 'Rango inválido.';
  end if;
  if n > 93 then
    raise exception 'El rango va hasta 93 días.';
  end if;
  comunes := array(
    select a.company_id from (
      select company_id from public.sucursales_consumo_dia_sucursal
      where fecha between p_desde and p_hasta and company_id = any (v)
      group by company_id having count(*) = n) a
    join (
      select company_id from public.sucursales_consumo_dia_sucursal
      where fecha between ant_desde and ant_hasta and company_id = any (v)
      group by company_id having count(*) = n) b using (company_id));
  return jsonb_build_object(
    'meses', '[]'::jsonb,
    'primer_dia', (select min(fecha) from public.sucursales_consumo_dia_sucursal where company_id = any (v)),
    'sucursales', coalesce((select jsonb_agg(jsonb_build_object('company_id', s.company_id,
        'calculado_en', s.calculado_en, 'recetas_leidas_en', s.recetas_leidas_en,
        'completa', s.completas = n, 'dias', s.dias,
        'cobertura', coalesce((select jsonb_object_agg(c.origen, c.v) from (
            select o.key origen, jsonb_build_object(
              'lineas', sum((o.value->>'lineas')::numeric), 'incluidas', sum((o.value->>'incluidas')::numeric),
              'generico', sum((o.value->>'generico')::numeric), 'sinCodigo', sum((o.value->>'sinCodigo')::numeric),
              'sinEnlace', sum((o.value->>'sinEnlace')::numeric)) v
            from public.sucursales_consumo_dia_sucursal d, jsonb_each(d.cobertura) o
            where d.company_id = s.company_id and d.fecha between p_desde and p_hasta
            group by o.key) c), '{}'),
        'sin_receta', coalesce((select jsonb_object_agg(r.origen, r.lista) from (
            select x.origen, jsonb_agg(jsonb_build_object('nombre', x.nombre, 'unidades', x.unidades,
              'sinCodigo', x.sin_codigo) order by x.unidades desc, x.nombre) lista
            from (
              select o.key origen, e->>'nombre' nombre, sum((e->>'unidades')::numeric) unidades,
                bool_or(coalesce((e->>'sinCodigo')::boolean, false)) sin_codigo
              from public.sucursales_consumo_dia_sucursal d, jsonb_each(d.sin_receta) o,
                jsonb_array_elements(o.value) e
              where d.company_id = s.company_id and d.fecha between p_desde and p_hasta
              group by o.key, e->>'nombre') x
            group by x.origen) r), '{}')
      ) order by s.company_id)
      from (
        select company_id, count(*) dias, count(*) filter (where completa) completas,
          max(calculado_en) calculado_en, min(recetas_leidas_en) recetas_leidas_en
        from public.sucursales_consumo_dia_sucursal
        where fecha between p_desde and p_hasta and company_id = any (v)
        group by company_id) s), '[]'),
    'insumos', coalesce((select jsonb_agg(jsonb_build_object('insumo_id', x.insumo_id, 'insumo', x.insumo,
        'unidad', x.unidad, 'categoria', x.categoria, 'presentacion', i.presentacion, 'origen', x.origen,
        'cantidad', x.cantidad) order by x.categoria, x.insumo, x.origen)
      from (
        select insumo_id, origen, max(insumo) insumo, max(unidad) unidad, max(categoria) categoria,
          sum(cantidad) cantidad
        from public.sucursales_consumo_dia
        where fecha between p_desde and p_hasta and company_id = any (v)
        group by insumo_id, origen) x
      left join public.insumos i on i.id = x.insumo_id), '[]'),
    'desglose', coalesce((select jsonb_agg(jsonb_build_object('company_id', company_id, 'insumo_id', insumo_id,
        'origen', origen, 'cantidad', cantidad) order by company_id, insumo_id, origen)
      from (
        select company_id, insumo_id, origen, sum(cantidad) cantidad
        from public.sucursales_consumo_dia
        where fecha between p_desde and p_hasta and company_id = any (v)
        group by 1, 2, 3) d), '[]'),
    'anterior', coalesce((select jsonb_agg(jsonb_build_object('insumo_id', insumo_id, 'origen', origen,
        'cantidad', cantidad) order by insumo_id, origen)
      from (
        select insumo_id, origen, sum(cantidad) cantidad
        from public.sucursales_consumo_dia
        where fecha between ant_desde and ant_hasta and company_id = any (comunes)
        group by 1, 2) a), '[]'),
    'actual_comun', coalesce((select jsonb_agg(jsonb_build_object('insumo_id', insumo_id, 'origen', origen,
        'cantidad', cantidad) order by insumo_id, origen)
      from (
        select insumo_id, origen, sum(cantidad) cantidad
        from public.sucursales_consumo_dia
        where fecha between p_desde and p_hasta and company_id = any (comunes)
        group by 1, 2) a), '[]'),
    'sucursales_anterior', coalesce(array_length(comunes, 1), 0));
end $$;

revoke all on function public.sucursales_ciudad_consumo_rango(text, date, date) from public, anon;
grant execute on function public.sucursales_ciudad_consumo_rango(text, date, date) to authenticated;
