-- Rappi del portal en Vía San Ángel Puebla (797 / Jestor 708) y Parque las Antenas (800 / Jestor 711), dadas de alta
-- con el POS el 2026-12-09 (#271). Una fila cada una, como las migraciones 86, 100 y 101.
-- IDs y nombres del filtro de sucursales del portal (brand/family/email, leído el 2026-12-14 con la sesión del lector,
-- solo lectura): «The Coffee Vía San Ángel Puebla» = MX1930494602 (ya estaba en la cuenta en el lote 8, migración 86,
-- pero entonces no tenía sucursal en la API) y «The Coffee Las Antenas» = MX1930505892. Las dos en la marca The Coffee
-- (575472), sin Turbo.
-- Comprobadas con una corrida manual del lector solo para esas tiendas (20-oct a 13-dic): Vía San Ángel 33 pedidos, el
-- primero el 5-dic; Las Antenas 11 pedidos, el primero el 10-dic.
-- Hora: Puebla y CDMX van en hora del centro.
-- Sin estas filas, rappi_importar rechaza el lote completo si llega una de las tiendas: este alta va ANTES de agregarlas
-- a RAPPI_TIENDAS en el servidor.
insert into public.rappi_tiendas (rappi_tienda_id, company_id, nombre, canal) values
  ('MX1930494602', 797, 'The Coffee Vía San Ángel Puebla', 'normal'),
  ('MX1930505892', 800, 'The Coffee Las Antenas', 'normal');
