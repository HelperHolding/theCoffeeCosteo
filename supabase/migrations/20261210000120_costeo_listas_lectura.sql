-- Listas de precio B y C (migraciones 115 y 116): la lectura queda solo para los roles de Costeo, como las demás tablas
-- de precios (migración 24: precio_canal_manual, producto_tamanos…). La 115 la abrió a cualquier perfil activo
-- (rol_actual() is not null), y la guardia de lecturas (tests/db/guardia-lectura.test.ts) la marca: un perfil de solo
-- un módulo (Sucursales, CRM, Franquiciatarios) no debe ver los precios por lista. Solo cambia el USING de «lectura»;
-- alta, cambio y baja siguen como están (operaciones y admin).
alter policy lectura on public.listas_precio_sucursal
  using ((select public.tiene_rol('compras', 'operaciones', 'finanzas', 'admin')));
alter policy lectura on public.precios_lista
  using ((select public.tiene_rol('compras', 'operaciones', 'finanzas', 'admin')));
