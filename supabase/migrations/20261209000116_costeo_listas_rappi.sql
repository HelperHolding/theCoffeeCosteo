-- Listas B y C también en Rappi: Rappi cobra más en las sucursales de las listas B y C (menú publicado en Rappi).
-- precios_lista (migración 115) gana el canal: 'mostrador' (Mostrador y App propia, lo que ya había) o 'rappi'.
-- La lista A de Rappi sigue siendo el precio del canal Rappi de Costeo (v_resumen / precio_canal_manual).
alter table public.precios_lista
  add column canal text not null default 'mostrador' check (canal in ('mostrador', 'rappi'));
alter table public.precios_lista drop constraint precios_lista_producto_id_tamano_id_lista_key;
alter table public.precios_lista add constraint precios_lista_unica unique (producto_id, tamano_id, lista, canal);
comment on table public.precios_lista is
  'Precio por producto × tamaño × canal (mostrador o rappi) en las listas B y C. La lista A es producto_tamanos.precio_lista (mostrador) y el canal Rappi de Costeo (rappi).';
