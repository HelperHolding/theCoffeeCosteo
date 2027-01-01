/** Histórico de Costeo: cortes guardados en costeo_cortes (migración 149), sin sus datos. */
export interface Corte {
  id: number;
  /** Día de la Ciudad de México al que corresponde (AAAA-MM-DD). */
  fecha: string;
  creado_en: string;
  origen: 'automatico' | 'manual';
  nombre: string | null;
}

/** El corte vigente al terminar ese día: el último guardado hasta entonces. null = antes del primer corte. */
export const corteDeFecha = (cortes: Corte[], fecha: string): Corte | null =>
  cortes.reduce<Corte | null>((m, c) => (c.fecha <= fecha && (!m || c.id > m.id) ? c : m), null);

const ZONA = { timeZone: 'America/Mexico_City' } as const;
export const hoyMexico = (d = new Date()) => new Intl.DateTimeFormat('en-CA', ZONA).format(d);
export const fechaHoraMexico = (d: Date) =>
  new Intl.DateTimeFormat('es-MX', { ...ZONA, dateStyle: 'long', timeStyle: 'short' }).format(d);
export const fechaLarga = (fecha: string) =>
  new Intl.DateTimeFormat('es-MX', { dateStyle: 'long', timeZone: 'UTC' }).format(
    new Date(`${fecha}T00:00:00Z`),
  );
