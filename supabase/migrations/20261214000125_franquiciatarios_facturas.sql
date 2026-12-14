-- Migración 125: factura de cada recepción (Carlos, 2026-12-14).
-- Cada proveedor (y la Comercializadora) entrega una factura al llevar producto: al recibir se sube una foto o un PDF
-- y queda ligada a la recepción, para usarla después en otro apartado. Las recepciones anteriores quedan sin factura.
--
-- 1. Bucket privado `franq-facturas`. Ruta: <company_id>/<usuario>/<uuid>.<ext>. Sube cualquier rol de la sucursal
--    (también la cuenta de baristas) a su propia carpeta. La lee solo la gerencia de esa sucursal (lleva precios);
--    quien la subió la ve y la borra solo mientras no esté ligada (cuando falla el registro). La cuenta de baristas
--    es compartida: si pudiera leer lo que subió, cualquier barista abriría todas las facturas con precios.
--    La factura es obligatoria en la pantalla y en las acciones del servidor (no en franq_recibir*).
-- 2. `franq_facturas`: un renglón por archivo, ligado a la recepción de un pedido de la Comercializadora
--    (franq_recepciones) o a la de una compra a proveedor (franq_compra_recepciones, incluye «llegó sin solicitud»).
--    Solo inserción. La lee toda la sucursal (no trae montos); se escribe solo con franq_factura_registrar.
-- 3. `franq_factura_registrar`: liga los archivos ya subidos a una recepción. Cualquier rol de la sucursal.

-- 1. Bucket y políticas de Storage
create function public.franq_factura_ruta_company(p_nombre text) returns integer
language sql immutable set search_path = public, pg_temp as $$
  select case when split_part(p_nombre, '/', 1) ~ '^[1-9][0-9]{0,8}$' then split_part(p_nombre, '/', 1)::integer end
$$;
create function public.franq_factura_propia(p_nombre text) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select auth.uid() is not null
    and split_part(p_nombre, '/', 2) = auth.uid()::text
    and public.franq_rol(public.franq_factura_ruta_company(p_nombre)) is not null
$$;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('franq-facturas', 'franq-facturas', false, 10485760,
        array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'application/pdf'])
on conflict (id) do nothing;

-- 2. Facturas ligadas a recepciones
create table public.franq_facturas (
  id bigint generated always as identity primary key,
  company_id integer not null check (company_id > 0),
  recepcion_id bigint references public.franq_recepciones (id),
  compra_recepcion_id bigint references public.franq_compra_recepciones (id),
  -- La compra de esa recepción: la cuenta de baristas no lee franq_compra_recepciones y así encuentra la factura.
  compra_id bigint references public.franq_compras (id),
  archivo text not null unique check (char_length(archivo) <= 300),
  nombre_archivo text check (nombre_archivo is null or char_length(nombre_archivo) <= 200),
  tipo text not null check (tipo in ('image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif',
                                     'application/pdf')),
  tamano integer check (tamano is null or tamano between 1 and 10485760),
  barista_id bigint references public.franq_baristas (id),
  nombre text not null,
  registrado_por uuid not null references auth.users (id),
  registrado_en timestamptz not null default now(),
  sesion text,
  dispositivo text check (dispositivo is null or char_length(dispositivo) <= 300),
  constraint franq_facturas_una_recepcion check ((recepcion_id is null) <> (compra_recepcion_id is null)),
  constraint franq_facturas_compra check ((compra_recepcion_id is null) = (compra_id is null)),
  constraint franq_facturas_ruta check (public.franq_factura_ruta_company(archivo) = company_id)
);
create index franq_facturas_recepcion on public.franq_facturas (recepcion_id) where recepcion_id is not null;
create index franq_facturas_compra on public.franq_facturas (compra_recepcion_id)
  where compra_recepcion_id is not null;
create index franq_facturas_compra_id on public.franq_facturas (compra_id) where compra_id is not null;
create index franq_facturas_company on public.franq_facturas (company_id, registrado_en desc);
create index franq_facturas_barista on public.franq_facturas (barista_id);
create index franq_facturas_registrado_por on public.franq_facturas (registrado_por);

create trigger franq_facturas_solo_insercion before update or delete on public.franq_facturas
  for each row execute function public.franq_solo_insercion();

alter table public.franq_facturas enable row level security;
revoke all on public.franq_facturas from anon, authenticated;
grant select on public.franq_facturas to authenticated;
create policy lectura on public.franq_facturas for select to authenticated
  using ((select public.franq_es_admin()) or company_id = any ((select public.franq_companias())::integer[]));

-- huerfana lee franq_facturas: va después de la tabla.
create function public.franq_factura_huerfana(p_nombre text) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select public.franq_factura_propia(p_nombre)
    and not exists (select 1 from public.franq_facturas f where f.archivo = p_nombre)
$$;
create function public.franq_factura_puede_leer(p_nombre text) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select public.franq_factura_huerfana(p_nombre)
    or public.franq_es_gestor(public.franq_factura_ruta_company(p_nombre))
$$;
revoke all on function public.franq_factura_ruta_company(text), public.franq_factura_propia(text),
  public.franq_factura_puede_leer(text), public.franq_factura_huerfana(text) from public, anon;
grant execute on function public.franq_factura_ruta_company(text), public.franq_factura_propia(text),
  public.franq_factura_puede_leer(text), public.franq_factura_huerfana(text) to authenticated;

