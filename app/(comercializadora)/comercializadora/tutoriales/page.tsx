// app/(comercializadora)/comercializadora/tutoriales/page.tsx
import { Encabezado } from '@/components/portal/piezas';
import { sesionComercializadora } from '@/lib/supabase/sesion';
import { BUCKET_TUTORIALES, TUTORIALES, tutorialPorSlug } from '@/lib/comercializadora/tutoriales';
import { Tutoriales } from '@/components/comercializadora/tutoriales';

// Las URL firmadas duran 4 horas: alcanza para ver el video completo varias veces sin recargar.
const VIGENCIA = 4 * 3600;

export default async function TutorialesPagina({ searchParams }: { searchParams: Promise<{ t?: string }> }) {
  const { db } = await sesionComercializadora();
  const t = tutorialPorSlug((await searchParams).t) ?? TUTORIALES[0];
  const r = await db.storage.from(BUCKET_TUTORIALES).createSignedUrls([t.video, t.portada], VIGENCIA);
  const [video, portada] = r.error ? [null, null] : r.data.map((x) => x.signedUrl ?? null);
  return (
    <>
      <Encabezado
        area="Comercializadora"
        titulo="Tutoriales"
        descripcion="Videos cortos de cómo funciona cada parte de la Comercializadora. Cada capítulo salta a su minuto y lleva a su pantalla."
      />
      <Tutoriales tutorial={t} lista={TUTORIALES} video={video} portada={portada} />
    </>
  );
}
