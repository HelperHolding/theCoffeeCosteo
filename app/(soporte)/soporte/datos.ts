import 'server-only';
import { BUCKET_SOPORTE } from '@/lib/soporte';
import type { EntradaHilo, SoporteAjustes, Ticket } from '@/lib/soporte/tipos';
import type { sesion } from '@/lib/supabase/sesion';

type Db = Awaited<ReturnType<typeof sesion>>['db'];

/** Tickets que la persona puede ver (los suyos; soporte, todos). Lanza si la base falla: lo atrapa error.tsx. */
export async function leerTickets(db: Db, numero?: number): Promise<Ticket[]> {
  const r = await db.rpc('tickets_visibles', { p_numero: numero ?? null });
  if (r.error) throw new Error('No se pudieron leer los tickets.');
  return (r.data ?? []) as Ticket[];
}

export async function leerHilo(db: Db, numero: number): Promise<EntradaHilo[]> {
  const r = await db.rpc('hilo_ticket', { p_numero: numero });
  if (r.error) throw new Error('No se pudo leer el seguimiento del ticket.');
  return (r.data ?? []) as EntradaHilo[];
}

export async function leerResponsables(db: Db): Promise<{ id: string; nombre: string }[]> {
  const r = await db.rpc('personas_soporte');
  return r.error ? [] : (r.data ?? []);
}

/** Captura del ticket por URL firmada (10 min). La RLS del bucket decide si se genera. */
export async function urlCaptura(db: Db, ruta: string | null): Promise<string | null> {
  if (!ruta) return null;
  const r = await db.storage.from(BUCKET_SOPORTE).createSignedUrl(ruta, 600);
  return r.error ? null : r.data.signedUrl;
}

export interface AvisoFallido {
  id: string;
  numero: number | null;
  para: string;
  evento: string;
  ultimo_error: string | null;
  intentos: number;
  creado_en: string;
}

export async function leerAjustes(db: Db): Promise<{
  ajustes: SoporteAjustes | null;
  fallidos: AvisoFallido[];
  enCola: number;
}> {
  const [a, f, c] = await Promise.all([
    db.from('soporte_ajustes').select('*').maybeSingle(),
    db
      .from('soporte_avisos')
      .select('id,para,evento,ultimo_error,intentos,creado_en,ticket_id')
      .eq('estado', 'fallido')
      .order('creado_en', { ascending: false })
      .limit(20),
    db
      .from('soporte_avisos')
      .select('id', { count: 'exact', head: true })
      .in('estado', ['pendiente', 'enviando']),
  ]);
  const filas = (f.data ?? []) as {
    id: string;
    para: string;
    evento: string;
    ultimo_error: string | null;
    intentos: number;
    creado_en: string;
    ticket_id: string;
  }[];
  const ids = [...new Set(filas.map((x) => x.ticket_id))];
  const numeros = new Map<string, number>();
  if (ids.length) {
    const t = await db.from('soporte_tickets').select('id,numero').in('id', ids);
    for (const x of t.data ?? []) numeros.set(x.id, x.numero);
  }
  return {
    ajustes: (a.data as SoporteAjustes | null) ?? null,
    fallidos: filas.map((x) => ({ ...x, numero: numeros.get(x.ticket_id) ?? null })),
    enCola: c.count ?? 0,
  };
}
