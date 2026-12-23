-- Franquiciatarios · Recepciones, Compras y Proveedores (decisiones de Carlos, 2026-12-09).
-- - Proveedores por sucursal (cada una tiene los suyos). Solo gerente, franquiciatario y admin.
-- - Compras a proveedores: solicitud con renglones (insumo de la lista opcional, descripción, unidad, cantidad y precio).
--   Los pedidos a la Comercializadora siguen en Shopify (se leen del sitio viejo); aquí no se crean.
-- - Recepción de una compra: cualquier rol (la cuenta de baristas con su nombre declarado, sin ver precios). Lo recibido
--   por renglón queda registrado con sus diferencias y entra al inventario (franq_entradas, origen 'compra').
-- - Entrada directa (llegó sin solicitud: pan, hielo…): una compra marcada sin_solicitud ya recibida; el barista no
--   captura precio, la gerencia lo completa después.
-- - La cuenta de baristas también recibe los pedidos de la Comercializadora (antes solo la gerencia, migración 82).
-- Todo es solo inserción: cancelar o corregir un precio es un renglón nuevo; el vigente es el último.

-- 1. Proveedores de la sucursal.
create table public.franq_proveedores (
  id bigint generated always as identity primary key,
  company_id integer not null check (company_id > 0),
  nombre text not null check (char_length(btrim(nombre)) between 2 and 120),
  contacto text check (contacto is null or char_length(contacto) <= 120),
  telefono text check (telefono is null or char_length(telefono) <= 40),
  correo text check (correo is null or char_length(correo) <= 160),
  notas text check (notas is null or char_length(notas) <= 500),
  activo boolean not null default true,
  creado_por uuid not null references auth.users (id),
  creado_en timestamptz not null default now(),
  actualizado_por uuid references auth.users (id),
  actualizado_en timestamptz
);
create unique index franq_proveedores_nombre on public.franq_proveedores (company_id, lower(nombre)) where activo;

create function public.franq_proveedores_guardia() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Los proveedores no se borran; desactívalos.';
  end if;
  if (new.id, new.company_id, new.creado_por, new.creado_en)
     is distinct from (old.id, old.company_id, old.creado_por, old.creado_en) then
    raise exception 'Solo cambian los datos del proveedor y si está activo.';
  end if;
  return new;
end $$;
create trigger franq_proveedores_guardia before update or delete on public.franq_proveedores
  for each row execute function public.franq_proveedores_guardia();

-- 2. Compras a proveedores (encabezado y renglones, inmutables).
create table public.franq_compras (
  id bigint generated always as identity primary key,
  company_id integer not null check (company_id > 0),
  proveedor_id bigint not null references public.franq_proveedores (id),
  sin_solicitud boolean not null default false,
  fecha_esperada date,
  nota text check (nota is null or char_length(nota) <= 500),
  barista_id bigint references public.franq_baristas (id),
  nombre text not null,
  registrado_por uuid not null references auth.users (id),
  registrado_en timestamptz not null default now(),
  sesion text,
  dispositivo text check (dispositivo is null or char_length(dispositivo) <= 300)
);
create index franq_compras_company on public.franq_compras (company_id, registrado_en desc);
create index franq_compras_proveedor on public.franq_compras (proveedor_id);
create index franq_compras_barista on public.franq_compras (barista_id);

create table public.franq_compra_lineas (
  id bigint generated always as identity primary key,
  compra_id bigint not null references public.franq_compras (id),
  company_id integer not null check (company_id > 0),
  orden integer not null,
  insumo_id bigint references public.franq_insumos (id),
  descripcion text not null check (char_length(btrim(descripcion)) between 2 and 160),
  unidad text not null check (char_length(btrim(unidad)) between 1 and 60),
  cantidad numeric not null check (cantidad > 0 and cantidad <= 100000),
  -- Precio unitario como viene en el ticket o la factura (con IVA). null solo en una entrada directa sin precio aún.
  precio numeric check (precio is null or (precio >= 0 and precio <= 10000000)),
  unique (compra_id, orden)
);
create index franq_compra_lineas_insumo on public.franq_compra_lineas (insumo_id);

-- Precio completado o corregido por la gerencia: el último manda sobre el del renglón.
create table public.franq_compra_precios (
  id bigint generated always as identity primary key,
  linea_id bigint not null references public.franq_compra_lineas (id),
  company_id integer not null check (company_id > 0),
  precio numeric not null check (precio >= 0 and precio <= 10000000),
  nombre text not null,
  registrado_por uuid not null references auth.users (id),
  registrado_en timestamptz not null default now()
);
create index franq_compra_precios_linea on public.franq_compra_precios (linea_id, id desc);

