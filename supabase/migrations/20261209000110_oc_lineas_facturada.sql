-- En camino por partida (plan de abasto de Victor, 08-dic): pendiente = cantidad − máx(recibido, facturado).
-- Lo facturado ya entra al contable de Zoho aunque no se haya registrado la recepción.
alter table public.com_zoho_oc_lineas add column if not exists cantidad_facturada numeric;
comment on column public.com_zoho_oc_lineas.cantidad_facturada is 'Zoho quantity_billed de la partida (suma por SKU). null: aún no sincronizada. Lo escribe zoho-sync.';
