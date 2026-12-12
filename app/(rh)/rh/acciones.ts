'use server';

import { updateTag } from 'next/cache';
import { etiquetaRh } from '@/lib/rh/fuente';
import { esLibro } from '@/lib/rh/tipos';
import { sesionRh } from '@/lib/supabase/sesion';

/** Botón «Actualizar ahora»: vacía la caché del libro y la página se vuelve a pintar con el Sheet recién leído. */
export async function actualizarLibro(libro: string) {
  await sesionRh(false);
  if (!esLibro(libro)) throw new Error('Libro desconocido.');
  updateTag(etiquetaRh(libro));
}