create table public.franq_compra_cancelaciones (
  compra_id bigint primary key references public.franq_compras (id),
  company_id integer not null check (company_id > 0),
  motivo text not null check (char_length(btrim(motivo)) between 3 and 300),
  nombre text not null,
  registrado_por uuid not null references auth.users (id),
  registrado_en timestamptz not null default now()
);

-- Recepción de una compra (una por compra) y lo recibido por renglón.
create table public.franq_compra_recepciones (
  id bigint generated always as identity primary key,
  compra_id bigint not null unique references public.franq_compras (id),
  company_id integer not null check (company_id > 0),
  completo boolean not null,
  observacion text check (observacion is null or char_length(observacion) <= 1000),
  barista_id bigint references public.franq_baristas (id),
  nombre text not null,
  registrado_por uuid not null references auth.users (id),
  registrado_en timestamptz not null default now(),
  sesion text,
  dispositivo text check (dispositivo is null or char_length(dispositivo) <= 300),
  constraint franq_compra_recepciones_observacion check (
    completo or char_length(btrim(coalesce(observacion, ''))) >= 3)
);
create index franq_compra_recepciones_company on public.franq_compra_recepciones (company_id, registrado_en desc);
create index franq_compra_recepciones_barista on public.franq_compra_recepciones (barista_id);

create table public.franq_compra_recibido (
  recepcion_id bigint not null references public.franq_compra_recepciones (id),
  linea_id bigint not null references public.franq_compra_lineas (id),
  company_id integer not null check (company_id > 0),
  recibido numeric not null check (recibido >= 0 and recibido <= 100000),
  primary key (recepcion_id, linea_id)
);
create index franq_compra_recibido_linea on public.franq_compra_recibido (linea_id);

