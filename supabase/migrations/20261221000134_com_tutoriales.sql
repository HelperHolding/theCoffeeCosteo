-- Migración 134: tutoriales en video de la Comercializadora (2026-12-21).
-- Bucket privado `com-tutoriales` con los videos (mp4) y sus portadas. Los videos llevan datos reales (proveedores,
-- costos y montos), así que solo los lee quien tiene acceso a Comercializadora; la página los sirve con URL firmada.
-- Nadie sube desde el portal: los archivos se suben con la CLI o el panel (service role), sin política de escritura.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('com-tutoriales', 'com-tutoriales', false, 104857600, array['video/mp4', 'image/jpeg', 'image/png'])
on conflict (id) do nothing;

create policy com_tutoriales_leer on storage.objects for select to authenticated
  using (bucket_id = 'com-tutoriales' and (select public.com_puede_leer()));
