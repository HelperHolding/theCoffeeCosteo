-- Help Desk v1 (docs/soporte/01-HELP-DESK.md): tickets de Problema o Mejora que levanta cualquier usuario activo del
-- portal (internos y externos) y atiende soporte. Port del Help Desk de DODO MX (v1, sin agente) con estas diferencias:
-- * Soporte = fila 'soporte' en perfil_modulos (edicion/desarrollador), no el rol admin. Sin tokens OAuth.
-- * Cada ticket guarda la marca de quien reporta (marcaDe: franquiciado/tienda → thecoffee; el resto → holding) y su
--   sucursal (company_id, nullable): su única sucursal, o la de la ruta desde la que reporta si es suya.
-- * Notas internas (solo soporte) en el hilo.
-- Toda escritura pasa por funciones security definer; la RLS solo abre SELECT. Los avisos por correo quedan en
-- soporte_avisos (outbox, misma transacción) y los recoge n8n vía /api/soporte/avisos con service_role.
-- Preparado para el agente (v2, otra entrega): avisos.evento es texto con check, ajustes es una fila ampliable y
-- comentarios ya distingue autoría de soporte e internas.

-- 1. Soporte como módulo de acceso (no visible como tarjeta de módulo; lo administra el Panel de admins).
alter table public.perfil_modulos drop constraint perfil_modulos_modulo_check;
alter table public.perfil_modulos add constraint perfil_modulos_modulo_check
  check (modulo in ('crm', 'sucursales', 'sucursales_costeo', 'bi', 'comercializadora', 'franquiciatarios',
                    'soporte'));

create type public.tipo_ticket as enum ('problema', 'mejora');
create type public.estado_ticket as enum ('nuevo', 'en_revision', 'en_progreso', 'resuelto', 'descartado');
create type public.prioridad_ticket as enum ('alta', 'media', 'baja');
create sequence public.soporte_tickets_numero;

-- 2. Identidad: rol del usuario activo (null si inactivo, sin sesión o token OAuth) y si es soporte.
create function public.soporte_rol() returns text
language sql stable security definer set search_path = public, pg_temp as $$
  select p.rol from public.perfiles p
  where p.user_id = auth.uid() and p.activo and (auth.jwt()->>'client_id') is null
$$;

create function public.soporte_es_persona(p_user uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from public.perfil_modulos pm join public.perfiles p on p.user_id = pm.user_id
    where pm.user_id = p_user and pm.modulo = 'soporte' and pm.nivel in ('desarrollador', 'edicion') and p.activo)
$$;

create function public.soporte_es_soporte() returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select (auth.jwt()->>'client_id') is null and public.soporte_es_persona(auth.uid())
$$;

