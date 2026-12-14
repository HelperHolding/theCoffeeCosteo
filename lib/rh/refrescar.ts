import { timingSafeEqual } from 'node:crypto';
import { esLibro, type IdLibro } from './tipos';

/**
 * Aviso del Apps Script de cada Sheet al editar: `POST /api/rh/refrescar` con `Authorization: Bearer
 * RH_REFRESCAR_SECRETO` y `{ "libro": "thecoffee" | "dodo" }`. Sin el secreto configurado no se acepta nada.
 */
export function revisarAviso(
  autorizacion: string | null,
  cuerpo: unknown,
  secreto: string | undefined,
): { ok: true; libro: IdLibro } | { ok: false; status: 401 | 400; error: string } {
  if (!secreto) return { ok: false, status: 401, error: 'No autorizado.' };
  const a = Buffer.from(autorizacion ?? '');
  const b = Buffer.from(`Bearer ${secreto}`);
  if (a.length !== b.length || !timingSafeEqual(a, b))
    return { ok: false, status: 401, error: 'No autorizado.' };
  const libro = (cuerpo as { libro?: unknown } | null)?.libro;
  if (!esLibro(libro))
    return { ok: false, status: 400, error: 'Libro desconocido: usa "thecoffee" o "dodo".' };
  return { ok: true, libro };
}
