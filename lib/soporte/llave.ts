import { timingSafeEqual } from 'node:crypto';

/** Largo mínimo de SOPORTE_API_KEY: una llave corta o vacía nunca autoriza. */
export const LARGO_MINIMO_LLAVE = 32;

/** Compara `x-api-key` con la llave esperada en tiempo constante. Sin llave configurada, nada pasa. */
export function llaveValida(
  recibida: string | null | undefined,
  esperada: string | null | undefined,
): boolean {
  const e = (esperada ?? '').trim();
  if (e.length < LARGO_MINIMO_LLAVE) return false;
  const a = Buffer.from((recibida ?? '').trim());
  const b = Buffer.from(e);
  return a.length === b.length && timingSafeEqual(a, b);
}
