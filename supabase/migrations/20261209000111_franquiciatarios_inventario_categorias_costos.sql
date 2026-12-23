-- Franquiciatarios · Inventario completo de la sucursal (decisiones de Carlos, 2026-12-09, inventario de Essentia):
-- - Cada insumo de la lista lleva su CATEGORÍA (CAFÉ, LECHE, DESECHABLE…) para agrupar el conteo y el inventario.
-- - Nuevo origen 'importado' para la lista cargada desde el inventario de la sucursal (Excel).
-- - Costo por UNIDAD DE CONTEO de cada insumo para valuar el inventario: tabla aparte que SOLO lee la gerencia
--   (la lista de insumos la lee también la cuenta de baristas, que nunca ve costos). El último registro manda.
--   Sirve también para cotejar contra Costeo.

alter table public.franq_insumos
  add column categoria text check (categoria is null or char_length(btrim(categoria)) between 2 and 60);
do $$
declare c record;
begin
  for c in select conname from pg_constraint
           where conrelid = 'public.franq_insumos'::regclass and contype = 'c'
             and pg_get_constraintdef(oid) ~ 'sugerido' loop
    execute format('alter table public.franq_insumos drop constraint %I', c.conname);
  end loop;
end $$;
alter table public.franq_insumos
  add constraint franq_insumos_origen check (origen in ('sugerido', 'manual', 'importado'));

-- Alta o edición manual de un insumo (gerencia): ahora con categoría. Reemplaza la versión de 6 argumentos (migración
-- 83); p_categoria es opcional (null = sin cambio en una edición).
drop function public.franq_insumo_guardar(integer, bigint, text, text, integer, boolean);
create function public.franq_insumo_guardar(p_company integer, p_id bigint, p_nombre text, p_unidad text,
                                            p_orden integer, p_activo boolean, p_categoria text default null)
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
      insert into public.franq_insumos (company_id, nombre, unidad, orden, activo, origen, categoria, creado_por)
      values (p_company, v_nombre, v_unidad,
              coalesce(p_orden, (select coalesce(max(orden), 0) + 1 from public.franq_insumos where company_id = p_company)),
              coalesce(p_activo, true), 'manual', v_cat, auth.uid())
      returning id into v_id;
    else
      update public.franq_insumos
      set nombre = v_nombre, unidad = v_unidad, orden = coalesce(p_orden, orden), activo = coalesce(p_activo, activo),
          categoria = coalesce(v_cat, categoria), actualizado_por = auth.uid(), actualizado_en = now()
      where id = p_id and company_id = p_company
      returning id into v_id;
      if v_id is null then raise exception 'Ese insumo no es de esta sucursal.' using errcode = 'P0001'; end if;
    end if;
  exception when unique_violation then
    raise exception 'Ya hay un insumo activo con ese nombre.' using errcode = 'P0001';
  end;
  return v_id;
end $$;
revoke all on function public.franq_insumo_guardar(integer, bigint, text, text, integer, boolean, text)
  from public, anon;
grant execute on function public.franq_insumo_guardar(integer, bigint, text, text, integer, boolean, text)
  to authenticated;

-- Costo por unidad de conteo (con IVA, como el inventario de la sucursal). Solo inserción; el último manda.
create table public.franq_insumo_costos (
  id bigint generated always as identity primary key,
  company_id integer not null check (company_id > 0),
  insumo_id bigint not null references public.franq_insumos (id),
  costo numeric not null check (costo >= 0 and costo <= 10000000),
  fuente text not null check (fuente in ('manual', 'importado')),
  nombre text not null,
  registrado_por uuid not null references auth.users (id),
  registrado_en timestamptz not null default now()
);
create index franq_insumo_costos_insumo on public.franq_insumo_costos (company_id, insumo_id, id desc);
create trigger franq_insumo_costos_solo_insercion before update or delete on public.franq_insumo_costos
  for each row execute function public.franq_solo_insercion();

alter table public.franq_insumo_costos enable row level security;
revoke all on public.franq_insumo_costos from anon, authenticated;
grant select on public.franq_insumo_costos to authenticated;
create policy lectura on public.franq_insumo_costos for select to authenticated
  using ((select public.franq_es_admin()) or company_id = any ((select public.franq_companias_gestor())::integer[]));

create function public.franq_insumo_costo_guardar(p_company integer, p_insumo bigint, p_costo numeric) returns bigint
language plpgsql security definer set search_path = public, pg_temp as $$
declare q record; v_id bigint;
begin
  if not public.franq_es_gestor(p_company) then
    raise exception 'Solo el gerente o el franquiciatario capturan costos.' using errcode = '42501';
  end if;
  select * into q from public.franq_quien(p_company, null);
  if not exists (select 1 from public.franq_insumos where id = p_insumo and company_id = p_company) then
    raise exception 'Ese insumo no está en la lista de esta sucursal.' using errcode = 'P0001';
  end if;
  if p_costo is null or p_costo < 0 or p_costo > 10000000 then
    raise exception 'Escribe un costo válido.' using errcode = 'P0001';
  end if;
  insert into public.franq_insumo_costos (company_id, insumo_id, costo, fuente, nombre, registrado_por)
  values (p_company, p_insumo, p_costo, 'manual', q.o_nombre, auth.uid()) returning id into v_id;
  return v_id;
end $$;
revoke all on function public.franq_insumo_costo_guardar(integer, bigint, numeric) from public, anon;
grant execute on function public.franq_insumo_costo_guardar(integer, bigint, numeric) to authenticated;
