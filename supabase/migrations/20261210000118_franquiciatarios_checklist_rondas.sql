-- Franquiciatarios · Checklist sin doble registro y «Durante la operación» por turno (Carlos, 2026-12-10).
-- - Punto único: una vez registrado, el barista ya no lo vuelve a registrar ni lo cambia (lo corrige el gerente).
-- - «Durante la operación»: cada tarea se hace 2 veces por turno (mañana y tarde: 4 al día). La tarde empieza cuando
--   quien entrega el medio turno firma «Entrega». Entre dos registros de la misma tarea en el mismo turno pasan al
--   menos 30 minutos (evita el doble toque o dos teléfonos a la vez).
-- - Toda respuesta de un mismo punto se serializa con un candado por (checklist, punto): dos dispositivos no registran
--   la misma tarea a la vez.
-- La plantilla general pasa a v3 (copia de la v2 con «durante» por turno). Los checklists ya empezados siguen con su
-- versión; la v3 aplica desde el siguiente día de operación.

-- 1. Puntos: veces por turno (solo rondas, sin frecuencia en minutos).
alter table public.franq_plantilla_puntos
  add column veces_turno smallint check (veces_turno between 1 and 6),
  add constraint franq_puntos_veces_turno check (
    veces_turno is null or (tipo = 'recurrente' and cada_min is null and margen_min is null));

-- 2. Respuestas: turno y número de ronda dentro del turno. Una ronda vigente por (punto, turno, número).
alter table public.franq_respuestas
  add column turno text check (turno in ('manana', 'tarde')),
  add column ronda smallint check (ronda between 1 and 6),
  add constraint franq_respuestas_turno_ronda check ((turno is null) = (ronda is null));
create unique index franq_respuestas_ronda on public.franq_respuestas (checklist_id, punto_id, turno, ronda)
  where corrige_id is null and ronda is not null;

-- 3. Turno en curso del día de operación: tarde desde la firma «Entrega» del medio turno (o del cambio de turno v1).
create function public.franq_turno_actual(p_company integer) returns text
language sql stable security definer set search_path = public, pg_temp as $$
  select case when exists (
    select 1 from public.franq_firmas f join public.franq_checklists c on c.id = f.checklist_id
    where c.company_id = p_company and c.dia = public.franq_dia_operacion(now())
      and c.seccion in ('medio', 'cambio') and f.tipo = 'entrega'
  ) then 'tarde' else 'manana' end
$$;
revoke all on function public.franq_turno_actual(integer) from public, anon;
grant execute on function public.franq_turno_actual(integer) to authenticated;

-- 4. Responder. Misma firma que la migración 79.
create or replace function public.franq_responder(p_company integer, p_seccion text, p_punto bigint, p_cumple boolean,
                                                  p_observacion text, p_barista bigint, p_dispositivo text,
                                                  p_motivo text default null, p_dato text default null) returns bigint
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  q record; v_checklist bigint; v_previa public.franq_respuestas; v_firmada boolean; v_id bigint;
  v_punto public.franq_plantilla_puntos;
  v_obs text := nullif(btrim(coalesce(p_observacion, '')), '');
  v_motivo text := nullif(btrim(coalesce(p_motivo, '')), '');
  v_dato text := nullif(btrim(coalesce(p_dato, '')), '');
  v_turno text; v_hechas integer; v_ultima timestamptz;
