import 'server-only';
import { FIXTURES, HOY_PRUEBA } from './fixtures';
import type { IdLibro, LibroCrudo } from './tipos';

/**
 * Fuente de datos de RH: devuelve las hojas crudas de un libro (Contador base, Plantilla Autorizada, Inputs y, si
 * existe, P.E.). F1: solo datos de prueba (lib/rh/fixtures.ts). F2 conecta aquí la API de Google Sheets
 * (values:batchGet con UNFORMATTED_VALUE y SERIAL_NUMBER) con la cuenta de servicio, sin cambiar esta interfaz.
 */
export interface Lectura {
  crudo: LibroCrudo;
  fuente: 'prueba' | 'sheets';
  /** ISO del momento de la lectura. */
  leidoEn: string;
  /** «Hoy» con el que se calculan antigüedades (en prueba, fijo para que los datos no envejezcan). */
  hoy: string;
}

export async function leerLibro(libro: IdLibro): Promise<Lectura> {
  return { crudo: FIXTURES[libro](), fuente: 'prueba', leidoEn: new Date().toISOString(), hoy: HOY_PRUEBA };
}
