-- 143. Cierres en Rappi con su apertura (docs/rappi-portal/08): la alarma de Nivel de servicio dura hasta que la tienda
-- vuelve a encender y queda el historial. Solo lectura: no cambia tablas ni funciones existentes.
--
-- Un cierre va desde la primera foto cerrada dentro de su horario hasta la siguiente foto ACTIVE. Si llega la hora normal
-- de cierre (o cambia el motivo) sin que haya encendido, sigue siendo el mismo cierre. El cierre normal del día («fuera
-- de horario») no cuenta por sí solo. `minutos` suma solo lo cerrado dentro de su horario, según Rappi.

create function public.sucursales_rappi_cierres_base(p_companias integer[], p_desde date) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_ini timestamptz := p_desde::timestamp at time zone 'America/Mexico_City';
begin
  if p_desde is null or p_desde < (now() at time zone 'America/Mexico_City')::date - 31 then
    raise exception 'Periodo inválido (máximo 31 días).';
  end if;
  return coalesce((
    with tiendas as (
      -- Desde su última ACTIVE antes del periodo: así un cierre que venía de antes conserva su inicio.
      select t.rappi_tienda_id, t.company_id, t.canal,
        coalesce((select max(a.desde) from public.rappi_conectividad a
          where a.rappi_tienda_id = t.rappi_tienda_id and a.estado = 'ACTIVE' and a.desde < v_ini), '-infinity') as inicio
      from public.rappi_tiendas t
      where t.activa and t.company_id = any (coalesce(p_companias, '{}'))),
    tramos as (
      select t.rappi_tienda_id, t.company_id, t.canal, c.estado, c.motivo, c.desde, c.visto, c.hasta,
        coalesce(c.motivo, '') ~* 'fuera de horario|out of regular hours' as fuera,
        count(*) filter (where c.estado = 'ACTIVE')
          over (partition by c.rappi_tienda_id order by c.desde, c.id) as grupo
      from tiendas t
      join public.rappi_conectividad c on c.rappi_tienda_id = t.rappi_tienda_id and c.desde >= t.inicio),
    cierres as (
      select rappi_tienda_id, company_id, canal,
        (array_agg(estado order by desde desc) filter (where not fuera))[1] as estado,
        (array_agg(motivo order by desde desc) filter (where not fuera))[1] as motivo,
        min(desde) filter (where not fuera) as desde,
        case when bool_or(hasta is null) then null else max(hasta) end as hasta,
        round(sum(extract(epoch from coalesce(hasta, visto) - desde)) filter (where not fuera) / 60)::integer as minutos,
        coalesce(bool_or(fuera and hasta is null), false) as fuera_ahora
      from tramos
      where estado <> 'ACTIVE'
      group by rappi_tienda_id, company_id, canal, grupo
      having bool_or(not fuera))
    select jsonb_agg(jsonb_build_object('tienda', rappi_tienda_id, 'company_id', company_id, 'canal', canal,
        'estado', estado, 'motivo', motivo, 'desde', desde, 'hasta', hasta, 'minutos', minutos,
        'fuera_ahora', fuera_ahora) order by desde desc, rappi_tienda_id)
    from cierres
    where hasta is null or hasta >= v_ini), '[]');
end $$;

create function public.sucursales_rappi_cierres(p_companias integer[], p_desde date) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  return public.sucursales_rappi_cierres_base(
    array(select c from unnest(coalesce(p_companias, '{}')) c where public.sucursales_acceso(c)), p_desde);
end $$;

create function public.sucursales_ciudad_rappi_cierres(p_ciudad text, p_companias integer[], p_desde date)
returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_ciudad integer[] := public.sucursales_ciudad_companias(p_ciudad);
begin
  return public.sucursales_rappi_cierres_base(
    array(select c from unnest(coalesce(p_companias, '{}')) c where c = any (v_ciudad)), p_desde);
end $$;

revoke all on function public.sucursales_rappi_cierres_base(integer[], date) from public, anon, authenticated;
grant execute on function public.sucursales_rappi_cierres_base(integer[], date) to service_role;
revoke all on function public.sucursales_rappi_cierres(integer[], date),
  public.sucursales_ciudad_rappi_cierres(text, integer[], date) from public, anon;
grant execute on function public.sucursales_rappi_cierres(integer[], date),
  public.sucursales_ciudad_rappi_cierres(text, integer[], date) to authenticated;