begin
  select * into q from public.franq_quien(p_company, p_barista);
  if p_cumple is null then raise exception 'Marca Sí o No.'; end if;
  if not p_cumple and char_length(coalesce(v_obs, '')) < 3 then
    raise exception 'Todo «No» se explica en Observaciones.' using errcode = 'P0001';
  end if;
  if char_length(coalesce(v_dato, '')) > 200 then
    raise exception 'El dato es demasiado largo (máximo 200 caracteres).' using errcode = 'P0001';
  end if;
  v_checklist := public.franq_checklist_hoy(p_company, p_seccion);
  select pt.* into v_punto from public.franq_plantilla_puntos pt
  join public.franq_checklists c on c.seccion_id = pt.seccion_id
  where c.id = v_checklist and pt.id = p_punto;
  if v_punto.id is null then
    raise exception 'El punto no pertenece a esta sección.';
  end if;
  if p_cumple and v_punto.dato is not null and v_dato is null then
    raise exception 'Anota %.', lower(v_punto.dato) using errcode = 'P0001';
  end if;
  -- Un registro a la vez por tarea: el segundo dispositivo espera y ve lo que guardó el primero.
  perform pg_advisory_xact_lock(hashtextextended('franq_respuesta:' || v_checklist || ':' || p_punto, 0));

  if v_punto.tipo = 'recurrente' and v_punto.veces_turno is not null then
    v_turno := public.franq_turno_actual(p_company);
    select count(*), max(registrado_en) into v_hechas, v_ultima from public.franq_respuestas
    where checklist_id = v_checklist and punto_id = p_punto and turno = v_turno and corrige_id is null;
    if v_hechas >= v_punto.veces_turno then
      raise exception 'Esta tarea ya se registró % veces en el turno de la %.', v_punto.veces_turno,
        case v_turno when 'manana' then 'mañana' else 'tarde' end using errcode = 'P0001';
    end if;
    if v_ultima is not null and now() < v_ultima + interval '30 minutes' then
      raise exception 'Ya se registró a las %; la siguiente vez se registra desde las %.',
        to_char(v_ultima at time zone 'America/Mexico_City', 'HH24:MI'),
        to_char((v_ultima + interval '30 minutes') at time zone 'America/Mexico_City', 'HH24:MI')
        using errcode = 'P0001';
    end if;
    insert into public.franq_respuestas (checklist_id, company_id, punto_id, cumple, observacion, dato, barista_id,
                                         nombre, registrado_por, sesion, dispositivo, turno, ronda)
    values (v_checklist, p_company, p_punto, p_cumple, v_obs, v_dato, q.o_barista, q.o_nombre, auth.uid(),
            auth.jwt()->>'session_id', left(p_dispositivo, 300), v_turno, v_hechas + 1)
    returning id into v_id;
    return v_id;
  end if;

  if v_punto.tipo = 'recurrente' then
    -- Ronda de la v2 (frecuencia en minutos o según demanda): cada ronda es un registro propio.
    insert into public.franq_respuestas (checklist_id, company_id, punto_id, cumple, observacion, dato, barista_id,
                                         nombre, registrado_por, sesion, dispositivo)
    values (v_checklist, p_company, p_punto, p_cumple, v_obs, v_dato, q.o_barista, q.o_nombre, auth.uid(),
            auth.jwt()->>'session_id', left(p_dispositivo, 300))
    returning id into v_id;
    return v_id;
  end if;

  select * into v_previa from public.franq_respuestas r
  where r.checklist_id = v_checklist and r.punto_id = p_punto
    and not exists (select 1 from public.franq_respuestas x where x.corrige_id = r.id)
  order by r.id desc limit 1;
  if v_previa.id is not null and v_previa.cumple = p_cumple
     and v_previa.observacion is not distinct from v_obs and v_previa.dato is not distinct from v_dato then
    return v_previa.id; -- sin cambios: no duplica el renglón
  end if;
  if v_previa.id is not null and q.o_rol = 'barista' then
    raise exception 'Esta tarea ya está registrada; si algo cambió, pide al gerente que la corrija.'
      using errcode = 'P0001';
  end if;
  v_firmada := exists (select 1 from public.franq_firmas where checklist_id = v_checklist);
  if v_firmada then
    if q.o_rol = 'barista' then
      raise exception 'La sección ya está firmada; pide al gerente que registre la corrección.' using errcode = 'P0001';
    end if;
    if char_length(coalesce(v_motivo, '')) < 3 then
      raise exception 'Escribe el motivo de la corrección.' using errcode = 'P0001';
    end if;
  end if;
  insert into public.franq_respuestas (checklist_id, company_id, punto_id, cumple, observacion, dato, barista_id,
                                       nombre, registrado_por, sesion, dispositivo, corrige_id, motivo)
  values (v_checklist, p_company, p_punto, p_cumple, v_obs, v_dato, q.o_barista, q.o_nombre, auth.uid(),
          auth.jwt()->>'session_id', left(p_dispositivo, 300), v_previa.id, v_motivo)
  returning id into v_id;
  return v_id;
