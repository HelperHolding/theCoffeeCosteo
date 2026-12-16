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

  if v_clave is null then
    select p->>0 into v_clave
    from public.sucursales_resumen_dia r, jsonb_array_elements(r.productos) p, jsonb_each(p->3) o
    where r.company_id = any(v) and r.fecha between p_desde and p_hasta
    group by 1 order by sum((o.value->>1)::bigint) desc, 1 limit 1;
  end if;

  return jsonb_build_object(
    'clave', v_clave,
    -- Lo que se ve, por producto y origen (para buscar y para la participación): igual que «Lo más vendido».
    'productos', coalesce((select jsonb_agg(jsonb_build_object('clave', clave, 'codigo', codigo, 'nombre', nombre,
        'origen', origen, 'lineas', lineas, 'importe_cent', importe_cent, 'sucursales', sucursales)
        order by importe_cent desc, clave, origen)
      from (
        select x.*, n.sucursales
        from (
          select p->>0 clave, min(p->>1) codigo, mode() within group (order by p->>2) nombre, o.key origen,
            sum((o.value->>0)::bigint) lineas, sum((o.value->>1)::bigint) importe_cent
          from public.sucursales_resumen_dia r, jsonb_array_elements(r.productos) p, jsonb_each(p->3) o
          where r.company_id = any(v) and r.fecha between p_desde and p_hasta
          group by 1, 4) x
        join (
          select p->>0 clave, count(distinct r.company_id) sucursales
          from public.sucursales_resumen_dia r, jsonb_array_elements(r.productos) p
          where r.company_id = any(v) and r.fecha between p_desde and p_hasta
          group by 1) n using (clave)) y), '[]'),
    -- Días guardados por sucursal en cada ventana (sin renglón = sin datos, nunca cero).
    'dias', coalesce((select jsonb_agg(jsonb_build_object('company_id', c,
        'dias', (select count(*) from public.sucursales_resumen_dia r
          where r.company_id = c and r.fecha between p_desde and p_hasta),
        'incompletos', (select count(*) from public.sucursales_resumen_dia r
          where r.company_id = c and r.fecha between p_desde and p_hasta and not r.completa),
        'comp', case when v_comparar then (select count(*) from public.sucursales_resumen_dia r
          where r.company_id = c and r.fecha between p_comp_desde and p_comp_hasta) end,
        'base', case when v_comparar then (select count(*) from public.sucursales_resumen_dia r
          where r.company_id = c and r.fecha between p_base_desde and p_base_hasta) end) order by c)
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