do $$
declare t text;
begin
  foreach t in array array['franq_compras', 'franq_compra_lineas', 'franq_compra_precios',
                           'franq_compra_cancelaciones', 'franq_compra_recepciones', 'franq_compra_recibido'] loop
    execute format('create trigger %1$s_solo_insercion before update or delete on public.%1$s
                    for each row execute function public.franq_solo_insercion()', t);
  end loop;
end $$;

-- 3. RLS: todo esto lo lee solo la gerencia (tiene precios). La cuenta de baristas recibe por RPC, sin precios.
do $$
declare t text;
begin
  foreach t in array array['franq_proveedores', 'franq_compras', 'franq_compra_lineas', 'franq_compra_precios',
                           'franq_compra_cancelaciones', 'franq_compra_recepciones', 'franq_compra_recibido'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('create policy lectura on public.%I for select to authenticated using ((select public.franq_es_admin())
                    or company_id = any ((select public.franq_companias_gestor())::integer[]))', t);
  end loop;
end $$;

-- 4. Entradas al inventario desde una compra: nuevo origen 'compra' ligado a su recepción.
alter table public.franq_entradas add column compra_recepcion_id bigint references public.franq_compra_recepciones (id);
create index franq_entradas_compra on public.franq_entradas (compra_recepcion_id);
do $$
declare c record;
begin
  for c in select conname from pg_constraint
           where conrelid = 'public.franq_entradas'::regclass and contype = 'c'
             and pg_get_constraintdef(oid) ~ 'origen' loop
    execute format('alter table public.franq_entradas drop constraint %I', c.conname);
  end loop;
end $$;
alter table public.franq_entradas
  add constraint franq_entradas_origen check (origen in ('pedido', 'proveedor', 'compra')),
  add constraint franq_entradas_pedido check ((origen = 'pedido') = (recepcion_id is not null)),
  add constraint franq_entradas_compra check ((origen = 'compra') = (compra_recepcion_id is not null)),
  add constraint franq_entradas_proveedor check (origen <> 'proveedor' or char_length(btrim(coalesce(proveedor, ''))) >= 2);

-- 5. Proveedores: alta y edición (gerencia) y lista de nombres (toda la sucursal, para registrar una entrada directa).
create function public.franq_proveedor_guardar(p_company integer, p_id bigint, p_nombre text, p_contacto text,
                                               p_telefono text, p_correo text, p_notas text, p_activo boolean)
returns bigint
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id bigint; v_nombre text := regexp_replace(btrim(coalesce(p_nombre, '')), '\s+', ' ', 'g');
begin
  if not public.franq_es_gestor(p_company) then
    raise exception 'Solo el gerente o el franquiciatario administran los proveedores.' using errcode = '42501';
  end if;
  if char_length(v_nombre) not between 2 and 120 then
    raise exception 'Escribe el nombre del proveedor.' using errcode = 'P0001';
  end if;
  begin
    if p_id is null then
      insert into public.franq_proveedores (company_id, nombre, contacto, telefono, correo, notas, activo, creado_por)
      values (p_company, v_nombre, nullif(btrim(coalesce(p_contacto, '')), ''), nullif(btrim(coalesce(p_telefono, '')), ''),
              nullif(btrim(coalesce(p_correo, '')), ''), nullif(btrim(coalesce(p_notas, '')), ''),
              coalesce(p_activo, true), auth.uid())
      returning id into v_id;
    else
      update public.franq_proveedores
      set nombre = v_nombre, contacto = nullif(btrim(coalesce(p_contacto, '')), ''),
          telefono = nullif(btrim(coalesce(p_telefono, '')), ''), correo = nullif(btrim(coalesce(p_correo, '')), ''),
          notas = nullif(btrim(coalesce(p_notas, '')), ''), activo = coalesce(p_activo, activo),
          actualizado_por = auth.uid(), actualizado_en = now()
      where id = p_id and company_id = p_company returning id into v_id;
      if v_id is null then raise exception 'Ese proveedor no es de esta sucursal.' using errcode = 'P0001'; end if;
    end if;
  exception when unique_violation then
    raise exception 'Ya hay un proveedor activo con ese nombre.' using errcode = 'P0001';
  end;
  return v_id;
end $$;

create function public.franq_proveedores_nombres(p_company integer) returns table (id bigint, nombre text)
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if public.franq_rol(p_company) is null then
    raise exception 'No tienes acceso a esta sucursal.' using errcode = '42501';
  end if;
  return query select p.id, p.nombre from public.franq_proveedores p
    where p.company_id = p_company and p.activo order by lower(p.nombre);
end $$;

-- Valida y normaliza renglones: [{insumo?: bigint, descripcion: text, unidad: text, cantidad: num, precio?: num}].
-- Con insumo de la lista, la descripción y la unidad son las del insumo (así la cantidad entra al inventario).
create function public.franq_compra_renglones(p_company integer, p_lineas jsonb, p_con_precio boolean)
returns table (orden integer, insumo_id bigint, descripcion text, unidad text, cantidad numeric, precio numeric)
language plpgsql stable set search_path = public, pg_temp as $$
declare e jsonb; i integer := 0; v_ins bigint; v_desc text; v_uni text; v_cant numeric; v_precio numeric;
begin
  if jsonb_typeof(coalesce(p_lineas, 'null'::jsonb)) <> 'array' or jsonb_array_length(p_lineas) not between 1 and 100 then
    raise exception 'La compra lleva de 1 a 100 renglones.' using errcode = 'P0001';
  end if;
  for e in select * from jsonb_array_elements(p_lineas) loop
    i := i + 1;
    if coalesce(jsonb_typeof(e) <> 'object' or jsonb_typeof(e->'cantidad') <> 'number', true) then
      raise exception 'Cada renglón lleva cantidad.' using errcode = 'P0001';
    end if;
    v_cant := (e->>'cantidad')::numeric;
    if v_cant <= 0 or v_cant > 100000 then
      raise exception 'Las cantidades van de más de 0 en adelante.' using errcode = 'P0001';
    end if;
    v_ins := null;
    if jsonb_typeof(e->'insumo') = 'number' then
      select fi.id, fi.nombre, fi.unidad into v_ins, v_desc, v_uni from public.franq_insumos fi
      where fi.id = (e->>'insumo')::bigint and fi.company_id = p_company and fi.activo;
      if v_ins is null then
        raise exception 'Un renglón trae un insumo que no está en la lista de esta sucursal.' using errcode = 'P0001';
      end if;
    else
      v_desc := regexp_replace(btrim(coalesce(e->>'descripcion', '')), '\s+', ' ', 'g');
      v_uni := regexp_replace(btrim(coalesce(e->>'unidad', '')), '\s+', ' ', 'g');
      if char_length(v_desc) not between 2 and 160 or char_length(v_uni) not between 1 and 60 then
        raise exception 'Cada renglón lleva qué es y en qué unidad.' using errcode = 'P0001';
      end if;
    end if;
    v_precio := null;
    if p_con_precio then
      if jsonb_typeof(e->'precio') = 'number' then v_precio := (e->>'precio')::numeric; end if;
      if v_precio is null or v_precio < 0 or v_precio > 10000000 then
        raise exception 'Cada renglón lleva su precio unitario.' using errcode = 'P0001';
      end if;
    elsif jsonb_typeof(e->'precio') = 'number' then
      v_precio := (e->>'precio')::numeric;
      if v_precio < 0 or v_precio > 10000000 then v_precio := null; end if;
    end if;
    orden := i; insumo_id := v_ins; descripcion := v_desc; unidad := v_uni; cantidad := v_cant; precio := v_precio;
    return next;
  end loop;
end $$;

-- 6. Crear y cancelar una solicitud de compra (gerencia).
create function public.franq_compra_crear(p_company integer, p_proveedor bigint, p_fecha_esperada date, p_nota text,
                                          p_lineas jsonb, p_dispositivo text) returns bigint
language plpgsql security definer set search_path = public, pg_temp as $$
declare q record; v_id bigint;
begin
  if not public.franq_es_gestor(p_company) then
    raise exception 'Solo el gerente o el franquiciatario hacen compras.' using errcode = '42501';
  end if;
  select * into q from public.franq_quien(p_company, null);
  if not exists (select 1 from public.franq_proveedores where id = p_proveedor and company_id = p_company and activo) then
    raise exception 'Elige un proveedor activo de esta sucursal.' using errcode = 'P0001';
  end if;
  insert into public.franq_compras (company_id, proveedor_id, fecha_esperada, nota, nombre, registrado_por, sesion,
                                    dispositivo)
  values (p_company, p_proveedor, p_fecha_esperada, nullif(btrim(coalesce(p_nota, '')), ''), q.o_nombre, auth.uid(),
          auth.jwt()->>'session_id', left(p_dispositivo, 300))
  returning id into v_id;
  insert into public.franq_compra_lineas (compra_id, company_id, orden, insumo_id, descripcion, unidad, cantidad, precio)
  select v_id, p_company, r.orden, r.insumo_id, r.descripcion, r.unidad, r.cantidad, r.precio
  from public.franq_compra_renglones(p_company, p_lineas, true) r;
  return v_id;
end $$;

create function public.franq_compra_cancelar(p_company integer, p_compra bigint, p_motivo text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare q record;
begin
  if not public.franq_es_gestor(p_company) then
    raise exception 'Solo el gerente o el franquiciatario cancelan compras.' using errcode = '42501';
  end if;
  select * into q from public.franq_quien(p_company, null);
  perform pg_advisory_xact_lock(hashtext('franq_compra:' || p_compra));
  if not exists (select 1 from public.franq_compras where id = p_compra and company_id = p_company) then
    raise exception 'Esa compra no es de esta sucursal.' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.franq_compra_recepciones where compra_id = p_compra) then
    raise exception 'Esa compra ya se recibió; no se cancela.' using errcode = 'P0001';
  end if;
  if char_length(btrim(coalesce(p_motivo, ''))) < 3 then
    raise exception 'Escribe el motivo de la cancelación.' using errcode = 'P0001';
  end if;
  insert into public.franq_compra_cancelaciones (compra_id, company_id, motivo, nombre, registrado_por)
  values (p_compra, p_company, btrim(p_motivo), q.o_nombre, auth.uid())
  on conflict (compra_id) do nothing;
end $$;

-- Completar o corregir el precio de un renglón (gerencia).
create function public.franq_compra_precio(p_company integer, p_linea bigint, p_precio numeric) returns bigint
language plpgsql security definer set search_path = public, pg_temp as $$
declare q record; v_id bigint;
begin
  if not public.franq_es_gestor(p_company) then
    raise exception 'Solo el gerente o el franquiciatario capturan precios.' using errcode = '42501';
  end if;
  select * into q from public.franq_quien(p_company, null);
  if not exists (select 1 from public.franq_compra_lineas where id = p_linea and company_id = p_company) then
    raise exception 'Ese renglón no es de esta sucursal.' using errcode = 'P0001';
  end if;
  if p_precio is null or p_precio < 0 or p_precio > 10000000 then
    raise exception 'Escribe un precio válido.' using errcode = 'P0001';
  end if;
  insert into public.franq_compra_precios (linea_id, company_id, precio, nombre, registrado_por)
  values (p_linea, p_company, p_precio, q.o_nombre, auth.uid()) returning id into v_id;
  return v_id;
end $$;

-- 7. Recibir una compra (cualquier rol): lo recibido de CADA renglón; si algo difiere, la observación es obligatoria.
--    Los renglones con insumo de la lista entran al inventario por lo recibido.
create function public.franq_recibir_compra(p_company integer, p_compra bigint, p_recibido jsonb, p_observacion text,
                                            p_barista bigint, p_dispositivo text) returns bigint
language plpgsql security definer set search_path = public, pg_temp as $$
declare q record; v_id bigint; v_obs text := nullif(btrim(coalesce(p_observacion, '')), ''); v_dif boolean := false;
  lin record; v_rec numeric;
begin
  select * into q from public.franq_quien(p_company, p_barista);
  perform pg_advisory_xact_lock(hashtext('franq_compra:' || p_compra));
  if not exists (select 1 from public.franq_compras where id = p_compra and company_id = p_company) then
    raise exception 'Esa compra no es de esta sucursal.' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.franq_compra_cancelaciones where compra_id = p_compra) then
    raise exception 'Esa compra se canceló.' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.franq_compra_recepciones where compra_id = p_compra) then
    raise exception 'Esta compra ya tiene su recepción registrada.' using errcode = 'P0001';
  end if;
  if jsonb_typeof(coalesce(p_recibido, 'null'::jsonb)) <> 'array' then
    raise exception 'Recepción inválida.' using errcode = 'P0001';
  end if;
  for lin in select * from public.franq_compra_lineas where compra_id = p_compra order by orden loop
    v_rec := null; -- un renglón que no viene no debe heredar lo recibido del anterior
    select (x->>'recibido')::numeric into v_rec from jsonb_array_elements(p_recibido) x
    where jsonb_typeof(x->'linea') = 'number' and (x->>'linea')::bigint = lin.id
      and jsonb_typeof(x->'recibido') = 'number' limit 1;
    if v_rec is null or v_rec < 0 or v_rec > 100000 then
      raise exception 'Escribe lo que llegó de cada renglón (0 si no llegó).' using errcode = 'P0001';
    end if;
    if v_rec <> lin.cantidad then v_dif := true; end if;
  end loop;
  if v_dif and char_length(coalesce(v_obs, '')) < 3 then
    raise exception 'Explica qué pasó con lo que llegó distinto.' using errcode = 'P0001';
  end if;
  insert into public.franq_compra_recepciones (compra_id, company_id, completo, observacion, barista_id, nombre,
                                               registrado_por, sesion, dispositivo)
  values (p_compra, p_company, not v_dif, v_obs, q.o_barista, q.o_nombre, auth.uid(), auth.jwt()->>'session_id',
          left(p_dispositivo, 300))
  returning id into v_id;
  insert into public.franq_compra_recibido (recepcion_id, linea_id, company_id, recibido)
  select v_id, l.id, p_company, (select (x->>'recibido')::numeric from jsonb_array_elements(p_recibido) x
                      where jsonb_typeof(x->'linea') = 'number' and (x->>'linea')::bigint = l.id limit 1)
  from public.franq_compra_lineas l where l.compra_id = p_compra;
  insert into public.franq_entradas (company_id, dia, insumo_id, cantidad, origen, compra_recepcion_id, nombre,
                                     barista_id, registrado_por, sesion, dispositivo)
  select p_company, public.franq_dia_operacion(now()), l.insumo_id, r.recibido, 'compra', v_id, q.o_nombre,
         q.o_barista, auth.uid(), auth.jwt()->>'session_id', left(p_dispositivo, 300)
  from public.franq_compra_lineas l join public.franq_compra_recibido r on r.linea_id = l.id and r.recepcion_id = v_id
  where l.insumo_id is not null and r.recibido > 0;
  return v_id;