end $$;

-- 5. Corregir: la corrección de una ronda conserva su turno y número. Misma firma que la migración 79.
create or replace function public.franq_corregir(p_respuesta bigint, p_cumple boolean, p_observacion text,
                                                 p_motivo text, p_dispositivo text, p_dato text default null)
returns bigint
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_previa public.franq_respuestas; v_id bigint; q record;
  v_obs text := nullif(btrim(coalesce(p_observacion, '')), '');
  v_motivo text := nullif(btrim(coalesce(p_motivo, '')), '');
  v_dato text := nullif(btrim(coalesce(p_dato, '')), '');
begin
  select * into v_previa from public.franq_respuestas where id = p_respuesta;
  if v_previa.id is null or not public.franq_es_gestor(v_previa.company_id) then
    raise exception 'Solo el gerente o el franquiciatario corrigen registros.' using errcode = '42501';
  end if;
  if exists (select 1 from public.franq_respuestas where corrige_id = v_previa.id) then
    raise exception 'Ese registro ya tiene una corrección; corrige el más reciente.' using errcode = 'P0001';
  end if;
  if p_cumple is null or (not p_cumple and char_length(coalesce(v_obs, '')) < 3) then
    raise exception 'Todo «No» se explica en Observaciones.' using errcode = 'P0001';
  end if;
  if char_length(coalesce(v_motivo, '')) < 3 then
    raise exception 'Escribe el motivo de la corrección.' using errcode = 'P0001';
  end if;
  if char_length(coalesce(v_dato, '')) > 200 then
    raise exception 'El dato es demasiado largo (máximo 200 caracteres).' using errcode = 'P0001';
  end if;
  select * into q from public.franq_quien(v_previa.company_id, null);
  insert into public.franq_respuestas (checklist_id, company_id, punto_id, cumple, observacion, dato, barista_id,
                                       nombre, registrado_por, sesion, dispositivo, corrige_id, motivo, turno, ronda)
  values (v_previa.checklist_id, v_previa.company_id, v_previa.punto_id, p_cumple, v_obs,
          coalesce(v_dato, v_previa.dato), null, q.o_nombre, auth.uid(), auth.jwt()->>'session_id',
          left(p_dispositivo, 300), v_previa.id, v_motivo, v_previa.turno, v_previa.ronda)
  returning id into v_id;
  return v_id;
end $$;

-- 6. Plantilla general v3: la v2 tal cual, salvo «Durante la operación» (cada tarea 2 veces por turno).
do $$
declare v_v2 bigint; v_v3 bigint; s record; v_seccion bigint;
begin
  select id into v_v2 from public.franq_plantillas where clave = 'turno' and company_id is null and version = 2;
  if v_v2 is null then raise exception 'No está la plantilla general v2.'; end if;
  update public.franq_plantillas set vigente = false where id = v_v2;
  insert into public.franq_plantillas (clave, company_id, version) values ('turno', null, 3) returning id into v_v3;
  for s in select * from public.franq_plantilla_secciones where plantilla_id = v_v2 order by orden loop
    insert into public.franq_plantilla_secciones (plantilla_id, clave, nombre, orden, firmas)
    values (v_v3, s.clave, s.nombre, s.orden, s.firmas) returning id into v_seccion;
    if s.clave = 'durante' then
      insert into public.franq_plantilla_puntos (seccion_id, orden, actividad, estandar, tipo, dato, veces_turno)
      select v_seccion, p.orden, p.actividad,
             regexp_replace(p.estandar, ';\s*(según demanda|según consumo|por lote o demanda|cada [^;]*)$', '')
               || '; 2 veces por turno',
             'recurrente', p.dato, 2
      from public.franq_plantilla_puntos p where p.seccion_id = s.id order by p.orden;
    else
      insert into public.franq_plantilla_puntos (seccion_id, orden, actividad, estandar, tipo, cada_min, margen_min,
                                                 dato, corte)
      select v_seccion, p.orden, p.actividad, p.estandar, p.tipo, p.cada_min, p.margen_min, p.dato, p.corte
      from public.franq_plantilla_puntos p where p.seccion_id = s.id order by p.orden;
    end if;
  end loop;
end $$;
