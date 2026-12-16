-- Tablero de ciudad · Ventas · «Venta por producto» (docs/sucursales/19): cuánto se vendió de UN producto en cada
-- sucursal de la ciudad, con los productos que guarda el corte en sucursales_resumen_dia.productos (migración 37:
-- [[clave, codigo, nombre, {origen: [lineas, importe_cent]}]], la identidad de metricas.productos). No lee pedidos ni
-- abre tablas: mismo acceso que las demás sucursales_ciudad_* (módulo Sucursales, migración 99).
--
-- Ventanas (las arma la ruta con las reglas del tablero, lib/sucursales/tablero-fechas.ts):
--   p_desde..p_hasta           lo que se ve (hoy, un día o un rango; hasta 120 días).
--   p_comp_desde..p_comp_hasta la parte de lo que se ve que se compara (sin los días en curso).
--   p_base_desde..p_base_hasta contra qué se compara (el mismo día de la semana anterior o los días justo antes).
-- Sin comparación, las cuatro van en null. p_clave null = el producto de más importe de lo que se ve.

create function public.sucursales_ciudad_producto(
  p_ciudad text,
  p_desde date,
  p_hasta date,
  p_clave text default null,
  p_comp_desde date default null,
  p_comp_hasta date default null,
  p_base_desde date default null,
  p_base_hasta date default null
) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v integer[] := public.sucursales_ciudad_companias(p_ciudad);
  v_clave text := p_clave;
  v_comparar boolean := p_comp_desde is not null;
  v_productos jsonb;
begin
  if p_desde is null or p_hasta is null or p_desde > p_hasta or p_hasta - p_desde > 119 then
    raise exception 'Periodo inválido (máximo 120 días).';
  end if;
  if num_nonnulls(p_comp_desde, p_comp_hasta, p_base_desde, p_base_hasta) not in (0, 4) then
    raise exception 'Comparación incompleta.';
  end if;
  if v_comparar and (p_comp_desde > p_comp_hasta or p_comp_desde < p_desde or p_comp_hasta > p_hasta
      or p_base_desde > p_base_hasta or p_base_hasta - p_base_desde > 119) then
    raise exception 'Comparación inválida.';
  end if;
  if length(p_clave) > 300 then
    raise exception 'Producto inválido.';
  end if;

  -- Lo que se ve, por producto y origen (para buscar y para la participación): el mismo cálculo que «Lo más vendido»
  -- (sucursales_tablero_periodo_base, migración 99), en una sola pasada. Sin clave, el producto de más importe.
  with e as materialized (
    select r.company_id, p
    from public.sucursales_resumen_dia r, jsonb_array_elements(r.productos) p
    where r.company_id = any(v) and r.fecha between p_desde and p_hasta),
  x as (
    select e.p->>0 clave, min(e.p->>1) codigo, mode() within group (order by e.p->>2) nombre, o.key origen,
      sum((o.value->>0)::bigint) lineas, sum((o.value->>1)::bigint) importe_cent
    from e, jsonb_each(e.p->3) o
    group by 1, 4),
  -- En cuántas sucursales se vendió, con cualquier origen.
  n as (select e.p->>0 clave, count(distinct e.company_id) sucursales from e group by 1)
  select coalesce(jsonb_agg(jsonb_build_object('clave', x.clave, 'codigo', x.codigo, 'nombre', x.nombre,
        'origen', x.origen, 'lineas', x.lineas, 'importe_cent', x.importe_cent, 'sucursales', n.sucursales)
        order by x.importe_cent desc, x.clave, x.origen), '[]'),
    coalesce(v_clave, (select clave from x group by clave order by sum(importe_cent) desc, clave limit 1))
  into v_productos, v_clave
  from x join n using (clave);

  return jsonb_build_object(
    'clave', v_clave,
    'productos', v_productos,
    -- Días guardados por sucursal (sin renglón = sin datos, nunca cero). Para comparar solo cuentan los días ya cerrados
    -- (corte_segundo = 86400): el de ayer queda a medias hasta el corte de las 5:30.
    'dias', coalesce((select jsonb_agg(jsonb_build_object('company_id', c,
        'dias', (select count(*) from public.sucursales_resumen_dia r
          where r.company_id = c and r.fecha between p_desde and p_hasta),
        'incompletos', (select count(*) from public.sucursales_resumen_dia r
          where r.company_id = c and r.fecha between p_desde and p_hasta and not r.completa),
        'comp', case when v_comparar then (select count(*) from public.sucursales_resumen_dia r
          where r.company_id = c and r.fecha between p_comp_desde and p_comp_hasta and r.corte_segundo >= 86400) end,
        'base', case when v_comparar then (select count(*) from public.sucursales_resumen_dia r
          where r.company_id = c and r.fecha between p_base_desde and p_base_hasta and r.corte_segundo >= 86400) end)
        order by c)
      from unnest(v) c), '[]'),
    -- El producto elegido por sucursal, día y origen en las tres ventanas.
    'lineas', coalesce((select jsonb_agg(jsonb_build_object('company_id', company_id, 'fecha', fecha,
        'origen', origen, 'lineas', lineas, 'importe_cent', importe_cent) order by fecha, company_id, origen)
      from (
        select r.company_id, r.fecha, o.key origen, sum((o.value->>0)::bigint) lineas,
          sum((o.value->>1)::bigint) importe_cent
        from public.sucursales_resumen_dia r, jsonb_array_elements(r.productos) p, jsonb_each(p->3) o
        where r.company_id = any(v) and p->>0 = v_clave
          and (r.fecha between p_desde and p_hasta
            or (v_comparar and r.fecha between p_base_desde and p_base_hasta))
        group by 1, 2, 3) l), '[]'));
end $$;

revoke all on function public.sucursales_ciudad_producto(text, date, date, text, date, date, date, date)
  from public, anon;
grant execute on function public.sucursales_ciudad_producto(text, date, date, text, date, date, date, date)
  to authenticated;
