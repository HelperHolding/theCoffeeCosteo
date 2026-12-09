-- Disponible para la venta de Zoho (available_for_sale = existencias contables a mano − comprometidas en órdenes de venta).
-- Pedido del usuario 2026-12-08: el inventario que usan Inventario, Qué pedir y la OC automática resta lo comprometido,
-- como el plan de abasto de Procurement. null mientras el sync no lo haya escrito: el cálculo cae al contable (zoho_stock).
alter table public.com_catalogo add column if not exists zoho_disponible_venta numeric;
comment on column public.com_catalogo.zoho_disponible_venta is
  'Zoho available_for_sale: stock_on_hand (contable) menos lo comprometido en OV. Lo escribe zoho-sync.';