end $$;

-- Entrada directa (llegó sin solicitud): crea la compra sin_solicitud ya recibida y sus entradas. El barista no
-- captura precio (se ignora); la gerencia puede traerlo o completarlo después con franq_compra_precio.
create function public.franq_entrada_directa(p_company integer, p_proveedor bigint, p_lineas jsonb, p_nota text,
                                             p_barista bigint, p_dispositivo text) returns bigint
language plpgsql security definer set search_path = public, pg_temp as $$
declare q record; v_id bigint; v_rec bigint;
begin
  select * into q from public.franq_quien(p_company, p_barista);
  if not exists (select 1 from public.franq_proveedores where id = p_proveedor and company_id = p_company and activo) then
    raise exception 'Elige el proveedor que lo trajo.' using errcode = 'P0001';
  end if;
  insert into public.franq_compras (company_id, proveedor_id, sin_solicitud, nota, barista_id, nombre, registrado_por,
                                    sesion, dispositivo)
  values (p_company, p_proveedor, true, nullif(btrim(coalesce(p_nota, '')), ''), q.o_barista, q.o_nombre, auth.uid(),
          auth.jwt()->>'session_id', left(p_dispositivo, 300))
  returning id into v_id;
  insert into public.franq_compra_lineas (compra_id, company_id, orden, insumo_id, descripcion, unidad, cantidad, precio)
  select v_id, p_company, r.orden, r.insumo_id, r.descripcion, r.unidad, r.cantidad,
         case when q.o_rol = 'barista' then null else r.precio end
  from public.franq_compra_renglones(p_company, p_lineas, false) r;
  insert into public.franq_compra_recepciones (compra_id, company_id, completo, observacion, barista_id, nombre,
                                               registrado_por, sesion, dispositivo)
  values (v_id, p_company, true, 'Llegó sin solicitud', q.o_barista, q.o_nombre, auth.uid(),
          auth.jwt()->>'session_id', left(p_dispositivo, 300))
  returning id into v_rec;
  insert into public.franq_compra_recibido (recepcion_id, linea_id, company_id, recibido)
  select v_rec, l.id, p_company, l.cantidad from public.franq_compra_lineas l where l.compra_id = v_id;
  insert into public.franq_entradas (company_id, dia, insumo_id, cantidad, origen, compra_recepcion_id, nombre,
                                     barista_id, registrado_por, sesion, dispositivo)
  select p_company, public.franq_dia_operacion(now()), l.insumo_id, l.cantidad, 'compra', v_rec, q.o_nombre,
         q.o_barista, auth.uid(), auth.jwt()->>'session_id', left(p_dispositivo, 300)
  from public.franq_compra_lineas l where l.compra_id = v_id and l.insumo_id is not null;
  return v_id;
