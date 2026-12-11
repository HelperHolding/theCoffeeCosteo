-- Módulo RH (docs/rh/01-ANALISIS-SHEETS.md, docs/rh/02-PLAN-MODULO-RH.md): tableros de plantilla, cobertura y rotación
-- que se leen de los Google Sheets de RH (The Coffee y Dodo Pizza). El Sheet es la única fuente de edición: este
-- módulo no guarda datos de personas en la base (F1–F3). Aquí solo se registra el módulo de acceso.

-- 1. 'rh' como módulo de perfil_modulos.
alter table public.perfil_modulos drop constraint perfil_modulos_modulo_check;
alter table public.perfil_modulos add constraint perfil_modulos_modulo_check
  check (modulo in ('crm', 'sucursales', 'sucursales_costeo', 'bi', 'comercializadora', 'franquiciatarios',
                    'soporte', 'rh'));

-- 2. Acceso inicial, solo desarrolladores (2026-12-11, a petición de Carlos): Carlos Valencia, Halim Simon,
--    Ernesto Marín y Sebastian Cervera Maltos (sus perfiles admin; no las cuentas de franquiciado ni «Cacho Marin»).
--    Por user_id: en una base sin esos perfiles (pruebas, preview) no inserta nada.
insert into public.perfil_modulos (user_id, modulo, nivel)
select p.user_id, 'rh', 'desarrollador'
from public.perfiles p
where p.user_id in (
  '63e994a6-5cbc-4605-b0d0-78bde4264890', -- Carlos Valencia
  '3bac7d66-963d-44da-afca-9e0b6b13a3d3', -- Halim Simon
  'b7f63ae4-6eb3-49f6-b3da-47dcbdd76e6c', -- Ernesto Marín
  'ec99f487-0aaf-4c7c-b069-8a009f53232d'  -- Sebastian Cervera Maltos
)
on conflict do nothing;
