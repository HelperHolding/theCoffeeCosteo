// app/(comercializadora)/comercializadora/tutoriales/capitulos/[slug]/route.ts
// Capítulos del tutorial en WebVTT para <track kind="chapters">.
import { sesionComercializadora } from '@/lib/supabase/sesion';
import { tutorialPorSlug, vttCapitulos } from '@/lib/comercializadora/tutoriales';

export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  try {
    await sesionComercializadora(false);
  } catch {
    return new Response('Sin acceso', { status: 403 });
  }
  const t = tutorialPorSlug((await params).slug);
  if (!t) return new Response('No existe ese tutorial', { status: 404 });
  return new Response(vttCapitulos(t), { headers: { 'content-type': 'text/vtt; charset=utf-8', 'cache-control': 'private, max-age=3600' } });
}
