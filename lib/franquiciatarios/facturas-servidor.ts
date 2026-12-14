import 'server-only';
import type { Db } from './servidor';
import { BUCKET_FACTURAS, type FacturaVista, type FacturasRecepciones } from './facturas';

/** Cuánto dura el enlace para abrir una factura (se vuelve a firmar al cargar la página). */
const VIGENCIA_ENLACE = 60 * 60;

/**
 * Facturas de las recepciones que se muestran, con la sesión del usuario (RLS: toda la sucursal ve que existen).
 * Con `enlaces`, cada archivo trae un enlace firmado de una hora; Storage solo firma lo que el usuario puede leer
 * (gerencia de la sucursal o quien lo subió), así que la cuenta de baristas no recibe enlaces de otros.
 * null si no se pudo leer.
 */
export async function leerFacturas(
  db: Db,
  companyId: number,
  ids: { recepciones: number[]; compras: number[] },
  enlaces: boolean,
): Promise<FacturasRecepciones | null> {
  const vacio: FacturasRecepciones = { pedidos: {}, compras: {} };
  if (!ids.recepciones.length && !ids.compras.length) return vacio;
  const filtros = [
    ids.recepciones.length ? `recepcion_id.in.(${ids.recepciones.join(',')})` : null,
    ids.compras.length ? `compra_id.in.(${ids.compras.join(',')})` : null,
  ].filter(Boolean);
  const r = await db
    .from('franq_facturas')
    .select('id,recepcion_id,compra_id,archivo,nombre_archivo,tipo')
    .eq('company_id', companyId)
    .or(filtros.join(','))
    .order('id');
  if (r.error) return null;
  const filas = r.data ?? [];
  const firmadas = new Map<string, string>();
  if (enlaces && filas.length) {
    const s = await db.storage.from(BUCKET_FACTURAS).createSignedUrls(
      filas.map((f) => f.archivo),
      VIGENCIA_ENLACE,
    );
    for (const x of s.data ?? []) if (x.path && x.signedUrl && !x.error) firmadas.set(x.path, x.signedUrl);
  }
  for (const f of filas) {
    const v: FacturaVista = {
      id: Number(f.id),
      nombre: f.nombre_archivo,
      tipo: f.tipo,
      url: firmadas.get(f.archivo) ?? null,
    };
    if (f.recepcion_id !== null) (vacio.pedidos[Number(f.recepcion_id)] ??= []).push(v);
    else if (f.compra_id !== null) (vacio.compras[Number(f.compra_id)] ??= []).push(v);
  }
  return vacio;
}
