-- Listas por sucursal de Costeo: el precio REAL que cobra cada sucursal, según la API del POS.
-- No toca precios de lista (producto_tamanos, precio_canal_manual): Costeo solo los compara.

-- 1. El corte guarda, por día y sucursal, cuántas líneas se cobraron a cada precio:
--    {código: {origen: {"b": {centavos: líneas}, "l": {centavos: líneas}}}} (b = precio base, l = cargo de «Large»).
--    Los días anteriores quedan en null hasta que se vuelvan a cortar.
alter table public.sucursales_resumen_dia add column precios jsonb;

-- 2. Último día con venta (dentro del periodo) de cada código, por sucursal, origen y tipo, con su histograma.
--    Solo roles de Costeo; la tabla sigue cerrada a authenticated (migración 37).
create function public.costeo_precios_reales(p_desde date, p_hasta date, p_companias integer[] default null)
returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not public.tiene_rol('compras', 'operaciones', 'finanzas', 'admin') then
    raise exception 'Sin acceso a Costeo.' using errcode = '42501';
  end if;
  if p_desde is null or p_hasta is null or p_desde > p_hasta or p_hasta - p_desde > 59 then
    raise exception 'Periodo inválido (máximo 60 días).';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('c', company_id, 'k', codigo, 'o', origen, 't', tipo, 'f', fecha, 'h', h)
      order by company_id, codigo, origen, tipo)
    from (
      select distinct on (r.company_id, c.key, o.key, t.key)
        r.company_id, c.key codigo, o.key origen, t.key tipo, r.fecha, t.value h
      from public.sucursales_resumen_dia r,
        jsonb_each(r.precios) c,
        jsonb_each(c.value) o,
        jsonb_each(o.value) t
      where r.precios is not null
        and r.fecha between p_desde and p_hasta
        and (p_companias is null or r.company_id = any(p_companias))
        and t.key in ('b', 'l')
        and t.value <> '{}'::jsonb
      order by r.company_id, c.key, o.key, t.key, r.fecha desc
    ) u), '[]'::jsonb);
end $$;

revoke execute on function public.costeo_precios_reales(date, date, integer[]) from public, anon;
grant execute on function public.costeo_precios_reales(date, date, integer[]) to authenticated;
