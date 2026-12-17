-- Franquiciatarios · el P&L ya no lo ve la gerencia (Carlos, 2026-12-17): solo el franquiciatario y el admin.
-- La pantalla «P&L y metas» responde 404 a gerente y baristas; aquí se cierra lo mismo en la base: los gastos fijos
-- (renta, nómina, regalías…) solo los leen y capturan el franquiciatario de la sucursal y el admin del módulo.
-- Los gastos de caja (franq_gastos) no cambian: la gerencia los sigue registrando en Caja.

create function public.franq_companias_franquiciatario() returns integer[]
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(array_agg(fm.company_id), '{}') from public.franq_miembros fm
  where public.franq_tiene_modulo() and fm.user_id = auth.uid() and fm.activo and fm.rol = 'franquiciatario'
$$;
revoke all on function public.franq_companias_franquiciatario() from public, anon;
grant execute on function public.franq_companias_franquiciatario() to authenticated;

drop policy lectura on public.franq_gastos_fijos;
create policy lectura on public.franq_gastos_fijos for select to authenticated
  using ((select public.franq_es_admin())
         or company_id = any ((select public.franq_companias_franquiciatario())::integer[]));

-- Capturar (o recapturar) un gasto fijo del mes: solo franquiciatario o admin; hasta el mes siguiente al actual.
create or replace function public.franq_gasto_fijo(p_company integer, p_mes date, p_concepto text, p_monto numeric,
                                        p_nota text) returns bigint
language plpgsql security definer set search_path = public, pg_temp as $$
declare q record; v_id bigint; v_mes date := date_trunc('month', p_mes)::date;
begin
  if not coalesce(public.franq_rol(p_company) in ('admin', 'franquiciatario'), false) then
    raise exception 'Solo el franquiciatario captura los gastos fijos.' using errcode = '42501';
  end if;
  select * into q from public.franq_quien(p_company, null);
  if p_mes is null or v_mes > (date_trunc('month', public.franq_dia_operacion(now())) + interval '1 month')::date
     or v_mes < date '2024-01-01' then
    raise exception 'Mes inválido.' using errcode = 'P0001';
  end if;
  if p_concepto not in ('renta', 'nomina', 'energia', 'servicios', 'pos', 'suscripciones', 'regalias', 'marketing',
                        'mantenimiento', 'otros') then
    raise exception 'Concepto inválido.' using errcode = 'P0001';
  end if;
  if p_monto is null or p_monto < 0 or p_monto > 10000000 then
    raise exception 'Escribe el monto (de 0 en adelante).' using errcode = 'P0001';
  end if;
  insert into public.franq_gastos_fijos (company_id, mes, concepto, monto, nota, nombre, registrado_por)
  values (p_company, v_mes, p_concepto, round(p_monto, 2), nullif(btrim(coalesce(p_nota, '')), ''), q.o_nombre,
          auth.uid())
  returning id into v_id;
  return v_id;
end $$;
