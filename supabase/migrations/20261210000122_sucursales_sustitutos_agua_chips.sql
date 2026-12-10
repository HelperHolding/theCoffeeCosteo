-- Lista cerrada de sustitutos (migraciones 26/27, hoy en sucursales_datos_costeo_datos y sucursales_recetas_consumo_datos,
-- las únicas dos funciones de producción que la llevan): suma el agua mineral Topo Chico, la tónica Schweppes y el chip
-- de chocolate (Carlos, 2026-12-10). Las personalizaciones que cambian el agua de la Fresh Soda, Black Ginger y Espresso
-- Tonic («With Sparkling Water» / «With Tonic») y «With Sprinkles» del Matcha Iced Latte (4 g) toman de aquí el costo del
-- insumo que la receta no trae. Cuerpo idéntico al de producción (pg_get_functiondef, 2026-12-10) salvo la lista;
-- create or replace conserva dueño y permisos.

CREATE OR REPLACE FUNCTION public.sucursales_datos_costeo_datos()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  return jsonb_build_object(
    'iva', (select iva from public.parametros limit 1),
    'enlaces', coalesce((select jsonb_agg(jsonb_build_object('codigo', e.codigo, 'receta_id', r.id, 'receta', r.nombre)
        order by e.codigo)
      from public.producto_codigo_pos e join public.recetas r on r.id = e.receta_id), '[]'),
    'costos', coalesce((select jsonb_agg(jsonb_build_object('receta_id', c.producto_id, 'tamano', t.nombre,
        'costo', c.costo, 'usa_inactivo', c.usa_inactivo))
      from public.v_costo_producto c join public.tamanos t on t.id = c.tamano_id
      where c.producto_id in (select receta_id from public.producto_codigo_pos)), '[]'),
    'unicas', coalesce((select jsonb_agg(producto_id) from (
        select pt.producto_id from public.producto_tamanos pt join public.tamanos t on t.id = pt.tamano_id
        where pt.producto_id in (select receta_id from public.producto_codigo_pos)
        group by pt.producto_id having bool_and(t.nombre = 'Único')) u), '[]'),
    'lineas', coalesce((select jsonb_agg(jsonb_build_object('receta_id', l.receta_id, 'tamano', t.nombre,
        'linea_id', l.id, 'insumo_id', i.id, 'insumo', i.nombre, 'unidad', i.unidad, 'cantidad', lc.cantidad,
        'costo_unitario', i.costo_unitario, 'activo', i.activo) order by l.receta_id, t.nombre, i.nombre)
      from public.receta_lineas l
      join public.linea_cantidades lc on lc.linea_id = l.id and lc.tamano_id is not null
      join public.tamanos t on t.id = lc.tamano_id
      join public.insumos i on i.id = l.insumo_id
      where l.receta_id in (select receta_id from public.producto_codigo_pos)), '[]'),
    'sustitutos', coalesce((select jsonb_agg(jsonb_build_object('insumo_id', i.id, 'insumo', i.nombre,
        'unidad', i.unidad, 'costo_unitario', i.costo_unitario, 'activo', i.activo) order by i.nombre)
      from public.insumos i
      where i.nombre in (
        'LECHE ENTERA', 'LECHE DESLACTOSADAS', 'LECHE AVENA', 'LECHE ALMENDRA', 'LECHE COCO',
        'LECHE AVENA CALIFIA', 'LECHE ALMENDRA CALIFIA', 'LECHE COCO CALIFIA',
        'CAFÉ TOSTADO EN GRANO BLACK 1.5 KG', 'CAFÉ TOSTADO EN GRANO WHITE 1.5 KG',
        'CAFÉ TOSTADO EN GRANO KRAFT 1.5 KG', 'MIEL DE ABEJA 1 LT',
        'AGUA MINERAL TOPO CHICO 355 ML', 'SCHWEPPES AGUA TÓNICA 296 ML', 'CHIP DE SABOR CHOCOLATE 1 KG')), '[]'));
end $function$;

