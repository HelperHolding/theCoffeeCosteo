-- Rappi del portal en Paseo Tabasco (Villahermosa; 823 en el POS / Jestor 733), que abre el 22-dic-2026.
-- Una fila, como las migraciones 86, 100, 101, 127 y 132.
-- ID y nombre del filtro de sucursales del portal (brand/family/email, solo lectura): «The Coffee Paseo Tabasco», en la
-- marca The Coffee (575472), sin Turbo.
-- Leída el 2026-12-22 a las 12:53 MX sin guardar: todavía en pausa en Rappi (ON_HOLD), con menú cargado y sin pedidos
-- del 1 al 22-dic.
-- Hora: Tabasco va en hora del centro.
-- Sin esta fila, rappi_importar rechaza el lote completo si llega la tienda: este alta va ANTES de agregarla a
-- RAPPI_TIENDAS en el servidor.
insert into public.rappi_tiendas (rappi_tienda_id, company_id, nombre, canal) values
  ('MX1930511182', 823, 'The Coffee Paseo Tabasco', 'normal');
