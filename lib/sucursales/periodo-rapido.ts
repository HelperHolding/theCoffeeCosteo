import { diaLunes } from './metricas';
import { diasEntre, sumarDias } from './tiempo';

/**
 * Periodos de calendario de En vivo (docs/sucursales/16), sobre el «hoy» de la sucursal. Cada uno se compara con los
 * mismos días del periodo anterior: 1–30 dic contra 1–30 nov, no contra los 30 días previos.
 */
export const PERIODOS_RAPIDOS = [
  { id: 'semana', texto: 'Esta semana' },
  { id: 'mes', texto: 'Este mes' },
  { id: 'mes-anterior', texto: 'Mes anterior' },
  { id: 'anio', texto: 'Este año' },
] as const;
export type IdRapido = (typeof PERIODOS_RAPIDOS)[number]['id'];
export const esRapido = (x: string | null | undefined): x is IdRapido =>
  PERIODOS_RAPIDOS.some((p) => p.id === x);

export interface Tramo {
  desde: string;
  hasta: string;
}
export interface VentanasRapido {
  periodo: Tramo;
  base: Tramo;
  /** Días del periodo que entran en el cambio (%); null si todavía no hay ninguno que comparar. */
  comparable: Tramo | null;
  /** Día de la base que se corta a la misma hora que hoy; null si hoy no entra en la comparación. */
  parDeHoy: string | null;
}

/** Por qué un periodo no tiene comparación: lo dicen igual la tarjeta, su ficha y el Excel. */
export interface SinBase {
  motivo: 'primer-dia' | 'apertura' | 'historial';
  fecha: string;
}
export function textoSinBase({ motivo, fecha }: SinBase): string {
  if (motivo === 'primer-dia') return 'Mañana habrá días cerrados para comparar';
  const f = new Intl.DateTimeFormat('es-MX', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format(new Date(`${fecha}T12:00:00Z`));
  return motivo === 'apertura'
    ? `Sin comparación: la sucursal abrió el ${f} ${fecha.slice(0, 4)}`
    : `Sin comparación: hay ventas guardadas desde el ${f} ${fecha.slice(0, 4)}`;
}

const primeroDeMes = (fecha: string) => `${fecha.slice(0, 7)}-01`;

/** El mismo día un año antes; el 29 de febrero, el 28. */
export function anioAntes(fecha: string): string {
  const anio = String(Number(fecha.slice(0, 4)) - 1);
  return fecha.slice(5) === '02-29' ? `${anio}-02-28` : `${anio}${fecha.slice(4)}`;
}

export function ventanasRapido(id: IdRapido, hoy: string): VentanasRapido {
  if (id === 'semana') {
    const periodo = { desde: sumarDias(hoy, -diaLunes(hoy)), hasta: hoy };
    const par = sumarDias(hoy, -7);
    return {
      periodo,
      base: { desde: sumarDias(periodo.desde, -7), hasta: par },
      comparable: periodo,
      parDeHoy: par,
    };
  }
  const mes = primeroDeMes(hoy);
  const finPrevio = sumarDias(mes, -1);
  const mesPrevio = primeroDeMes(finPrevio);
  if (id === 'mes') {
    const periodo = { desde: mes, hasta: hoy };
    const par = sumarDias(mesPrevio, diasEntre(mes, hoy));
    if (par <= finPrevio)
      return { periodo, base: { desde: mesPrevio, hasta: par }, comparable: periodo, parDeHoy: par };
    // El mes anterior fue más corto (31 de diciembre contra noviembre): se comparan sus días completos y nada más.
    return {
      periodo,
      base: { desde: mesPrevio, hasta: finPrevio },
      comparable: { desde: mes, hasta: sumarDias(mes, diasEntre(mesPrevio, finPrevio)) },
      parDeHoy: null,
    };
  }
  if (id === 'mes-anterior') {
    const periodo = { desde: mesPrevio, hasta: finPrevio };
    const fin = sumarDias(mesPrevio, -1);
    // Mes completo contra mes completo, aunque uno tenga un día más.
    return { periodo, base: { desde: primeroDeMes(fin), hasta: fin }, comparable: periodo, parDeHoy: null };
  }
  const enero = `${hoy.slice(0, 4)}-01-01`;
  const ayer = sumarDias(hoy, -1);
  // El año compara días cerrados, como la venta por mes del Tablero. El 1 de enero todavía no hay ninguno.
  return {
    periodo: { desde: enero, hasta: hoy },
    base: { desde: anioAntes(enero), hasta: ayer >= enero ? anioAntes(ayer) : anioAntes(enero) },
    comparable: ayer >= enero ? { desde: enero, hasta: ayer } : null,
    parDeHoy: null,
  };
}
