// lib/comercializadora/exportar/excel.ts
// Libros .xlsx de los reportes descargables (Reporte semanal y Compras), armados en el servidor con SheetJS (`xlsx`,
// la misma librería que ya usa el portal). Los montos y porcentajes van como números con formato, no como texto,
// para que se puedan sumar y filtrar en Excel.
import * as XLSX from 'xlsx';

export type Celda = string | number | null;
/** Formato de una columna: pesos, porcentaje (0.25 → 25.0%), número con decimales o entero. */
export type FormatoColumna = 'pesos' | 'porcentaje' | 'decimal' | 'entero';
export type HojaExcel = {
  nombre: string;
  /** Primera fila: encabezados. Las demás: datos. */
  filas: Celda[][];
  formatos?: Partial<Record<number, FormatoColumna>>;
  /**
   * Para hojas donde cada fila es un dato distinto (concepto · valor), con el mismo índice que `filas`: un formato
   * aplica a todas las celdas numéricas de la fila desde la columna 1; un objeto, solo a esas columnas.
   * Tiene prioridad sobre `formatos`.
   */
  formatosPorFila?: (FormatoColumna | Partial<Record<number, FormatoColumna>> | null)[];
};

const FORMATO: Record<FormatoColumna, string> = {
  pesos: '"$"#,##0.00',
  porcentaje: '0.0%',
  decimal: '#,##0.0',
  entero: '#,##0',
};

/** Excel limita el nombre de una hoja a 31 caracteres y no acepta : \ / ? * [ ]. */
export function nombreHoja(nombre: string): string {
  return nombre.replace(/[:\\/?*[\]]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 31) || 'Hoja';
}

/** Hoja de una sección que no se pudo leer: dice el error en vez de quedar vacía sin explicación. */
export const hojaError = (nombre: string, error: string): HojaExcel => ({
  nombre,
  filas: [['No se pudo leer esta sección'], [error]],
});

function hoja(h: HojaExcel): XLSX.WorkSheet {
  const ws = XLSX.utils.aoa_to_sheet(h.filas);
  for (const [col, f] of Object.entries(h.formatos ?? {})) {
    if (!f) continue;
    for (let r = 1; r < h.filas.length; r++) {
      const celda = ws[XLSX.utils.encode_cell({ r, c: Number(col) })];
      if (celda && celda.t === 'n') celda.z = FORMATO[f];
    }
  }
  h.formatosPorFila?.forEach((f, r) => {
    if (!f) return;
    const porColumna: [number, FormatoColumna | undefined][] =
      typeof f === 'string' ? (h.filas[r] ?? []).map((_, c) => [c, c >= 1 ? f : undefined]) : Object.entries(f).map(([c, x]) => [Number(c), x]);
    for (const [c, x] of porColumna) {
      const celda = x ? ws[XLSX.utils.encode_cell({ r, c })] : undefined;
      if (x && celda && celda.t === 'n') celda.z = FORMATO[x];
    }
  });
  // Ancho de cada columna según su texto más largo (con tope), para que se lea sin ajustar a mano.
  const anchos: number[] = [];
  for (const fila of h.filas)
    fila.forEach((v, i) => {
      const largo = v == null ? 0 : typeof v === 'number' ? 14 : Math.min(60, String(v).length + 2);
      anchos[i] = Math.max(anchos[i] ?? 8, largo);
    });
  ws['!cols'] = anchos.map((wch) => ({ wch }));
  return ws;
}

/** El libro completo como bytes .xlsx. Nombres de hoja repetidos se numeran (Excel no los acepta duplicados). */
export function libroXlsx(hojas: HojaExcel[]): Uint8Array {
  const wb = XLSX.utils.book_new();
  const usados = new Set<string>();
  for (const h of hojas) {
    let n = nombreHoja(h.nombre);
    for (let i = 2; usados.has(n.toLowerCase()); i++) n = `${nombreHoja(h.nombre).slice(0, 28)} ${i}`;
    usados.add(n.toLowerCase());
    XLSX.utils.book_append_sheet(wb, hoja(h), n);
  }
  return new Uint8Array(XLSX.write(wb, { type: 'array', bookType: 'xlsx', compression: true }) as ArrayBuffer);
}
