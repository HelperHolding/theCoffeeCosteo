-- Números de las sucursales que acaban de abrir (auditoría del 2026-12-22). Una sucursal que aún no abría se comparaba
-- como si hubiera vendido cero. Las funciones salen de su versión en producción (2026-12-22) y solo cambia lo anotado
-- en cada una. No borra ni modifica datos: los cálculos guardados se rehacen aparte, con OK.
--
-- 1. Disponibilidad de Rappi: los días antes de que la tienda se active en Rappi no cuentan.
-- 2. Consumo contra el periodo anterior: solo sucursales que ya habían abierto al empezar ese periodo.
-- 3. Metas diarias: desde el día real de apertura.
-- 4. Ranking de productos del BI: un producto es un renglón, traiga o no su código la línea del POS.

-- 1. Rappi guarda 0 % de disponibilidad en los días previos a activar la tienda. Esta vista deja esos días sin dato
--    (null: no entran al promedio). Cuentan desde que se activa: el primer día con disponibilidad o pedidos en Rappi ya
--    abierta la sucursal (bi_tiendas.fecha_apertura; una prueba en Rappi antes de abrir no la activa). Una tienda que
--    NUNCA se ha activado, de una sucursal ya abierta, sigue contando en 0 %: sacarla es decisión de Carlos (hoy 3 Turbo:
--    520, 608 y 610). El resto de las columnas no cambia. Es para las funciones de lectura y el panel (service_role); el
--    portal no la lee directo.
create view public.rappi_servicio_activo with (security_invoker = true) as
select d.rappi_tienda_id, d.fecha, d.pedidos, d.rech_cbpi, d.rech_cbpr, d.rech_tienda_cerrada, d.rech_sin_stock,
  d.rech_demora, d.finalizados, d.recl_mal_estado, d.recl_faltante, d.recl_incorrecto,
  case when d.fecha >= coalesce(greatest(a.desde, b.fecha_apertura), d.fecha) then d.disponibilidad end as disponibilidad,
  case when d.fecha >= coalesce(greatest(a.desde, b.fecha_apertura), d.fecha) then d.indisponibilidad end as indisponibilidad,
  d.cocina_pedidos, d.cocina_demorada,
  case when d.fecha >= coalesce(greatest(a.desde, b.fecha_apertura), d.fecha) then d.sin_disp_minutos end as sin_disp_minutos,
  d.espera_repartidor, d.leido_en
from public.rappi_servicio_dia d
left join (
  select x.rappi_tienda_id, min(x.fecha) as desde
  from public.rappi_servicio_dia x
  join public.rappi_tiendas xt on xt.rappi_tienda_id = x.rappi_tienda_id
  left join public.bi_tiendas xb on xb.company_id = xt.company_id
  where (x.disponibilidad > 0 or x.pedidos > 0) and (xb.fecha_apertura is null or x.fecha >= xb.fecha_apertura)
  group by x.rappi_tienda_id) a on a.rappi_tienda_id = d.rappi_tienda_id
left join public.rappi_tiendas t on t.rappi_tienda_id = d.rappi_tienda_id
left join public.bi_tiendas b on b.company_id = t.company_id;
revoke all on public.rappi_servicio_activo from public, anon, authenticated;
grant select on public.rappi_servicio_activo to service_role;

