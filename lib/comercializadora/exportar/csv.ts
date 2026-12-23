// lib/comercializadora/exportar/csv.ts
// CSV de los reportes descargables: las mismas hojas del Excel en un solo archivo. Con BOM para que Excel lea los acentos.
import type { Celda, HojaExcel } from './excel';

const campo = (c: Celda) => {
  if (c == null) return '';
  // 15 cifras significativas: quita el ruido de punto flotante (1231357.0999999999 → 1231357.1).
  const s = typeof c === 'number' ? String(Number(c.toPrecision(15))) : String(c);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const linea = (fila: Celda[]) => fila.map(campo).join(',') + '\r\n';

/** Una hoja: sus filas tal cual. Varias: cada una con su título («# Hoja») y una línea en blanco entre ellas. */
export function hojasACsv(hojas: HojaExcel[]): string {
  const varias = hojas.length > 1;
  return '\uFEFF' + hojas.map((h) => (varias ? linea([`# ${h.nombre}`]) : '') + h.filas.map(linea).join('')).join('\r\n');
}
