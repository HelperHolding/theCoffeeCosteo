'use server';
import { revalidatePath } from 'next/cache';
import { sesion } from '@/lib/supabase/sesion';
import { mensajeError } from '@/lib/portal/errores';

/** «Guardar corte»: copia completa del costeo de ahora, con nombre. La base vuelve a exigir un rol de Costeo. */
export async function guardarCorte(nombre: string): Promise<{ error?: string }> {
  const { db } = await sesion(undefined, false);
  const limpio = String(nombre ?? '').trim();
  if (!limpio || limpio.length > 80) return { error: 'Ponle un nombre al corte (hasta 80 letras).' };
  const r = await db.rpc('costeo_guardar_corte', { p_nombre: limpio });
  if (r.error) return { error: mensajeError(r.error) };
  revalidatePath('/costeo/historico');
  return {};
}
