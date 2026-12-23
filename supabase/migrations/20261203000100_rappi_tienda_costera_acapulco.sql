-- Rappi del portal en Costera Acapulco (790 / Jestor 698), dada de alta solo con el POS el 2026-11-26
-- (docs/sucursales/15) porque su tienda todavía no aparecía en la cuenta del portal. Una fila, como la migración 86.
-- ID y nombre del filtro de sucursales del portal (brand/family/email, leído el 2026-12-03 con la sesión del lector,
-- solo lectura): «The Coffee - Costera Acapulco» = MX1930500864. No tiene Turbo en el portal.
-- Comprobada con una corrida manual del lector solo para esa tienda (25-nov a 2-dic): 7 pedidos, todos con ese nombre.
-- Hora: Guerrero va en hora del centro, igual que el portal de Rappi.
-- Sin esta fila, rappi_importar rechaza el lote completo si llega la tienda: este alta va ANTES de agregarla a
-- RAPPI_TIENDAS en el servidor.
insert into public.rappi_tiendas (rappi_tienda_id, company_id, nombre, canal) values
  ('MX1930500864', 790, 'The Coffee - Costera Acapulco', 'normal');