create function public.soporte_puede_ver(p_creador uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(public.soporte_rol() is not null and (p_creador = auth.uid() or public.soporte_es_soporte()), false)
$$;

-- 3. Tablas.
create table public.soporte_ajustes (
  id boolean primary key default true check (id),
  responsable_default uuid references public.perfiles (user_id) on delete set null,
  correos text[] not null default array[]::text[] check (cardinality(correos) <= 10),
  avisar_nuevos boolean not null default true,
  avisar_comentarios boolean not null default true,
  actualizado_en timestamptz not null default now()
);
insert into public.soporte_ajustes (id) values (true);

create table public.soporte_tickets (
  id uuid primary key default gen_random_uuid(),
  numero bigint not null unique default nextval('public.soporte_tickets_numero'),
  tipo public.tipo_ticket not null,
  estado public.estado_ticket not null default 'nuevo',
  prioridad public.prioridad_ticket not null,
  titulo text not null check (length(btrim(titulo)) between 5 and 150),
  descripcion text not null check (length(btrim(descripcion)) between 10 and 4000),
  seccion text not null check (length(btrim(seccion)) between 1 and 60),
  ruta_origen text check (ruta_origen ~ '^/' and length(ruta_origen) <= 300),
  bloquea boolean not null default false,
  captura text unique check (length(captura) <= 200),
  creado_por uuid not null references public.perfiles (user_id),
  rol_creador text not null,
  marca text not null check (marca in ('holding', 'thecoffee')),
  company_id integer check (company_id > 0),
  responsable uuid references public.perfiles (user_id) on delete set null,
  revision integer not null default 1,
  -- Último comentario de quien reporta (para soporte) y última respuesta o cambio (para quien reporta).
  novedad_soporte timestamptz,
  novedad_reporta timestamptz,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  cerrado_en timestamptz,
  check ((estado in ('resuelto', 'descartado')) = (cerrado_en is not null)),
  check (tipo = 'problema' or not bloquea)
);
create index soporte_tickets_creador on public.soporte_tickets (creado_por);
create index soporte_tickets_estado on public.soporte_tickets (estado);

create table public.soporte_comentarios (
  id bigint generated always as identity primary key,
  ticket_id uuid not null references public.soporte_tickets (id) on delete cascade,
  autor_id uuid not null references public.perfiles (user_id),
  es_soporte boolean not null,
  interna boolean not null default false,
  texto text not null check (length(btrim(texto)) between 1 and 4000),
  fecha timestamptz not null default now(),
  check (es_soporte or not interna)
);
create index soporte_comentarios_ticket on public.soporte_comentarios (ticket_id, fecha);
create index soporte_comentarios_autor on public.soporte_comentarios (autor_id, fecha);

create table public.soporte_historial (
  id bigint generated always as identity primary key,
  ticket_id uuid not null references public.soporte_tickets (id) on delete cascade,
  usuario_id uuid references public.perfiles (user_id) on delete set null,
  campo text not null,
  antes text,
  despues text,
  fecha timestamptz not null default now()
);
create index soporte_historial_ticket on public.soporte_historial (ticket_id, fecha);

create table public.soporte_lecturas (
  ticket_id uuid not null references public.soporte_tickets (id) on delete cascade,
  user_id uuid not null references public.perfiles (user_id) on delete cascade,
  leido_en timestamptz not null default now(),
  primary key (ticket_id, user_id)
);

create table public.soporte_avisos (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.soporte_tickets (id) on delete cascade,
  evento text not null check (evento in ('nuevo', 'comentario')),
  comentario_id bigint references public.soporte_comentarios (id) on delete cascade,
  para text not null check (para ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  estado text not null default 'pendiente' check (estado in ('pendiente', 'enviando', 'enviado', 'fallido')),
  intentos integer not null default 0,
  ultimo_error text check (length(ultimo_error) <= 1500),
  creado_en timestamptz not null default now(),
  tomado_en timestamptz,
  enviado_en timestamptz,
  check ((evento = 'comentario') = (comentario_id is not null))
);
create index soporte_avisos_cola on public.soporte_avisos (creado_en) where estado in ('pendiente', 'enviando');

-- Visibilidad de filas hijas: la del ticket.
create function public.soporte_puede_ver_ticket(p_ticket uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.soporte_tickets t where t.id = p_ticket and public.soporte_puede_ver(t.creado_por))
$$;

-- 4. Historial: un registro por campo que cambió, más 'creado'. Nadie lo escribe directo.
create function public.soporte_registrar_historial() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare c text; a text; d text;
begin
  if tg_op = 'INSERT' then
    insert into public.soporte_historial (ticket_id, usuario_id, campo, antes, despues)
    values (new.id, auth.uid(), 'creado', null, new.estado::text);
    return new;
  end if;
  foreach c in array array['estado', 'prioridad', 'responsable'] loop
    a := to_jsonb(old)->>c; d := to_jsonb(new)->>c;
    if a is distinct from d then
      insert into public.soporte_historial (ticket_id, usuario_id, campo, antes, despues)
      values (new.id, auth.uid(), c, a, d);
    end if;
  end loop;
  return new;
end $$;
create trigger soporte_tickets_historial after insert or update on public.soporte_tickets
  for each row execute function public.soporte_registrar_historial();

-- 5. Outbox: un aviso por correo configurado, si el evento está encendido.
create function public.soporte_encolar_aviso(p_ticket uuid, p_evento text, p_comentario bigint) returns void
language sql security definer set search_path = public, pg_temp as $$
  insert into public.soporte_avisos (ticket_id, evento, comentario_id, para)
  select p_ticket, p_evento, p_comentario, c
  from public.soporte_ajustes a cross join lateral unnest(a.correos) c
  where (p_evento = 'nuevo' and a.avisar_nuevos) or (p_evento = 'comentario' and a.avisar_comentarios)
$$;

-- Sucursal del ticket: la pedida (de la ruta) si es del usuario; si no pide, su única sucursal; si no, null.
create function public.soporte_compania(p_pedida integer) returns integer
language sql stable security definer set search_path = public, pg_temp as $$
  with mias as (
    select m.company_id from public.franq_miembros m where m.user_id = auth.uid() and m.activo
    union
    select s.company_id from public.perfil_sucursales s where s.user_id = auth.uid()
  )
  select case
    when p_pedida is not null and exists (select 1 from mias where company_id = p_pedida) then p_pedida
    when (select count(*) from mias) = 1 then (select company_id from mias)
  end
$$;

-- 6. Alta.
create function public.crear_ticket(p_datos jsonb) returns bigint
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  r text := public.soporte_rol();
  v_tipo text; v_bloquea boolean; v_cap text; v_ruta text; v_resp uuid; v_tid uuid; v_n bigint; v_comp integer;
begin
  if r is null then raise exception 'Tu usuario no está activo.'; end if;
  if (select count(*) from public.soporte_tickets
      where creado_por = auth.uid() and creado_en > now() - interval '1 hour') >= 20 then
    raise exception 'Levantaste muchos tickets en la última hora. Intenta más tarde.';
  end if;
  if jsonb_typeof(p_datos) is distinct from 'object'
    or exists (select 1 from jsonb_object_keys(p_datos) k
               where k <> all (array['tipo', 'titulo', 'descripcion', 'seccion', 'ruta_origen', 'bloquea', 'captura',
                                     'company_id'])) then
    raise exception 'Datos del ticket inválidos.';
  end if;
  v_tipo := p_datos->>'tipo';
  if v_tipo is null or v_tipo not in ('problema', 'mejora') then
    raise exception 'Elige si es un problema o una mejora.';
  end if;
  if length(btrim(coalesce(p_datos->>'titulo', ''))) not between 5 and 150 then
    raise exception 'El título debe tener de 5 a 150 caracteres.';
  end if;
  if length(btrim(coalesce(p_datos->>'descripcion', ''))) not between 10 and 4000 then
    raise exception 'Describe el ticket con 10 a 4000 caracteres.';
  end if;
  if length(btrim(coalesce(p_datos->>'seccion', ''))) not between 1 and 60 then
    raise exception 'Elige la sección del portal.';
  end if;
  v_bloquea := v_tipo = 'problema' and coalesce(p_datos->>'bloquea', '') = 'true';
  v_ruta := nullif(p_datos->>'ruta_origen', '');
  if v_ruta is not null and (v_ruta !~ '^/(?![/\\])' or v_ruta ~ '[[:cntrl:]]' or length(v_ruta) > 300) then
    v_ruta := null;
  end if;
  v_cap := nullif(p_datos->>'captura', '');
  if v_cap is not null and v_cap !~ ('^' || auth.uid()::text
      || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp|heic|heif)$') then
    raise exception 'La captura no es válida.';
  end if;
  v_comp := public.soporte_compania(
    case when coalesce(p_datos->>'company_id', '') ~ '^[0-9]{1,9}$' then (p_datos->>'company_id')::integer end);
  select a.responsable_default into v_resp from public.soporte_ajustes a
  where a.id and public.soporte_es_persona(a.responsable_default);
  insert into public.soporte_tickets (tipo, prioridad, titulo, descripcion, seccion, ruta_origen, bloquea, captura,
                                      creado_por, rol_creador, marca, company_id, responsable)
  values (v_tipo::public.tipo_ticket,
          (case when v_bloquea then 'alta' when v_tipo = 'problema' then 'media' else 'baja' end)::public.prioridad_ticket,
          btrim(p_datos->>'titulo'), btrim(p_datos->>'descripcion'), btrim(p_datos->>'seccion'), v_ruta, v_bloquea,
          v_cap, auth.uid(), r, case when r in ('franquiciado', 'tienda') then 'thecoffee' else 'holding' end, v_comp,
          v_resp)
  returning id, numero into v_tid, v_n;
  insert into public.soporte_lecturas (ticket_id, user_id) values (v_tid, auth.uid());
  perform public.soporte_encolar_aviso(v_tid, 'nuevo', null);
  return v_n;
end $$;

-- 7. Lecturas: lo que esta persona ve, con nombres y si tiene novedades sin leer.
create function public.tickets_visibles(p_numero bigint default null)
returns table (id uuid, numero bigint, tipo text, estado text, prioridad text, titulo text, descripcion text,
               seccion text, ruta_origen text, bloquea boolean, captura text, creado_por uuid, creador text,
               rol_creador text, marca text, company_id integer, responsable uuid, responsable_nombre text,
               revision integer, creado_en timestamptz, actualizado_en timestamptz, cerrado_en timestamptz,
               sin_leer boolean)
language sql stable security definer set search_path = public, pg_temp as $$
  select t.id, t.numero, t.tipo::text, t.estado::text,
         case when public.soporte_es_soporte() then t.prioridad::text end, t.titulo, t.descripcion, t.seccion,
         t.ruta_origen, t.bloquea, t.captura, t.creado_por, c.nombre, t.rol_creador, t.marca, t.company_id,
         t.responsable, r.nombre, t.revision, t.creado_en, t.actualizado_en, t.cerrado_en,
         case when public.soporte_es_soporte()
           then coalesce(t.novedad_soporte > coalesce(l.leido_en, '-infinity'::timestamptz), false)
           else coalesce(t.novedad_reporta > coalesce(l.leido_en, '-infinity'::timestamptz), false) end
  from public.soporte_tickets t
  join public.perfiles c on c.user_id = t.creado_por
  left join public.perfiles r on r.user_id = t.responsable
  left join public.soporte_lecturas l on l.ticket_id = t.id and l.user_id = auth.uid()
  where public.soporte_puede_ver(t.creado_por) and (p_numero is null or t.numero = p_numero)
  order by t.numero desc
$$;

-- 8. RLS: solo lectura; escrituras por funciones.
alter table public.soporte_ajustes enable row level security;
alter table public.soporte_tickets enable row level security;
alter table public.soporte_comentarios enable row level security;
alter table public.soporte_historial enable row level security;
alter table public.soporte_lecturas enable row level security;
alter table public.soporte_avisos enable row level security;
create policy lectura on public.soporte_ajustes for select to authenticated
  using ((select public.soporte_es_soporte()));
create policy lectura on public.soporte_tickets for select to authenticated
  using (public.soporte_puede_ver(creado_por));
create policy lectura on public.soporte_comentarios for select to authenticated
  using (public.soporte_puede_ver_ticket(ticket_id) and (not interna or (select public.soporte_es_soporte())));
create policy lectura on public.soporte_historial for select to authenticated
  using (public.soporte_puede_ver_ticket(ticket_id) and (campo <> 'prioridad' or (select public.soporte_es_soporte())));
create policy lectura on public.soporte_lecturas for select to authenticated
  using (user_id = (select auth.uid()));
create policy lectura on public.soporte_avisos for select to authenticated
  using ((select public.soporte_es_soporte()));
revoke all on public.soporte_ajustes, public.soporte_tickets, public.soporte_comentarios, public.soporte_historial,
  public.soporte_lecturas, public.soporte_avisos from anon, authenticated;
grant select on public.soporte_ajustes, public.soporte_comentarios, public.soporte_historial,
  public.soporte_lecturas, public.soporte_avisos to authenticated;
-- Tickets: todas las columnas menos prioridad (solo soporte la ve, por tickets_visibles).
grant select (id, numero, tipo, estado, titulo, descripcion, seccion, ruta_origen, bloquea, captura, creado_por,
              rol_creador, marca, company_id, responsable, revision, novedad_soporte, novedad_reporta, creado_en,
              actualizado_en, cerrado_en) on public.soporte_tickets to authenticated;
revoke all on sequence public.soporte_tickets_numero from public, anon, authenticated;

-- 9. Escritura de un ticket existente: usuario activo, ticket visible y en la revisión que vio la pantalla.
create function public.soporte_ticket_para_escribir(p_numero bigint, p_revision integer)
returns public.soporte_tickets
language plpgsql security definer set search_path = public, pg_temp as $$
declare t public.soporte_tickets;
begin
  if public.soporte_rol() is null then raise exception 'Tu usuario no está activo.'; end if;
  select * into t from public.soporte_tickets where numero = p_numero for update;
  if not found or not public.soporte_puede_ver(t.creado_por) then raise exception 'Ticket no encontrado.'; end if;
  if p_revision is not null and t.revision <> p_revision then
    raise exception 'El ticket cambió mientras lo veías. Recarga e intenta de nuevo.';
  end if;
  return t;
end $$;

create function public.soporte_marcar_leido(p_ticket uuid) returns void
language sql security definer set search_path = public, pg_temp as $$
  insert into public.soporte_lecturas (ticket_id, user_id, leido_en) values (p_ticket, auth.uid(), now())
  on conflict (ticket_id, user_id) do update set leido_en = excluded.leido_en
$$;

-- Comentario. Solo soporte puede dejar una nota interna: no avisa ni da novedad a quien reporta.
create function public.comentar_ticket(p_numero bigint, p_texto text, p_interna boolean default false) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  t public.soporte_tickets;
  s boolean := public.soporte_es_soporte();
  txt text := btrim(coalesce(p_texto, ''));
  v_interna boolean := coalesce(p_interna, false);
  cid bigint;
begin
  t := public.soporte_ticket_para_escribir(p_numero, null);
  if txt = '' then raise exception 'Escribe un comentario.'; end if;
  if length(txt) > 4000 then raise exception 'El comentario es demasiado largo (máximo 4000 caracteres).'; end if;
  if v_interna and not s then raise exception 'Solo soporte puede dejar notas internas.'; end if;
  if not s and (select count(*) from public.soporte_comentarios
                where autor_id = auth.uid() and fecha > now() - interval '1 hour') >= 60 then
    raise exception 'Escribiste muchos comentarios en la última hora. Intenta más tarde.';
  end if;
  if t.estado = 'descartado' and not s then
    raise exception 'El ticket está descartado. Si sigue pasando, levanta uno nuevo.';
  end if;
  insert into public.soporte_comentarios (ticket_id, autor_id, es_soporte, interna, texto)
  values (t.id, auth.uid(), s, v_interna, txt) returning id into cid;
  if s and v_interna then
    update public.soporte_tickets set actualizado_en = now() where id = t.id;
  elsif s then
    update public.soporte_tickets set novedad_reporta = now(), actualizado_en = now() where id = t.id;
  else
    update public.soporte_tickets set novedad_soporte = now(), actualizado_en = now() where id = t.id;
    perform public.soporte_encolar_aviso(t.id, 'comentario', cid);
  end if;
  perform public.soporte_marcar_leido(t.id);
end $$;

-- Soporte cambia estado, prioridad y responsable; una clave ausente no cambia. Cerrar exige respuesta.
create function public.cambiar_ticket(p_numero bigint, p_revision integer, p_datos jsonb) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare t public.soporte_tickets; e text; pr text; resp uuid; nota text; cambia boolean;
begin
  t := public.soporte_ticket_para_escribir(p_numero, p_revision);
  if p_revision is null then raise exception 'El ticket cambió mientras lo veías. Recarga e intenta de nuevo.'; end if;
  if not public.soporte_es_soporte() then raise exception 'Solo soporte puede cambiar el ticket.'; end if;
  if jsonb_typeof(p_datos) is distinct from 'object'
    or exists (select 1 from jsonb_object_keys(p_datos) k
               where k <> all (array['estado', 'prioridad', 'responsable', 'comentario'])) then
    raise exception 'Datos del ticket inválidos.';
  end if;
  e := coalesce(nullif(p_datos->>'estado', ''), t.estado::text);
  pr := coalesce(nullif(p_datos->>'prioridad', ''), t.prioridad::text);
  nota := btrim(coalesce(p_datos->>'comentario', ''));
  if e not in ('nuevo', 'en_revision', 'en_progreso', 'resuelto', 'descartado') then
    raise exception 'Estado inválido.';
  end if;
  if pr not in ('alta', 'media', 'baja') then raise exception 'Prioridad inválida.'; end if;
  cambia := e <> t.estado::text;
  if cambia and t.estado::text || '>' || e not in (
      'nuevo>en_revision', 'nuevo>en_progreso', 'nuevo>resuelto', 'nuevo>descartado',
      'en_revision>en_progreso', 'en_revision>resuelto', 'en_revision>descartado',
      'en_progreso>en_revision', 'en_progreso>resuelto', 'en_progreso>descartado',
      'resuelto>en_progreso', 'descartado>en_revision') then
    raise exception 'No puedes hacer ese cambio de estado.';
  end if;
  if cambia and e in ('resuelto', 'descartado') and length(nota) < 5 then
    raise exception 'Para cerrar el ticket escribe la respuesta para quien lo levantó (al menos 5 caracteres).';
  end if;
  if length(nota) > 4000 then raise exception 'El comentario es demasiado largo (máximo 4000 caracteres).'; end if;
  if p_datos ? 'responsable' then
    if nullif(p_datos->>'responsable', '') is null then
      resp := null;
    elsif p_datos->>'responsable' = t.responsable::text then
      resp := t.responsable;
    elsif p_datos->>'responsable' !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      or not public.soporte_es_persona((p_datos->>'responsable')::uuid) then
      raise exception 'Esa persona no puede ser responsable.';
    else
      resp := (p_datos->>'responsable')::uuid;
    end if;
  else
    resp := t.responsable;
  end if;
  if not cambia and pr = t.prioridad::text and resp is not distinct from t.responsable and nota = '' then
    raise exception 'No hay cambios que guardar.';
  end if;
  update public.soporte_tickets set
    estado = e::public.estado_ticket,
    prioridad = pr::public.prioridad_ticket,
    responsable = resp,
    revision = revision + 1,
    actualizado_en = now(),
    cerrado_en = case when e in ('resuelto', 'descartado') then case when cambia then now() else cerrado_en end end,
    novedad_reporta = case when cambia or nota <> '' then now() else novedad_reporta end
  where id = t.id;
  if nota <> '' then
    insert into public.soporte_comentarios (ticket_id, autor_id, es_soporte, texto) values (t.id, auth.uid(), true, nota);
  end if;
  perform public.soporte_marcar_leido(t.id);
end $$;

create function public.marcar_ticket_leido(p_numero bigint) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_tid uuid;
begin
  select t.id into v_tid from public.soporte_tickets t
  where t.numero = p_numero and public.soporte_puede_ver(t.creado_por);
  if v_tid is not null then perform public.soporte_marcar_leido(v_tid); end if;
end $$;

-- Contador del menú. Soporte: Nuevos más comentarios de quien reporta sin leer (urgente si hay un Problema Alta en
-- Nuevo). Quien reporta: sus tickets con respuesta o cambio sin leer.
create function public.contar_soporte() returns table (pendientes integer, urgente boolean)
language sql stable security definer set search_path = public, pg_temp as $$
  select count(*)::integer,
         coalesce(bool_or(public.soporte_es_soporte() and t.estado = 'nuevo' and t.tipo = 'problema'
                          and t.prioridad = 'alta'), false)
  from public.soporte_tickets t
  left join public.soporte_lecturas l on l.ticket_id = t.id and l.user_id = auth.uid()
  where public.soporte_rol() is not null and case when public.soporte_es_soporte()
    then t.estado = 'nuevo' or coalesce(t.novedad_soporte > coalesce(l.leido_en, '-infinity'::timestamptz), false)
    else t.creado_por = auth.uid()
         and coalesce(t.novedad_reporta > coalesce(l.leido_en, '-infinity'::timestamptz), false) end
$$;

-- Comentarios e historial juntos, en orden. Las notas internas y los cambios de prioridad solo los ve soporte.
create function public.hilo_ticket(p_numero bigint)
returns table (tipo text, autor text, es_soporte boolean, interna boolean, texto text, campo text, antes text,
               despues text, fecha timestamptz)
language sql stable security definer set search_path = public, pg_temp as $$
  with t as (
    select x.id from public.soporte_tickets x where x.numero = p_numero and public.soporte_puede_ver(x.creado_por)
  )
  select u.tipo, u.autor, u.es_soporte, u.interna, u.texto, u.campo, u.antes, u.despues, u.fecha from (
    select 'comentario'::text tipo, p.nombre autor, c.es_soporte, c.interna, c.texto, null::text campo,
           null::text antes, null::text despues, c.fecha, c.id
    from public.soporte_comentarios c join t on t.id = c.ticket_id join public.perfiles p on p.user_id = c.autor_id
    where not c.interna or public.soporte_es_soporte()
    union all
    select 'cambio', p.nombre, null::boolean, false, null, h.campo,
           case when h.campo = 'responsable'
             then (select y.nombre from public.perfiles y where y.user_id = h.antes::uuid) else h.antes end,
           case when h.campo = 'responsable'
             then (select y.nombre from public.perfiles y where y.user_id = h.despues::uuid) else h.despues end,
           h.fecha, h.id
    from public.soporte_historial h join t on t.id = h.ticket_id left join public.perfiles p on p.user_id = h.usuario_id
    where h.campo <> 'prioridad' or public.soporte_es_soporte()
  ) u
  order by u.fecha, u.tipo, u.id
$$;

create function public.personas_soporte() returns table (id uuid, nombre text)
language sql stable security definer set search_path = public, pg_temp as $$
  select p.user_id, p.nombre from public.perfiles p
  where public.soporte_es_soporte() and public.soporte_es_persona(p.user_id)
  order by p.nombre
$$;

create function public.guardar_ajustes_soporte(p_responsable uuid, p_correos text[], p_avisar_nuevos boolean,
                                               p_avisar_comentarios boolean) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare limpios text[];
begin
  if not public.soporte_es_soporte() then raise exception 'Solo soporte puede cambiar los ajustes.'; end if;
  select coalesce(array_agg(distinct lower(btrim(c)) order by lower(btrim(c))) filter (where btrim(c) <> ''),
                  array[]::text[])
    into limpios from unnest(coalesce(p_correos, array[]::text[])) c;
  if cardinality(limpios) > 10 then raise exception 'Máximo 10 correos.'; end if;
  if exists (select 1 from unnest(limpios) c where c !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$') then
    raise exception 'Revisa los correos: hay uno que no es válido.';
  end if;
  if (coalesce(p_avisar_nuevos, false) or coalesce(p_avisar_comentarios, false)) and cardinality(limpios) = 0 then
    raise exception 'Escribe al menos un correo para recibir avisos.';
  end if;
  if p_responsable is not null and not public.soporte_es_persona(p_responsable)
     and p_responsable is distinct from (select a.responsable_default from public.soporte_ajustes a where a.id) then
    raise exception 'Esa persona no puede ser responsable.';
  end if;
  update public.soporte_ajustes set
    responsable_default = p_responsable,
    correos = limpios,
    avisar_nuevos = coalesce(p_avisar_nuevos, false),
    avisar_comentarios = coalesce(p_avisar_comentarios, false),
    actualizado_en = now()
  where id;
end $$;

-- Soporte vuelve a la cola un aviso fallido (Ajustes → «Reintentar»).
create function public.reintentar_aviso_soporte(p_aviso uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not public.soporte_es_soporte() then raise exception 'Solo soporte puede reintentar avisos.'; end if;
  update public.soporte_avisos set estado = 'pendiente', intentos = 0, tomado_en = null
  where id = p_aviso and estado = 'fallido';
  if not found then raise exception 'Ese aviso ya no está fallido.'; end if;
end $$;

-- 10. n8n (service_role): toma hasta 10 avisos. Los que llevan más de 10 min «enviando» vuelven a la cola, o quedan
-- fallidos al quinto intento. Devuelve los datos para que la app arme el correo.
create function public.soporte_tomar_avisos(p_lote integer)
returns table (aviso_id uuid, para text, evento text, numero bigint, tipo text, titulo text, descripcion text,
               seccion text, prioridad text, marca text, company_id integer, creador text, rol_creador text,
               con_captura boolean, comentario text, autor_comentario text)
language plpgsql security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
begin
  update public.soporte_avisos set
    estado = case when intentos >= 5 then 'fallido' else 'pendiente' end,
    ultimo_error = coalesce(ultimo_error, 'n8n no reportó el resultado.')
  where estado = 'enviando' and tomado_en < now() - interval '10 minutes';
  return query
  with elegidos as (
    select x.id from public.soporte_avisos x where x.estado = 'pendiente' order by x.creado_en, x.id
    limit least(greatest(coalesce(p_lote, 10), 1), 10) for update skip locked
  ), tomados as (
    update public.soporte_avisos a set estado = 'enviando', tomado_en = now(), intentos = a.intentos + 1
    from elegidos e where a.id = e.id
    returning a.id, a.para, a.evento, a.ticket_id, a.comentario_id, a.creado_en
  )
  select k.id, k.para, k.evento, t.numero, t.tipo::text, t.titulo, t.descripcion, t.seccion, t.prioridad::text,
         t.marca, t.company_id, p.nombre, t.rol_creador, t.captura is not null, c.texto, pc.nombre
  from tomados k
  join public.soporte_tickets t on t.id = k.ticket_id
  join public.perfiles p on p.user_id = t.creado_por
  left join public.soporte_comentarios c on c.id = k.comentario_id
  left join public.perfiles pc on pc.user_id = c.autor_id
  order by k.creado_en, k.id;
end $$;

create function public.soporte_resultado_aviso(p_aviso uuid, p_ok boolean, p_error text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare a public.soporte_avisos;
begin
  select * into a from public.soporte_avisos where id = p_aviso for update;
  if not found then raise exception 'Aviso no encontrado.'; end if;
  -- Idempotente: un «ok» tardío (el aviso ya volvió a la cola por tiempo) lo da por enviado y no se reenvía;
  -- un resultado repetido o un error tardío no cambian nada.
  if a.estado = 'enviado' or (a.estado <> 'enviando' and not coalesce(p_ok, false)) then return; end if;
  if coalesce(p_ok, false) then
    update public.soporte_avisos set estado = 'enviado', enviado_en = now(), ultimo_error = null where id = p_aviso;
  else
    update public.soporte_avisos set
      estado = case when a.intentos >= 5 then 'fallido' else 'pendiente' end,
      ultimo_error = left(coalesce(nullif(btrim(p_error), ''), 'Error sin detalle.'), 1500)
    where id = p_aviso;
  end if;
end $$;

-- 11. Privilegios. Internas: nadie. RLS y app: authenticated. Cola: solo service_role.
revoke all on function public.soporte_registrar_historial(), public.soporte_encolar_aviso(uuid, text, bigint),
  public.soporte_ticket_para_escribir(bigint, integer), public.soporte_marcar_leido(uuid),
  public.soporte_compania(integer), public.soporte_es_persona(uuid)
  from public, anon, authenticated;
revoke all on function public.soporte_rol(), public.soporte_es_soporte(), public.soporte_puede_ver(uuid),
  public.soporte_puede_ver_ticket(uuid), public.crear_ticket(jsonb), public.tickets_visibles(bigint),
  public.comentar_ticket(bigint, text, boolean), public.cambiar_ticket(bigint, integer, jsonb),
  public.marcar_ticket_leido(bigint), public.contar_soporte(), public.hilo_ticket(bigint), public.personas_soporte(),
  public.guardar_ajustes_soporte(uuid, text[], boolean, boolean), public.reintentar_aviso_soporte(uuid)
  from public, anon;
grant execute on function public.soporte_rol(), public.soporte_es_soporte(), public.soporte_puede_ver(uuid),
  public.soporte_puede_ver_ticket(uuid), public.crear_ticket(jsonb), public.tickets_visibles(bigint),
  public.comentar_ticket(bigint, text, boolean), public.cambiar_ticket(bigint, integer, jsonb),
  public.marcar_ticket_leido(bigint), public.contar_soporte(), public.hilo_ticket(bigint), public.personas_soporte(),
  public.guardar_ajustes_soporte(uuid, text[], boolean, boolean), public.reintentar_aviso_soporte(uuid)
  to authenticated;
revoke all on function public.soporte_tomar_avisos(integer), public.soporte_resultado_aviso(uuid, boolean, text)
  from public, anon, authenticated;
grant execute on function public.soporte_tomar_avisos(integer), public.soporte_resultado_aviso(uuid, boolean, text)
  to service_role;

-- 12. Capturas: bucket privado. Cada quien sube a su carpeta (<usuario>/<uuid>.<ext>); leen la dueña y soporte; solo
-- se borra una captura que no quedó ligada a un ticket (cuando falla el alta).
create function public.soporte_captura_propia(p_nombre text) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select public.soporte_rol() is not null and split_part(p_nombre, '/', 1) = auth.uid()::text
$$;
create function public.soporte_puede_leer_captura(p_nombre text) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select public.soporte_captura_propia(p_nombre) or public.soporte_es_soporte()
$$;
create function public.soporte_captura_huerfana(p_nombre text) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select public.soporte_captura_propia(p_nombre)
    and not exists (select 1 from public.soporte_tickets t where t.captura = p_nombre)
$$;
revoke all on function public.soporte_captura_propia(text), public.soporte_puede_leer_captura(text),
  public.soporte_captura_huerfana(text) from public, anon;
grant execute on function public.soporte_captura_propia(text), public.soporte_puede_leer_captura(text),
  public.soporte_captura_huerfana(text) to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('soporte', 'soporte', false, 4194304,
        array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'])
on conflict (id) do nothing;
create policy soporte_subir on storage.objects for insert to authenticated
  with check (bucket_id = 'soporte' and public.soporte_captura_propia(name));
create policy soporte_leer on storage.objects for select to authenticated
  using (bucket_id = 'soporte' and public.soporte_puede_leer_captura(name));
create policy soporte_borrar on storage.objects for delete to authenticated
  using (bucket_id = 'soporte' and public.soporte_captura_huerfana(name));
