-- Franquiciatarios · unidad «botella (N ml)» (Carlos, 2026-12-10): el Topo Chico pasa a costearse en ml en Costeo
-- (presentación 355 ml) y en la sucursal se sigue contando por botella. Convierte como «paquete»/«plancha»: 1 botella =
-- la presentación del insumo de Costeo. Igual que factorConteo (lib/franquiciatarios/unidades.ts).
create or replace function public.franq_factor_costeo(p_unidad text, p_costeo text, p_presentacion numeric)
returns numeric
language sql immutable set search_path = public, pg_temp as $$
  select case
    when u ~ '^(paquete|plancha|botella)' then case when p_costeo in ('pza', 'gr', 'ml') then greatest(coalesce(p_presentacion, 1), 1) end
    when u ~ '^(kg|kgs|kilo|kilos|kilogramo|kilogramos)\M' then case when p_costeo = 'gr' then 1000 end
    when u ~ '^(l|lt|lts|litro|litros)\M' then case when p_costeo = 'ml' then 1000 end
    else case when p_costeo = 'pza' then 1 end
  end
  from (select translate(lower(btrim(coalesce(p_unidad, ''))), 'áéíóú', 'aeiou') u) x
$$;
