-- Rappi Turbo del portal en Calle 47 (601 / Jestor 452, Mérida), que hasta ahora solo tenía la tienda normal
-- (MX1930395090, migración 56). La tienda Turbo apareció en la cuenta del portal a fines de noviembre.
-- ID y nombre del filtro de sucursales del portal (brand/family/email, leído el 2026-12-04 con la sesión del lector,
-- solo lectura): «The Coffee Calle 47 Turbo» = MX1930505932, el mismo nombre que traen sus pedidos.
-- Comprobada con una corrida manual del lector solo para esa tienda (4-nov a 4-dic, sin guardar): 7 pedidos, el
-- primero el 2-dic.
-- Sin esta fila, rappi_importar rechaza el lote completo si llega la tienda: este alta va ANTES de agregarla a
-- RAPPI_TIENDAS en el servidor.
insert into public.rappi_tiendas (rappi_tienda_id, company_id, nombre, canal) values
  ('MX1930505932', 601, 'The Coffee Calle 47 Turbo', 'turbo');