end $$;

-- 8. Compras para la pantalla de Recepciones SIN precios (toda la sucursal): por recibir y recibidas desde p_desde.
create function public.franq_compras_recepcion(p_company integer, p_desde date) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if public.franq_rol(p_company) is null then
    raise exception 'No tienes acceso a esta sucursal.' using errcode = '42501';
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', c.id, 'proveedor', p.nombre, 'sin_solicitud', c.sin_solicitud, 'fecha_esperada', c.fecha_esperada,
      'nota', c.nota, 'nombre', c.nombre, 'registrado_en', c.registrado_en,
      'recepcion', case when r.id is null then null else jsonb_build_object('completo', r.completo,
        'observacion', r.observacion, 'nombre', r.nombre, 'registrado_en', r.registrado_en) end,
      'lineas', (select jsonb_agg(jsonb_build_object('id', l.id, 'insumo_id', l.insumo_id,
          'descripcion', l.descripcion, 'unidad', l.unidad, 'cantidad', l.cantidad,
          'recibido', (select x.recibido from public.franq_compra_recibido x where x.linea_id = l.id))
        order by l.orden) from public.franq_compra_lineas l where l.compra_id = c.id))
    order by c.registrado_en desc)
    from public.franq_compras c
    join public.franq_proveedores p on p.id = c.proveedor_id
    left join public.franq_compra_recepciones r on r.compra_id = c.id
    where c.company_id = p_company
      and not exists (select 1 from public.franq_compra_cancelaciones k where k.compra_id = c.id)
      and (r.id is null or r.registrado_en >= p_desde)), '[]'::jsonb);
