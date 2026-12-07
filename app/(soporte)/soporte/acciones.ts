'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { sesion } from '@/lib/supabase/sesion';
import {
  BUCKET_SOPORTE,
  clave,
  leerNuevoTicket,
  numeroDeClave,
  rutaInterna,
  sucursalDeRuta,
} from '@/lib/soporte';

type Db = Awaited<ReturnType<typeof sesion>>['db'];

/** Usuario activo del portal (interno o externo). La base vuelve a exigirlo en cada función. */
const usuario = () => sesion(undefined, false, { sinCosteo: true });

/** Mensaje para el usuario: los de la base (P0001, en español) tal cual; el resto, genérico. */
function mensajeDe(e: { code?: string; message?: string } | null | undefined): string {
  return e?.code === 'P0001' && e.message ? e.message : 'No se pudo guardar. Intenta de nuevo.';
}

function volver(ruta: string, tipo: 'ok' | 'error', msg: string): never {
  const [base, query = ''] = ruta.split('#')[0]!.split('?');
  const q = new URLSearchParams(query);
  q.delete('ok');
  q.delete('error');
  q.set(tipo, msg);
  redirect(`${base}?${q}`);
}

const texto = (fd: FormData, k: string) => String(fd.get(k) ?? '');

/** Captura subida por el navegador a <usuario>/<uuid>.<ext>: solo una ruta propia con ese formato. */
function capturaValida(ruta: string, userId: string): string | null {
  const re = new RegExp(
    `^${userId}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\\.(jpg|png|webp|heic|heif)$`,
  );
  return re.test(ruta) ? ruta : null;
}

async function borrarCaptura(db: Db, ruta: string | null) {
  if (ruta) await db.storage.from(BUCKET_SOPORTE).remove([ruta]);
}

/** Alta. La captura ya la subió el navegador (Storage, carpeta propia); si el alta falla, se borra. */
export async function crearTicket(fd: FormData) {
  const { db, perfil } = await usuario();
  const desde = rutaInterna(texto(fd, 'ruta_origen'));
  const regreso = `/soporte/nuevo${desde ? `?desde=${encodeURIComponent(desde)}` : ''}`;
  const captura = texto(fd, 'captura') ? capturaValida(texto(fd, 'captura'), perfil.user_id) : null;
  const leido = leerNuevoTicket((k) => texto(fd, k));
  if ('error' in leido) {
    await borrarCaptura(db, captura);
    volver(regreso, 'error', leido.error);
  }
  const { datos } = leido;
  const r = await db.rpc('crear_ticket', {
    p_datos: {
      ...datos,
      bloquea: datos.bloquea ? 'true' : 'false',
      captura,
      company_id: sucursalDeRuta(desde),
    },
  });
  if (r.error || r.data == null) {
    await borrarCaptura(db, captura);
    volver(regreso, 'error', mensajeDe(r.error));
  }
  revalidatePath('/soporte', 'layout');
  volver(`/soporte/${r.data}`, 'ok', `${clave(r.data)} recibido. Te avisamos aquí cuando soporte responda.`);
}

export async function comentarTicket(fd: FormData) {
  const { db } = await usuario();
  const numero = numeroDeClave(texto(fd, 'numero'));
  if (numero === null) volver('/soporte', 'error', 'Ticket no encontrado.');
  const r = await db.rpc('comentar_ticket', {
    p_numero: numero,
    p_texto: texto(fd, 'texto'),
    p_interna: texto(fd, 'interna') === '1',
  });
  if (r.error) volver(`/soporte/${numero}`, 'error', mensajeDe(r.error));
  revalidatePath('/soporte', 'layout');
  volver(`/soporte/${numero}`, 'ok', 'Comentario agregado.');
}

/** Soporte: estado, prioridad, responsable y respuesta. Solo manda las claves presentes en el formulario. */
export async function cambiarTicket(fd: FormData) {
  const { db } = await usuario();
  const numero = numeroDeClave(texto(fd, 'numero'));
  const revision = Number(texto(fd, 'revision'));
  const regreso = rutaInterna(texto(fd, 'volver_a')) ?? (numero ? `/soporte/${numero}` : '/soporte');
  if (numero === null || !Number.isInteger(revision)) volver(regreso, 'error', 'Ticket no encontrado.');
  const datos: Record<string, string> = {};
  for (const k of ['estado', 'prioridad', 'responsable', 'comentario'])
    if (fd.has(k)) datos[k] = texto(fd, k);
  const r = await db.rpc('cambiar_ticket', { p_numero: numero, p_revision: revision, p_datos: datos });
  if (r.error) volver(regreso, 'error', mensajeDe(r.error));
  revalidatePath('/soporte', 'layout');
  volver(regreso, 'ok', `${clave(numero)} actualizado.`);
}

export async function guardarAjustes(fd: FormData) {
  const { db } = await usuario();
  const correos = texto(fd, 'correos')
    .split(/[\s,;]+/)
    .filter(Boolean);
  const r = await db.rpc('guardar_ajustes_soporte', {
    p_responsable: texto(fd, 'responsable') || null,
    p_correos: correos,
    p_avisar_nuevos: texto(fd, 'avisar_nuevos') === '1',
    p_avisar_comentarios: texto(fd, 'avisar_comentarios') === '1',
  });
  if (r.error) volver('/soporte/ajustes', 'error', mensajeDe(r.error));
  revalidatePath('/soporte/ajustes');
  volver('/soporte/ajustes', 'ok', 'Ajustes guardados.');
}

export async function reintentarAviso(fd: FormData) {
  const { db } = await usuario();
  const r = await db.rpc('reintentar_aviso_soporte', { p_aviso: texto(fd, 'aviso') });
  if (r.error) volver('/soporte/ajustes', 'error', mensajeDe(r.error));
  revalidatePath('/soporte/ajustes');
  volver('/soporte/ajustes', 'ok', 'El aviso volvió a la cola: n8n lo intenta en el siguiente minuto.');
}
