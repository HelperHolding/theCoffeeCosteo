-- Menú en Rappi (docs/rappi-portal/09 §Apagado por tienda): los productos apagados son los de CADA tienda.
-- Hasta el 2026-12-23 el lector leía los productos del menú compartido de Rappi (7 menús para 123 tiendas), que trae los
-- apagados de la tienda madre: Tijuana salía con 0 y tenía 18. El lector corregido lee el apagado propio (is_stock_out)
-- y marca su lote con `productos_de: 'tienda'`. Los toppings siempre fueron de cada tienda y no cambian.
-- La historia de productos anterior a la primera lectura propia no es de la sucursal: se conserva guardada, pero no se
-- muestra ni cuenta como cambio.

-- 1. Hasta cuándo está apagado (null = Rappi no da fecha de regreso) y el motivo, si viene; y desde qué lectura vale la
--    historia de productos de cada tienda (null = todavía sin lectura propia).
alter table public.rappi_menu_productos
  add column apagado_hasta timestamptz,
  add column apagado_motivo text;
alter table public.rappi_tiendas add column menu_productos_desde timestamptz;

-- 2. Importador (el de la 93): guarda lo nuevo, arranca la historia de cada tienda en su primera lectura propia y rechaza
--    un lote del lector viejo para una tienda que ya tiene la suya.
create or replace function public.rappi_importar_menu(p jsonb) returns jsonb
language plpgsql security invoker set search_path = public, pg_temp as $$
declare
  v_momento timestamptz := coalesce((p->>'momento')::timestamptz, now());
  v_enviadas text[];
  v_leidas text[];
  v_ignoradas text[];
  v_viejas text[];
  v_por_tienda boolean := coalesce(p->>'productos_de', '') = 'tienda';
  v_compartidas text[];
  v_estrenan text[];
  v_fallidas integer := coalesce(jsonb_array_length(p->'fallidas'), 0);
  v_productos integer := 0;
  v_toppings integer := 0;
  v_eliminados integer := 0;
  v_abiertos integer := 0;
  v_cerrados integer := 0;
  v_n integer;
