-- Abasto vs Venta (spec 2026-12-21-abasto-vs-venta-design.md §2.2): qué OC cubría un artículo en una semana pasada.
-- com_zoho_oc_lineas solo guarda las OCs abiertas (zoho-sync borra las recibidas); zoho-compras-sync ya lee el detalle de
-- cada OC, así que ahí se guardan sus líneas por SKU y lo recibido por SKU en cada recepción.
alter table public.com_compras_oc add column if not exists lineas jsonb;          -- [{sku, cantidad, recibida}]; null = aún no releída
alter table public.com_compras_recepcion add column if not exists skus jsonb;     -- {sku: cantidad recibida}

-- Releer todas las OCs desde el inicio (INICIO_OCS) para llenar las líneas; avanza de 20 en 20 por corrida.
update public.com_compras_sync_estado set oc_modificado_hasta = null, oc_ids_en_marca = '{}' where id = 1;
