// lib/comercializadora/abasto/datos.ts
import 'server-only';
import { leerTodoCom } from '@/lib/comercializadora/consultas';
import type { HistorialOc } from '../../../supabase/functions/_shared/abasto/choque.ts';
import type { LineaOcSku } from '../../../supabase/functions/_shared/compras/reglas.ts';

/** Estatus vigente por SKU (Zoho, si no el del catálogo), como lo leen los motores. Para «Fuera del plan» en Abasto vs Venta. */
export async function leerEstatusSku(db: unknown): Promise<Record<string, string | null>> {
  const filas = await leerTodoCom<{ sku: string; estatus: string | null; zoho_estatus: string | null }>(db, 'com_catalogo', 'sku,estatus,zoho_estatus', 'sku');
  return Object.fromEntries(filas.map((f) => [f.sku, f.zoho_estatus || f.estatus || null]));
}

/** Historial de líneas de OC y lo recibido por SKU (migración 135). Las OCs aún no releídas no traen líneas. */
export async function leerHistorialOc(db: unknown): Promise<HistorialOc> {
  const [ocs, recs] = await Promise.all([
    leerTodoCom<{ zoho_po_id: string; lineas: LineaOcSku[] | null }>(db, 'com_compras_oc', 'zoho_po_id,lineas', 'zoho_po_id'),
    leerTodoCom<{ zoho_receive_id: string; zoho_po_id: string; fecha: string; skus: Record<string, number> | null }>(
      db, 'com_compras_recepcion', 'zoho_receive_id,zoho_po_id,fecha,skus', 'zoho_receive_id'),
  ]);
  return {
    lineas: Object.fromEntries(ocs.filter((o) => Array.isArray(o.lineas)).map((o) => [o.zoho_po_id, o.lineas!])),
    recibido: recs.map((r) => ({ zoho_po_id: r.zoho_po_id, fecha: r.fecha, skus: r.skus ?? {} })),
  };
}
