import { revalidateTag } from 'next/cache';
import { etiquetaRh, leerLibro } from '@/lib/rh/fuente';
import { revisarAviso } from '@/lib/rh/refrescar';

export const runtime = 'nodejs';
export const maxDuration = 30;

/**
 * Lo llama el Apps Script de cada Sheet de RH al editar (docs/rh/03-CONEXION-SHEETS.md). Vacía la caché de ese libro
 * y la vuelve a llenar en el momento: en Vercel, revalidateTag solo marca la entrada como vieja, así que la siguiente
 * visita todavía vería los datos anteriores mientras se relee por detrás. Releyendo aquí, la siguiente visita ya trae el
 * cambio. No lee ni recibe datos de personas en la respuesta.
 */
export async function POST(req: Request) {
  const r = revisarAviso(
    req.headers.get('authorization'),
    await req.json().catch(() => null),
    process.env.RH_REFRESCAR_SECRETO,
  );
  if (!r.ok) return Response.json({ error: r.error }, { status: r.status });
  revalidateTag(etiquetaRh(r.libro), { expire: 0 });
  const releido = await leerLibro(r.libro).then(
    (l) => l.fuente === 'sheets',
    (e: unknown) => {
      console.error('[rh] aviso', r.libro, e instanceof Error ? e.message : e);
      return false;
    },
  );
  console.log('[rh] aviso', r.libro, releido ? 'releído' : 'sin releer');
  return Response.json({ ok: true, libro: r.libro, releido });
}
