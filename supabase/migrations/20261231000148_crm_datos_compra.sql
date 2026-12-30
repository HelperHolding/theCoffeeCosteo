-- CRM: datos del archivo maestro de Expansión y compra adicional (decisiones de Carlos del 2026-12-30).
-- 1) La sucursal guarda su ID de Expansión (TC-001…), estado, zona y liga de Google Maps.
-- 2) Los datos de la compra (razón social, RFC, fee, paquete…) van en su propia tabla: solo los ven Ventas, Legal,
--    Finanzas y Dirección, igual que los datos fiscales (migración 50).
-- 3) Un cliente que compra otra sucursal lleva una card nueva ligada a él («compra adicional»). Al formalizarla,
--    la sucursal queda a nombre del cliente y recuerda de qué compra salió.
-- 4) Cancelar en cascada: incluye las compras del cliente y ya no procede si hay sucursales operando.
-- 5) La firma, el vencimiento y el estatus del contrato de franquicia los captura Legal.
-- Sin cambios de datos.

select set_config('app.origen', 'sistema', false);

-- ── 1. Sucursal ─────────────────────────────────────────────────────────────────────────────────────────────
alter table public.crm_tiendas
  add column id_expansion text unique check (btrim(id_expansion) <> ''),
  add column estado text check (char_length(estado) <= 120),
  add column zona text check (char_length(zona) <= 120),
  add column url_maps text check (url_maps ~* '^https?://'),
  add column compra_adicional_id uuid references public.crm_franquiciatarios(id);
create index crm_tiendas_compra_adicional on public.crm_tiendas (compra_adicional_id) where compra_adicional_id is not null;
comment on column public.crm_tiendas.id_expansion is 'ID del archivo maestro de Expansión (TC-001…). Lo pone la carga; un usuario no lo cambia.';
comment on column public.crm_tiendas.compra_adicional_id is 'Compra adicional que originó la sucursal. Nulo en las sucursales de la compra inicial y en las históricas.';

-- ── 2. Datos de la compra, por sucursal ─────────────────────────────────────────────────────────────────────
-- Los largos son los del formulario (lib/crm/validacion.ts): si la carga los rebasa falla ahí, no al editar la ficha.
create table public.crm_tienda_compra (
  tienda_id uuid primary key references public.crm_tiendas(id) on delete cascade,
  razon_social text check (char_length(razon_social) <= 200),
  rfc text check (char_length(rfc) <= 13),
  fee_sin_iva numeric(12, 2) check (fee_sin_iva >= 0),
  paquete text check (char_length(paquete) <= 120),
  anio_venta smallint check (anio_venta between 2000 and 2100),
  mes_venta smallint check (mes_venta between 1 and 12),
  vendedor_original text check (char_length(vendedor_original) <= 120),
  nota_pago text check (char_length(nota_pago) <= 1000),
  actualizado_en timestamptz not null default now(),
  actualizado_por uuid,
  version integer not null default 1
);
-- Los mismos límites en los datos fiscales, de donde se copian la razón social y el RFC al crear la sucursal.
alter table public.crm_franquiciatario_fiscal
  add constraint crm_franquiciatario_fiscal_largos check (
    coalesce(char_length(firmante), 0) <= 200 and coalesce(char_length(obligado_solidario), 0) <= 200
    and coalesce(char_length(razon_social), 0) <= 200 and coalesce(char_length(rfc), 0) <= 13
    and coalesce(char_length(regimen_fiscal), 0) <= 120 and coalesce(char_length(codigo_postal_fiscal), 0) <= 5);
comment on column public.crm_tienda_compra.fee_sin_iva is 'Fee de esta sucursal, sin IVA. En un paquete, la parte de cada una, no el total.';
comment on column public.crm_tienda_compra.vendedor_original is 'Quien cerró la venta, aunque ya no tenga cuenta. El responsable actual es crm_tiendas.responsable_id.';

