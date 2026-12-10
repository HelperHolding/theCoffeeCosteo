-- Listas de precios B y C de Costeo (menús MEX - B y MEX - C del POS) y qué sucursales las usan.
-- La lista A es producto_tamanos.precio_lista: no se duplica. Una sucursal sin fila aquí usa la lista A.
-- Fuente: menús del POS y lo que cobra cada sucursal (API). No cambia precio_lista, costos ni canales.

-- 1. Sucursales con lista B o C (company_id de la API The Coffee).
create table public.listas_precio_sucursal (
  id uuid primary key default gen_random_uuid(),
  company_id integer not null unique check (company_id > 0),
  lista text not null check (lista in ('B', 'C')),
  evidencia text not null check (btrim(evidencia) <> ''),
  -- Carga masiva que creó la fila (null si se creó desde el portal): permite revertir solo esa ejecución.
  carga_id uuid,
  creado_en timestamptz not null default now(),
  creado_por uuid default auth.uid()
);
comment on table public.listas_precio_sucursal is
  'Sucursales que cobran la lista B o C (sin fila = lista A = producto_tamanos.precio_lista).';

-- 2. Precio de cada producto y tamaño en las listas B y C (con IVA, como precio_lista).
create table public.precios_lista (
  id uuid primary key default gen_random_uuid(),
  producto_id uuid not null,
  tamano_id uuid not null,
  lista text not null check (lista in ('B', 'C')),
  precio numeric(10, 2) not null check (precio > 0),
  evidencia text not null check (btrim(evidencia) <> ''),
  carga_id uuid,
  creado_en timestamptz not null default now(),
  creado_por uuid default auth.uid(),
  unique (producto_id, tamano_id, lista),
  -- Si el tamaño deja de existir en el producto, su precio en las listas se va con él.
  foreign key (producto_id, tamano_id) references public.producto_tamanos (producto_id, tamano_id) on delete cascade
);
create index precios_lista_lista on public.precios_lista (lista);
comment on table public.precios_lista is
  'Precio por producto × tamaño en las listas B y C. La lista A es producto_tamanos.precio_lista.';

-- La autoría y la carga de origen no se pueden falsear ni cambiar después.
create function public.validar_lista_precio() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  if tg_op = 'INSERT' then
    new.creado_en := now();
    new.creado_por := coalesce(auth.uid(), new.creado_por);
  else
    new.creado_en := old.creado_en;
    new.creado_por := old.creado_por;
    new.carga_id := old.carga_id;
  end if;
  return new;
end $$;
revoke all on function public.validar_lista_precio() from public, anon, authenticated;
create trigger listas_precio_sucursal_validar before insert or update on public.listas_precio_sucursal
  for each row execute function public.validar_lista_precio();
create trigger precios_lista_validar before insert or update on public.precios_lista
  for each row execute function public.validar_lista_precio();

-- Bitácora: registro_id = id (como producto_codigo_pos).
create trigger listas_precio_sucursal_bitacora after insert or update or delete on public.listas_precio_sucursal
  for each row execute function public.registrar_bitacora();
create trigger precios_lista_bitacora after insert or update or delete on public.precios_lista
  for each row execute function public.registrar_bitacora();

-- Permisos: lectura para todo perfil activo; altas, cambios y bajas para operaciones y admin (como producto_tamanos).
alter table public.listas_precio_sucursal enable row level security;
alter table public.precios_lista enable row level security;
revoke all on public.listas_precio_sucursal, public.precios_lista from anon, authenticated;
grant select, insert, update, delete on public.listas_precio_sucursal, public.precios_lista to authenticated;

create policy lectura on public.listas_precio_sucursal for select to authenticated
  using ((select public.rol_actual()) is not null);
create policy alta on public.listas_precio_sucursal for insert to authenticated
  with check ((select public.tiene_rol('operaciones', 'admin')));
create policy cambio on public.listas_precio_sucursal for update to authenticated
  using ((select public.tiene_rol('operaciones', 'admin'))) with check ((select public.tiene_rol('operaciones', 'admin')));
create policy baja on public.listas_precio_sucursal for delete to authenticated
  using ((select public.tiene_rol('operaciones', 'admin')));

create policy lectura on public.precios_lista for select to authenticated
  using ((select public.rol_actual()) is not null);
create policy alta on public.precios_lista for insert to authenticated
  with check ((select public.tiene_rol('operaciones', 'admin')));
create policy cambio on public.precios_lista for update to authenticated
  using ((select public.tiene_rol('operaciones', 'admin'))) with check ((select public.tiene_rol('operaciones', 'admin')));
create policy baja on public.precios_lista for delete to authenticated
  using ((select public.tiene_rol('operaciones', 'admin')));
