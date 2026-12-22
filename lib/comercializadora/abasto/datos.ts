// lib/comercializadora/abasto/datos.ts
import 'server-only';
import { leerTodoCom } from '@/lib/comercializadora/consultas';

/** Estatus vigente por SKU (Zoho, si no el del catálogo), como lo leen los motores. Para «Fuera del plan» en Abasto vs Venta. */
export async function leerEstatusSku(db: unknown): Promise<Record<string, string | null>> {
  const filas = await leerTodoCom<{ sku: string; estatus: string | null; zoho_estatus: string | null }>(db, 'com_catalogo', 'sku,estatus,zoho_estatus', 'sku');
  return Object.fromEntries(filas.map((f) => [f.sku, f.zoho_estatus || f.estatus || null]));
}
