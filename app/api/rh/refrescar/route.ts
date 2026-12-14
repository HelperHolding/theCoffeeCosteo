import { revalidateTag } from 'next/cache';
import { etiquetaRh } from '@/lib/rh/fuente';
import { revisarAviso } from '@/lib/rh/refrescar';

export const runtime = 'nodejs';

/**
 * Lo llama el Apps Script de cada Sheet de RH al editar (docs/rh/03-CONEXION-SHEETS.md). Vacía la caché de ese libro
 * sin esperar los 60 s: la siguiente visita al tablero lee el Sheet de nuevo. No lee ni recibe datos de personas.
 */
export async function POST(req: Request) {
  const r = revisarAviso(
    req.headers.get('authorization'),
    await req.json().catch(() => null),
    process.env.RH_REFRESCAR_SECRETO,
  );
  if (!r.ok) return Response.json({ error: r.error }, { status: r.status });
  revalidateTag(etiquetaRh(r.libro), { expire: 0 });
  return Response.json({ ok: true, libro: r.libro });
}
