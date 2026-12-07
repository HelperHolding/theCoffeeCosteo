-- Menú en Rappi del Tablero (docs/rappi-portal/09 §Por canal): los apagados «en varias sucursales» se listan por canal,
-- porque Rappi (normal) y Turbo son catálogos distintos de tiendas distintas (rappi_tiendas.canal). La base de la
-- lectura nacional (migración 99) agrega `presencia_canal`: en cuántas tiendas de cada canal existe cada producto.
-- Todo lo demás queda igual; `presencia` (los dos canales juntos) se conserva para lo ya publicado. create or replace
-- conserva los permisos (solo service_role y las funciones de la 99); la de siempre y la de ciudad la llaman igual.

create or replace function public.sucursales_menu_nacional_base(p_companias integer[]) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_permitidas integer[];
begin
  v_permitidas := coalesce(p_companias, '{}');
  return jsonb_build_object(
    'tiendas', coalesce((select jsonb_agg(jsonb_build_object('id', rappi_tienda_id, 'company_id', company_id,
        'nombre', nombre, 'canal', canal) order by company_id, canal)
      from public.rappi_tiendas where company_id = any (v_permitidas) and activa), '[]'),
    'por_tienda', coalesce((select jsonb_agg(to_jsonb(x)) from (
      select t.rappi_tienda_id as tienda,
        (select count(*) from public.rappi_menu_productos p where p.rappi_tienda_id = t.rappi_tienda_id
          and p.activo and p.eliminado_en is null) as productos,
        (select count(*) from public.rappi_menu_productos p where p.rappi_tienda_id = t.rappi_tienda_id
          and p.activo and p.eliminado_en is null and not p.disponible) as apagados,
        (select count(*) from public.rappi_menu_toppings x where x.rappi_tienda_id = t.rappi_tienda_id
          and x.activo and x.eliminado_en is null) as toppings,
        (select count(*) from public.rappi_menu_toppings x where x.rappi_tienda_id = t.rappi_tienda_id
          and x.activo and x.eliminado_en is null and not x.disponible) as toppings_apagados,
        (select count(*) from public.rappi_menu_productos p where p.rappi_tienda_id = t.rappi_tienda_id
          and p.activo and p.eliminado_en is null and p.disponible
          and coalesce(cardinality(p.sin_opcion_obligatoria), 0) > 0) as sin_opcion,
        (select count(*) from public.rappi_menu_productos p where p.rappi_tienda_id = t.rappi_tienda_id
          and p.activo and p.eliminado_en is null and not p.tiene_foto) as sin_foto,
        (select count(*) from public.rappi_menu_productos p where p.rappi_tienda_id = t.rappi_tienda_id
          and p.activo and p.eliminado_en is null and not p.tiene_descripcion) as sin_descripcion
      from public.rappi_tiendas t
      where t.company_id = any (v_permitidas) and t.activa
        and exists (select 1 from public.rappi_menu_productos p where p.rappi_tienda_id = t.rappi_tienda_id)) x), '[]'),
    'apagados', coalesce((select jsonb_agg(to_jsonb(a)) from (
      select p.rappi_tienda_id as tienda, 'producto' as tipo, p.producto_id::text as id, p.nombre, p.nombre_norm,
        p.categoria, m.desde
      from public.rappi_menu_productos p join public.rappi_tiendas t using (rappi_tienda_id)
      left join public.rappi_menu_tramos m on m.rappi_tienda_id = p.rappi_tienda_id and m.tipo = 'producto'
        and m.item_id = p.producto_id and m.hasta is null
      where t.company_id = any (v_permitidas) and t.activa and p.activo and p.eliminado_en is null and not p.disponible
      union all
      select x.rappi_tienda_id, 'topping', x.topping_id::text, x.nombre, x.nombre_norm, x.grupo, m.desde
      from public.rappi_menu_toppings x join public.rappi_tiendas t using (rappi_tienda_id)
      left join public.rappi_menu_tramos m on m.rappi_tienda_id = x.rappi_tienda_id and m.tipo = 'topping'
        and m.item_id = x.topping_id and m.hasta is null
      where t.company_id = any (v_permitidas) and t.activa and x.activo and x.eliminado_en is null
        and not x.disponible) a), '[]'),
    'sin_opcion', coalesce((select jsonb_agg(jsonb_build_object('tienda', p.rappi_tienda_id, 'nombre', p.nombre,
        'categoria', p.categoria, 'grupos', p.sin_opcion_obligatoria))
      from public.rappi_menu_productos p join public.rappi_tiendas t using (rappi_tienda_id)
      where t.company_id = any (v_permitidas) and t.activa and p.activo and p.eliminado_en is null and p.disponible
        and coalesce(cardinality(p.sin_opcion_obligatoria), 0) > 0), '[]'),
    'presencia', coalesce((select jsonb_agg(jsonb_build_object('nombre_norm', nombre_norm, 'tiendas', n)) from (
      select p.nombre_norm, count(distinct p.rappi_tienda_id) as n
      from public.rappi_menu_productos p join public.rappi_tiendas t using (rappi_tienda_id)
      where t.company_id = any (v_permitidas) and t.activa and p.activo and p.eliminado_en is null
      group by p.nombre_norm) y), '[]'),
    -- Lo mismo por canal: Rappi (normal) y Turbo tienen catálogos distintos y se listan aparte.
    'presencia_canal', coalesce((select jsonb_agg(jsonb_build_object('canal', canal, 'nombre_norm', nombre_norm,
        'tiendas', n)) from (
      select t.canal, p.nombre_norm, count(distinct p.rappi_tienda_id) as n
      from public.rappi_menu_productos p join public.rappi_tiendas t using (rappi_tienda_id)
      where t.company_id = any (v_permitidas) and t.activa and p.activo and p.eliminado_en is null
      group by t.canal, p.nombre_norm) y), '[]'),
    'primera_lectura', (select min(m.desde) from public.rappi_menu_tramos m
      join public.rappi_tiendas t using (rappi_tienda_id) where t.company_id = any (v_permitidas)),
    'corrida', (select jsonb_build_object('inicio', c.inicio, 'fin', c.fin, 'tiendas', c.tiendas, 'leidas', c.leidas,
        'fallidas', c.fallidas, 'completa', c.completa, 'detalle', c.detalle)
      from public.rappi_menu_corridas c where c.fin is not null order by c.fin desc limit 1));
end $$;
