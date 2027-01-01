-- BI · Productos que caían en «Otros» (2026-12-08).
-- 1. Clasifica los códigos nuevos (temporada navideña, Stanley, Coconut Matcha, focaccias, combos…) y corrige los 8
--    que la semilla de Zoho dejó en «Otros». Supuestos marcados abajo; se corrigen con otra fila o un update.
-- 2. Respaldo por nombre: una venta de Rappi sin enlace al POS llega como «RAPPI:<nombre>» o «RAPPI-COMBO:<nombre>»
--    (lib/sucursales/rappi-pos.ts). Si ese código no tiene clasificación, toma la del código sin prefijo.

insert into public.bi_clasificacion_producto (codigo, vigente_desde, categoria_master, grupo, contiene_cafe, promocion, origen)
select codigo, date '2024-01-01', categoria_master, grupo, contiene_cafe, 'Producto regular', 'portal-2026-12-08'
from (values
  -- Temporada: igual que Zoho (17-nov). Supuesto: los Mocha y los Gingerbread Latte llevan espresso; los Matcha no.
  ('PEPMOLAPP', 'Seasonal', 'Bebida', 'Sí'),
  ('PEPMIALPP', 'Seasonal', 'Bebida', 'Sí'),
  ('PEPPERMINT MOCHA LATTE', 'Seasonal', 'Bebida', 'Sí'),
  ('PEPPERMINT MOCHA ICED LATTE', 'Seasonal', 'Bebida', 'Sí'),
  ('PEPIMLAPP', 'Seasonal', 'Bebida', 'No'),
  ('PEPMMLAPP', 'Seasonal', 'Bebida', 'No'),
  ('PEPPERMINT MOCHA ICED MATCHA', 'Seasonal', 'Bebida', 'No'),
  ('PEPPERMINT MOCHA MATCHA LATTE', 'Seasonal', 'Bebida', 'No'),
  ('GINBLAAPP', 'Seasonal', 'Bebida', 'Sí'),
  ('GINBILAPP', 'Seasonal', 'Bebida', 'Sí'),
  ('GINGERBREAD LATTE', 'Seasonal', 'Bebida', 'Sí'),
  ('GINGERBREAD ICED LATTE', 'Seasonal', 'Bebida', 'Sí'),
  -- Comida navideña, como GIBRNAAPP.
  ('CHRISTMAS GINGERBREAD', 'Natal', 'Comida', 'No'),
  ('ROSCA DE REYES', 'Natal', 'Comida', 'No'),
  ('KING’S CAKE', 'Natal', 'Comida', 'No'),
  -- Panadería dulce.
  ('PAN DE MUERTO DE NARANJA', 'Panadería Dulce', 'Comida', 'No'),
  ('RAPPIPANMUENAR', 'Panadería Dulce', 'Comida', 'No'),
  ('SPOBISAPP', 'Panadería Dulce', 'Comida', 'No'),
  ('SPOOKY BISCUITS', 'Panadería Dulce', 'Comida', 'No'),
  ('SPOOKY BISCUIT', 'Panadería Dulce', 'Comida', 'No'),
  ('COOCARAPP', 'Panadería Dulce', 'Comida', 'No'),
  ('SALTED CARAMEL COOKIE', 'Panadería Dulce', 'Comida', 'No'),
  ('COOMACAPP', 'Panadería Dulce', 'Comida', 'No'),
  ('MACADAMIA COOKIE', 'Panadería Dulce', 'Comida', 'No'),
  ('ROULETTE HAZELNUT', 'Panadería Dulce', 'Comida', 'No'),
  ('ALMOND CROISSANT', 'Panadería Dulce', 'Comida', 'No'),
  ('BROWNIE WITH ICE CREAM', 'Panadería Dulce', 'Comida', 'No'),
  ('CROISSANT CON CREMA DE MATCHA', 'Panadería Dulce', 'Comida', 'No'),
  -- Supuesto: el croissant solo de queso va como el de jamón y queso.
  ('CROISSANT FILLED WITH CHEESE', 'Panadería Salada', 'Comida', 'No'),
  ('FOCACCIA HAM', 'Sandwiches', 'Comida', 'No'),
  ('FOCACCIA SERRANO HAM', 'Sandwiches', 'Comida', 'No'),
  -- Combos. The Perfect Match: bebida (casi todas con café) + Cinnamon Roll o Croissant de jamón y queso.
  ('THE PERFECT MATCH', 'Combo con Panadería Dulce', 'Combo', 'Sí'),
  ('PAN DE MUERTO TRADICIONAL + TRUE WHITE', 'Combo con Panadería Dulce', 'Combo', 'Sí'),
  ('ROULETTE HAZELNUT + AMERICANO', 'Combo con Panadería Dulce', 'Combo', 'Sí'),
  ('TRUE WHITE + PAIN AU CHOCOLAT', 'Combo con Panadería Dulce', 'Combo', 'Sí'),
  ('ICED LATTE + COOKIE TRADICIONAL', 'Combo con Panadería Dulce', 'Combo', 'Sí'),
  ('CHALEMAPP', 'Combo con Panadería Dulce', 'Combo', 'No'),
  ('CHAI LATTE + LEMON CAKE', 'Combo con Panadería Dulce', 'Combo', 'No'),
  -- Bebidas.
  ('FOACMAAPP', 'Bebida Fría', 'Bebida', 'No'),
  ('FOAM COCONUT MATCHA', 'Bebida Fría', 'Bebida', 'No'),
  ('COCMALAAP', 'Bebidas Calientes', 'Bebida', 'No'),
  ('COCONUT MATCHA LATTE', 'Bebidas Calientes', 'Bebida', 'No'),
  ('ESPRESSO TONIC', 'Bebida Fría', 'Bebida', 'Sí'),
  ('COLD DRIP V60 + MILK', 'Bebida Fría', 'Bebida', 'Sí'),
  ('PROTEIN COLD FOAM ICED LATTE', 'Bebida Fría', 'Bebida', 'Sí'),
  ('ZOE WATER TWIST', 'Bebidas Cerradas', 'Bebida', 'No'),
  ('STILL EVIAN WATER 500ML', 'Bebidas Cerradas', 'Bebida', 'No'),
  -- Supuesto: no se sabe si lleva café; queda sin marcar.
  ('TRIPLE FRAP', 'Fraps', 'Bebida', null),
  -- Merch.
  ('TERSTAAPP', 'Merch', 'Merch', 'No'),
  ('TERMSTAPP', 'Merch', 'Merch', 'No'),
  ('STANLEY TUMBLER - 8OZ', 'Merch', 'Merch', 'No'),
  ('STANLEY TUMBLER - 12OZ', 'Merch', 'Merch', 'No'),
  ('TOTEBAGS トートバッグ', 'Merch', 'Merch', 'No')
) v(codigo, categoria_master, grupo, contiene_cafe)
on conflict (codigo, vigente_desde) do update set
  categoria_master = excluded.categoria_master, grupo = excluded.grupo, contiene_cafe = excluded.contiene_cafe,
  origen = excluded.origen;

