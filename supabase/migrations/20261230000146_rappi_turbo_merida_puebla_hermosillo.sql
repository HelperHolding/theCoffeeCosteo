-- Rappi Turbo en tres sucursales que ya leen su Rappi normal: Arthouse Mérida (655), Andenes Hermosillo (664) y Centro
-- Histórico Puebla (761). Rappi las ligó a la cuenta entre el 28 y el 30-dic-2026.
-- IDs y nombres del filtro de sucursales del portal (brand/family/email, solo lectura, 2026-12-30 a las 11:58 MX), en la
-- marca The Coffee - Turbo (622404). Activas y sin pedidos del 16 al 30-dic.
-- Este alta va ANTES de agregarlas a RAPPI_TIENDAS en el servidor (rappi_importar rechaza el lote si falta una).
insert into public.rappi_tiendas (rappi_tienda_id, company_id, nombre, canal) values
  ('MX1930508895', 655, 'The Coffee Arthouse Merida - Turbo', 'turbo'),
  ('MX1930511686', 664, 'The Coffee Andenes Hermosillo - Turbo', 'turbo'),
  ('MX1930511681', 761, 'The Coffee Centro Histórico Puebla - Turbo', 'turbo');
