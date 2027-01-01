-- Histórico de Costeo (HD-5): cortes con TODO el costeo de un momento (menú, precios, costos, recetas e insumos), para
-- volver a bajar el mismo Excel de cualquier día (lib/recetas/excel.ts). Dos orígenes:
--   automatico  cada noche a las 23:50 de la Ciudad de México, solo si algo cambió desde el último corte.
--   manual      «Guardar corte» en Costeo, con nombre.
-- No toca ninguna tabla de Costeo. Nadie edita ni borra cortes desde el portal: solo se escriben con las funciones.

create table public.costeo_cortes (
  id bigint generated always as identity primary key,
  -- Día de la Ciudad de México al que corresponde.
  fecha date not null,
  creado_en timestamptz not null default now(),
  origen text not null check (origen in ('automatico', 'manual')),
  nombre text check (length(btrim(nombre)) between 1 and 80),
  creado_por uuid,
  -- md5 de los datos: dos cortes con la misma huella son idénticos.
  huella text not null,
  -- Forma de `datos` (DatosExcelCosteo). Si un día cambia, los cortes viejos se siguen leyendo con la suya.
  formato smallint not null default 1,
  datos jsonb not null,
  check ((origen = 'manual') = (nombre is not null))
);
comment on table public.costeo_cortes is 'Histórico de Costeo: copia completa de menú, costos y recetas por fecha.';

alter table public.costeo_cortes enable row level security;
revoke all on public.costeo_cortes from public, anon, authenticated;
grant select on public.costeo_cortes to authenticated;
create policy lectura on public.costeo_cortes for select to authenticated
  using ((select public.tiene_rol('compras', 'operaciones', 'finanzas', 'admin')));

-- Los datos de ahora, con las columnas que usa el Excel. Todo va ordenado por llave: mismos datos = misma huella.
create function public.costeo_foto() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'recetas', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'nombre', nombre, 'tipo', tipo, 'activo', activo,
        'categoria_id', categoria_id, 'rendimiento', rendimiento, 'unidad_rendimiento', unidad_rendimiento)
        order by id), '[]') from recetas),
    'categorias', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'nombre', nombre) order by id), '[]')
      from categorias_producto),
    'tamanos', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'nombre', nombre, 'orden', orden) order by id), '[]')
      from tamanos),
    'productoTamanos', (select coalesce(jsonb_agg(jsonb_build_object('producto_id', producto_id, 'tamano_id', tamano_id,
        'precio_lista', precio_lista) order by producto_id, tamano_id), '[]') from producto_tamanos),
    'costosProducto', (select coalesce(jsonb_agg(jsonb_build_object('producto_id', producto_id, 'tamano_id', tamano_id,
        'costo', costo) order by producto_id, tamano_id), '[]') from v_costo_producto),
    'costosSubreceta', (select coalesce(jsonb_agg(jsonb_build_object('subreceta_id', subreceta_id,
        'costo_unitario', costo_unitario) order by subreceta_id), '[]') from v_costo_subreceta),
    'lineas', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'receta_id', receta_id, 'insumo_id', insumo_id,
        'subreceta_id', subreceta_id, 'orden', orden) order by id), '[]') from receta_lineas),
    'cantidades', (select coalesce(jsonb_agg(jsonb_build_object('linea_id', linea_id, 'tamano_id', tamano_id,
        'cantidad', cantidad) order by linea_id, tamano_id), '[]') from linea_cantidades),
    'insumos', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'nombre', nombre, 'categoria_id', categoria_id,
        'proveedor_id', proveedor_id, 'activo', activo, 'costo_paquete', costo_paquete, 'presentacion', presentacion,
        'unidad', unidad, 'costo_unitario', costo_unitario) order by id), '[]') from insumos),
    'categoriasInsumo', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'nombre', nombre) order by id), '[]')
      from categorias_insumo),
    'proveedores', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'nombre', nombre) order by id), '[]')
      from proveedores),
    'resumen', (select coalesce(jsonb_agg(jsonb_build_object('producto_id', producto_id, 'producto', producto,
        'activo', activo, 'categoria', categoria, 'tamano_id', tamano_id, 'tamano', tamano, 'tamano_orden', tamano_orden,
        'canal', canal, 'canal_orden', canal_orden, 'precio_canal', precio_canal, 'venta_neta', venta_neta,
        'comision', comision, 'costo_envase', costo_envase, 'costo', costo, 'food_cost', food_cost, 'margen', margen,
        'margen_pct', margen_pct) order by producto_id, tamano_id, canal_id), '[]') from v_resumen),
    'canales', (select coalesce(jsonb_agg(jsonb_build_object('nombre', nombre, 'orden', orden) order by id), '[]')
      from canales),
    'codigosPos', (select coalesce(jsonb_agg(jsonb_build_object('codigo', codigo, 'receta_id', receta_id)
        order by codigo), '[]') from producto_codigo_pos),
    'preciosLista', (select coalesce(jsonb_agg(jsonb_build_object('producto_id', producto_id, 'tamano_id', tamano_id,
        'lista', lista, 'canal', canal, 'precio', precio) order by producto_id, tamano_id, lista, canal), '[]')
      from precios_lista))
$$;

-- El de cada noche: null si nada cambió desde el último corte (automático o manual).
create function public.costeo_corte_diario() returns bigint
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_datos jsonb;
  v_huella text;
  v_id bigint;
begin
  perform pg_advisory_xact_lock(hashtext('costeo_cortes'));
  v_datos := public.costeo_foto();
  v_huella := md5(v_datos::text);
  if v_huella is not distinct from (select huella from public.costeo_cortes order by id desc limit 1) then
    return null;
  end if;
  insert into public.costeo_cortes (fecha, origen, huella, datos)
  values ((now() at time zone 'America/Mexico_City')::date, 'automatico', v_huella, v_datos)
  returning id into v_id;
  return v_id;
end $$;

-- «Guardar corte»: cualquier rol de Costeo, con nombre. Se guarda aunque nada haya cambiado (el nombre importa).
create function public.costeo_guardar_corte(p_nombre text) returns bigint
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_datos jsonb;
  v_id bigint;
begin
  if not public.tiene_rol('compras', 'operaciones', 'finanzas', 'admin') then
    raise exception 'Sin acceso a Costeo.' using errcode = '42501';
  end if;
  if p_nombre is null or length(btrim(p_nombre)) not between 1 and 80 then
    raise exception 'Ponle un nombre al corte (hasta 80 letras).';
  end if;
  perform pg_advisory_xact_lock(hashtext('costeo_cortes'));
  v_datos := public.costeo_foto();
  insert into public.costeo_cortes (fecha, origen, nombre, creado_por, huella, datos)
  values ((now() at time zone 'America/Mexico_City')::date, 'manual', btrim(p_nombre), auth.uid(), md5(v_datos::text),
    v_datos)
  returning id into v_id;
  return v_id;
end $$;

revoke all on function public.costeo_foto(), public.costeo_corte_diario(), public.costeo_guardar_corte(text)
  from public, anon, authenticated;
grant execute on function public.costeo_guardar_corte(text) to authenticated;

-- El primer corte, hoy mismo, y uno cada noche: 05:50 UTC = 23:50 en la Ciudad de México. pg_cron no existe en PGlite.
select public.costeo_corte_diario();
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    perform cron.schedule('costeo-corte-diario', '50 5 * * *', $c$ select public.costeo_corte_diario() $c$);
  end if;
end $$;
