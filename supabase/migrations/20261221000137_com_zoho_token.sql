-- Access token de Zoho compartido entre corridas de las Edge Functions (_shared/zohoToken.ts).
-- Zoho da como máximo 10 access tokens por refresh token cada 10 minutos; zoho-reporte-semanal y zoho-compras-sync
-- comparten refresh token y cada corrida pedía uno nuevo, así que al navegar semanas Zoho respondía «Access Denied».
-- Solo service role: RLS sin políticas (nadie más lee ni escribe).
create table if not exists public.com_zoho_token (
  clave text primary key,          -- nombre del secreto del refresh token (p. ej. ZOHO_REPORTE_REFRESH_TOKEN)
  token text not null,             -- access token (vigencia de una hora)
  vence timestamptz not null,      -- con margen antes del vencimiento real
  actualizado_at timestamptz not null default now()
);
alter table public.com_zoho_token enable row level security;
revoke all on public.com_zoho_token from anon, authenticated;
