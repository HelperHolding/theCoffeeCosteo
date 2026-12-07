/**
 * Filtro de estatus del Inventario (2026-12-07): por omisión «Todos menos inactivos», para que lo inactivo en Zoho
 * (todo en 0 o en «—») no estorbe; «Inactivo» se puede elegir para verlos. La elección queda en la URL (?estatus=).
 */
import { INACTIVO } from './estatus';

export const PARAM_ESTATUS = 'estatus';
export const SIN_INACTIVOS = 'sin-inactivos';
export const TODOS = 'todos';
export const FALTANTES = 'faltantes';
export const ESTATUS = ['Activo', 'Compra Recurrente', 'Prueba', 'Hasta Agotar Existencias', INACTIVO];

/** Valor inicial del filtro a partir de ?estatus=; lo que no se reconoce cae en «Todos menos inactivos». */
export function estatusInicial(param: string | string[] | undefined): string {
  const v = Array.isArray(param) ? param[0] : param;
  return v && [TODOS, FALTANTES, ...ESTATUS].includes(v) ? v : SIN_INACTIVOS;
}

/** ¿La fila pasa el filtro? «Solo faltantes» (inventario contable ≤ 0) tampoco muestra inactivos, como su KPI. */
export function pasaEstatus(f: { estatus: string; inventario?: number | null }, filtro: string): boolean {
  if (filtro === TODOS) return true;
  if (filtro === SIN_INACTIVOS) return f.estatus !== INACTIVO;
  if (filtro === FALTANTES) return f.estatus !== INACTIVO && f.inventario != null && f.inventario <= 0;
  return f.estatus === filtro;
}
