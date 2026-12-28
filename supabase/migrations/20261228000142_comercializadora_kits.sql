-- Componentes de los artículos compuestos (kits) de Zoho, para que su venta cuente en lo que de verdad se compra
-- (pedido del usuario 2026-12-28). Se captura con SQL a partir de Artículos compuestos de Zoho Inventory; el portal y las
-- funciones solo la leen. Un kit sin filas aquí se queda como antes. El componente puede ser a su vez un kit.
create table public.com_kit_componentes (
  kit_sku text not null references public.com_catalogo (sku) on update cascade on delete cascade,
  sku text not null references public.com_catalogo (sku) on update cascade on delete restrict,
  cantidad numeric not null check (cantidad > 0 and cantidad < 'Infinity'::numeric),
  created_at timestamptz not null default now(),
  primary key (kit_sku, sku),
  check (kit_sku <> sku)
);
create index com_kit_componentes_sku on public.com_kit_componentes (sku);
comment on table public.com_kit_componentes is 'Componentes por kit (artículo compuesto de Zoho): piezas de sku que lleva cada kit_sku. Captura manual.';

alter table public.com_kit_componentes enable row level security;
revoke all on public.com_kit_componentes from anon, authenticated;
grant all on public.com_kit_componentes to service_role;
grant select on public.com_kit_componentes to authenticated;
create policy lectura on public.com_kit_componentes for select to authenticated using ((select public.com_puede_leer()));