create trigger crm_tienda_compra_sellar before insert or update on public.crm_tienda_compra
  for each row execute function public.crm_sellar_fiscal();

-- La fila no se pasa a otra card: sería borrarla de una y dejarla en otra sin que la bitácora lo diga.
-- También cubre los datos fiscales, que tenían el mismo hueco desde la migración 50.
create function public.crm_llave_fija() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  raise exception 'Estos datos no se pueden pasar a otra card' using errcode = '42501';
end $$;
revoke all on function public.crm_llave_fija() from public, anon, authenticated;
create trigger crm_tienda_compra_llave before update on public.crm_tienda_compra
  for each row when (new.tienda_id is distinct from old.tienda_id) execute function public.crm_llave_fija();
create trigger crm_franquiciatario_fiscal_llave before update on public.crm_franquiciatario_fiscal
  for each row when (new.franquiciatario_id is distinct from old.franquiciatario_id) execute function public.crm_llave_fija();

-- Bitácora sin valores: queda quién cambió qué campo, nunca el RFC ni los montos. Sin DELETE: los usuarios no lo
-- tienen y el borrado de la sucursal ya deja su evento.
create function public.crm_historial_compra() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  nuevo jsonb := to_jsonb(new);
  viejo jsonb := case when tg_op = 'UPDATE' then to_jsonb(old) end;
  cambios jsonb := '{}';
  k text;
begin
  for k in select jsonb_object_keys(nuevo) loop
    continue when k in ('tienda_id', 'actualizado_en', 'actualizado_por', 'version');
    if coalesce(viejo->k, 'null') is distinct from coalesce(nuevo->k, 'null') then
      cambios := cambios || jsonb_build_object(k, jsonb_build_object('cambio', true));
    end if;
  end loop;
  if cambios = '{}' then return null; end if;
  insert into public.crm_historial (entidad, entidad_id, tienda_id, franquiciatario_id, accion, resumen, cambios,
    actor_id, actor_nombre, actor_area, origen, motivo)
  values ('crm_tienda_compra', new.tienda_id, new.tienda_id,
    (select t.franquiciatario_id from public.crm_tiendas t where t.id = new.tienda_id), 'editado',
    'Datos de la compra: ' || (select string_agg(key, ', ' order by key) from jsonb_object_keys(cambios) key),
    cambios, auth.uid(), coalesce((select nombre from public.perfiles where user_id = auth.uid()), 'Sistema'),
    (select string_agg(m.area, ',' order by m.area) from public.crm_membresias m where m.user_id = auth.uid()),
    case when auth.uid() is not null then 'crm'
      when current_setting('app.origen', true) in ('importacion', 'zoho') then current_setting('app.origen', true)
      else 'sistema' end,
    nullif(current_setting('crm.motivo', true), ''));
  return null;
end $$;
revoke all on function public.crm_historial_compra() from public, anon, authenticated;
create trigger crm_tienda_compra_historial after insert or update on public.crm_tienda_compra
  for each row execute function public.crm_historial_compra();

alter table public.crm_tienda_compra enable row level security;
revoke all on public.crm_tienda_compra from anon, authenticated;
grant select, insert, update on public.crm_tienda_compra to authenticated;
create policy lectura on public.crm_tienda_compra for select to authenticated
  using ((select public.crm_ve_sensibles()));
create policy alta on public.crm_tienda_compra for insert to authenticated
  with check ((select public.crm_ve_sensibles()) and (select public.crm_puede_editar()));
create policy cambio on public.crm_tienda_compra for update to authenticated
  using ((select public.crm_ve_sensibles()) and (select public.crm_puede_editar()))
  with check ((select public.crm_ve_sensibles()) and (select public.crm_puede_editar()));
create policy crm_sin_oauth on public.crm_tienda_compra as restrictive for all to authenticated
  using (((select auth.jwt())->>'client_id') is null) with check (((select auth.jwt())->>'client_id') is null);