-- bi_lineas_filtradas: misma definición que la 43; la clasificación cae al código sin prefijo de Rappi.
create or replace function public.bi_lineas_filtradas(p jsonb, p_desde date, p_hasta date, p_con_semanas boolean)
returns table (fuente text, company_id integer, fecha date, pedido text, canal text, hora smallint, codigo text,
  nombre text, unidades numeric, importe_cent bigint, importe_neto_cent bigint, etiqueta_pago text, grupo text, categoria_master text,
  contiene_cafe text, promocion text)
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v integer[];
begin
  v := array(select t.company_id from public.bi_tiendas_filtradas(p) t);
  return query
  select l.fuente, l.company_id, l.fecha, l.pedido, l.canal, l.hora, l.codigo, l.nombre, l.unidades, l.importe_cent,
    coalesce(l.importe_neto_cent, l.importe_cent), coalesce(mp.etiqueta, l.metodo_pago), coalesce(cl.grupo, 'Otros'), coalesce(cl.categoria_master, 'Sin clasificar'),
    cl.contiene_cafe, coalesce(cl.promocion, 'Producto regular')
  from public.bi_lineas l
  left join public.bi_mapeo_pago mp on mp.metodo_pos = l.metodo_pago and mp.tipo_pos = l.tipo_pago and mp.smartphone = l.smartphone
    and l.fecha >= mp.vigente_desde and (mp.vigente_hasta is null or l.fecha <= mp.vigente_hasta)
  left join lateral (select c.* from public.bi_clasificacion_producto c
    where c.codigo in (l.codigo, regexp_replace(l.codigo, '^RAPPI(-COMBO)?:', '')) and c.vigente_desde <= l.fecha
    order by (c.codigo = l.codigo) desc, c.vigente_desde desc limit 1) cl on true
  where l.company_id = any(v) and l.fecha between p_desde and p_hasta
    -- Rappi de Zoho solo si ese día el POS no trae Rappi.
    and (l.fuente <> 'zoho_rappi' or not exists (select 1 from public.bi_cargas k where k.fuente = 'pos'
      and k.company_id = l.company_id and k.fecha = l.fecha and k.rappi_en_pos))
    and (jsonb_array_length(coalesce(p->'dias', '[]')) = 0 or extract(dow from l.fecha)::int in (select x::int from jsonb_array_elements_text(p->'dias') x))
    and (jsonb_array_length(coalesce(p->'horas', '[]')) = 0 or l.hora in (select x::smallint from jsonb_array_elements_text(p->'horas') x))
    -- Etiqueta de Zoho «W45 2026»: sin ceros a la izquierda.
    and (not p_con_semanas or jsonb_array_length(coalesce(p->'semanas', '[]')) = 0
      or ('W' || public.bi_semana(l.fecha) || ' ' || public.bi_anio_semana(l.fecha)) in (select x from jsonb_array_elements_text(p->'semanas') x))
    and (jsonb_array_length(coalesce(p->'categorias', '[]')) = 0 or coalesce(cl.categoria_master, 'Sin clasificar') in (select x from jsonb_array_elements_text(p->'categorias') x))
    and (jsonb_array_length(coalesce(p->'grupos', '[]')) = 0 or coalesce(cl.grupo, 'Otros') in (select x from jsonb_array_elements_text(p->'grupos') x))
    and (jsonb_array_length(coalesce(p->'cafe', '[]')) = 0 or cl.contiene_cafe in (select x from jsonb_array_elements_text(p->'cafe') x))
    and (jsonb_array_length(coalesce(p->'productos', '[]')) = 0 or l.nombre in (select x from jsonb_array_elements_text(p->'productos') x))
    and (jsonb_array_length(coalesce(p->'pagos', '[]')) = 0 or coalesce(mp.etiqueta, l.metodo_pago) in (select x from jsonb_array_elements_text(p->'pagos') x))
    and (p->>'monto_min' is null or coalesce(l.importe_neto_cent, l.importe_cent) >= (p->>'monto_min')::numeric * 100)
    and (p->>'monto_max' is null or coalesce(l.importe_neto_cent, l.importe_cent) <= (p->>'monto_max')::numeric * 100);
end $$;
revoke all on function public.bi_lineas_filtradas(jsonb, date, date, boolean) from public, anon, authenticated;