end $$;

-- 9. La cuenta de baristas también recibe pedidos de la Comercializadora (antes solo gerencia, migración 82). La
--    recepción no tiene montos: la lee toda la sucursal. Se registra con el nombre declarado del barista.
drop policy lectura on public.franq_recepciones;
create policy lectura on public.franq_recepciones for select to authenticated
  using ((select public.franq_es_admin()) or company_id = any ((select public.franq_companias())::integer[]));

create or replace function public.franq_recibir(p_company integer, p_pedido text, p_folio text, p_diferencias jsonb,
                                                p_observacion text, p_barista bigint, p_dispositivo text,
                                                p_entradas jsonb default '[]'::jsonb) returns bigint
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  q record; v_id bigint; v_dif jsonb := coalesce(p_diferencias, '[]'::jsonb); e jsonb;
  v_ent jsonb := coalesce(p_entradas, '[]'::jsonb);
  v_obs text := nullif(btrim(coalesce(p_observacion, '')), '');
begin
  select * into q from public.franq_quien(p_company, p_barista);
  if p_pedido is null or p_pedido !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    raise exception 'Pedido inválido.' using errcode = 'P0001';
  end if;
  if jsonb_typeof(v_dif) <> 'array' or jsonb_array_length(v_dif) > 200 then
    raise exception 'Diferencias inválidas.' using errcode = 'P0001';
  end if;
  for e in select * from jsonb_array_elements(v_dif) loop
    if coalesce(jsonb_typeof(e) <> 'object' or jsonb_typeof(e->'nombre') <> 'string'
       or char_length(e->>'nombre') not between 1 and 200
       or jsonb_typeof(e->'pedido') <> 'number' or jsonb_typeof(e->'recibido') <> 'number', true)
       or coalesce((e->>'pedido')::numeric < 0 or (e->>'recibido')::numeric < 0
       or (e->>'pedido')::numeric = (e->>'recibido')::numeric, true) then
      raise exception 'Cada diferencia lleva producto, cantidad pedida y recibida (distintas, sin negativos).'
        using errcode = 'P0001';
    end if;
  end loop;
  if jsonb_typeof(v_ent) <> 'array' or jsonb_array_length(v_ent) > 200 then
    raise exception 'Entradas inválidas.' using errcode = 'P0001';
  end if;
  for e in select * from jsonb_array_elements(v_ent) loop
    if coalesce(jsonb_typeof(e) <> 'object' or jsonb_typeof(e->'insumo') <> 'number'
       or jsonb_typeof(e->'cantidad') <> 'number'
       or (e ? 'sku' and jsonb_typeof(e->'sku') not in ('string', 'null')), true)
       or coalesce((e->>'cantidad')::numeric <= 0 or (e->>'cantidad')::numeric > 100000, true)
       or not exists (select 1 from public.franq_insumos i where i.id = (e->>'insumo')::bigint
                      and i.company_id = p_company) then
      raise exception 'Cada entrada lleva un insumo de la lista y una cantidad mayor que 0.' using errcode = 'P0001';
    end if;
  end loop;
  if jsonb_array_length(v_dif) > 0 and char_length(coalesce(v_obs, '')) < 3 then
    raise exception 'Explica qué pasó con lo que llegó distinto.' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.franq_recepciones where company_id = p_company and pedido_id = p_pedido) then
    raise exception 'Este pedido ya tiene su recepción registrada.' using errcode = 'P0001';
  end if;
  insert into public.franq_recepciones (company_id, pedido_id, folio, completo, diferencias, observacion, barista_id,
                                        nombre, registrado_por, sesion, dispositivo)
  values (p_company, p_pedido, left(nullif(btrim(coalesce(p_folio, '')), ''), 40), jsonb_array_length(v_dif) = 0,
          v_dif, v_obs, q.o_barista, q.o_nombre, auth.uid(), auth.jwt()->>'session_id', left(p_dispositivo, 300))
  returning id into v_id;
  insert into public.franq_entradas (company_id, dia, insumo_id, cantidad, origen, recepcion_id, sku, nombre,
                                     barista_id, registrado_por, sesion, dispositivo)
  select p_company, public.franq_dia_operacion(now()), (x->>'insumo')::bigint, (x->>'cantidad')::numeric, 'pedido',
         v_id, left(x->>'sku', 60), q.o_nombre, q.o_barista, auth.uid(), auth.jwt()->>'session_id',
         left(p_dispositivo, 300)
  from jsonb_array_elements(v_ent) x;
  return v_id;