-- La bitácora fiscal también reconoce la importación (antes salía como «Sistema»); lo demás queda igual (migración 50).
create or replace function public.crm_historial_fiscal() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  nuevo jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  viejo jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  franq uuid := coalesce(new.franquiciatario_id, old.franquiciatario_id);
  cambios jsonb := '{}';
  k text;
begin
  for k in select jsonb_object_keys(coalesce(nuevo, viejo)) loop
    continue when k in ('franquiciatario_id', 'actualizado_en', 'actualizado_por', 'version');
    -- Al crear o borrar solo cuentan los campos con valor.
    if coalesce(viejo->k, 'null') is distinct from coalesce(nuevo->k, 'null') then
      cambios := cambios || jsonb_build_object(k, jsonb_build_object('cambio', true));
    end if;
  end loop;
  if cambios = '{}' then return null; end if;
  insert into public.crm_historial (entidad, entidad_id, tienda_id, franquiciatario_id, accion, resumen, cambios,
    actor_id, actor_nombre, actor_area, origen, motivo)
  values ('crm_franquiciatario_fiscal', franq, null, franq, case when tg_op = 'DELETE' then 'eliminado' else 'editado' end,
    'Datos fiscales y del obligado solidario: ' || (select string_agg(key, ', ' order by key) from jsonb_object_keys(cambios) key),
    cambios, auth.uid(), coalesce((select nombre from public.perfiles where user_id = auth.uid()), 'Sistema'),
    (select string_agg(m.area, ',' order by m.area) from public.crm_membresias m where m.user_id = auth.uid()),
    case when auth.uid() is not null then 'crm'
      when current_setting('app.origen', true) in ('importacion', 'zoho') then current_setting('app.origen', true)
      else 'sistema' end,
    nullif(current_setting('crm.motivo', true), ''));
  return null;
end $$;

-- ── 3. Compra adicional ─────────────────────────────────────────────────────────────────────────────────────
alter table public.crm_franquiciatarios
  add column cliente_id uuid references public.crm_franquiciatarios(id) check (cliente_id <> id);
create index crm_franquiciatarios_cliente on public.crm_franquiciatarios (cliente_id) where cliente_id is not null;
comment on column public.crm_franquiciatarios.cliente_id is 'Si tiene valor, la card es una compra adicional de ese cliente, no un cliente nuevo. No cambia después de creada.';

-- Vale para todos los roles (también la carga): el cliente está formalizado y no es a su vez una compra.
create function public.crm_validar_compra() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  if tg_op = 'UPDATE' or current_user = 'authenticated' then
    raise exception 'La compra adicional se crea con «Nueva compra» y no cambia de cliente' using errcode = '42501';
  end if;
  if not exists (select 1 from public.crm_franquiciatarios c where c.id = new.cliente_id and c.cliente_id is null
      and c.archivado_en is null and c.etapa_id = public.crm_etapa('formalizado')) then
    raise exception 'El cliente debe estar formalizado y no ser una compra adicional' using errcode = '22023';
  end if;
  return new;
end $$;
revoke all on function public.crm_validar_compra() from public, anon, authenticated;
create trigger crm_franquiciatarios_compra_alta before insert on public.crm_franquiciatarios
  for each row when (new.cliente_id is not null) execute function public.crm_validar_compra();
create trigger crm_franquiciatarios_compra_cambio before update on public.crm_franquiciatarios
  for each row when (new.cliente_id is distinct from old.cliente_id) execute function public.crm_validar_compra();

-- La sucursal cuelga del cliente, nunca de la compra, y la compra que la originó es de ese mismo cliente.
create function public.crm_validar_liga_compra() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  if exists (select 1 from public.crm_franquiciatarios f where f.id = new.franquiciatario_id and f.cliente_id is not null) then
    raise exception 'La sucursal va a nombre del cliente, no de la compra adicional' using errcode = '22023';
  end if;
  if new.compra_adicional_id is not null and not exists (select 1 from public.crm_franquiciatarios f
      where f.id = new.compra_adicional_id and f.cliente_id = new.franquiciatario_id) then
    raise exception 'La compra adicional no es de ese franquiciatario' using errcode = '22023';
  end if;
  return new;