CREATE OR REPLACE FUNCTION public.sucursales_recetas_consumo_datos()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$

  select jsonb_build_object(

    'enlaces', coalesce((select jsonb_agg(jsonb_build_object('codigo', e.codigo, 'receta_id', r.id, 'receta', r.nombre)

        order by e.codigo)

      from public.producto_codigo_pos e join public.recetas r on r.id = e.receta_id), '[]'),

    'unicas', coalesce((select jsonb_agg(producto_id) from (

        select pt.producto_id from public.producto_tamanos pt join public.tamanos t on t.id = pt.tamano_id

        where pt.producto_id in (select receta_id from public.producto_codigo_pos)

        group by pt.producto_id having bool_and(t.nombre = 'Único')) u), '[]'),

    'tamanos', coalesce((select jsonb_agg(jsonb_build_object('receta_id', pt.producto_id, 'tamano', t.nombre))

      from public.producto_tamanos pt join public.tamanos t on t.id = pt.tamano_id

      where pt.producto_id in (select receta_id from public.producto_codigo_pos)), '[]'),

    'insumos', coalesce((

      with recursive

      productos as (select distinct receta_id from public.producto_codigo_pos),

      directas as (

        select l.receta_id, lc.tamano_id, l.insumo_id, l.subreceta_id, lc.cantidad

        from public.receta_lineas l

        join public.linea_cantidades lc on lc.linea_id = l.id

        where l.receta_id in (select receta_id from productos) and lc.tamano_id is not null),

      expansion (receta_id, tamano_id, insumo_id, subreceta_id, cantidad) as (

        select * from directas

        union all

        select e.receta_id, e.tamano_id, l.insumo_id, l.subreceta_id, e.cantidad * lc.cantidad / r.rendimiento

        from expansion e

        join public.receta_lineas l on l.receta_id = e.subreceta_id

        join public.recetas r on r.id = l.receta_id

        join public.linea_cantidades lc on lc.linea_id = l.id),

      total as (

        select receta_id, tamano_id, insumo_id, sum(cantidad) cantidad

        from expansion where insumo_id is not null group by 1, 2, 3)

      select jsonb_agg(jsonb_build_object('receta_id', x.receta_id, 'tamano', t.nombre, 'insumo_id', i.id,

          'insumo', i.nombre, 'unidad', i.unidad, 'categoria', c.nombre, 'cantidad', x.cantidad))

      from total x

      join public.tamanos t on t.id = x.tamano_id

      join public.insumos i on i.id = x.insumo_id

      left join public.categorias_insumo c on c.id = i.categoria_id), '[]'),

    'lineas', coalesce((select jsonb_agg(jsonb_build_object('receta_id', l.receta_id, 'tamano', t.nombre,

        'insumo', i.nombre, 'cantidad', lc.cantidad) order by l.receta_id, t.nombre, i.nombre)

      from public.receta_lineas l

      join public.linea_cantidades lc on lc.linea_id = l.id and lc.tamano_id is not null

      join public.tamanos t on t.id = lc.tamano_id

      join public.insumos i on i.id = l.insumo_id

      where l.receta_id in (select receta_id from public.producto_codigo_pos)), '[]'),

    'sustitutos', coalesce((select jsonb_agg(jsonb_build_object('insumo_id', i.id, 'insumo', i.nombre,

        'unidad', i.unidad, 'categoria', c.nombre) order by i.nombre)

      from public.insumos i

      left join public.categorias_insumo c on c.id = i.categoria_id

      where i.nombre in (

        'LECHE ENTERA', 'LECHE DESLACTOSADAS', 'LECHE AVENA', 'LECHE ALMENDRA', 'LECHE COCO',

        'LECHE AVENA CALIFIA', 'LECHE ALMENDRA CALIFIA', 'LECHE COCO CALIFIA',

        'CAFÉ TOSTADO EN GRANO BLACK 1.5 KG', 'CAFÉ TOSTADO EN GRANO WHITE 1.5 KG',

        'CAFÉ TOSTADO EN GRANO KRAFT 1.5 KG', 'MIEL DE ABEJA 1 LT',
        'AGUA MINERAL TOPO CHICO 355 ML', 'SCHWEPPES AGUA TÓNICA 296 ML', 'CHIP DE SABOR CHOCOLATE 1 KG')), '[]'));

$function$;
