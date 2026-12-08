-- Tablero de México · Ads (docs/rappi-portal/10): lectura de RappiAds (tablas de la migración 106, que llena el lector
-- del portal por rappi_importar_ads) para el apartado «Ads». Decisión de Carlos (2026-12-08): «Los que tengan acceso al
-- tablero de méxico pueden ver este apartado»: con el módulo Sucursales se ve todo (totales de las cuentas, todas las
-- tiendas y todas las inversiones); sin él, null. Las tablas siguen cerradas: solo se leen desde aquí.
--
-- p_desde..p_hasta: la semana elegida (lunes a domingo). p_tendencia_desde: desde dónde van los días de la tendencia
-- (hasta 17 semanas). p_marcas: cuentas de RappiAds (575472 The Coffee, 622404 The Coffee - Turbo); null = las dos.
-- Importes en pesos tal como los guarda la 106; las fechas de las inversiones, como timestamptz (la pantalla las pasa a
-- la hora del centro).
create function public.sucursales_ads_nacional(
  p_desde date,
  p_hasta date,
  p_tendencia_desde date,
  p_marcas bigint[] default null
) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_dias_hasta date;
begin
  if not public.sucursales_modulo_lectura() then
    return null;
  end if;
  if p_desde is null or p_hasta is null or p_tendencia_desde is null or p_desde > p_hasta
    or p_tendencia_desde > p_desde or p_hasta - p_tendencia_desde > 120 then
    raise exception 'Periodo inválido.';
  end if;

  select max(m.fecha) into v_dias_hasta
  from public.rappi_ads_desempeno_marca m
  where p_marcas is null or m.marca_id = any(p_marcas);

  return jsonb_build_object(
    'leido_en', (select max(c.inicio) from public.rappi_ads_corridas c where c.completa),
    'ultima_completa', (select c.completa from public.rappi_ads_corridas c order by c.inicio desc limit 1),
    'dias_hasta', v_dias_hasta,

    -- Las cuentas sumadas por día, de p_tendencia_desde a p_hasta; `marcas` = cuántas cuentas trajo ese día (si una
    -- falló, la pantalla no lo da por leído).
    'marca_dia', coalesce((
      select jsonb_agg(jsonb_build_object('fecha', d.fecha, 'marcas', d.marcas, 'inversion', d.inversion,
          'inversion_total', d.inversion_total, 'coinversion', d.coinversion, 'clics', d.clics, 'ordenes', d.ordenes,
          'ventas', d.ventas, 'ordenes_atrib', d.ordenes_atrib, 'ventas_atrib', d.ventas_atrib) order by d.fecha)
      from (
        select m.fecha, count(distinct m.marca_id)::int marcas, sum(m.inversion) inversion,
          sum(m.inversion_total) inversion_total,
          sum(m.coinversion) coinversion, sum(m.clics) clics, sum(m.ordenes) ordenes, sum(m.ventas) ventas,
          sum(m.ordenes_atrib) ordenes_atrib, sum(m.ventas_atrib) ventas_atrib
        from public.rappi_ads_desempeno_marca m
        where m.fecha between p_tendencia_desde and p_hasta and (p_marcas is null or m.marca_id = any(p_marcas))
        group by m.fecha
      ) d), '[]'::jsonb),

    -- Por tipo de cliente (nuevos, retenidos, reactivados), sumado en la semana.
    'tipos', coalesce((
      select jsonb_agg(jsonb_build_object('tipo', x.tipo, 'inversion', x.inversion, 'clics', x.clics,
          'ordenes', x.ordenes, 'ventas', x.ventas, 'ordenes_atrib', x.ordenes_atrib, 'ventas_atrib', x.ventas_atrib)
          order by x.tipo)
      from (
        select t->>'tipo' tipo, sum((t->>'inversion')::numeric) inversion, sum((t->>'clics')::numeric) clics,
          sum((t->>'ordenes')::numeric) ordenes, sum((t->>'ventas')::numeric) ventas,
          sum((t->>'ordenes_atrib')::numeric) ordenes_atrib, sum((t->>'ventas_atrib')::numeric) ventas_atrib
        from public.rappi_ads_desempeno_marca m,
          jsonb_array_elements(case when jsonb_typeof(m.tipos) = 'array' then m.tipos else '[]'::jsonb end) t
        where m.fecha between p_desde and p_hasta and (p_marcas is null or m.marca_id = any(p_marcas))
          and t->>'tipo' is not null
        group by t->>'tipo'
      ) x), '[]'::jsonb),

    -- Prime contra no Prime, sumado en la semana.
    'prime', coalesce((
      select jsonb_agg(jsonb_build_object('grupo', x.grupo, 'inversion', x.inversion, 'clics', x.clics,
          'ordenes', x.ordenes, 'ventas', x.ventas, 'ordenes_atrib', x.ordenes_atrib, 'ventas_atrib', x.ventas_atrib)
          order by x.grupo desc)
      from (
        select g.grupo, sum((m.prime->g.grupo->>'inversion')::numeric) inversion,
          sum((m.prime->g.grupo->>'clics')::numeric) clics, sum((m.prime->g.grupo->>'ordenes')::numeric) ordenes,
          sum((m.prime->g.grupo->>'ventas')::numeric) ventas,
          sum((m.prime->g.grupo->>'ordenes_atrib')::numeric) ordenes_atrib,
          sum((m.prime->g.grupo->>'ventas_atrib')::numeric) ventas_atrib
        from public.rappi_ads_desempeno_marca m
        cross join (values ('prime'), ('no_prime')) g(grupo)
        where m.fecha between p_desde and p_hasta and (p_marcas is null or m.marca_id = any(p_marcas))
          and jsonb_typeof(m.prime->g.grupo) = 'object'
        group by g.grupo
      ) x), '[]'::jsonb),

    -- Por tienda en la semana, con su sucursal y canal si es de rappi_tiendas (si no, company_id y canal nulos).
    'tiendas', coalesce((
      select jsonb_agg(jsonb_build_object('rappi_tienda_id', x.rappi_tienda_id, 'company_id', x.company_id,
          'canal', x.canal, 'inversion', x.inversion, 'clics', x.clics, 'ordenes', x.ordenes, 'ventas', x.ventas,
          'ordenes_atrib', x.ordenes_atrib, 'ventas_atrib', x.ventas_atrib) order by x.rappi_tienda_id)
      from (
        select d.rappi_tienda_id, t.company_id, t.canal, sum(d.inversion) inversion, sum(d.clics) clics,
          sum(d.ordenes) ordenes, sum(d.ventas) ventas, sum(d.ordenes_atrib) ordenes_atrib,
          sum(d.ventas_atrib) ventas_atrib
        from public.rappi_ads_desempeno d
        left join public.rappi_tiendas t on t.rappi_tienda_id = d.rappi_tienda_id
        where d.fecha between p_desde and p_hasta and (p_marcas is null or d.marca_id = any(p_marcas))
        group by d.rappi_tienda_id, t.company_id, t.canal
      ) x), '[]'::jsonb),

    -- Por tienda, los mismos días una semana antes (para el cambio de cada sucursal): solo los días que la semana
    -- elegida ya tiene, igual que la comparación de la marca (una semana en curso o con un día sin leer).
    'tiendas_anterior', coalesce((
      select jsonb_agg(jsonb_build_object('rappi_tienda_id', x.rappi_tienda_id, 'inversion', x.inversion,
          'ventas_atrib', x.ventas_atrib) order by x.rappi_tienda_id)
      from (
        select d.rappi_tienda_id, sum(d.inversion) inversion, sum(d.ventas_atrib) ventas_atrib
        from public.rappi_ads_desempeno d
        where d.fecha between p_desde - 7 and p_hasta - 7 and (p_marcas is null or d.marca_id = any(p_marcas))
          and d.fecha + 7 in (
            select m.fecha from public.rappi_ads_desempeno_marca m
            where m.fecha between p_desde and p_hasta and (p_marcas is null or m.marca_id = any(p_marcas)))
        group by d.rappi_tienda_id
      ) x), '[]'::jsonb),

    -- Todas las inversiones (activas e inactivas) con las tiendas de su campaña.
    'inversiones', coalesce((
      select jsonb_agg(jsonb_build_object('periodo_id', i.periodo_id, 'marca_id', i.marca_id,
          'inversion_id', i.inversion_id, 'campana_id', i.campana_id, 'nombre', i.nombre, 'estado', i.estado,
          'creada', i.creada, 'inicio', i.inicio, 'fin', i.fin, 'presupuesto', i.presupuesto,
          'consumido', i.consumido, 'tipo_presupuesto', i.tipo_presupuesto, 'descuento_pct', i.descuento_pct,
          'paga_rappi', i.paga_rappi,
          'tiendas', coalesce((
            select jsonb_agg(jsonb_build_object('rappi_tienda_id', v.rappi_tienda_id, 'company_id', t.company_id,
                'canal', t.canal) order by v.rappi_tienda_id)
            from public.rappi_ads_inversion_tiendas v
            left join public.rappi_tiendas t on t.rappi_tienda_id = v.rappi_tienda_id
            where v.periodo_id = i.periodo_id), '[]'::jsonb))
          order by i.inicio desc nulls last, i.periodo_id desc)
      from public.rappi_ads_inversiones i
      where p_marcas is null or i.marca_id = any(p_marcas)), '[]'::jsonb)
  );
end $$;

revoke all on function public.sucursales_ads_nacional(date, date, date, bigint[]) from public, anon;
grant execute on function public.sucursales_ads_nacional(date, date, date, bigint[]) to authenticated;