begin
  -- Las corridas que no leen el menú (3 de cada 6) mandan {"p": null}: no son una lectura, no se registran.
  if p is null or jsonb_typeof(p) <> 'object'
     or (coalesce(jsonb_array_length(p->'tiendas'), 0) = 0 and coalesce(jsonb_array_length(p->'fallidas'), 0) = 0) then
    return jsonb_build_object('sin_menu', true);
  end if;
  v_enviadas := array(select distinct x->>'tienda' from jsonb_array_elements(coalesce(p->'tiendas', '[]')) x);
  v_ignoradas := array(select t from unnest(v_enviadas) t
    where not exists (select 1 from public.rappi_tiendas r where r.rappi_tienda_id = t));
  v_viejas := array(select t from unnest(v_enviadas) t
    where exists (select 1 from public.rappi_menu_productos m where m.rappi_tienda_id = t and m.visto_en >= v_momento));
  -- Un lote sin la marca trae los productos del menú COMPARTIDO: ya no se le cree a una tienda que tiene su propia lectura.
  v_compartidas := case when v_por_tienda then '{}' else array(select t from unnest(v_enviadas) t
    where t <> all (v_viejas) and exists (select 1 from public.rappi_tiendas r
      where r.rappi_tienda_id = t and r.menu_productos_desde is not null)) end;
  v_leidas := array(select t from unnest(v_enviadas) t
    where t <> all (v_ignoradas) and t <> all (v_viejas) and t <> all (v_compartidas));
  -- Primera lectura propia de la tienda: aquí empieza su historia de productos.
  v_estrenan := case when v_por_tienda then array(select r.rappi_tienda_id from public.rappi_tiendas r
    where r.rappi_tienda_id = any (v_leidas) and r.menu_productos_desde is null) else '{}' end;

  -- Productos vigentes.
  insert into public.rappi_menu_productos as m (rappi_tienda_id, producto_id, nombre, nombre_norm, categoria_id,
    categoria, categoria_activa, precio, precio_anterior, disponible, activo, tiene_foto, tiene_descripcion, sku, combo,
    indice, sin_opcion_obligatoria, apagado_hasta, apagado_motivo, visto_en, eliminado_en)
  select distinct on (x->>'tienda', y.producto_id) x->>'tienda', y.producto_id, coalesce(y.nombre, ''),
    coalesce(y.nombre_norm, ''), y.categoria_id, y.categoria, coalesce(y.categoria_activa, true), y.precio,
    y.precio_anterior, coalesce(y.disponible, false), coalesce(y.activo, true), coalesce(y.tiene_foto, false),
    coalesce(y.tiene_descripcion, false), y.sku, coalesce(y.combo, false), y.indice,
    coalesce(y.sin_opcion_obligatoria, '{}'), case when not coalesce(y.disponible, false) then y.apagado_hasta end,
    case when not coalesce(y.disponible, false) then nullif(btrim(y.apagado_motivo), '') end, v_momento, null
  from jsonb_array_elements(coalesce(p->'tiendas', '[]')) x,
    jsonb_to_recordset(coalesce(x->'productos', '[]')) as y(producto_id bigint, nombre text, nombre_norm text,
      categoria_id bigint, categoria text, categoria_activa boolean, precio numeric, precio_anterior numeric,
      disponible boolean, activo boolean, tiene_foto boolean, tiene_descripcion boolean, sku text, combo boolean,
      indice integer, sin_opcion_obligatoria text[], apagado_hasta timestamptz, apagado_motivo text)
  where x->>'tienda' = any (v_leidas) and y.producto_id is not null
  order by x->>'tienda', y.producto_id
  on conflict (rappi_tienda_id, producto_id) do update set nombre = excluded.nombre,
    nombre_norm = excluded.nombre_norm, categoria_id = excluded.categoria_id, categoria = excluded.categoria,
    categoria_activa = excluded.categoria_activa, precio = excluded.precio, precio_anterior = excluded.precio_anterior,
    disponible = excluded.disponible, activo = excluded.activo, tiene_foto = excluded.tiene_foto,
    tiene_descripcion = excluded.tiene_descripcion, sku = excluded.sku, combo = excluded.combo,
    indice = excluded.indice, sin_opcion_obligatoria = excluded.sin_opcion_obligatoria,
    apagado_hasta = excluded.apagado_hasta, apagado_motivo = excluded.apagado_motivo, visto_en = excluded.visto_en,
    eliminado_en = null;
  get diagnostics v_productos = row_count;

  -- Toppings vigentes.
  insert into public.rappi_menu_toppings as m (rappi_tienda_id, topping_id, nombre, nombre_norm, grupo_id, grupo,
    grupo_minimo, grupo_maximo, precio, disponible, activo, productos, visto_en, eliminado_en)
  select distinct on (x->>'tienda', y.topping_id) x->>'tienda', y.topping_id, coalesce(y.nombre, ''),
    coalesce(y.nombre_norm, ''), y.grupo_id, y.grupo, y.grupo_minimo, y.grupo_maximo, y.precio,
    coalesce(y.disponible, false), coalesce(y.activo, true), coalesce(y.productos, '{}'), v_momento, null
  from jsonb_array_elements(coalesce(p->'tiendas', '[]')) x,
    jsonb_to_recordset(coalesce(x->'toppings', '[]')) as y(topping_id bigint, nombre text, nombre_norm text,
      grupo_id bigint, grupo text, grupo_minimo integer, grupo_maximo integer, precio numeric, disponible boolean,
      activo boolean, productos bigint[])
  where x->>'tienda' = any (v_leidas) and y.topping_id is not null
  order by x->>'tienda', y.topping_id
  on conflict (rappi_tienda_id, topping_id) do update set nombre = excluded.nombre, nombre_norm = excluded.nombre_norm,
    grupo_id = excluded.grupo_id, grupo = excluded.grupo, grupo_minimo = excluded.grupo_minimo,
    grupo_maximo = excluded.grupo_maximo, precio = excluded.precio, disponible = excluded.disponible,
    activo = excluded.activo, productos = excluded.productos, visto_en = excluded.visto_en, eliminado_en = null;
  get diagnostics v_toppings = row_count;

  -- Lo que ya no vino en el menú de una tienda leída.
  update public.rappi_menu_productos set eliminado_en = v_momento
  where rappi_tienda_id = any (v_leidas) and eliminado_en is null and visto_en < v_momento;
  get diagnostics v_n = row_count;
  v_eliminados := v_n;
  update public.rappi_menu_toppings set eliminado_en = v_momento
  where rappi_tienda_id = any (v_leidas) and eliminado_en is null and visto_en < v_momento;
  get diagnostics v_n = row_count;
  v_eliminados := v_eliminados + v_n;

  -- Primera lectura propia: los tramos de productos que venían del menú compartido se cierran todos, para no contar como
  -- «se apagó hoy» lo que solo cambió porque ahora se lee bien. Los nuevos empiezan en esta foto.
  update public.rappi_menu_tramos set hasta = v_momento
  where hasta is null and tipo = 'producto' and rappi_tienda_id = any (v_estrenan);
  update public.rappi_tiendas set menu_productos_desde = v_momento where rappi_tienda_id = any (v_estrenan);

  -- Tramos: se cierran los que cambiaron de estado o cuyo item desapareció…
  update public.rappi_menu_tramos t set hasta = v_momento
  from public.rappi_menu_productos m
  where t.hasta is null and t.tipo = 'producto' and t.rappi_tienda_id = m.rappi_tienda_id
    and t.item_id = m.producto_id and m.rappi_tienda_id = any (v_leidas)
    and (m.eliminado_en = v_momento or (m.visto_en = v_momento and m.disponible <> t.disponible));
  get diagnostics v_n = row_count;
  v_cerrados := v_n;
  update public.rappi_menu_tramos t set hasta = v_momento
  from public.rappi_menu_toppings m
  where t.hasta is null and t.tipo = 'topping' and t.rappi_tienda_id = m.rappi_tienda_id
    and t.item_id = m.topping_id and m.rappi_tienda_id = any (v_leidas)
    and (m.eliminado_en = v_momento or (m.visto_en = v_momento and m.disponible <> t.disponible));
  get diagnostics v_n = row_count;
  v_cerrados := v_cerrados + v_n;

  -- …se extienden los que siguen igual…
  update public.rappi_menu_tramos t set visto = v_momento
  from public.rappi_menu_productos m
  where t.hasta is null and t.tipo = 'producto' and t.rappi_tienda_id = m.rappi_tienda_id
    and t.item_id = m.producto_id and m.visto_en = v_momento and m.disponible = t.disponible and t.visto < v_momento;
  update public.rappi_menu_tramos t set visto = v_momento
  from public.rappi_menu_toppings m
  where t.hasta is null and t.tipo = 'topping' and t.rappi_tienda_id = m.rappi_tienda_id
    and t.item_id = m.topping_id and m.visto_en = v_momento and m.disponible = t.disponible and t.visto < v_momento;

  -- …y se abren los nuevos (primera foto, cambio de estado o reaparición).
  insert into public.rappi_menu_tramos (rappi_tienda_id, tipo, item_id, disponible, desde, visto)
  select m.rappi_tienda_id, 'producto', m.producto_id, m.disponible, v_momento, v_momento
  from public.rappi_menu_productos m
  where m.rappi_tienda_id = any (v_leidas) and m.visto_en = v_momento
    and not exists (select 1 from public.rappi_menu_tramos t where t.hasta is null and t.tipo = 'producto'
      and t.rappi_tienda_id = m.rappi_tienda_id and t.item_id = m.producto_id);
  get diagnostics v_n = row_count;
  v_abiertos := v_n;
  insert into public.rappi_menu_tramos (rappi_tienda_id, tipo, item_id, disponible, desde, visto)
  select m.rappi_tienda_id, 'topping', m.topping_id, m.disponible, v_momento, v_momento
  from public.rappi_menu_toppings m
  where m.rappi_tienda_id = any (v_leidas) and m.visto_en = v_momento
    and not exists (select 1 from public.rappi_menu_tramos t where t.hasta is null and t.tipo = 'topping'
      and t.rappi_tienda_id = m.rappi_tienda_id and t.item_id = m.topping_id);
  get diagnostics v_n = row_count;
  v_abiertos := v_abiertos + v_n;

  insert into public.rappi_menu_corridas (inicio, fin, tiendas, leidas, fallidas, completa, detalle)
  values (v_momento, now(), coalesce(array_length(v_enviadas, 1), 0) + v_fallidas,
    coalesce(array_length(v_leidas, 1), 0),
    v_fallidas + coalesce(array_length(v_ignoradas, 1), 0) + coalesce(array_length(v_viejas, 1), 0)
      + coalesce(array_length(v_compartidas, 1), 0),
    v_fallidas = 0 and coalesce(array_length(v_ignoradas, 1), 0) = 0 and coalesce(array_length(v_viejas, 1), 0) = 0
      and coalesce(array_length(v_compartidas, 1), 0) = 0,
    jsonb_build_object('fallidas', coalesce(p->'fallidas', '[]') || coalesce((select jsonb_agg(jsonb_build_object(
        'tienda', t, 'motivo', 'productos del menú compartido, no de la tienda')) from unnest(v_compartidas) t), '[]'),
      'ignoradas', to_jsonb(v_ignoradas),
      'viejas', to_jsonb(v_viejas)));

  return jsonb_build_object('tiendas', coalesce(array_length(v_leidas, 1), 0), 'productos', v_productos,
    'toppings', v_toppings, 'eliminados', v_eliminados, 'tramos_abiertos', v_abiertos, 'tramos_cerrados', v_cerrados,
    'fallidas', v_fallidas, 'ignoradas', to_jsonb(v_ignoradas), 'viejas', to_jsonb(v_viejas),
    'compartidas', to_jsonb(v_compartidas), 'estrenan', to_jsonb(v_estrenan));
