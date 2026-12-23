-- Plaza Sania GDL (company 808) en el Tablero Guadalajara (docs/sucursales/19): la ciudad de lib/sucursales/config.ts
-- y esta tabla deben coincidir (tests/db/tablero-ciudad.test.ts). Con el renglón, las consultas sucursales_ciudad_* la
-- incluyen, el corte guarda su consumo por día (migración 128) y su costeo usa la base de precios de la ciudad
-- (migración 112) mientras no tenga costos propios. Es una franquicia que no es de las propias: no cambia accesos.
insert into public.sucursales_ciudades (company_id, ciudad) values (808, 'guadalajara');
