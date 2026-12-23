-- Estatus de cada artículo tal como lo trae Zoho en el último sync (Inactivo, Compra Recurrente, Prueba…; null si Zoho
-- no manda estatus operativo). Lo escribe zoho-sync en cada corrida, también con el catálogo en modo "registrar", y la
-- simulación de Qué pedir lo usa antes que com_catalogo.estatus: un artículo inactivado en Zoho sale y uno nuevo activo
-- entra sin esperar a que alguien apruebe el cambio (pedido del usuario 2026-12-03).
alter table public.com_catalogo add column if not exists zoho_estatus text;
