// Estatus vigente de un artículo de com_catalogo: el que trae Zoho en el último sync (zoho_estatus) y, si Zoho no manda
// estatus operativo, el del catálogo. zoho-sync escribe zoho_estatus en cada corrida, también con el catálogo en modo
// "registrar", así que com_catalogo.estatus puede quedarse viejo (PR 244, pedido del usuario 2026-12-03).
// Sin dependencias: lo usan las funciones de Deno, el servidor de Next y componentes de cliente.

export const INACTIVO = "Inactivo";

export type ConEstatus = { estatus?: string | null; zoho_estatus?: string | null };

export function estatusVigente(c: ConEstatus | null | undefined): string {
  return String(c?.zoho_estatus || c?.estatus || "");
}

export const esInactivo = (c: ConEstatus | null | undefined): boolean => estatusVigente(c) === INACTIVO;

/** Copia con el estatus vigente en `estatus` (null si no hay ninguno), para que los motores y pantallas lean ese. */
export function conEstatusVigente<T extends ConEstatus>(c: T): T {
  return { ...c, estatus: c.zoho_estatus || c.estatus || null };
}
