-- Franquiciatarios · Plancha Focaccia ligada a PAN FOCACCIA (Carlos, 2026-12-10).
-- PAN FOCACCIA se costea en gramos (presentación 280 g = 1 plancha = 2 rebanadas = 2 Focaccia Ham). El artículo se
-- cuenta por plancha: la unidad «plancha (280 g)» convierte como «paquete», con la presentación del insumo de Costeo.
-- «paquete»/«plancha» ahora convierten también a gr y ml (antes solo a pza; la app ya usaba la presentación en todos
-- los casos: lib/franquiciatarios/unidades.ts). Igual que factorConteo.
create or replace function public.franq_factor_costeo(p_unidad text, p_costeo text, p_presentacion numeric)
returns numeric
language sql immutable set search_path = public, pg_temp as $$
  select case
    when u ~ '^(paquete|plancha)' then case when p_costeo in ('pza', 'gr', 'ml') then greatest(coalesce(p_presentacion, 1), 1) end
    when u ~ '^(kg|kgs|kilo|kilos|kilogramo|kilogramos)\M' then case when p_costeo = 'gr' then 1000 end
    when u ~ '^(l|lt|lts|litro|litros)\M' then case when p_costeo = 'ml' then 1000 end
    else case when p_costeo = 'pza' then 1 end
  end
  from (select translate(lower(btrim(coalesce(p_unidad, ''))), 'áéíóú', 'aeiou') u) x
$$;
