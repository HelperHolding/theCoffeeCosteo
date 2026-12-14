-- Migración 126: hora en que se contó cada insumo (Carlos, 2026-12-14: el inventario se puede hacer a cualquier hora).
-- Existencias descuenta solo lo vendido DESPUÉS de contar. La hora de guardado (registrado_en) no sirve: un inventario
-- semanal toma horas y se guarda al final, y un conteo de apertura se puede guardar ya con la tienda vendiendo.
--
-- 1. franq_conteos.contado_en: la hora en que se capturó la cantidad en el dispositivo. Nula en los conteos anteriores
--    (vale registrado_en, como antes).
-- 2. franq_contar acepta `contado_en` (ISO) en cada renglón y `enviado_en` (la hora del dispositivo al guardar): la
--    diferencia contra now() corrige el reloj del dispositivo (si es de más de 12 h, no se confía y vale now()). Ya
--    corregida, solo vale si cae en el mismo día de operación y no después de ahora; si no, la hora de guardado.
-- 3. Un recuento con la MISMA cantidad (se volvió a guardar todo para corregir otro renglón) conserva la hora del
--    conteo que corrige: corregir un dedazo no mueve la hora del resto.

alter table public.franq_conteos add column contado_en timestamptz;
comment on column public.franq_conteos.contado_en is
  'Hora en que se capturó la cantidad en el dispositivo (mismo día de operación). Nula: vale registrado_en.';

create or replace function public.franq_contar(p_company integer, p_momento text, p_conteos jsonb, p_barista bigint,
                                               p_dispositivo text) returns integer
language plpgsql security definer set search_path = public, pg_temp as $$
declare q record; v_dia date := public.franq_dia_operacion(now()); e jsonb; v_insumo bigint; v_cant numeric;
  v_previo bigint; v_n integer := 0; v_faltan integer; v_en timestamptz; v_desfase interval; v_env timestamptz;
  v_previo_cant numeric; v_previo_en timestamptz;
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
    -- Hora de captura, corregida por el desfase del reloj del dispositivo (enviado_en vs now()); solo si queda en el
    -- mismo día de operación y no en el futuro. Con zona explícita (Z u offset): sin ella no se sabe de dónde es.
    v_en := null;
    v_desfase := interval '0';
    if e ? 'enviado_en' and not coalesce(jsonb_typeof(e->'enviado_en') = 'string'
       and e->>'enviado_en' ~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}(:?\d{2})?)$', false) then
      v_desfase := null; -- viene pero no se entiende: no se confía en la hora del dispositivo
    elsif jsonb_typeof(e->'enviado_en') = 'string' then
      begin
        v_env := (e->>'enviado_en')::timestamptz;
        v_desfase := now() - v_env;
      exception when others then
        v_desfase := null;
      end;
      if v_desfase is not null and abs(extract(epoch from v_desfase)) > 12 * 3600 then v_desfase := null; end if;
    end if;
    if v_desfase is not null and jsonb_typeof(e->'contado_en') = 'string'
       and e->>'contado_en' ~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}(:?\d{2})?)$' then
      begin
        v_en := (e->>'contado_en')::timestamptz + v_desfase;
      exception when others then
        v_en := null;
      end;
      if v_en is not null
         and (v_en > now() + interval '1 minute' or public.franq_dia_operacion(v_en) <> v_dia) then
        v_en := null;
      end if;
    end if;
    select c.id, c.cantidad, c.contado_en into v_previo, v_previo_cant, v_previo_en
    from public.franq_conteos c
    where c.company_id = p_company and c.dia = v_dia and c.momento = p_momento and c.insumo_id = v_insumo
      and not exists (select 1 from public.franq_conteos x where x.corrige_id = c.id)
    order by c.id desc limit 1;
    -- Misma cantidad que el conteo que corrige: se conserva su hora (no se volvió a contar ese renglón).
    -- (Solo si ese conteo trae hora de captura: uno de antes de la 126 vale desde el inicio del día y no se hereda.)
    if v_previo is not null and v_previo_cant = v_cant and v_previo_en is not null then v_en := v_previo_en; end if;
    insert into public.franq_conteos (company_id, dia, momento, insumo_id, cantidad, barista_id, nombre, registrado_por,
                                      sesion, dispositivo, corrige_id, contado_en)
    values (p_company, v_dia, p_momento, v_insumo, v_cant, q.o_barista, q.o_nombre, auth.uid(),
            auth.jwt()->>'session_id', left(p_dispositivo, 300), v_previo, least(coalesce(v_en, now()), now()));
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
