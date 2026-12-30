-- 147. Periodos rápidos de una sucursal (Esta semana, Este mes, Mes anterior, Este año; docs/sucursales/16). Solo lee:
-- no cambia tablas ni funciones existentes.
--
-- Los días cerrados salen de lo que guarda el corte, no de la API del POS: un año serían cientos de consultas por clic.
-- El día en curso lo suma el portal con la API. Fuentes: sucursales_resumen_dia (venta, horas y productos), bi_lineas
-- 'pos' (formas de pago) y, donde ese día no hay Rappi del portal, el Rappi de Zoho del BI, igual que la migración 144.
--
-- p_detalle = false (el periodo con el que se compara) solo trae días y horas.
create function public.sucursales_periodo(p_company integer, p_desde date, p_hasta date, p_detalle boolean default true)
returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not public.sucursales_acceso(p_company) then
    return null;
  end if;
  if p_desde is null or p_hasta is null or p_desde > p_hasta or p_hasta - p_desde > 366 then
    raise exception 'Periodo inválido (máximo un año).';
  end if;
  return (
    -- Solo días cerrados y leídos completos; los demás se devuelven en `abiertos` y nunca cuentan como cero.
    with r as materialized (
      select d.fecha, d.origenes, d.horas, d.productos
      from public.sucursales_resumen_dia d
      where d.company_id = p_company and d.fecha between p_desde and p_hasta and d.corte_segundo = 86400 and d.completa),
    z as materialized (
      select l.fecha, l.pedido, l.hora, l.nombre, coalesce(l.importe_neto_cent, l.importe_cent) as cent
      from public.bi_lineas l
      join r on r.fecha = l.fecha and not r.origenes ? 'rappi'
      where l.fuente = 'zoho_rappi' and l.company_id = p_company and l.fecha between p_desde and p_hasta
        and not exists (select 1 from public.bi_cargas k where k.fuente = 'pos' and k.company_id = p_company
          and k.fecha = l.fecha and k.rappi_en_pos)),
    dias as (
      select r.fecha, o.key as origen, (o.value->>'pedidos')::bigint as pedidos,
        (o.value->>'venta_cent')::bigint as venta, (o.value->>'descuento_cent')::bigint as descuento,
        (o.value->>'lineas')::bigint as lineas
      from r, jsonb_each(r.origenes) o
      union all
      select z.fecha, 'rappi', count(distinct z.pedido), sum(z.cent)::bigint, 0, count(*) from z group by 1),
    horas as (
      select h.key as origen, (n.i - 1)::integer as hora, sum(n.v::bigint) as pedidos,
        sum((h.value->1->>(n.i - 1)::integer)::bigint) as venta
      from r, jsonb_each(r.horas) h, jsonb_array_elements_text(h.value->0) with ordinality n(v, i)
      group by 1, 2
      union all
      select 'rappi', z.hora, count(distinct (z.fecha, z.pedido)), sum(z.cent)::bigint from z group by 2),
    productos as (
      select p.value->>0 as clave, p.value->>1 as codigo, p.value->>2 as nombre, o.key as origen,
        sum((o.value->>0)::bigint) as lineas, sum((o.value->>1)::bigint) as importe
      from r, jsonb_array_elements(r.productos) p, jsonb_each(p.value->3) o
      where p_detalle
      group by 1, 2, 3, 4
      union all
      -- El Rappi de Zoho no trae código: el portal lo une por nombre.
      select null, null, z.nombre, 'rappi', count(*), sum(z.cent)::bigint from z where p_detalle group by 3),
    pagos as (
      select l.canal as origen, l.metodo_pago as metodo, count(distinct (l.fecha, l.pedido)) as pedidos,
        sum(l.importe_cent)::bigint as venta
      from public.bi_lineas l join r on r.fecha = l.fecha
      where p_detalle and l.fuente = 'pos' and l.company_id = p_company and l.fecha between p_desde and p_hasta
      group by 1, 2
      union all
      select 'rappi', 'RAPPI', count(distinct (z.fecha, z.pedido)), sum(z.cent)::bigint
      from z where p_detalle having count(*) > 0)
    select jsonb_build_object(
      -- Primer día guardado de la sucursal: antes de él no hay historial (no es que no vendiera).
      'primera', (select min(d.fecha) from public.sucursales_resumen_dia d where d.company_id = p_company),
      'abiertos', coalesce((select jsonb_agg(g.d::date order by g.d)
        from generate_series(p_desde::timestamp, p_hasta::timestamp, interval '1 day') g(d)
        where not exists (select 1 from r where r.fecha = g.d::date)), '[]'),
      -- Último día con Rappi de Zoho: ese no trae descuentos.
      'rappi_zoho', (select max(z.fecha) from z),
      'dias', coalesce((select jsonb_agg(jsonb_build_array(d.fecha, d.origen, d.pedidos, d.venta, d.descuento, d.lineas)
        order by d.fecha, d.origen) from dias d), '[]'),
      'horas', coalesce((select jsonb_agg(jsonb_build_array(h.origen, h.hora, h.pedidos, h.venta)
        order by h.origen, h.hora) from (select origen, hora, sum(pedidos) as pedidos, sum(venta) as venta
          from horas group by 1, 2) h where h.pedidos > 0), '[]'),
      'productos', coalesce((select jsonb_agg(jsonb_build_array(p.clave, p.codigo, p.nombre, p.origen, p.lineas,
        p.importe) order by p.importe desc, p.nombre, p.origen) from productos p), '[]'),
      'pagos', coalesce((select jsonb_agg(jsonb_build_array(g.origen, g.metodo, g.pedidos, g.venta)
        order by g.origen, g.metodo) from (select origen, metodo, sum(pedidos) as pedidos, sum(venta) as venta
          from pagos group by 1, 2) g), '[]')));
end $$;

revoke all on function public.sucursales_periodo(integer, date, date, boolean) from public, anon;
grant execute on function public.sucursales_periodo(integer, date, date, boolean) to authenticated;
