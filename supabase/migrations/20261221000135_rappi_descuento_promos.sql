-- Descuento que paga la tienda en Rappi: solo se quitan las promociones que SÍ vienen dentro de descuento_aliado
-- (docs/franquiciatarios/05-COTEJO-MODULOS-ZOHO.md §6, OK de Carlos del 2026-12-21).
--
-- La migración 90 restaba TODO renglón 'order_discount'. Ese tipo mezcla dos cosas:
--   · «Pro Rewards - Premio The Coffee»: Rappi la incluye en total_discount_by_partner (descuento_aliado) y la paga
--     Rappi → se resta.
--   · «Te descontamos $80 en The Coffee», «Recibe $N en HEB»…: Rappi NO la incluye en descuento_aliado → no hay nada
--     que restar. Restarla dejaba el descuento de la tienda en 0 o corto y la venta neta inflada.
-- Sin nombre (description nula) hay de las dos: va dentro solo si el total no lo explican la oferta de producto y el
-- cupón de la tienda (tipo 17).
--
-- Cotejado contra el export del almacén de datos de Rappi, 1 al 20 de diciembre de 2026: 8,965 de 8,965 órdenes.
-- Solo cambia esta función; sucursales_rappi_portal y el corte la leen igual. No escribe datos: los días ya guardados
-- se recalculan aparte (scripts/sucursales/recalcular-historial.ts --promos-rappi).

create or replace function public.rappi_descuento_venta(p public.rappi_pedidos)
returns numeric
language sql
stable
set search_path = public, pg_temp
as $$
  with d as (
    select x->>'type_description' as clase, x->>'type' as tipo, nullif(btrim(x->>'description'), '') as nombre,
      case
        when jsonb_typeof(x->'value') = 'number' then (x->'value')::text::numeric
        when jsonb_typeof(x->'value') = 'string' and x->>'value' ~ '^[[:space:]]*-?[0-9]+([.][0-9]+)?[[:space:]]*$' then (x->>'value')::numeric
      end as valor
    from jsonb_array_elements(case when jsonb_typeof(p.descuentos) = 'array' then p.descuentos else '[]'::jsonb end) x
  ), t as (
    select coalesce(sum(valor) filter (where clase = 'offer_by_product' or tipo = '17'), 0) as de_tienda,
      coalesce(sum(valor) filter (where clase = 'order_discount' and nombre ilike 'Pro Rewards%'), 0) as pro,
      coalesce(sum(valor) filter (where clase = 'order_discount' and nombre is null), 0) as sin_nombre
    from d
  )
  select least(p.bruto, greatest(coalesce(p.descuento_aliado, 0) - t.pro
    - case when coalesce(p.descuento_aliado, 0) > t.de_tienda + 0.02 then t.sin_nombre else 0 end, 0))
  from t
$$;

revoke all on function public.rappi_descuento_venta(public.rappi_pedidos) from public, anon, authenticated;
grant execute on function public.rappi_descuento_venta(public.rappi_pedidos) to service_role;
