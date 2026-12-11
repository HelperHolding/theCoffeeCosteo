-- BI F3 · Rappi de Zoho (docs/bi/06-RAPPI-ZOHO.md): el aviso «El Rappi de Zoho todavía no se carga» (tiendas_sin_rappi)
-- contaba toda tienda con un día 'pos' sin Rappi del POS, aunque ese día ya tuviera su carga 'zoho_rappi'. Ahora un día
-- cuenta como pendiente solo si no trae Rappi del POS NI tiene carga zoho_rappi. Lo demás es igual a la migración 73.

create or replace function public.bi_opciones(p jsonb) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  d date := (p->>'desde')::date;
  h date := (p->>'hasta')::date;
  v integer[];
  r jsonb;
begin
  if d is null or h is null or d > h or h - d > 1100 then
    raise exception 'Periodo inválido (máximo 1,100 días).';
  end if;
  v := array(select t.company_id from public.bi_tiendas t where public.ventas_lectura(t.company_id, 'bi'));
  select jsonb_build_object(
    'tiendas', coalesce((select jsonb_agg(jsonb_build_object('company_id', t.company_id, 'store_id', t.store_id,
        'nombre', t.nombre, 'franquiciatario', t.franquiciatario, 'tipo', t.tipo) order by t.nombre)
      from public.bi_tiendas t where t.company_id = any(v)), '[]'),
    'franquiciatarios', coalesce((select jsonb_agg(x order by x) from (select distinct franquiciatario x
      from public.bi_tiendas where company_id = any(v) and franquiciatario is not null) y), '[]'),
    'tipos', coalesce((select jsonb_agg(x order by x) from (select distinct tipo x
      from public.bi_tiendas where company_id = any(v)) y), '[]'),
    'categorias', (select jsonb_agg(x order by x) from (select distinct categoria_master x
      from public.bi_clasificacion_producto union select 'Sin clasificar') y),
    'grupos', (select jsonb_agg(x order by x) from (select distinct grupo x
      from public.bi_clasificacion_producto union select 'Otros') y),
    'productos', coalesce((select jsonb_agg(x order by x) from (select distinct l.nombre x from public.bi_lineas l
      where l.company_id = any(v) and l.fecha between d and h) y), '[]'),
    'pagos', coalesce((select jsonb_agg(x order by x) from (select distinct coalesce(mp.etiqueta, l.metodo_pago) x
      from public.bi_lineas l
      left join public.bi_mapeo_pago mp on mp.metodo_pos = l.metodo_pago and mp.tipo_pos = l.tipo_pago
        and mp.smartphone = l.smartphone and l.fecha >= mp.vigente_desde
        and (mp.vigente_hasta is null or l.fecha <= mp.vigente_hasta)
      where l.company_id = any(v) and l.fecha between d and h) y), '[]'),
    'semanas', coalesce((select jsonb_agg(w order by a, s) from (select distinct public.bi_anio_semana(l.fecha) a,
        public.bi_semana(l.fecha) s, 'W' || public.bi_semana(l.fecha) || ' ' || public.bi_anio_semana(l.fecha) w
      from public.bi_lineas l where l.company_id = any(v) and l.fecha between d and h) y), '[]'),
    'ultimo_corte', (select max(k.leido_en) from public.bi_cargas k
      where k.fuente = 'pos' and k.company_id = any(v) and k.fecha between d and h),
    -- Tiendas con algún día del periodo sin Rappi: ni del POS (portal) ni cargado de Zoho (F3).
    'tiendas_sin_rappi', (select count(distinct k.company_id) from public.bi_cargas k
      where k.fuente = 'pos' and k.company_id = any(v) and k.fecha between d and h and not k.rappi_en_pos
        and not exists (select 1 from public.bi_cargas z where z.fuente = 'zoho_rappi'
          and z.company_id = k.company_id and z.fecha = k.fecha))
  ) into r;
  return r;
end $$;
