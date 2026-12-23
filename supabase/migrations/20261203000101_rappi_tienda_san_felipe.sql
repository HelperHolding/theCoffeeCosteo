-- Rappi del portal en San Felipe (795 / Jestor 702, Chihuahua), que en el lote 8 (migración 86, 2026-11-20) quedó
-- solo con el POS porque su tienda no aparecía en la cuenta del portal. Una fila, como las migraciones 86 y 100.
-- ID y nombre del filtro de sucursales del portal (brand/family/email, leído el 2026-12-03 con la sesión del lector,
-- solo lectura): «The Coffee  San Felipe CUU» = MX1930499688; sus pedidos dicen «The Coffee San Felipe». Sin Turbo.
-- Comprobada con una corrida manual del lector solo para esa tienda (1-nov a 2-dic): 10 pedidos, el primero el 21-nov.
-- Hora: Chihuahua va en hora del centro todo el año, igual que el portal de Rappi.
-- Sin esta fila, rappi_importar rechaza el lote completo si llega la tienda: este alta va ANTES de agregarla a
-- RAPPI_TIENDAS en el servidor.
insert into public.rappi_tiendas (rappi_tienda_id, company_id, nombre, canal) values
  ('MX1930499688', 795, 'The Coffee San Felipe', 'normal');
