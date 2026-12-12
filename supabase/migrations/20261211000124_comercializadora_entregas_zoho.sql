-- Recepción en el portal → Zoho (spec docs/superpowers/specs/2026-12-11-recepcion-actualiza-zoho-design.md).
-- Cada recepción de un pedido a la Comercializadora deja UNA fila en la cola; la Edge Function zoho-entregas la toma,
-- busca la OV por su referencia (CMS####) y deja su paquete y envío entregados en Zoho. Solo esa función (service role)
-- escribe la cola; Comercializadora la lee para el aviso de Envíos.

create table public.com_zoho_entregas (
  id bigint generated always as identity primary key,
  recepcion_id bigint not null unique references public.franq_recepciones (id),
  company_id integer not null,
  pedido_id text not null,
  folio text,
  -- Día de la recepción en CDMX: fecha del paquete y del envío.
  fecha date not null,
  completo boolean not null,
  diferencias jsonb not null default '[]'::jsonb,
  -- pendiente → hecho (se escribió en Zoho) | sin_cambios (ya estaba entregado) | omitido (no aplica) | error (agotó
  -- los intentos; se avisa).
  estado text not null default 'pendiente'
    check (estado in ('pendiente', 'hecho', 'sin_cambios', 'omitido', 'error')),
  intentos integer not null default 0,
  proximo_intento timestamptz not null default now(),
  salesorder_id text,
  salesorder_number text,
  -- Lo que se hizo (o, en simulación, lo que se haría): [{tipo, ...}].
  acciones jsonb not null default '[]'::jsonb,
  motivo text,
  error text,
  avisado_at timestamptz,
  creado_at timestamptz not null default now(),
  actualizado_at timestamptz not null default now()
);
create index com_zoho_entregas_pendientes on public.com_zoho_entregas (proximo_intento) where estado = 'pendiente';

alter table public.com_zoho_entregas enable row level security;
revoke all on public.com_zoho_entregas from anon, authenticated;
grant all on public.com_zoho_entregas to service_role;
grant select on public.com_zoho_entregas to authenticated;
create policy lectura on public.com_zoho_entregas for select to authenticated using ((select public.com_puede_leer()));

-- La cola se llena en la misma transacción que la recepción: si la recepción se guarda, su pendiente también.
create function public.com_zoho_entrega_encolar() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into public.com_zoho_entregas (recepcion_id, company_id, pedido_id, folio, fecha, completo, diferencias)
  values (new.id, new.company_id, new.pedido_id, new.folio,
          (new.registrado_en at time zone 'America/Mexico_City')::date, new.completo, new.diferencias)
  on conflict (recepcion_id) do nothing;
  return new;
end $$;
revoke execute on function public.com_zoho_entrega_encolar() from public, anon, authenticated;

create trigger franq_recepciones_zoho after insert on public.franq_recepciones
  for each row execute function public.com_zoho_entrega_encolar();

-- Toma hasta p_limite pendientes vencidos y los aparta 15 minutos: si la recepción y el cron corren a la vez, cada fila
-- la procesa uno solo (sin esto, dos corridas podrían crear dos paquetes para la misma OV).
create function public.com_zoho_entregas_tomar(p_limite integer)
returns setof public.com_zoho_entregas
language sql security definer set search_path = public, pg_temp as $$
  update public.com_zoho_entregas e set proximo_intento = now() + interval '15 minutes'
  where e.id in (
    select id from public.com_zoho_entregas
    where estado = 'pendiente' and proximo_intento <= now()
    order by id limit greatest(1, least(p_limite, 100))
    for update skip locked)
  returning e.*;
$$;
revoke execute on function public.com_zoho_entregas_tomar(integer) from public, anon, authenticated;
grant execute on function public.com_zoho_entregas_tomar(integer) to service_role;

-- Reintentos cada 30 minutos. Se crea INACTIVO, como los demás jobs de Comercializadora: se activa después de
-- desplegar la función y de poner su token (ZOHO_ENTREGAS_REFRESH_TOKEN). La recepción también la llama al momento.
do $$
declare
  j record;
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron')
     and exists (select 1 from pg_roles where rolname = 'supabase_admin') then
    perform cron.schedule('zoho-entregas', '17,47 * * * *', $c$ select public.com_invocar('zoho-entregas') $c$);
    for j in select jobid from cron.job where jobname = 'zoho-entregas' loop
      perform cron.alter_job(j.jobid, active := false);
    end loop;
  end if;
end $$;
