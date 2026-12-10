-- Franquiciatarios · Ligar insumos del inventario de la sucursal con Costeo (Carlos, 2026-12-09).
-- Al importar el inventario de Essentia, 19 artículos quedaron sin su insumo de Costeo porque se llaman distinto
-- («Aceite de Oliva Extra Virgen Nutun Pet 1 L» = «ACEITE DE OLIVA»). Sin ese enlace, el costeo propio de la sucursal
-- (y el de las sucursales de su ciudad que la usan de base) toma el costo central, y lo recibido de la Comercializadora
-- no encuentra su artículo. La guarda de franq_insumos no deja cambiar insumo_id (bien: un cambio suelto rompería el
-- historial), así que el enlace se hace solo por esta función, que:
-- - acepta únicamente un insumo de Costeo activo cuya unidad convierte con la del artículo (franq_factor_costeo); un
--   enlace sin conversión no surtiría efecto y quedaría engañoso;
-- - un insumo de Costeo va a un solo artículo por sucursal (índice franq_insumos_costeo): si otro ya lo tiene, lo dice;
-- - deja registro de cada enlace (antes, después, quién, cuándo y por qué) en franq_insumo_enlaces, solo inserción;
--   quien liga se pasa explícito (el servicio no trae usuario en la sesión);
-- - la usa el servicio (cargas revisadas); no tiene permiso para usuarios del portal.

-- 1. Registro de enlaces.
create table public.franq_insumo_enlaces (
  id bigint generated always as identity primary key,
  franq_insumo_id bigint not null references public.franq_insumos (id),
  antes uuid references public.insumos (id),
  despues uuid references public.insumos (id),
  nota text not null check (char_length(btrim(nota)) between 3 and 500),
  registrado_por uuid not null references auth.users (id),
  registrado_en timestamptz not null default now()
);
create index franq_insumo_enlaces_insumo on public.franq_insumo_enlaces (franq_insumo_id, id desc);
create trigger franq_insumo_enlaces_solo_insercion before update or delete on public.franq_insumo_enlaces
  for each row execute function public.franq_solo_insercion();
alter table public.franq_insumo_enlaces enable row level security;
-- Sin políticas: solo el servicio lo lee y lo escribe.
revoke all on public.franq_insumo_enlaces from anon, authenticated;

-- 2. La guarda deja cambiar insumo_id solo dentro de franq_insumo_ligar (bandera local de la transacción).
create or replace function public.franq_insumos_guardia() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Los insumos no se borran; desactívalos.';
  end if;
  if (new.id, new.company_id, new.origen, new.creado_por, new.creado_en)
     is distinct from (old.id, old.company_id, old.origen, old.creado_por, old.creado_en)
     or (new.insumo_id is distinct from old.insumo_id
         and coalesce(current_setting('franq.ligando', true), '') <> old.id::text) then
    raise exception 'Solo cambian el nombre, la unidad, el orden y si está activo.';
  end if;
  return new;
end $$;

-- 3. Ligar (o corregir el enlace de) un artículo del inventario de la sucursal.
create function public.franq_insumo_ligar(p_franq_insumo bigint, p_insumo uuid, p_nota text, p_registrado_por uuid)
returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_f public.franq_insumos;
  v_i public.insumos;
  v_por uuid := coalesce(auth.uid(), p_registrado_por);
  v_otro text;
begin
  if v_por is null or not exists (select 1 from auth.users where id = v_por) then
    raise exception 'Indica quién liga (usuario del portal)';
  end if;
  select * into v_f from public.franq_insumos where id = p_franq_insumo for update;
  if not found then raise exception 'No existe el artículo % del inventario', p_franq_insumo; end if;
  if p_nota is null or char_length(btrim(p_nota)) < 3 then raise exception 'Escribe por qué se liga'; end if;
  if p_insumo is not null then
    select * into v_i from public.insumos where id = p_insumo;
    if not found or not v_i.activo then raise exception 'El insumo de Costeo no existe o no está activo'; end if;
    if public.franq_factor_costeo(v_f.unidad, v_i.unidad::text, v_i.presentacion) is null then
      raise exception 'La unidad «%» del artículo no convierte a la de «%» (%): el enlace no tendría efecto',
        v_f.unidad, v_i.nombre, v_i.unidad;
    end if;
  end if;
  if v_f.insumo_id is not distinct from p_insumo then return; end if;
  select nombre || ' (' || id || case when activo then '' else ', desactivado' end || ')' into v_otro
  from public.franq_insumos where company_id = v_f.company_id and insumo_id = p_insumo and id <> v_f.id;
  if v_otro is not null then
    raise exception 'Ese insumo de Costeo ya está ligado a «%» en esta sucursal', v_otro;
  end if;
  perform set_config('franq.ligando', v_f.id::text, true);
  update public.franq_insumos set insumo_id = p_insumo where id = v_f.id;
  perform set_config('franq.ligando', '', true);
  insert into public.franq_insumo_enlaces (franq_insumo_id, antes, despues, nota, registrado_por)
  values (v_f.id, v_f.insumo_id, p_insumo, btrim(p_nota), v_por);
end $$;
revoke all on function public.franq_insumo_ligar(bigint, uuid, text, uuid) from public, anon, authenticated;
