-- Franquiciatarios · Conteo diario acotado y costeo propio de la sucursal (decisiones de Carlos, 2026-12-09):
-- 1. El conteo de apertura y medio turno es SOLO de vasos, leche y café en grano. La lista completa de la sucursal
--    (inventario) se sigue viendo y valuando en Inventario; cada insumo dice si entra al conteo diario.
-- 2. El costeo que se ve en Sucursales deja de depender solo del Costeo general: una sucursal con lista de insumos y
--    costos propios (Franquiciatarios → Inventario) se costea con SUS precios; las de una ciudad con costeo base usan
--    los de la sucursal base («en Guadalajara es el mismo menú y precio»: base Essentia, su inventario del 6-dic).
--    Recetas y cantidades siguen siendo las del Costeo general (las recetas por sucursal se ven después); solo cambia
--    el precio por unidad de los insumos ligados. El Costeo general no cambia y no se le agregan insumos.

-- 1. Conteo diario ---------------------------------------------------------------------------------------------------
alter table public.franq_insumos add column conteo_diario boolean not null default true;

-- Regla de Carlos: vasos, leche y café en grano. Una lista sin categoría (la sugerida por ventas) se queda completa.
create function public.franq_conteo_diario_regla(p_categoria text, p_nombre text) returns boolean
language sql immutable set search_path = public, pg_temp as $$
  select p_categoria is null
      or translate(upper(btrim(p_categoria)), 'ÁÉÍÓÚ', 'AEIOU') in ('CAFE', 'LECHE')
      or translate(lower(btrim(p_nombre)), 'áéíóú', 'aeiou') ~ '^vasos?\M'
$$;
update public.franq_insumos set conteo_diario = public.franq_conteo_diario_regla(categoria, nombre);

-- Alta o edición (gerencia): ahora también si entra al conteo diario. Reemplaza la versión de 7 argumentos
-- (migración 111). p_conteo_diario null = sin cambio en una edición; en un alta, la regla por categoría y nombre.
drop function public.franq_insumo_guardar(integer, bigint, text, text, integer, boolean, text);
create function public.franq_insumo_guardar(p_company integer, p_id bigint, p_nombre text, p_unidad text,
                                            p_orden integer, p_activo boolean, p_categoria text default null,
                                            p_conteo_diario boolean default null)
returns bigint
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id bigint;
  v_nombre text := regexp_replace(btrim(coalesce(p_nombre, '')), '\s+', ' ', 'g');
  v_unidad text := regexp_replace(btrim(coalesce(p_unidad, '')), '\s+', ' ', 'g');
  v_cat text := nullif(upper(regexp_replace(btrim(coalesce(p_categoria, '')), '\s+', ' ', 'g')), '');
begin
  if not public.franq_es_gestor(p_company) then
    raise exception 'Solo el gerente o el franquiciatario ajustan la lista de insumos.' using errcode = '42501';
  end if;
  if char_length(v_nombre) not between 2 and 120 or char_length(v_unidad) not between 1 and 60 then
    raise exception 'Escribe el nombre y la unidad en que se cuenta.' using errcode = 'P0001';
  end if;
  if v_cat is not null and char_length(v_cat) not between 2 and 60 then
    raise exception 'La categoría lleva de 2 a 60 caracteres.' using errcode = 'P0001';
  end if;
  begin
    if p_id is null then
      insert into public.franq_insumos (company_id, nombre, unidad, orden, activo, origen, categoria, conteo_diario,
                                        creado_por)
      values (p_company, v_nombre, v_unidad,
              coalesce(p_orden, (select coalesce(max(orden), 0) + 1 from public.franq_insumos where company_id = p_company)),
              coalesce(p_activo, true), 'manual', v_cat,
              coalesce(p_conteo_diario, public.franq_conteo_diario_regla(v_cat, v_nombre)), auth.uid())
      returning id into v_id;
    else
      update public.franq_insumos
      set nombre = v_nombre, unidad = v_unidad, orden = coalesce(p_orden, orden), activo = coalesce(p_activo, activo),
          categoria = coalesce(v_cat, categoria), conteo_diario = coalesce(p_conteo_diario, conteo_diario),
          actualizado_por = auth.uid(), actualizado_en = now()
      where id = p_id and company_id = p_company
      returning id into v_id;
      if v_id is null then raise exception 'Ese insumo no es de esta sucursal.' using errcode = 'P0001'; end if;
    end if;
  exception when unique_violation then
    raise exception 'Ya hay un insumo activo con ese nombre.' using errcode = 'P0001';
  end;
  return v_id;
end $$;
revoke all on function public.franq_insumo_guardar(integer, bigint, text, text, integer, boolean, text, boolean)
  from public, anon;
grant execute on function public.franq_insumo_guardar(integer, bigint, text, text, integer, boolean, text, boolean)
  to authenticated;