end $$;

-- 3. Lectura de una sucursal (la de la 94): apagado hasta cuándo y cambios solo de la historia propia.
create or replace function public.sucursales_menu_rappi(p_company integer) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not public.sucursales_acceso(p_company) then
    return null;
  end if;
  return jsonb_build_object(
    'tiendas', coalesce((select jsonb_agg(jsonb_build_object('id', rappi_tienda_id, 'nombre', nombre, 'canal', canal,
      'productos_desde', menu_productos_desde)
      order by canal) from public.rappi_tiendas where company_id = p_company and activa), '[]'),
    'productos', coalesce((select jsonb_agg(jsonb_build_object(
        'tienda', p.rappi_tienda_id, 'id', p.producto_id::text, 'nombre', p.nombre, 'nombre_norm', p.nombre_norm,
        'categoria', p.categoria, 'categoria_activa', p.categoria_activa, 'precio', p.precio,
        'precio_anterior', p.precio_anterior, 'disponible', p.disponible, 'activo', p.activo,
        'tiene_foto', p.tiene_foto, 'tiene_descripcion', p.tiene_descripcion,
        'sin_opcion_obligatoria', p.sin_opcion_obligatoria, 'desde', m.desde,
        'apagado_hasta', p.apagado_hasta, 'apagado_motivo', p.apagado_motivo)
        order by p.rappi_tienda_id, p.indice)
      from public.rappi_menu_productos p
      join public.rappi_tiendas t using (rappi_tienda_id)
      left join public.rappi_menu_tramos m on m.rappi_tienda_id = p.rappi_tienda_id and m.tipo = 'producto'
        and m.item_id = p.producto_id and m.hasta is null
      where t.company_id = p_company and t.activa and p.eliminado_en is null), '[]'),
    'toppings', coalesce((select jsonb_agg(jsonb_build_object(
        'tienda', x.rappi_tienda_id, 'id', x.topping_id::text, 'nombre', x.nombre, 'nombre_norm', x.nombre_norm,
        'grupo', x.grupo, 'grupo_minimo', x.grupo_minimo, 'precio', x.precio, 'disponible', x.disponible,
        'activo', x.activo, 'productos', coalesce(cardinality(x.productos), 0), 'desde', m.desde)
        order by x.rappi_tienda_id, x.grupo, x.nombre)
      from public.rappi_menu_toppings x
      join public.rappi_tiendas t using (rappi_tienda_id)
      left join public.rappi_menu_tramos m on m.rappi_tienda_id = x.rappi_tienda_id and m.tipo = 'topping'
        and m.item_id = x.topping_id and m.hasta is null
      where t.company_id = p_company and t.activa and x.eliminado_en is null), '[]'),
    'primera_lectura', (select min(m.desde) from public.rappi_menu_tramos m
      join public.rappi_tiendas t using (rappi_tienda_id) where t.company_id = p_company),
    'corrida', (select jsonb_build_object('inicio', c.inicio, 'fin', c.fin, 'tiendas', c.tiendas, 'leidas', c.leidas,
        'fallidas', c.fallidas, 'completa', c.completa, 'detalle', c.detalle)
      from public.rappi_menu_corridas c where c.fin is not null order by c.fin desc limit 1),
    'cambios', coalesce((select jsonb_agg(jsonb_build_object('tienda', m.rappi_tienda_id, 'tipo', m.tipo,
        'item_id', m.item_id::text, 'disponible', m.disponible, 'desde', m.desde, 'hasta', m.hasta) order by m.desde desc)
      from public.rappi_menu_tramos m join public.rappi_tiendas t using (rappi_tienda_id)
      where t.company_id = p_company and m.desde >= now() - interval '7 days'
        and (m.tipo = 'topping' or m.desde > t.menu_productos_desde)), '[]'));
end $$;

-- 4. Lectura nacional y por ciudad (la de la 105), con lo mismo. create or replace conserva los permisos de las tres.
create or replace function public.sucursales_menu_nacional_base(p_companias integer[]) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_permitidas integer[];
begin
  v_permitidas := coalesce(p_companias, '{}');
  return jsonb_build_object(
    'tiendas', coalesce((select jsonb_agg(jsonb_build_object('id', rappi_tienda_id, 'company_id', company_id,
        'nombre', nombre, 'canal', canal, 'productos_desde', menu_productos_desde) order by company_id, canal)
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
        p.categoria, m.desde, p.apagado_hasta
      from public.rappi_menu_productos p join public.rappi_tiendas t using (rappi_tienda_id)
      left join public.rappi_menu_tramos m on m.rappi_tienda_id = p.rappi_tienda_id and m.tipo = 'producto'
        and m.item_id = p.producto_id and m.hasta is null
      where t.company_id = any (v_permitidas) and t.activa and p.activo and p.eliminado_en is null and not p.disponible
      union all
      select x.rappi_tienda_id, 'topping', x.topping_id::text, x.nombre, x.nombre_norm, x.grupo, m.desde, null::timestamptz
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
