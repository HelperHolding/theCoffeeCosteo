-- Rappi del portal en las aperturas de diciembre que Rappi ya ligó a nuestra cuenta de Partners: Plaza Sania GDL
-- (808 / Jestor 722), Kauma Cumbres MTY (805 / 719), Mercado Romina (843 / 752, Tabasco) y Sonata (802 / 715, Puebla).
-- Una fila cada una, como las migraciones 86, 100, 101 y 127.
-- IDs y nombres del filtro de sucursales del portal (brand/family/email, leído el 2026-12-21 a las 9:51 MX con la sesión
-- del lector, solo lectura). Las cuatro están en la marca The Coffee (575472) y no tienen Turbo. No estaban en la lista
-- el 18-dic; aparecieron entre la lectura de Ads de las 7:28 del 21 y la revisión.
-- Comprobadas con una corrida manual del lector solo para esas tiendas (1 al 21-dic, sin guardar): Sania 3 pedidos (el
-- primero el 19-dic), Mercado Romina 2 (el 18-dic), Sonata 3 (el 20-dic) y Kauma Cumbres todavía ninguno.
-- La cuenta también trae «The Coffee Paseo Tabasco» (MX1930511182, 823 en el POS, sin ventas) y «The Coffee - Guadalupe
-- Inn» (MX1930510458), sin pedidos: no se dan de alta hasta que vendan y tengan sucursal en la plataforma.
-- Hora: Guadalajara, Monterrey, Puebla y Tabasco van en hora del centro.
-- Sin estas filas, rappi_importar rechaza el lote completo si llega una de las tiendas: este alta va ANTES de agregarlas
-- a RAPPI_TIENDAS en el servidor.
insert into public.rappi_tiendas (rappi_tienda_id, company_id, nombre, canal) values
  ('MX1930507040', 808, 'The Coffee Sania', 'normal'),
  ('MX1930510938', 805, 'The Coffee - Kauma Cumbres', 'normal'),
  ('MX1930510865', 843, 'The Coffee Mercado Romina', 'normal'),
  ('MX1930508887', 802, 'The Coffee Sonata', 'normal');