create policy franq_facturas_subir on storage.objects for insert to authenticated
  with check (bucket_id = 'franq-facturas' and public.franq_factura_propia(name));
create policy franq_facturas_leer on storage.objects for select to authenticated
  using (bucket_id = 'franq-facturas' and public.franq_factura_puede_leer(name));
create policy franq_facturas_borrar on storage.objects for delete to authenticated
  using (bucket_id = 'franq-facturas' and public.franq_factura_huerfana(name));

-- 3. Ligar archivos ya subidos a una recepción.
--    p_tipo 'pedido': p_id = franq_recepciones.id. p_tipo 'compra': p_id = franq_compras.id (su recepción).
--    p_archivos: [{ruta, nombre, tipo, tamano}], de 1 a 10; cada ruta en la carpeta propia de esta sucursal, ya en
--    el bucket y sin ligar. Una recepción junta hasta 10 archivos.
create function public.franq_factura_registrar(p_company integer, p_tipo text, p_id bigint, p_archivos jsonb,
                                               p_barista bigint, p_dispositivo text) returns integer
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  q record; e jsonb; v_rec bigint; v_compra_rec bigint; v_compra bigint; v_n integer;
  v_arch jsonb := coalesce(p_archivos, '[]'::jsonb);
begin
  select * into q from public.franq_quien(p_company, p_barista);
  if p_tipo = 'pedido' then
    select id into v_rec from public.franq_recepciones where id = p_id and company_id = p_company;
  elsif p_tipo = 'compra' then
    select r.id, r.compra_id into v_compra_rec, v_compra from public.franq_compra_recepciones r
    where r.compra_id = p_id and r.company_id = p_company;
  end if;
  if v_rec is null and v_compra_rec is null then
    raise exception 'Esa recepción no es de esta sucursal o aún no se registra.' using errcode = 'P0001';
  end if;
  if jsonb_typeof(v_arch) <> 'array' or jsonb_array_length(v_arch) not between 1 and 10 then
    raise exception 'Sube de 1 a 10 archivos de la factura.' using errcode = 'P0001';
  end if;
  for e in select * from jsonb_array_elements(v_arch) loop
    if coalesce(jsonb_typeof(e) <> 'object' or jsonb_typeof(e->'ruta') <> 'string'
       or jsonb_typeof(e->'tipo') <> 'string'
       or e->>'tipo' not in ('image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'application/pdf')
       or (e ? 'nombre' and jsonb_typeof(e->'nombre') not in ('string', 'null'))
       or (e ? 'tamano' and jsonb_typeof(e->'tamano') not in ('number', 'null'))
       or (jsonb_typeof(e->'tamano') = 'number' and ((e->>'tamano')::numeric <> trunc((e->>'tamano')::numeric)
           or (e->>'tamano')::numeric not between 1 and 10485760)), true)
       -- La extensión de la ruta es la de su tipo (un PDF no se registra como foto).
       or e->>'ruta' !~ ('\.' || case e->>'tipo' when 'image/jpeg' then 'jpg' when 'image/png' then 'png'
                          when 'image/webp' then 'webp' when 'image/heic' then 'heic' when 'image/heif' then 'heif'
                          else 'pdf' end || '$')
       or split_part(e->>'ruta', '/', 1) <> p_company::text
       or split_part(e->>'ruta', '/', 2) <> auth.uid()::text
       or e->>'ruta' !~ '^[0-9]+/[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|png|webp|heic|heif|pdf)$'
       or not exists (select 1 from storage.objects o where o.bucket_id = 'franq-facturas' and o.name = e->>'ruta')
    then
      raise exception 'Uno de los archivos de la factura no se subió bien. Vuelve a elegirlo.' using errcode = 'P0001';
    end if;
    if exists (select 1 from public.franq_facturas f where f.archivo = e->>'ruta') then
      raise exception 'Ese archivo ya está ligado a una recepción.' using errcode = 'P0001';
    end if;
  end loop;
  -- Un registro a la vez por recepción: el tope de 10 no se rebasa con dos envíos simultáneos.
  if v_rec is not null then
    perform 1 from public.franq_recepciones where id = v_rec for update;
  else
    perform 1 from public.franq_compra_recepciones where id = v_compra_rec for update;
  end if;
  select count(*) into v_n from public.franq_facturas
  where recepcion_id = v_rec or compra_recepcion_id = v_compra_rec;
  if v_n + jsonb_array_length(v_arch) > 10 then
    raise exception 'Una recepción junta hasta 10 archivos de factura.' using errcode = 'P0001';
  end if;
  insert into public.franq_facturas (company_id, recepcion_id, compra_recepcion_id, compra_id, archivo,
                                     nombre_archivo, tipo, tamano, barista_id, nombre, registrado_por, sesion, dispositivo)
  select p_company, v_rec, v_compra_rec, v_compra, x->>'ruta',
         left(nullif(btrim(coalesce(x->>'nombre', '')), ''), 200), x->>'tipo', (x->>'tamano')::integer, q.o_barista, q.o_nombre, auth.uid(), auth.jwt()->>'session_id',
         left(p_dispositivo, 300)
  from jsonb_array_elements(v_arch) x;
  return jsonb_array_length(v_arch);
end $$;
revoke all on function public.franq_factura_registrar(integer, text, bigint, jsonb, bigint, text)
  from public, anon;
grant execute on function public.franq_factura_registrar(integer, text, bigint, jsonb, bigint, text)
  to authenticated;
