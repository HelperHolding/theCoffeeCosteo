-- Rappi del portal en Campestre Morelia (814 en el POS / Jestor 727), que abrió el 28-dic-2026.
-- Una fila, como las migraciones 86, 100, 101, 127, 132 y 139.
-- ID y nombre del filtro de sucursales del portal (brand/family/email, solo lectura, 2026-12-30 a las 11:58 MX):
-- «The Coffee - Campestre Morelia», en la marca The Coffee (575472), sin Turbo. Activa y con 9 pedidos.
-- Hora: Michoacán va en hora del centro.
-- Sin esta fila, rappi_importar rechaza el lote completo si llega la tienda: este alta va ANTES de agregarla a
-- RAPPI_TIENDAS en el servidor.
insert into public.rappi_tiendas (rappi_tienda_id, company_id, nombre, canal) values
  ('MX1930511712', 814, 'The Coffee - Campestre Morelia', 'normal');