end $$;
revoke all on function public.crm_validar_liga_compra() from public, anon, authenticated;
-- El nombre ordena después de crm_tiendas_sellar: para un usuario, compra_adicional_id ya quedó como estaba.
create trigger crm_tiendas_validar_liga before insert or update of franquiciatario_id, compra_adicional_id on public.crm_tiendas
  for each row when (new.franquiciatario_id is not null or new.compra_adicional_id is not null)
  execute function public.crm_validar_liga_compra();

-- El sello protege además id_expansion y compra_adicional_id de los usuarios (lo demás igual que en la migración 19).
create or replace function public.crm_sellar() returns trigger
language plpgsql set search_path = public, pg_temp as $$
declare
  v jsonb := to_jsonb(new);
  o jsonb;
  usuario boolean := current_user = 'authenticated';
  parche jsonb := '{}';
  k text;
begin
  if tg_op = 'INSERT' then
    if usuario then
      parche := jsonb_build_object('creado_por', auth.uid(), 'actualizado_por', auth.uid(), 'subido_por', auth.uid(),
        'autor_id', auth.uid(), 'version', 1, 'creado_en', now(), 'actualizado_en', now(), 'subido_en', now(),
        'archivado_por', case when v->>'archivado_en' is not null then auth.uid() end,
        'completado_por', case when coalesce((v->>'hecho')::boolean, false) then auth.uid() end,
        'completado_en', case when coalesce((v->>'hecho')::boolean, false) then now() end);
      for k in select jsonb_object_keys(v) loop
        if k like 'zoho\_%' or k like 'import%' or k in ('id_expansion', 'compra_adicional_id') then
          parche := parche || jsonb_build_object(k, null);
        end if;
      end loop;
    end if;
    if v ? 'ruta' and (usuario or v->>'ruta' is null) then
      parche := parche || jsonb_build_object('ruta', concat(v->>'id', '/', gen_random_uuid()));
    end if;
  else
    o := to_jsonb(old);
    parche := jsonb_build_object('version', (o->>'version')::int + 1, 'actualizado_en', now());
    if usuario then
      parche := parche || jsonb_build_object('actualizado_por', auth.uid());
      for k in select jsonb_object_keys(v) loop
        if k like 'zoho\_%' or k like 'import%' or k in ('id', 'id_expansion', 'compra_adicional_id', 'creado_en',
          'creado_por', 'ruta', 'mime', 'tamano', 'sha256', 'subido_por', 'subido_en', 'autor_id', 'completado_por',
          'completado_en', 'archivado_por') then
          parche := parche || jsonb_build_object(k, o->k);
        end if;
      end loop;
    end if;
    -- Las transiciones (marcar, desmarcar, archivar, restaurar) las sella la base con el actor real.
    if v ? 'hecho' and (v->>'hecho')::boolean and not coalesce((o->>'hecho')::boolean, false) then
      parche := parche || jsonb_build_object('completado_por', auth.uid(), 'completado_en', now());
    elsif v ? 'hecho' and not (v->>'hecho')::boolean then
      parche := parche || jsonb_build_object('completado_por', null, 'completado_en', null);
    end if;
    if v ? 'archivado_por' and v->>'archivado_en' is not null and o->>'archivado_en' is null then
      parche := parche || jsonb_build_object('archivado_por', auth.uid());
    elsif v ? 'archivado_por' and v->>'archivado_en' is null then
      parche := parche || jsonb_build_object('archivado_por', null);
    end if;
  end if;
  -- Solo aplica las claves que existen en la tabla.
  parche := (select coalesce(jsonb_object_agg(key, value), '{}') from jsonb_each(parche) where v ? key);
  new := jsonb_populate_record(new, parche);
  return new;
end $$;

