-- HD-5, puntos 2 y 3: fecha de apertura de cada sucursal y venta por sucursal y producto de un periodo, para el
-- Directorio de Sucursales. Solo lectura y solo de las sucursales que el usuario ya ve (sucursales_acceso, igual que
-- sucursales_tablero_meses). No abre tablas.

-- bi_tiendas.fecha_apertura: solo la fecha; lo demás del BI sigue cerrado.
create function public.sucursales_aperturas(p_companias integer[])
returns table (company_id integer, fecha date)
language sql stable security definer set search_path = public, pg_temp as $$
  select t.company_id, t.fecha_apertura
  from public.bi_tiendas t
  where t.company_id = any (coalesce(p_companias, '{}')) and t.fecha_apertura is not null
    and public.sucursales_acceso(t.company_id)
$$;

-- Productos que guarda el corte en sucursales_resumen_dia.productos (migración 37:
-- [[clave, codigo, nombre, {origen: [lineas, importe_cent]}]]), sumados por sucursal, producto y origen.
--   productos: [company_id, codigo, nombre, origen, lineas, importe_cent]
--   dias:      [company_id, días guardados, días a medias, venta_cent del periodo]  (sin renglón = sin datos, no cero)
create function public.sucursales_venta_producto(p_companias integer[], p_desde date, p_hasta date) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v integer[] := array(select distinct c from unnest(coalesce(p_companias, '{}')) c where public.sucursales_acceso(c));
begin
  if p_desde is null or p_hasta is null or p_desde > p_hasta or p_hasta - p_desde > 119 then
    raise exception 'Periodo inválido (máximo 120 días).';
  end if;
  return jsonb_build_object(
    'productos', coalesce((
      select jsonb_agg(jsonb_build_array(x.company_id, x.codigo, x.nombre, x.origen, x.lineas, x.importe_cent)
        order by x.company_id, x.clave, x.origen)
      from (
        select r.company_id, p->>0 as clave, min(p->>1) as codigo, mode() within group (order by p->>2) as nombre,
          o.key as origen, sum((o.value->>0)::bigint) as lineas, sum((o.value->>1)::bigint) as importe_cent
        from public.sucursales_resumen_dia r, jsonb_array_elements(r.productos) p, jsonb_each(p->3) o
        where r.company_id = any (v) and r.fecha between p_desde and p_hasta
        group by 1, 2, 5) x), '[]'),
    'dias', coalesce((
      select jsonb_agg(jsonb_build_array(d.company_id, d.dias, d.a_medias, d.venta_cent) order by d.company_id)
      from (
        select r.company_id, count(*) as dias,
          count(*) filter (where not r.completa or r.corte_segundo < 86400) as a_medias,
          coalesce(sum((select sum((o.value->>'venta_cent')::bigint) from jsonb_each(r.origenes) o)), 0) as venta_cent
        from public.sucursales_resumen_dia r
        where r.company_id = any (v) and r.fecha between p_desde and p_hasta
        group by 1) d), '[]'));
end $$;

revoke all on function public.sucursales_aperturas(integer[]), public.sucursales_venta_producto(integer[], date, date)
  from public, anon;
grant execute on function public.sucursales_aperturas(integer[]),
  public.sucursales_venta_producto(integer[], date, date) to authenticated;
