-- BI · Mismas categorías que Zoho para la temporada (2026-12-08).
-- Zoho («LOTE 2026-12-04» de «Categoría Master Franchise MX») creó la categoría Navidad, que sustituye a Natal, y
-- resuelve el grupo por producto: los Gingerbread Latte son Bebida; Spooky Biscuit y Christmas Gingerbread, Comida.
-- Rosca de Reyes y King's Cake van en Panadería Dulce. Triple Frap lleva café (decisión de Sebastián, 2026-11-24).
-- Reemplaza lo que la migración 108 puso en esos códigos; la fila de 2024-01-01 aplica a toda la historia, como Zoho.

insert into public.bi_clasificacion_producto (codigo, vigente_desde, categoria_master, grupo, contiene_cafe, promocion, origen)
select codigo, date '2024-01-01', categoria_master, grupo, contiene_cafe, 'Producto regular', 'zoho-2026-12-08'
from (values
  ('GINBLAAPP', 'Navidad', 'Bebida', 'Sí'),
  ('GINBILAPP', 'Navidad', 'Bebida', 'Sí'),
  ('GINGERBREAD LATTE', 'Navidad', 'Bebida', 'Sí'),
  ('GINGERBREAD ICED LATTE', 'Navidad', 'Bebida', 'Sí'),
  ('CHRISTMAS GINGERBREAD', 'Navidad', 'Comida', 'No'),
  ('GIBRNAAPP', 'Navidad', 'Comida', 'No'),
  ('SPOBISAPP', 'Navidad', 'Comida', 'No'),
  ('SPOOKY BISCUIT', 'Navidad', 'Comida', 'No'),
  ('SPOOKY BISCUITS', 'Navidad', 'Comida', 'No'),
  ('ROSCA DE REYES', 'Panadería Dulce', 'Comida', 'No'),
  ('KING’S CAKE', 'Panadería Dulce', 'Comida', 'No'),
  ('TRIPLE FRAP', 'Fraps', 'Bebida', 'Sí')
) v(codigo, categoria_master, grupo, contiene_cafe)
on conflict (codigo, vigente_desde) do update set
  categoria_master = excluded.categoria_master, grupo = excluded.grupo, contiene_cafe = excluded.contiene_cafe,
  origen = excluded.origen;