-- El alta de una compra y de su sucursal se registra en una sola card; esto la anota también en la otra
-- (la compra en el cliente, la sucursal en la compra) para que las dos trazabilidades cuenten la historia completa.
create function public.crm_anotar_compra(p_franquiciatario uuid, p_accion text, p_resumen text) returns void
language sql security definer set search_path = public, pg_temp as $$
  insert into public.crm_historial (entidad, entidad_id, franquiciatario_id, accion, resumen, actor_id, actor_nombre,
    actor_area, origen)
  values ('crm_franquiciatarios', p_franquiciatario, p_franquiciatario, p_accion, p_resumen, auth.uid(),
    coalesce((select nombre from public.perfiles where user_id = auth.uid()), 'Sistema'),
    (select string_agg(m.area, ',' order by m.area) from public.crm_membresias m where m.user_id = auth.uid()), 'crm');
$$;
revoke all on function public.crm_anotar_compra(uuid, text, text) from public, anon, authenticated;

-- Alta de una compra adicional: parte de los datos del cliente y recorre las etapas 1–5 con su propio expediente.
-- Territorio queda vacío: la ciudad nueva necesita su propio resultado.
create function public.crm_crear_compra(p_cliente uuid, p_nombre text, p_ciudad text default null) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c public.crm_franquiciatarios;
  nueva uuid;
  ciudad text := nullif(btrim(p_ciudad), '');
begin
  if not coalesce(public.crm_puede_editar(), false) or not (public.crm_es_head() or public.crm_puede_operar('ventas')) then
    raise exception 'Las compras adicionales las crea Ventas' using errcode = '42501';
  end if;
  select * into c from public.crm_franquiciatarios where id = p_cliente and archivado_en is null for share;
  if not found then raise exception 'El franquiciatario no existe' using errcode = 'P0002'; end if;
  insert into public.crm_franquiciatarios (nombre, etapa_id, cliente_id, tipo_persona, correo, telefono, ciudad_interes,
    origen, responsable_id, muestra, creado_por, actualizado_por)
  values (coalesce(nullif(btrim(p_nombre), ''), c.nombre || ' · ' || coalesce(ciudad, 'nueva compra')),
    public.crm_etapa('recepcion'), c.id, c.tipo_persona, c.correo, c.telefono, ciudad, 'Compra adicional',
    -- El vendedor del cliente, si sigue en Ventas; si no, quien la crea; si tampoco, sin vendedor (la toma Ventas).
    (select m.user_id from public.crm_membresias m
      where m.area = 'ventas' and m.rol in ('head', 'miembro') and m.user_id in (c.responsable_id, auth.uid())
      order by (m.user_id = c.responsable_id) desc nulls last limit 1),
    c.muestra, auth.uid(), auth.uid())
  returning id into nueva;
  -- Punto de partida; se corrige si esta compra va con otra razón social.
  insert into public.crm_franquiciatario_fiscal (franquiciatario_id, firmante, obligado_solidario, razon_social, rfc,
    regimen_fiscal, codigo_postal_fiscal)
  select nueva, x.firmante, x.obligado_solidario, x.razon_social, x.rfc, x.regimen_fiscal, x.codigo_postal_fiscal
  from public.crm_franquiciatario_fiscal x where x.franquiciatario_id = c.id;
  perform public.crm_anotar_compra(c.id, 'creado',
    'Compra adicional creada: ' || (select nombre from public.crm_franquiciatarios where id = nueva));
  return nueva;
end $$;
revoke all on function public.crm_crear_compra(uuid, text, text) from public, anon;
grant execute on function public.crm_crear_compra(uuid, text, text) to authenticated;

-- Sucursal nueva: a nombre del cliente aunque la origine una compra adicional, con la razón social de esa compra.
create or replace function public.crm_crear_sucursal(p_franquiciatario uuid, p_nombre text, p_ciudad text default null)
returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  f public.crm_franquiciatarios;
  c public.crm_franquiciatarios;
  nueva uuid;