end $$;

-- 10. Corregir o anular una entrada: las de un pedido o de una compra conservan su origen y su recepción (solo la
--     gerencia, con motivo); las de otro proveedor siguen como antes.
create or replace function public.franq_registrar_entrada(p_company integer, p_insumo bigint, p_cantidad numeric,
                                                          p_proveedor text, p_nota text, p_barista bigint,
                                                          p_dispositivo text, p_corrige bigint, p_anular boolean,
                                                          p_motivo_correccion text)
returns bigint
language plpgsql security definer set search_path = public, pg_temp as $$
declare q record; v_dia date := public.franq_dia_operacion(now()); v_id bigint; o record;
  v_gestor boolean := public.franq_es_gestor(p_company);
  v_motivo_corr text := nullif(btrim(coalesce(p_motivo_correccion, '')), '');
  v_prov text := nullif(btrim(coalesce(p_proveedor, '')), '');
  v_ligada boolean := false;
begin
  select * into q from public.franq_quien(p_company, p_barista);
  if p_corrige is not null then
    select * into o from public.franq_entradas e where e.id = p_corrige and e.company_id = p_company and not e.anulada
      and not exists (select 1 from public.franq_entradas x where x.corrige_id = e.id);
    if o.id is null then
      raise exception 'Ese registro ya no está vigente.' using errcode = 'P0001';
    end if;
    v_ligada := o.origen in ('pedido', 'compra');
    if (o.dia <> v_dia or v_ligada) and not v_gestor then
      raise exception 'Solo la gerencia corrige entradas de otro día, de un pedido o de una compra.'
        using errcode = '42501';
    end if;
    if (o.dia <> v_dia or v_ligada) and v_motivo_corr is null then
      raise exception 'Escribe el motivo de la corrección.' using errcode = 'P0001';
    end if;
    v_dia := o.dia;
  end if;
  if coalesce(p_anular, false) then
    if p_corrige is null then raise exception 'Indica qué registro se anula.' using errcode = 'P0001'; end if;
    insert into public.franq_entradas (company_id, dia, insumo_id, cantidad, origen, recepcion_id, compra_recepcion_id,
                                       sku, proveedor, nota, anulada, corrige_id, motivo_correccion, barista_id,
                                       nombre, registrado_por, sesion, dispositivo)
    values (p_company, v_dia, o.insumo_id, o.cantidad, o.origen, o.recepcion_id, o.compra_recepcion_id, o.sku,
            o.proveedor, o.nota, true, p_corrige, v_motivo_corr, q.o_barista, q.o_nombre, auth.uid(),
            auth.jwt()->>'session_id', left(p_dispositivo, 300))
    returning id into v_id;
    return v_id;
  end if;
  if not exists (select 1 from public.franq_insumos where id = p_insumo and company_id = p_company and activo) then
    raise exception 'Ese insumo no está en la lista de esta sucursal.' using errcode = 'P0001';
  end if;
  if p_cantidad is null or p_cantidad <= 0 or p_cantidad > 100000 then
    raise exception 'La cantidad va de más de 0 en adelante.' using errcode = 'P0001';
  end if;
  if v_ligada then
    insert into public.franq_entradas (company_id, dia, insumo_id, cantidad, origen, recepcion_id, compra_recepcion_id,
                                       sku, proveedor, nota, corrige_id, motivo_correccion, barista_id, nombre,
                                       registrado_por, sesion, dispositivo)
    values (p_company, v_dia, p_insumo, p_cantidad, o.origen, o.recepcion_id, o.compra_recepcion_id, o.sku, null,
            nullif(btrim(coalesce(p_nota, '')), ''), p_corrige, v_motivo_corr, q.o_barista, q.o_nombre, auth.uid(),
            auth.jwt()->>'session_id', left(p_dispositivo, 300))
    returning id into v_id;
    return v_id;
  end if;
  if char_length(coalesce(v_prov, '')) < 2 then
    raise exception 'Escribe de qué proveedor llegó.' using errcode = 'P0001';
  end if;
  insert into public.franq_entradas (company_id, dia, insumo_id, cantidad, origen, proveedor, nota, corrige_id,
                                     motivo_correccion, barista_id, nombre, registrado_por, sesion, dispositivo)
  values (p_company, v_dia, p_insumo, p_cantidad, 'proveedor', left(v_prov, 120),
          nullif(btrim(coalesce(p_nota, '')), ''), p_corrige, v_motivo_corr, q.o_barista, q.o_nombre, auth.uid(),
          auth.jwt()->>'session_id', left(p_dispositivo, 300))
  returning id into v_id;
  return v_id;
