/**
 * Filtro de estatus del Inventario (2026-12-07): por omisión «Todos menos inactivos», para que lo inactivo en Zoho
 * (todo en 0 o en «—») no estorbe; «Inactivo» se puede elegir para verlos. La elección queda en la URL (?estatus=).
 * Las opciones salen de los estatus que traen los artículos (Zoho no usa «Activo»; sí «Compra Unica»), así una
 * opción nunca deja la pantalla vacía y un estatus nuevo de Zoho aparece solo.
 */
import { INACTIVO } from './estatus';

export const PARAM_ESTATUS = 'estatus';
export const SIN_INACTIVOS = 'sin-inactivos';
export const TODOS = 'todos';
export const FALTANTES = 'faltantes';
/** Orden de los estatus conocidos de Zoho; los demás van después en orden alfabético e «Inactivo» al final. */
const ORDEN = ['Compra Recurrente', 'Compra Unica', 'Hasta Agotar Existencias', 'Prueba'];

/** Estatus con al menos un artículo, en el orden de ORDEN, luego alfabético, e «Inactivo» al final. */
export function opcionesEstatus(filas: { estatus: string | null | undefined }[]): string[] {
  const vistos = [...new Set(filas.map((f) => String(f.estatus ?? '').trim()).filter(Boolean))];
  const rango = (e: string) => (e === INACTIVO ? ORDEN.length + 1 : ORDEN.includes(e) ? ORDEN.indexOf(e) : ORDEN.length);
  return vistos.sort((a, b) => rango(a) - rango(b) || a.localeCompare(b, 'es'));
}

/** Valor pedido en ?estatus= (sin validar: depende de los datos; ver estatusValido). Sin parámetro, sin inactivos. */
export function estatusInicial(param: string | string[] | undefined): string {
  const v = (Array.isArray(param) ? param[0] : param)?.trim();
  return v || SIN_INACTIVOS;
}

/** El filtro pedido si existe (especiales o un estatus con artículos); si no, «Todos menos inactivos». */
export function estatusValido(pedido: string, opciones: string[]): string {
  return [SIN_INACTIVOS, TODOS, FALTANTES, ...opciones].includes(pedido) ? pedido : SIN_INACTIVOS;
}

/** ¿La fila pasa el filtro? «Solo faltantes» (inventario contable ≤ 0) tampoco muestra inactivos, como su KPI. */
export function pasaEstatus(f: { estatus: string; inventario?: number | null }, filtro: string): boolean {
  if (filtro === TODOS) return true;
  if (filtro === SIN_INACTIVOS) return f.estatus !== INACTIVO;
  if (filtro === FALTANTES) return f.estatus !== INACTIVO && f.inventario != null && f.inventario <= 0;
  return f.estatus === filtro;
}