begin
  if not coalesce(public.crm_puede_editar(), false) or not (public.crm_es_head() or public.crm_puede_operar('ventas')) then
    raise exception 'Las sucursales las crea Ventas' using errcode = '42501';
  end if;
  select * into f from public.crm_franquiciatarios where id = p_franquiciatario and archivado_en is null for share;
  if not found then raise exception 'El franquiciatario no existe' using errcode = 'P0002'; end if;
  if f.formalizado_en is null then
    raise exception 'Primero se cierra la etapa 5 (carta de intención firmada)' using errcode = '22023';
  end if;
  c := f;
  if f.cliente_id is not null then
    select * into c from public.crm_franquiciatarios where id = f.cliente_id for share;
  end if;
  -- Un descartado conserva su fecha de formalización; ya no recibe sucursales.
  if c.archivado_en is not null or c.etapa_id <> public.crm_etapa('formalizado') or f.etapa_id <> public.crm_etapa('formalizado') then
    raise exception 'El franquiciatario ya no está formalizado' using errcode = '22023';
  end if;
  perform set_config('crm.avance', 'si', true);
  insert into public.crm_tiendas (nombre, embudo, etapa_id, franquiciatario_id, franquiciatario, compra_adicional_id, ciudad,
    responsable_id, muestra, creado_por, actualizado_por)
  values (coalesce(nullif(btrim(p_nombre), ''), c.nombre || ' · ' || coalesce(f.ciudad_interes, 'nueva sucursal')), 'general',
    public.crm_etapa('locales'), c.id, c.nombre, case when f.cliente_id is not null then f.id end,
    coalesce(nullif(btrim(p_ciudad), ''), f.ciudad_interes), f.responsable_id, false, auth.uid(), auth.uid())
  returning id into nueva;
  insert into public.crm_tienda_compra (tienda_id, razon_social, rfc)
  select nueva, x.razon_social, x.rfc from public.crm_franquiciatario_fiscal x
  where x.franquiciatario_id = f.id and num_nonnulls(x.razon_social, x.rfc) > 0;
  if f.cliente_id is not null then
    perform public.crm_anotar_compra(f.id, 'sucursal_creada',
      'Sucursal creada: ' || (select nombre from public.crm_tiendas where id = nueva));
  end if;
  perform set_config('crm.avance', '', true);
  return nueva;
end $$;

-- ── 4. Cancelación en cascada ───────────────────────────────────────────────────────────────────────────────
-- De un cliente: sus sucursales en proceso y sus compras adicionales. De una compra: solo ella y sus sucursales.
-- Con sucursales operando no procede: dejaba al cliente Descartado, sin regreso, con tiendas abiertas.
-- Candados en el mismo orden que crm_avanzar (compra, cliente, sucursales) para no interbloquearse.
-- «No key update» excluye a esas funciones sin chocar con las llaves foráneas de los avisos que se generan a la par.
-- Devuelve el número de sucursales canceladas.
create or replace function public.crm_cancelar_cascada(p_franquiciatario uuid, p_motivo text) returns integer
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  n integer;
begin
  if not coalesce(public.crm_puede_editar(), false) or not public.crm_es_head() then
    raise exception 'Solo un head puede cancelar en cascada' using errcode = '42501';
  end if;
  if length(btrim(coalesce(p_motivo, ''))) < 15 then
    raise exception 'Escribe el motivo (al menos 15 caracteres)' using errcode = '22023';
  end if;
  perform 1 from public.crm_franquiciatarios where cliente_id = p_franquiciatario order by id for no key update;
  perform 1 from public.crm_franquiciatarios where id = p_franquiciatario and archivado_en is null for no key update;
  if not found then raise exception 'El franquiciatario no existe' using errcode = 'P0002'; end if;
  perform 1 from public.crm_tiendas t where t.embudo = 'general'
    and p_franquiciatario in (t.franquiciatario_id, t.compra_adicional_id) order by t.id for no key update;
  -- Cuenta también las archivadas: se pueden restaurar y quedarían operando con el cliente descartado.
  if exists (select 1 from public.crm_tiendas t where t.embudo = 'general'
      and p_franquiciatario in (t.franquiciatario_id, t.compra_adicional_id) and t.etapa_id = public.crm_etapa('operando')) then
    raise exception 'Tiene sucursales operando; cancela solo la compra o la sucursal que no sigue' using errcode = '22023';
  end if;
  perform set_config('crm.avance', 'si', true);
  perform set_config('crm.motivo', btrim(p_motivo), true);
  update public.crm_tiendas t set etapa_id = public.crm_etapa('cancelada'), etapa_previa_id = null
  from public.crm_etapas e
  where e.id = t.etapa_id and t.embudo = 'general' and t.archivado_en is null and e.tipo in ('abierta', 'lateral')
    and p_franquiciatario in (t.franquiciatario_id, t.compra_adicional_id);
  get diagnostics n = row_count;
  update public.crm_franquiciatarios set etapa_id = public.crm_etapa('descartada'), etapa_previa_id = null
  where p_franquiciatario in (id, cliente_id) and archivado_en is null and etapa_id <> public.crm_etapa('descartada');
  perform set_config('crm.avance', '', true);
  perform set_config('crm.motivo', '', true);
  return n;
