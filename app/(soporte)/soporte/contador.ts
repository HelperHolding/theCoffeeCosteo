'use server';

/**
 * Contador del menú «Ayuda» (contar_soporte). Nunca lanza: sin sesión o con error, cero.
 * Archivo aparte y con import diferido: el menú (componente de cliente, en todas las pantallas) solo carga esta acción.
 */
export async function contadorAyuda(): Promise<{ pendientes: number; urgente: boolean }> {
  try {
    const { sesion } = await import('@/lib/supabase/sesion');
    const { db } = await sesion(undefined, false, { sinCosteo: true });
    const r = await db.rpc('contar_soporte');
    const f = Array.isArray(r.data) ? r.data[0] : null;
    return r.error || !f
      ? { pendientes: 0, urgente: false }
      : { pendientes: f.pendientes, urgente: f.urgente };
  } catch {
    return { pendientes: 0, urgente: false };
  }
}