-- Los tres lectores: igual que antes, leyendo la vista.
CREATE OR REPLACE FUNCTION public.sucursales_servicio_nacional_base(p_companias integer[], p_desde date, p_hasta date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_permitidas integer[];
begin
  if p_desde > p_hasta or p_hasta - p_desde > 61 then
    raise exception 'Periodo inválido (máximo 62 días).';
  end if;
  v_permitidas := coalesce(p_companias, '{}');
  return jsonb_build_object(
    'tiendas', coalesce((select jsonb_agg(jsonb_build_object('id', rappi_tienda_id, 'company_id', company_id,
        'nombre', nombre, 'canal', canal) order by company_id, canal)
      from public.rappi_tiendas where company_id = any (v_permitidas) and activa), '[]'),
    -- Sumas por tienda en el periodo (mismas claves que SumaServicio en lib/sucursales/servicio.ts).
    'por_tienda', coalesce((select jsonb_agg(to_jsonb(x)) from (
      select d.rappi_tienda_id as tienda, count(*) as dias, sum(coalesce(d.pedidos, 0)) as pedidos,
        sum(coalesce(d.rech_cbpi, 0)) as rech_cbpi, sum(coalesce(d.rech_cbpr, 0)) as rech_cbpr,
        sum(coalesce(d.rech_tienda_cerrada, 0)) as rech_tienda_cerrada,
        sum(coalesce(d.rech_sin_stock, 0)) as rech_sin_stock, sum(coalesce(d.rech_demora, 0)) as rech_demora,
        sum(coalesce(d.finalizados, 0)) as finalizados, sum(coalesce(d.recl_mal_estado, 0)) as recl_mal_estado,
        sum(coalesce(d.recl_faltante, 0)) as recl_faltante, sum(coalesce(d.recl_incorrecto, 0)) as recl_incorrecto,
        sum(coalesce(d.cocina_pedidos, 0)) as cocina_pedidos, sum(coalesce(d.cocina_demorada, 0)) as cocina_demorada,
        sum(d.sin_disp_minutos) as sin_disp_minutos,
        coalesce(sum(d.disponibilidad), 0) as disp_suma, count(d.disponibilidad) as disp_n,
        coalesce(sum(d.espera_repartidor * d.finalizados) filter (where d.finalizados > 0), 0) as espera_suma,
        coalesce(sum(d.finalizados) filter (where d.espera_repartidor is not null and d.finalizados > 0), 0)
          as espera_peso
      from public.rappi_servicio_activo d join public.rappi_tiendas t using (rappi_tienda_id)
      where t.company_id = any (v_permitidas) and d.fecha between p_desde and p_hasta
      group by d.rappi_tienda_id) x), '[]'),
    -- Sumas por día de todas las tiendas permitidas.
    'por_dia', coalesce((select jsonb_agg(to_jsonb(x) order by x.fecha) from (
      select d.fecha, count(*) as dias, sum(coalesce(d.pedidos, 0)) as pedidos,
        sum(coalesce(d.rech_cbpi, 0)) as rech_cbpi, sum(coalesce(d.rech_cbpr, 0)) as rech_cbpr,
        sum(coalesce(d.rech_tienda_cerrada, 0)) as rech_tienda_cerrada,
        sum(coalesce(d.rech_sin_stock, 0)) as rech_sin_stock, sum(coalesce(d.rech_demora, 0)) as rech_demora,
        sum(coalesce(d.finalizados, 0)) as finalizados, sum(coalesce(d.recl_mal_estado, 0)) as recl_mal_estado,
        sum(coalesce(d.recl_faltante, 0)) as recl_faltante, sum(coalesce(d.recl_incorrecto, 0)) as recl_incorrecto,
        sum(coalesce(d.cocina_pedidos, 0)) as cocina_pedidos, sum(coalesce(d.cocina_demorada, 0)) as cocina_demorada,
        sum(d.sin_disp_minutos) as sin_disp_minutos,
        coalesce(sum(d.disponibilidad), 0) as disp_suma, count(d.disponibilidad) as disp_n,
        coalesce(sum(d.espera_repartidor * d.finalizados) filter (where d.finalizados > 0), 0) as espera_suma,
        coalesce(sum(d.finalizados) filter (where d.espera_repartidor is not null and d.finalizados > 0), 0)
          as espera_peso
      from public.rappi_servicio_activo d join public.rappi_tiendas t using (rappi_tienda_id)
      where t.company_id = any (v_permitidas) and d.fecha between p_desde and p_hasta
      group by d.fecha) x), '[]'),
    'reclamos', coalesce((select jsonb_agg(jsonb_build_object('pedido', r.rappi_pedido_id::text,
        'tienda', r.rappi_tienda_id, 'fecha', r.fecha, 'motivo', r.motivo, 'subtipo', r.subtipo,
        'producto', r.producto, 'comentario', r.comentario, 'monto', r.monto) order by r.fecha desc, r.rappi_pedido_id)
      from public.rappi_reclamos r join public.rappi_tiendas t using (rappi_tienda_id)
      where t.company_id = any (v_permitidas) and r.fecha between p_desde and p_hasta), '[]'),
    'vigente', coalesce((select jsonb_agg(jsonb_build_object('tienda', c.rappi_tienda_id, 'estado', c.estado,
        'motivo', c.motivo, 'cierra', c.cierra, 'desde', c.desde, 'visto', c.visto))
      from public.rappi_conectividad c join public.rappi_tiendas t using (rappi_tienda_id)
      where t.company_id = any (v_permitidas) and c.hasta is null), '[]'),
    'top', coalesce((select jsonb_agg(jsonb_build_object('tienda', x.rappi_tienda_id, 'fecha', x.fecha,
        'categoria', x.categoria, 'proxima', x.proxima))
      from (select distinct on (x.rappi_tienda_id) x.* from public.rappi_top_restaurantes x
        join public.rappi_tiendas t using (rappi_tienda_id) where t.company_id = any (v_permitidas)
        order by x.rappi_tienda_id, x.fecha desc) x), '[]'),
    'leido_en', (select max(d.leido_en) from public.rappi_servicio_dia d join public.rappi_tiendas t
      using (rappi_tienda_id) where t.company_id = any (v_permitidas)));
end $function$;

CREATE OR REPLACE FUNCTION public.sucursales_nivel_servicio(p_company integer, p_desde date, p_hasta date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  -- Los tramos se cortan en la zona de la sucursal en la app; aquí se toma un día de margen a cada lado.
  v_ini timestamptz := (p_desde - 1)::timestamp at time zone 'America/Mexico_City';
  v_fin timestamptz := (p_hasta + 2)::timestamp at time zone 'America/Mexico_City';
begin
  if not public.sucursales_acceso(p_company) then
    return null;
  end if;
  if p_desde > p_hasta or p_hasta - p_desde > 61 then
    raise exception 'Periodo inválido (máximo 62 días).';
  end if;
  return jsonb_build_object(
    'tiendas', coalesce((select jsonb_agg(jsonb_build_object('id', rappi_tienda_id, 'nombre', nombre, 'canal', canal)
      order by canal) from public.rappi_tiendas where company_id = p_company and activa), '[]'),
    'dias', coalesce((select jsonb_agg(jsonb_build_object('tienda', d.rappi_tienda_id, 'fecha', d.fecha,
        'pedidos', d.pedidos, 'rech_cbpi', d.rech_cbpi, 'rech_cbpr', d.rech_cbpr,
        'rech_tienda_cerrada', d.rech_tienda_cerrada, 'rech_sin_stock', d.rech_sin_stock, 'rech_demora', d.rech_demora,
        'finalizados', d.finalizados, 'recl_mal_estado', d.recl_mal_estado, 'recl_faltante', d.recl_faltante,
        'recl_incorrecto', d.recl_incorrecto, 'disponibilidad', d.disponibilidad,
        'indisponibilidad', d.indisponibilidad, 'cocina_pedidos', d.cocina_pedidos,
        'cocina_demorada', d.cocina_demorada, 'sin_disp_minutos', d.sin_disp_minutos,
        'espera_repartidor', d.espera_repartidor) order by d.fecha, d.rappi_tienda_id)
      from public.rappi_servicio_activo d join public.rappi_tiendas t using (rappi_tienda_id)
      where t.company_id = p_company and d.fecha between p_desde and p_hasta), '[]'),
    'reclamos', coalesce((select jsonb_agg(jsonb_build_object('pedido', r.rappi_pedido_id::text,
        'tienda', r.rappi_tienda_id, 'fecha', r.fecha, 'motivo', r.motivo, 'subtipo', r.subtipo,
        'producto', r.producto, 'comentario', r.comentario, 'monto', r.monto) order by r.fecha desc, r.rappi_pedido_id)
      from public.rappi_reclamos r join public.rappi_tiendas t using (rappi_tienda_id)
      where t.company_id = p_company and r.fecha between p_desde and p_hasta), '[]'),
    'conectividad', coalesce((select jsonb_agg(jsonb_build_object('tienda', c.rappi_tienda_id, 'estado', c.estado,
        'motivo', c.motivo, 'cierra', c.cierra, 'desde', c.desde, 'visto', c.visto, 'hasta', c.hasta)
        order by c.desde)
      from public.rappi_conectividad c join public.rappi_tiendas t using (rappi_tienda_id)
      where t.company_id = p_company and c.desde < v_fin and coalesce(c.hasta, c.visto) >= v_ini), '[]'),
    -- Estado vigente aunque el periodo sea viejo: la tarjeta «Ahora en Rappi» siempre muestra lo último.
    'vigente', coalesce((select jsonb_agg(jsonb_build_object('tienda', c.rappi_tienda_id, 'estado', c.estado,
        'motivo', c.motivo, 'cierra', c.cierra, 'desde', c.desde, 'visto', c.visto))
      from public.rappi_conectividad c join public.rappi_tiendas t using (rappi_tienda_id)
      where t.company_id = p_company and c.hasta is null), '[]'),
    'primera_foto', (select min(c.desde) from public.rappi_conectividad c join public.rappi_tiendas t
      using (rappi_tienda_id) where t.company_id = p_company),
    'semana', coalesce((select jsonb_agg(jsonb_build_object('tienda', s.rappi_tienda_id, 'fecha', s.fecha,
        'matriz', s.matriz))
      from (select distinct on (s.rappi_tienda_id) s.* from public.rappi_disponibilidad_semana s
        join public.rappi_tiendas t using (rappi_tienda_id) where t.company_id = p_company
        order by s.rappi_tienda_id, s.fecha desc) s), '[]'),
    'top', coalesce((select jsonb_agg(jsonb_build_object('tienda', x.rappi_tienda_id, 'fecha', x.fecha,
        'categoria', x.categoria, 'proxima', x.proxima))
      from (select distinct on (x.rappi_tienda_id) x.* from public.rappi_top_restaurantes x
        join public.rappi_tiendas t using (rappi_tienda_id) where t.company_id = p_company
        order by x.rappi_tienda_id, x.fecha desc) x), '[]'),
    'leido_en', (select max(d.leido_en) from public.rappi_servicio_dia d join public.rappi_tiendas t
      using (rappi_tienda_id) where t.company_id = p_company));
end $function$;

CREATE OR REPLACE FUNCTION public.franq_nivel_servicio(p_company integer, p_desde date, p_hasta date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  if not public.franq_es_gestor(p_company) then
    return null;
  end if;
  if p_desde is null or p_hasta is null or p_desde > p_hasta or p_hasta - p_desde > 61 then
    raise exception 'Periodo inválido (máximo 62 días).';
  end if;
  return jsonb_build_object(
    'tiendas', (select count(*) from public.rappi_tiendas where company_id = p_company and activa),
    'actualizado_hasta', (select max(d.fecha) from public.rappi_servicio_dia d
      join public.rappi_tiendas t using (rappi_tienda_id) where t.company_id = p_company),
    'dias', coalesce((select jsonb_agg(jsonb_build_object('tienda', d.rappi_tienda_id, 'fecha', d.fecha,
        'pedidos', d.pedidos, 'rech_cbpi', d.rech_cbpi, 'rech_cbpr', d.rech_cbpr,
        'rech_tienda_cerrada', d.rech_tienda_cerrada, 'rech_sin_stock', d.rech_sin_stock, 'rech_demora', d.rech_demora,
        'finalizados', d.finalizados, 'recl_mal_estado', d.recl_mal_estado, 'recl_faltante', d.recl_faltante,
        'recl_incorrecto', d.recl_incorrecto, 'disponibilidad', d.disponibilidad,
        'indisponibilidad', d.indisponibilidad, 'cocina_pedidos', d.cocina_pedidos,
        'cocina_demorada', d.cocina_demorada, 'sin_disp_minutos', d.sin_disp_minutos,
        'espera_repartidor', d.espera_repartidor) order by d.fecha, d.rappi_tienda_id)
      from public.rappi_servicio_activo d join public.rappi_tiendas t using (rappi_tienda_id)
      where t.company_id = p_company and d.fecha between p_desde and p_hasta), '[]'));
end $function$;

-- 2. ¿Ya había abierto la sucursal ese día? Con la fecha del BI (primera venta normal); sin fecha, se toma como abierta.
create function public.sucursal_abierta_el(p_company integer, p_fecha date) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((select t.fecha_apertura <= p_fecha from public.bi_tiendas t where t.company_id = p_company), true)
$$;
revoke all on function public.sucursal_abierta_el(integer, date) from public, anon, authenticated;
grant execute on function public.sucursal_abierta_el(integer, date) to service_role;

-- «comunes» exige además que ya hubiera abierto al empezar el periodo anterior: un mes en cero o a medias no es base.
CREATE OR REPLACE FUNCTION public.sucursales_consumo_nacional_base(p_mes date, p_companias integer[])
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v integer[];
  ant date := (p_mes - interval '1 month')::date;
  comunes integer[];
begin
  v := coalesce(p_companias, '{}');
  comunes := array(
    select a.company_id from public.sucursales_consumo_mes_sucursal a
    join public.sucursales_consumo_mes_sucursal b on b.company_id = a.company_id and b.mes = ant
    where a.mes = p_mes and a.company_id = any(v) and public.sucursal_abierta_el(a.company_id, ant));
  return jsonb_build_object(
    'meses', coalesce((select jsonb_agg(m order by m desc) from (
        select distinct mes m from public.sucursales_consumo_mes_sucursal where company_id = any(v)) x), '[]'),
    'sucursales', coalesce((select jsonb_agg(jsonb_build_object('company_id', s.company_id,
        'calculado_en', s.calculado_en, 'recetas_leidas_en', s.recetas_leidas_en, 'completa', s.completa,
        'cobertura', s.cobertura, 'sin_receta', s.sin_receta) order by s.company_id)
      from public.sucursales_consumo_mes_sucursal s where s.mes = p_mes and s.company_id = any(v)), '[]'),
    'insumos', coalesce((select jsonb_agg(jsonb_build_object('insumo_id', x.insumo_id, 'insumo', x.insumo,
        'unidad', x.unidad, 'categoria', x.categoria, 'presentacion', i.presentacion, 'origen', x.origen,
        'cantidad', x.cantidad) order by x.categoria, x.insumo, x.origen)
      from (
        select insumo_id, origen, max(insumo) insumo, max(unidad) unidad, max(categoria) categoria,
          sum(cantidad) cantidad
        from public.sucursales_consumo_mes where mes = p_mes and company_id = any(v)
        group by insumo_id, origen) x
      left join public.insumos i on i.id = x.insumo_id), '[]'),
    'anterior', coalesce((select jsonb_agg(jsonb_build_object('insumo_id', insumo_id, 'origen', origen,
        'cantidad', cantidad) order by insumo_id, origen)
      from (
        select insumo_id, origen, sum(cantidad) cantidad
        from public.sucursales_consumo_mes where mes = ant and company_id = any(comunes)
        group by 1, 2) a), '[]'),
    'actual_comun', coalesce((select jsonb_agg(jsonb_build_object('insumo_id', insumo_id, 'origen', origen,
        'cantidad', cantidad) order by insumo_id, origen)
      from (
        select insumo_id, origen, sum(cantidad) cantidad
        from public.sucursales_consumo_mes where mes = p_mes and company_id = any(comunes)
        group by 1, 2) a), '[]'),
    'sucursales_anterior', coalesce(array_length(comunes, 1), 0));
end $function$;

CREATE OR REPLACE FUNCTION public.sucursales_ciudad_consumo_rango(p_ciudad text, p_desde date, p_hasta date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v integer[] := public.sucursales_ciudad_companias(p_ciudad);
  n integer := p_hasta - p_desde + 1;
  ant_desde date := p_desde - (p_hasta - p_desde + 1);
  ant_hasta date := p_desde - 1;
  comunes integer[];
begin
  if p_desde is null or p_hasta is null or p_hasta < p_desde then
    raise exception 'Rango inválido.';
  end if;
  if n > 93 then
    raise exception 'El rango va hasta 93 días.';
  end if;
  comunes := array(
    select a.company_id from (
      select company_id from public.sucursales_consumo_dia_sucursal
      where fecha between p_desde and p_hasta and company_id = any (v)
      group by company_id having count(*) = n) a
    join (
      select company_id from public.sucursales_consumo_dia_sucursal
      where fecha between ant_desde and ant_hasta and company_id = any (v)
      group by company_id having count(*) = n) b using (company_id)
    where public.sucursal_abierta_el(a.company_id, ant_desde));
  return jsonb_build_object(
    'meses', '[]'::jsonb,
    'primer_dia', (select min(fecha) from public.sucursales_consumo_dia_sucursal where company_id = any (v)),
    'sucursales', coalesce((select jsonb_agg(jsonb_build_object('company_id', s.company_id,
        'calculado_en', s.calculado_en, 'recetas_leidas_en', s.recetas_leidas_en,
        'completa', s.completas = n, 'dias', s.dias,
        'cobertura', coalesce((select jsonb_object_agg(c.origen, c.v) from (
            select o.key origen, jsonb_build_object(
              'lineas', sum((o.value->>'lineas')::numeric), 'incluidas', sum((o.value->>'incluidas')::numeric),
              'generico', sum((o.value->>'generico')::numeric), 'sinCodigo', sum((o.value->>'sinCodigo')::numeric),
              'sinEnlace', sum((o.value->>'sinEnlace')::numeric)) v
            from public.sucursales_consumo_dia_sucursal d, jsonb_each(d.cobertura) o
            where d.company_id = s.company_id and d.fecha between p_desde and p_hasta
            group by o.key) c), '{}'),
        'sin_receta', coalesce((select jsonb_object_agg(r.origen, r.lista) from (
            select x.origen, jsonb_agg(jsonb_build_object('nombre', x.nombre, 'unidades', x.unidades,
              'sinCodigo', x.sin_codigo) order by x.unidades desc, x.nombre) lista
            from (
              select o.key origen, e->>'nombre' nombre, sum((e->>'unidades')::numeric) unidades,
                bool_or(coalesce((e->>'sinCodigo')::boolean, false)) sin_codigo
              from public.sucursales_consumo_dia_sucursal d, jsonb_each(d.sin_receta) o,
                jsonb_array_elements(o.value) e
              where d.company_id = s.company_id and d.fecha between p_desde and p_hasta
              group by o.key, e->>'nombre') x
            group by x.origen) r), '{}')
      ) order by s.company_id)
      from (
        select company_id, count(*) dias, count(*) filter (where completa) completas,
          max(calculado_en) calculado_en, min(recetas_leidas_en) recetas_leidas_en
        from public.sucursales_consumo_dia_sucursal
        where fecha between p_desde and p_hasta and company_id = any (v)
        group by company_id) s), '[]'),
    'insumos', coalesce((select jsonb_agg(jsonb_build_object('insumo_id', x.insumo_id, 'insumo', x.insumo,
        'unidad', x.unidad, 'categoria', x.categoria, 'presentacion', i.presentacion, 'origen', x.origen,
        'cantidad', x.cantidad) order by x.categoria, x.insumo, x.origen)
      from (
        select insumo_id, origen, max(insumo) insumo, max(unidad) unidad, max(categoria) categoria,
          sum(cantidad) cantidad
        from public.sucursales_consumo_dia
        where fecha between p_desde and p_hasta and company_id = any (v)
        group by insumo_id, origen) x
      left join public.insumos i on i.id = x.insumo_id), '[]'),
    'desglose', coalesce((select jsonb_agg(jsonb_build_object('company_id', company_id, 'insumo_id', insumo_id,
        'origen', origen, 'cantidad', cantidad) order by company_id, insumo_id, origen)
      from (
        select company_id, insumo_id, origen, sum(cantidad) cantidad
        from public.sucursales_consumo_dia
        where fecha between p_desde and p_hasta and company_id = any (v)
        group by 1, 2, 3) d), '[]'),
    'anterior', coalesce((select jsonb_agg(jsonb_build_object('insumo_id', insumo_id, 'origen', origen,
        'cantidad', cantidad) order by insumo_id, origen)
      from (
        select insumo_id, origen, sum(cantidad) cantidad
        from public.sucursales_consumo_dia
        where fecha between ant_desde and ant_hasta and company_id = any (comunes)
        group by 1, 2) a), '[]'),
    'actual_comun', coalesce((select jsonb_agg(jsonb_build_object('insumo_id', insumo_id, 'origen', origen,
        'cantidad', cantidad) order by insumo_id, origen)
      from (
        select insumo_id, origen, sum(cantidad) cantidad
        from public.sucursales_consumo_dia
        where fecha between p_desde and p_hasta and company_id = any (comunes)
        group by 1, 2) a), '[]'),
    'sucursales_anterior', coalesce(array_length(comunes, 1), 0));
end $function$;

-- 3. Apertura de la meta: la de bi_tiendas si cae en el mes o después; si no, la fecha de Zoho de esa meta.
--    · Origen «pos» en bi_tiendas: es el primer día de venta normal y manda. En las demás es la primera venta, a veces una
--      prueba días antes de abrir: ahí cuenta la más tardía entre esa y la de Zoho.
--    · Zoho trae fecha en la meta: la meta es de los días abiertos y se reparte completa desde la apertura.
--    · Zoho NO trae fecha (meta de mes completo): cada día conserva su meta de mes completo y los días cerrados valen 0.
--    El reparto por día de la semana no mira las ventas anteriores a bi_tiendas.fecha_apertura.
CREATE OR REPLACE FUNCTION public.bi_recalcular_metas(p_mes date)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_ancla date;
  v_fin date;
  n integer;
begin
  if p_mes is null or extract(day from p_mes) <> 1 then
    raise exception 'p_mes debe ser el día 1 de un mes.';
  end if;
  v_ancla := p_mes - (extract(isodow from p_mes)::int - 1);
  v_fin := (p_mes + interval '1 month - 1 day')::date;
  delete from public.bi_metas_diarias where fecha between p_mes and v_fin;
  with m as (
    select b.*, case
      when t.fecha_apertura is null or t.fecha_apertura < p_mes then b.fecha_apertura
      when t.origen_apertura = 'pos' then t.fecha_apertura
      else greatest(t.fecha_apertura, b.fecha_apertura) end abre
    from public.bi_metas b left join public.bi_tiendas t using (company_id) where b.mes = p_mes),
  dia as (
    select l.company_id, l.fecha, sum(coalesce(l.importe_neto_cent, l.importe_cent))::numeric venta,
      count(distinct (l.fuente, l.pedido))::numeric tickets
    from public.bi_lineas l left join public.bi_tiendas t on t.company_id = l.company_id
    where l.company_id in (select company_id from m) and l.fecha >= v_ancla - 84 and l.fecha < v_ancla
      and (t.fecha_apertura is null or l.fecha >= t.fecha_apertura)
      and (l.fuente <> 'zoho_rappi' or not exists (select 1 from public.bi_cargas k where k.fuente = 'pos'
        and k.company_id = l.company_id and k.fecha = l.fecha and k.rappi_en_pos))
    group by 1, 2),
  glob as (select company_id, avg(venta) gv, avg(tickets) gt from dia group by 1),
  fac as (
    select x.company_id, x.dow,
      case when g.gv = 0 then 0 else round(x.pv / g.gv, 2) end fv,
      case when g.gt = 0 then 0 else round(x.pt / g.gt, 2) end ft
    from (select company_id, extract(isodow from fecha)::int dow, avg(venta) pv, avg(tickets) pt from dia group by 1, 2) x
    join glob g using (company_id)),
  cal as (
    select m.company_id, g.dia::date fecha, m.venta_cent, m.tickets, g.dia::date >= coalesce(m.abre, p_mes) abierto,
      m.fecha_apertura is null or g.dia::date >= m.abre reparte,
      coalesce(f.fv, 1) fv, coalesce(f.ft, 1) ft
    from m
    cross join lateral generate_series(p_mes::timestamp, v_fin::timestamp, interval '1 day') g(dia)
    left join fac f on f.company_id = m.company_id and f.dow = extract(isodow from g.dia)::int),
  peso as (select company_id, sum(fv) filter (where reparte) pv, sum(ft) filter (where reparte) pt from cal group by 1)
  insert into public.bi_metas_diarias (company_id, fecha, venta_cent, tickets, factor_venta, factor_tickets, ventana_desde, ventana_hasta)
  select c.company_id, c.fecha,
    case when not c.abierto or coalesce(w.pv, 0) <= 0 then 0 else round(c.venta_cent * c.fv / w.pv) end,
    case when not c.abierto or coalesce(w.pt, 0) <= 0 then 0 else round(c.tickets * c.ft / w.pt, 2) end,
    c.fv, c.ft, v_ancla - 84, v_ancla - 1
  from cal c join peso w using (company_id);
  get diagnostics n = row_count;
  return n;
end $function$;

-- 4. Desde octubre (app) y el 15-dic (mostrador) el POS casi no manda el código y la línea llega con su nombre. El ranking
--    toma el código del nombre exacto de nuestros enlaces, si ese nombre es de un solo código (como el catálogo del corte).
CREATE OR REPLACE FUNCTION public.bi_tablero(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  d date := (p->>'desde')::date;
  h date := (p->>'hasta')::date;
  v_hoy date := coalesce((p->>'hoy')::date, current_date);
  r jsonb;
begin
  if d is null or h is null or d > h or h - d > 1100 then
    raise exception 'Periodo inválido (máximo 1,100 días).';
  end if;
  with bi_f as materialized (select * from public.bi_lineas_filtradas(p, d, h, true)),
  cat as (
    select public.bi_codigo(nombre_observado) nombre, min(public.bi_codigo(codigo)) codigo
    from public.producto_codigo_pos where btrim(nombre_observado) <> '' and btrim(codigo) <> ''
    group by 1 having count(distinct public.bi_codigo(codigo)) = 1)
  select jsonb_build_object(
    -- Solo las tiendas que pasan los filtros de tienda, y por tienda solo de su apertura a hoy (ni los días antes de
    -- abrir ni los futuros cuentan como faltantes).
    'cargas', (select jsonb_build_object('esperados', count(*), 'con_carga', count(k.*), 'incompletos', count(*) filter (where k.completa is false))
      from public.bi_tiendas_filtradas(p) c
      cross join lateral generate_series(greatest(d, c.fecha_apertura)::timestamp, least(h, v_hoy)::timestamp, interval '1 day') g(dia)
      left join public.bi_cargas k on k.fuente = 'pos' and k.company_id = c.company_id and k.fecha = g.dia::date),
    'kpis', (select jsonb_build_object('venta_cent', coalesce(sum(importe_neto_cent), 0), 'venta_bruta_cent', coalesce(sum(importe_cent), 0), 'tickets', count(distinct (fuente, company_id, fecha, pedido)),
      'lineas', count(*), 'unidades', coalesce(sum(unidades), 0)) from bi_f),
    'por_grupo', coalesce((select jsonb_agg(jsonb_build_object('grupo', grupo, 'venta_cent', s) order by s desc) from (select grupo, sum(importe_neto_cent) s from bi_f group by 1) x), '[]'),
    'por_cafe', coalesce((select jsonb_agg(jsonb_build_object('cafe', cafe, 'venta_cent', s) order by s desc) from (select coalesce(contiene_cafe, 'Sin dato') cafe, sum(importe_neto_cent) s from bi_f where grupo = 'Bebida' group by 1) x), '[]'),
    'por_master', coalesce((select jsonb_agg(jsonb_build_object('categoria', categoria_master, 'venta_cent', s) order by s desc) from (select categoria_master, sum(importe_neto_cent) s from bi_f group by 1) x), '[]'),
    'por_dia', coalesce((select jsonb_agg(jsonb_build_object('dow', dow, 'venta_cent', s, 'tickets', t) order by dow) from (select extract(dow from fecha)::int dow, sum(importe_neto_cent) s, count(distinct (fuente, company_id, fecha, pedido)) t from bi_f group by 1) x), '[]'),
    'por_hora', coalesce((select jsonb_agg(jsonb_build_object('hora', hora, 'venta_cent', s, 'tickets', t) order by hora) from (select hora, sum(importe_neto_cent) s, count(distinct (fuente, company_id, fecha, pedido)) t from bi_f group by 1) x), '[]'),
    'por_pago', coalesce((select jsonb_agg(jsonb_build_object('etiqueta', etiqueta_pago, 'venta_cent', s, 'tickets', t) order by s desc) from (select etiqueta_pago, sum(importe_neto_cent) s, count(distinct (fuente, company_id, fecha, pedido)) t from bi_f group by 1) x), '[]'),
    'por_pago_tienda', coalesce((select jsonb_agg(jsonb_build_object('etiqueta', etiqueta_pago, 'company_id', company_id, 'venta_cent', s) order by etiqueta_pago, s desc) from (select etiqueta_pago, company_id, sum(importe_neto_cent) s from bi_f group by 1, 2) x), '[]'),
    'por_tienda_dia', coalesce((select jsonb_agg(jsonb_build_object('company_id', company_id, 'dow', dow, 'venta_cent', s, 'tickets', t) order by company_id, dow) from (select company_id, extract(dow from fecha)::int dow, sum(importe_neto_cent) s, count(distinct (fuente, company_id, fecha, pedido)) t from bi_f group by 1, 2) x), '[]'),
    'promociones', coalesce((select jsonb_agg(jsonb_build_object('company_id', company_id, 'promocion', promocion, 'unidades', u, 'venta_cent', s) order by company_id, promocion) from (select company_id, promocion, sum(unidades) u, sum(importe_neto_cent) s from bi_f group by 1, 2) x), '[]'),
    'ranking', coalesce((select jsonb_agg(jsonb_build_object('codigo', codigo, 'nombre', nombre, 'mes', mes, 'unidades', u, 'venta_cent', s, 'lineas', n) order by mes, s desc, codigo) from (select coalesce(cat.codigo, f.codigo) codigo, min(f.nombre) nombre, date_trunc('month', f.fecha)::date mes, sum(f.unidades) u, sum(f.importe_neto_cent) s, count(*) n from bi_f f left join cat on cat.nombre = f.codigo group by 1, 3) x), '[]'),
    'fuentes', coalesce((select jsonb_agg(jsonb_build_object('fuente', fuente, 'canal', canal, 'venta_cent', s) order by fuente, canal) from (select fuente, canal, sum(importe_neto_cent) s from bi_f group by 1, 2) x), '[]'),
    'por_fecha', coalesce((select jsonb_agg(jsonb_build_object('fecha', f, 'venta_cent', s, 'tickets', t) order by f) from (select fecha f, sum(importe_neto_cent) s, count(distinct (fuente, company_id, fecha, pedido)) t from bi_f group by 1) x), '[]'),
    'metas', (
      with t as (select c.company_id, c.fecha_apertura from public.bi_tiendas_filtradas(p) c),
      cal as (
        select t.company_id, g.dia::date fecha, g.dia::date >= coalesce(t.fecha_apertura, d) abierta
        from t cross join lateral generate_series(d::timestamp, h::timestamp, interval '1 day') g(dia)
        where (jsonb_array_length(coalesce(p->'dias', '[]')) = 0 or extract(dow from g.dia)::int in (select x::int from jsonb_array_elements_text(p->'dias') x))
          and (jsonb_array_length(coalesce(p->'semanas', '[]')) = 0
            or ('W' || public.bi_semana(g.dia::date) || ' ' || public.bi_anio_semana(g.dia::date)) in (select x from jsonb_array_elements_text(p->'semanas') x))),
      cg as (
        select cal.*, exists (select 1 from public.bi_cargas k where k.fuente = 'pos' and k.company_id = cal.company_id and k.fecha = cal.fecha) cargado
        from cal),
      v as (select company_id, fecha, sum(importe_neto_cent) s, count(distinct (fuente, pedido)) tk from bi_f group by 1, 2),
      md as (
        select cg.company_id, cg.fecha, cg.cargado, m.venta_cent meta, m.tickets meta_tk, coalesce(v.s, 0) venta, coalesce(v.tk, 0) tk
        from cg join public.bi_metas_diarias m on m.company_id = cg.company_id and m.fecha = cg.fecha
        left join v on v.company_id = cg.company_id and v.fecha = cg.fecha),
      pd as (
        select cg.company_id, cg.fecha, cg.cargado,
          e.pe_cent::numeric / extract(day from (e.mes + interval '1 month - 1 day')) pe, coalesce(v.s, 0) venta
        from cg join public.bi_punto_equilibrio e on e.company_id = cg.company_id and e.mes = date_trunc('month', cg.fecha)::date
        left join v on v.company_id = cg.company_id and v.fecha = cg.fecha),
      mt as (
        select company_id, sum(meta) meta, sum(meta_tk) meta_tk,
          coalesce(sum(meta) filter (where cargado), 0) meta_c, coalesce(sum(meta_tk) filter (where cargado), 0) meta_tk_c,
          coalesce(sum(venta) filter (where cargado), 0) venta_c, coalesce(sum(tk) filter (where cargado), 0) tk_c
        from md group by 1),
      pt as (
        select company_id, sum(pe) pe, coalesce(sum(pe) filter (where cargado), 0) pe_c,
          coalesce(sum(venta) filter (where cargado), 0) venta_c
        from pd group by 1)
      select jsonb_build_object(
        'tiendas', (select count(*) from t),
        'tiendas_con_meta', (select count(*) from mt),
        -- Días de tienda abiertos (por la apertura real) del periodo sin meta cargada; incluye días futuros.
        'dias_sin_meta', (select count(*) from cal where abierta
          and not exists (select 1 from md where md.company_id = cal.company_id and md.fecha = cal.fecha)),
        'meta_cent', round(coalesce((select sum(meta) from mt), 0)),
        'meta_tickets', round(coalesce((select sum(meta_tk) from mt), 0), 2),
        'meta_corriente_cent', round(coalesce((select sum(meta_c) from mt), 0)),
        'meta_tickets_corriente', round(coalesce((select sum(meta_tk_c) from mt), 0), 2),
        'venta_corriente_cent', coalesce((select sum(venta_c) from mt), 0),
        'tickets_corriente', coalesce((select sum(tk_c) from mt), 0),
        'por_tienda', coalesce((select jsonb_agg(jsonb_build_object('company_id', company_id, 'meta_cent', round(meta),
          'meta_corriente_cent', round(meta_c), 'venta_corriente_cent', venta_c) order by company_id) from mt), '[]'),
        'tiendas_con_pe', (select count(*) from pt),
        'pe_cent', round(coalesce((select sum(pe) from pt), 0)),
        'pe_corriente_cent', round(coalesce((select sum(pe_c) from pt), 0)),
        'venta_pe_corriente_cent', coalesce((select sum(venta_c) from pt), 0),
        'pe_por_tienda', coalesce((select jsonb_agg(jsonb_build_object('company_id', company_id, 'pe_cent', round(pe),
          'pe_corriente_cent', round(pe_c), 'venta_corriente_cent', venta_c) order by company_id) from pt), '[]')
      ))
  ) into r;
  return r;
end $function$;

-- 5. El costeo mensual lee los costos de cada sucursal (los de su ciudad), como su página, y no los generales.
grant execute on function public.sucursales_datos_costeo_sucursal(integer) to service_role;