-- Capturar el conteo de HOY: los insumos activos del conteo diario (antes: todos los activos). Misma firma.
create or replace function public.franq_contar(p_company integer, p_momento text, p_conteos jsonb, p_barista bigint,
                                               p_dispositivo text) returns integer
language plpgsql security definer set search_path = public, pg_temp as $$
declare q record; v_dia date := public.franq_dia_operacion(now()); e jsonb; v_insumo bigint; v_cant numeric;
  v_previo bigint; v_n integer := 0; v_faltan integer;
begin
  select * into q from public.franq_quien(p_company, p_barista);
  if p_momento not in ('apertura', 'medio') then raise exception 'Momento inválido.' using errcode = 'P0001'; end if;
  if jsonb_typeof(coalesce(p_conteos, 'null'::jsonb)) <> 'array' or jsonb_array_length(p_conteos) > 300 then
    raise exception 'Conteo inválido.' using errcode = 'P0001';
  end if;
  for e in select * from jsonb_array_elements(p_conteos) loop
    if coalesce(jsonb_typeof(e->'insumo') <> 'number' or jsonb_typeof(e->'cantidad') <> 'number', true) then
      raise exception 'Cada renglón lleva insumo y cantidad.' using errcode = 'P0001';
    end if;
    v_insumo := (e->>'insumo')::bigint;
    v_cant := (e->>'cantidad')::numeric;
    if v_cant < 0 or v_cant > 100000 then
      raise exception 'Las cantidades van de 0 en adelante.' using errcode = 'P0001';
    end if;
    if not exists (select 1 from public.franq_insumos where id = v_insumo and company_id = p_company and activo) then
      raise exception 'Un insumo del conteo no está en la lista de esta sucursal.' using errcode = 'P0001';
    end if;
    select c.id into v_previo from public.franq_conteos c
    where c.company_id = p_company and c.dia = v_dia and c.momento = p_momento and c.insumo_id = v_insumo
      and not exists (select 1 from public.franq_conteos x where x.corrige_id = c.id)
    order by c.id desc limit 1;
    insert into public.franq_conteos (company_id, dia, momento, insumo_id, cantidad, barista_id, nombre, registrado_por,
                                      sesion, dispositivo, corrige_id)
    values (p_company, v_dia, p_momento, v_insumo, v_cant, q.o_barista, q.o_nombre, auth.uid(),
            auth.jwt()->>'session_id', left(p_dispositivo, 300), v_previo);
    v_n := v_n + 1;
  end loop;
  -- Completo: ningún insumo activo DEL CONTEO DIARIO sin conteo vigente hoy en este momento.
  select count(*) into v_faltan from public.franq_insumos i
  where i.company_id = p_company and i.activo and i.conteo_diario
    and not exists (select 1 from public.franq_conteos c where c.company_id = p_company and c.dia = v_dia
                    and c.momento = p_momento and c.insumo_id = i.id);
  if v_faltan > 0 then
    raise exception 'Faltan % insumos por contar.', v_faltan using errcode = 'P0001';
  end if;
  return v_n;
end $$;

-- 2. Costeo propio de la sucursal ------------------------------------------------------------------------------------
-- Sucursal base del costeo de una ciudad (mismo menú y precio). Solo la leen las funciones de abajo.
create table public.sucursales_costeo_base (
  ciudad text primary key check (ciudad ~ '^[a-z]+(-[a-z]+)*$'),
  company_id integer not null check (company_id > 0),
  nota text
);
alter table public.sucursales_costeo_base enable row level security;
revoke all on public.sucursales_costeo_base from anon, authenticated;
insert into public.sucursales_costeo_base (ciudad, company_id, nota)
values ('guadalajara', 514, 'Essentia: inventario de la sucursal del 2026-12-06 (decisión de Carlos, 2026-12-09)');

-- Unidad de conteo → unidad de Costeo (igual que lib/franquiciatarios/unidades.ts): kg y litros = 1000 g / ml;
-- «paquete de N» = N piezas; lo demás, 1. null si las unidades no son compatibles (no se usa ese precio).
create function public.franq_factor_costeo(p_unidad text, p_costeo text, p_presentacion numeric) returns numeric
language sql immutable set search_path = public, pg_temp as $$
  select case
    when u ~ '^paquete' then case when p_costeo = 'pza' then greatest(coalesce(p_presentacion, 1), 1) end
    when u ~ '^(kg|kgs|kilo|kilos|kilogramo|kilogramos)\M' then case when p_costeo = 'gr' then 1000 end
    when u ~ '^(l|lt|lts|litro|litros)\M' then case when p_costeo = 'ml' then 1000 end
    else case when p_costeo = 'pza' then 1 end
  end
  from (select translate(lower(btrim(coalesce(p_unidad, ''))), 'áéíóú', 'aeiou') u) x
$$;