end $$;

revoke all on function public.franq_compra_renglones(integer, jsonb, boolean) from public, anon, authenticated;
revoke all on function
  public.franq_proveedor_guardar(integer, bigint, text, text, text, text, text, boolean),
  public.franq_proveedores_nombres(integer),
  public.franq_compra_crear(integer, bigint, date, text, jsonb, text),
  public.franq_compra_cancelar(integer, bigint, text),
  public.franq_compra_precio(integer, bigint, numeric),
  public.franq_recibir_compra(integer, bigint, jsonb, text, bigint, text),
  public.franq_entrada_directa(integer, bigint, jsonb, text, bigint, text),
  public.franq_compras_recepcion(integer, date)
  from public, anon;
grant execute on function
  public.franq_proveedor_guardar(integer, bigint, text, text, text, text, text, boolean),
  public.franq_proveedores_nombres(integer),
  public.franq_compra_crear(integer, bigint, date, text, jsonb, text),
  public.franq_compra_cancelar(integer, bigint, text),
  public.franq_compra_precio(integer, bigint, numeric),
  public.franq_recibir_compra(integer, bigint, jsonb, text, bigint, text),
  public.franq_entrada_directa(integer, bigint, jsonb, text, bigint, text),
  public.franq_compras_recepcion(integer, date)
  to authenticated;
