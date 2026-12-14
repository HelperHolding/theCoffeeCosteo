/**
 * Módulo RH (docs/rh/01-ANALISIS-SHEETS.md). Dos libros de Google Sheets independientes; el Sheet es la única fuente
 * de edición y la plataforma solo lee. Estos tipos son la forma cruda (como la devuelve la API de Sheets con
 * UNFORMATTED_VALUE y fechas SERIAL_NUMBER) y la forma normalizada que consumen los cálculos y el tablero.
 */

export type IdLibro = 'thecoffee' | 'dodo';

export const LIBROS: Record<IdLibro, { nombre: string; corto: string }> = {
  // D5 (supuesto reversible): el libro «DASHBOARD THE COFFEE RH» es el de Helper Holding.
  thecoffee: { nombre: 'The Coffee (Helper Holding)', corto: 'The Coffee' },
  dodo: { nombre: 'Dodo Pizza', corto: 'Dodo Pizza' },
};
export const ID_LIBROS = Object.keys(LIBROS) as IdLibro[];
export const esLibro = (v: unknown): v is IdLibro => typeof v === 'string' && v in LIBROS;

export type Celda = string | number | boolean | null | undefined;
/** Filas de una hoja; las filas pueden venir cortas (la API omite las celdas vacías del final). */
export type Hoja = Celda[][];

/** Hojas que se leen de cada libro. P.E. es opcional (Dodo no la tiene). Nunca se leen Dashboard ni Rotación (D4). */
export interface LibroCrudo {
  contador: Hoja;
  plantilla: Hoja;
  inputs: Hoja;
  pe: Hoja | null;
  /** De dónde se leyó (solo con la API): para enlazar cada aviso de captura a su fila del Sheet. */
  origen?: OrigenSheet | null;
}

/** ID del libro (el de la URL) y gid de la pestaña «Contador base». */
export interface OrigenSheet {
  id: string;
  gidContador: number | null;
}

export type Estatus = 'activo' | 'baja';
export type Turno = '48 hrs' | '24 hrs';

/**
 * Una persona del Contador base, SIN nombre (D9): el tablero nunca recibe nombres ni sueldos individuales.
 * `fila` es la fila del Sheet (base 1) para enlazar a la captura.
 */
export interface Persona {
  fila: number;
  sucursal: string;
  puesto: string;
  turno: Turno | null;
  estatus: Estatus;
  /** Fechas ISO (AAAA-MM-DD). */
  ingreso: string | null;
  baja: string | null;
}

export type TipoProblema =
  | 'baja-sin-fecha'
  | 'activo-con-baja'
  | 'baja-antes-ingreso'
  | 'sin-ingreso'
  | 'sin-estatus'
  | 'fecha-invalida'
  | 'puesto-sin-sueldo'
  | 'espacios';

export interface Problema {
  fila: number;
  tipo: TipoProblema;
  sucursal: string | null;
}

export interface SucursalPlantilla {
  sucursal: string;
  puestos: { puesto: string; autorizados: number }[];
  autorizados: number;
}

export interface LibroRh {
  personas: Persona[];
  plantilla: SucursalPlantilla[];
  /** Sueldo mensual por puesto (hoja Inputs, columna E). */
  sueldos: Record<string, number>;
  /** Presupuesto de mano de obra por sucursal (P.E., renglón «MANO DE OBRA DIRECTA»); null si el libro no tiene P.E. */
  presupuesto: Record<string, number> | null;
  /** Venta mensual estimada por sucursal (P.E., renglón «TOTAL VENTAS»); null si no hay P.E. o no trae ese renglón. */
  ventas: Record<string, number> | null;
  problemas: Problema[];
  /** Filas con sucursal fuera de la Plantilla Autorizada (Dodo trae filas de The Coffee, D6): no cuentan. */
  ignoradas: number;
  origen: OrigenSheet | null;
}

/** El Sheet cambió de forma (hoja o columna renombrada): se muestra como error del libro, no como cifras vacías. */
export class ErrorFormato extends Error {
  constructor(mensaje: string) {
    super(mensaje);
    this.name = 'ErrorFormato';
  }
}