end $$;

-- ── 5. Contrato de franquicia: lo captura Legal ─────────────────────────────────────────────────────────────
-- Igual que en la migración 55, más los tres datos del contrato (no cumplen un requisito, así que nadie los cuidaba).
create or replace function public.crm_campos_por_area() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  nuevo jsonb := to_jsonb(new);
  viejo jsonb := to_jsonb(old);
  r record;
begin
  -- Procesos del sistema, importaciones y funciones que ya validan permisos (reasignar vendedor).
  if auth.uid() is null
    or current_setting('app.origen', true) in ('sistema', 'importacion', 'zoho')
    or current_setting('crm.campo_libre', true) = 'si' then
    return new;
  end if;
  if public.crm_es_head() then return new; end if;
  -- Tomar un lead sin vendedor lo hace Ventas; cambiar uno que ya tiene vendedor, solo un head (crm_reasignar_vendedor).
  if tg_table_name = 'crm_franquiciatarios' and (viejo->'responsable_id') is distinct from (nuevo->'responsable_id') then
    if jsonb_typeof(viejo->'responsable_id') <> 'null' then
      raise exception 'El vendedor lo reasigna un head, con motivo' using errcode = '42501';
    elsif not public.crm_puede_operar('ventas') then
      raise exception 'Este dato lo captura Ventas' using errcode = '42501';
    end if;
  end if;
  if tg_table_name = 'crm_tiendas' and not public.crm_puede_operar('legal')
    and jsonb_build_array(viejo->'fecha_firma_franquicia', viejo->'fecha_vencimiento_franquicia', viejo->'estatus_contrato_franquicia')
      is distinct from
      jsonb_build_array(nuevo->'fecha_firma_franquicia', nuevo->'fecha_vencimiento_franquicia', nuevo->'estatus_contrato_franquicia') then
    raise exception 'Este dato lo captura Legal' using errcode = '42501';
  end if;
  for r in
    select distinct q.campo, q.area_cumple, q.funcion_cumple
    from public.crm_requisitos q
    join public.crm_etapas e on e.id = q.etapa_id
    where q.activo and q.campo is not null and q.campo not in ('contacto', 'responsable_id')
      and e.card = case tg_table_name when 'crm_franquiciatarios' then 'franquiciatario' else 'sucursal' end
  loop
    if (viejo->r.campo) is distinct from (nuevo->r.campo)
      and not (public.crm_puede_operar(r.area_cumple)
        and (r.funcion_cumple is null or public.crm_tiene_funcion(r.funcion_cumple))) then
      raise exception 'Este dato lo captura %', public.crm_nombre_area(r.area_cumple) using errcode = '42501';
    end if;
  end loop;
  return new;
end $$;

select set_config('app.origen', '', false);