-- Precio por unidad de Costeo de los insumos de la sucursal: los suyos si tiene costos propios; si no, los de la
-- sucursal base de su ciudad. Un insumo de Costeo ligado dos veces toma el primero de la lista. Interna (sin grant).
create function public.sucursales_costeo_precios(p_company integer)
returns table (insumo_id uuid, costo_unitario numeric, base integer)
language sql stable security definer set search_path = public, pg_temp as $$
  with base as (
    select case
      when exists (select 1 from public.franq_insumo_costos k where k.company_id = p_company) then p_company
      else (select b.company_id from public.sucursales_ciudades c
            join public.sucursales_costeo_base b on b.ciudad = c.ciudad where c.company_id = p_company)
    end company_id)
  select distinct on (f.insumo_id) f.insumo_id,
         k.costo / public.franq_factor_costeo(f.unidad, i.unidad::text, i.presentacion), b.company_id
  from base b
  join public.franq_insumos f on f.company_id = b.company_id and f.activo and f.insumo_id is not null
  join public.insumos i on i.id = f.insumo_id
  join lateral (select c.costo from public.franq_insumo_costos c
                where c.company_id = f.company_id and c.insumo_id = f.id order by c.id desc limit 1) k on true
  where public.franq_factor_costeo(f.unidad, i.unidad::text, i.presentacion) is not null
  order by f.insumo_id, f.orden, f.id
$$;
revoke all on function public.sucursales_costeo_precios(integer) from public, anon, authenticated;

-- Datos de Costeo de UNA sucursal: la base general con los precios de la sucursal. El costo de cada receta y tamaño
-- se corrige con la diferencia de precio de cada insumo × su cantidad por unidad vendida (sub-recetas expandidas con
-- la misma recursión que v_costo_subreceta, como sucursales_recetas_consumo); las líneas y los sustitutos llevan el
-- precio de la sucursal. Sin precios propios ni de su ciudad, queda igual que antes.
create function public.sucursales_datos_costeo_sucursal(p_company integer) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v jsonb := public.sucursales_datos_costeo_datos();
  v_p jsonb;
  v_base integer;
begin
  select jsonb_object_agg(p.insumo_id::text, p.costo_unitario), min(p.base) into v_p, v_base
  from public.sucursales_costeo_precios(p_company) p;
  if v_p is null then return v; end if;
  return v
    || jsonb_build_object('costeo_sucursal', jsonb_build_object('base', v_base, 'insumos',
         (select count(*) from jsonb_object_keys(v_p))))
    || jsonb_build_object('costos', coalesce((
      with recursive
      precios as (select key::uuid insumo_id, value::text::numeric costo from jsonb_each(v_p)),
      productos as (select distinct receta_id from public.producto_codigo_pos),
      directas as (
        select l.receta_id, lc.tamano_id, l.insumo_id, l.subreceta_id, lc.cantidad
        from public.receta_lineas l
        join public.linea_cantidades lc on lc.linea_id = l.id
        where l.receta_id in (select receta_id from productos) and lc.tamano_id is not null),
      expansion (receta_id, tamano_id, insumo_id, subreceta_id, cantidad) as (
        select * from directas
        union all
        select e.receta_id, e.tamano_id, l.insumo_id, l.subreceta_id, e.cantidad * lc.cantidad / r.rendimiento
        from expansion e
        join public.receta_lineas l on l.receta_id = e.subreceta_id
        join public.recetas r on r.id = l.receta_id
        join public.linea_cantidades lc on lc.linea_id = l.id),
      delta as (
        select x.receta_id, t.nombre tamano, sum(x.cantidad * (p.costo - coalesce(i.costo_unitario, 0))) d
        from expansion x
        join precios p on p.insumo_id = x.insumo_id
        join public.insumos i on i.id = x.insumo_id
        join public.tamanos t on t.id = x.tamano_id
        group by 1, 2)
      select jsonb_agg(case when d.d is null then c
                            else jsonb_set(c, '{costo}', to_jsonb(round((c->>'costo')::numeric + d.d, 4))) end)
      from jsonb_array_elements(v->'costos') c
      left join delta d on d.receta_id::text = c->>'receta_id' and d.tamano = c->>'tamano'), '[]'::jsonb))
    || jsonb_build_object('lineas', coalesce((
      select jsonb_agg(case when v_p ? (l->>'insumo_id')
                            then jsonb_set(l, '{costo_unitario}', v_p->(l->>'insumo_id')) else l end)
      from jsonb_array_elements(v->'lineas') l), '[]'::jsonb))
    || jsonb_build_object('sustitutos', coalesce((
      select jsonb_agg(case when v_p ? (s->>'insumo_id')
                            then jsonb_set(s, '{costo_unitario}', v_p->(s->>'insumo_id')) else s end)
      from jsonb_array_elements(v->'sustitutos') s), '[]'::jsonb));
end $$;
revoke all on function public.sucursales_datos_costeo_sucursal(integer) from public, anon, authenticated;

create or replace function public.sucursales_datos_costeo(p_company integer) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not public.sucursales_puede_costeo(p_company) then
    return null;
  end if;
  return public.sucursales_datos_costeo_sucursal(p_company);
end $$;
