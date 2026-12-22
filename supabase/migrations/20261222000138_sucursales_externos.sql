-- Sucursales para usuarios externos al grupo (roles 'franquiciado' y 'tienda'; Carlos, 2026-12-22: el franquiciatario
-- de Guadalajara ve su tablero y sus sucursales). Hasta hoy, con el módulo Sucursales cualquiera veía TODAS las de un
-- tablero de ciudad y los anuncios de RappiAds de toda la marca. Un externo solo ve lo que tiene asignado en
-- perfil_sucursales: las sucursales de otro franquiciatario (p. ej. 808, Plaza Sania) y lo nacional le quedan fuera.
-- Los internos no cambian. Solo reemplaza tres funciones; sus permisos (grants) se conservan.
--
-- Orden: aplicar esta migración ANTES de dar el módulo Sucursales a un externo.

-- 1. Lectura de toda la red (tableros de ciudad completos y sucursales_ads_nacional): módulo Sucursales y NO externo.
create or replace function public.sucursales_modulo_lectura() returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select (auth.jwt()->>'client_id') is null and exists (
    select 1 from public.perfiles p
    join public.perfil_modulos m on m.user_id = p.user_id and m.modulo = 'sucursales'
    where p.user_id = auth.uid() and p.activo and p.rol not in ('franquiciado', 'tienda'))
$$;

-- 2. Sucursales de un tablero de ciudad: todas para los internos; para un externo, solo sus asignadas
--    (sucursales_acceso ya exige sesión del portal, perfil activo, módulo y asignación). Todas las RPC
--    sucursales_ciudad_* parten de aquí.
create or replace function public.sucursales_ciudad_companias(p_ciudad text) returns integer[]
language sql stable security definer set search_path = public, pg_temp as $$
  select array(
    select c.company_id from public.sucursales_ciudades c
    where c.ciudad = p_ciudad
      and ((select public.sucursales_modulo_lectura()) or public.sucursales_acceso(c.company_id))
    order by c.company_id)
$$;

-- 3. Rappi de una sucursal: el mensaje de la última corrida del lector habla de toda la red (tiendas, pedidos, Ads), así
--    que solo va a los internos. Copia de la migración 90; lo único que cambia es 'mensaje' (el estado sigue igual).
create or replace function public.sucursales_rappi_portal(p_company integer, p_desde date, p_hasta date)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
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
    'ultima_corrida', (select jsonb_build_object('inicio', c.inicio, 'tipo', c.tipo, 'estado', c.estado,
        'mensaje', case when public.sucursales_modulo_lectura() then c.mensaje end)
      from public.rappi_corridas c order by c.id desc limit 1),
    'ultima_ok', (select max(c.inicio) from public.rappi_corridas c where c.estado in ('ok', 'sin_ordenes')),
    'conteos', coalesce((select jsonb_agg(jsonb_build_object('tienda', n.rappi_tienda_id, 'fecha', n.fecha,
        'total_rows', n.total_rows, 'devueltos', n.devueltos) order by n.fecha, n.rappi_tienda_id)
      from public.rappi_conteos n join public.rappi_tiendas t using (rappi_tienda_id)
      where t.company_id = p_company and n.fecha between p_desde and p_hasta), '[]'),
    'pedidos', coalesce((select jsonb_agg(jsonb_build_object(
        'id', p.rappi_pedido_id::text, 'tienda', p.rappi_tienda_id, 'creado', p.creado_local, 'fecha', p.fecha_local,
        'estado', p.estado, 'estado_nombre', p.estado_nombre, 'en_disputa', p.en_disputa,
        'estado_disputa', p.estado_disputa, 'metodo_pago', p.metodo_pago, 'bruto', p.bruto,
        'descuento_aliado', p.descuento_aliado, 'descuento_venta', public.rappi_descuento_venta(p), 'estado_anterior', p.estado_anterior, 'revisar', p.revisar,
        'cambios', (select count(*) from public.rappi_pedido_cambios c where c.rappi_pedido_id = p.rappi_pedido_id),
        'productos', coalesce((select jsonb_agg(jsonb_build_object('nombre', x.nombre, 'unidades', x.unidades,
            'precio', x.precio, 'opciones', x.opciones) order by x.linea)
          from public.rappi_pedido_productos x where x.rappi_pedido_id = p.rappi_pedido_id), '[]'))
        order by p.creado_local desc)
      from public.rappi_pedidos p
      where p.company_id = p_company and p.fecha_local between p_desde and p_hasta), '[]'));
end $$;
