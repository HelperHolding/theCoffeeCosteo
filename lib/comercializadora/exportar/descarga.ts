// lib/comercializadora/exportar/descarga.ts
import { semanaDeUrl } from '@/lib/comercializadora/reporteSemanal';

export type Formato = 'html' | 'pdf' | 'xlsx' | 'csv';

/** Formato pedido en la URL; cualquier otro valor cae en HTML. */
export function formatoDeUrl(valor: string | null): Formato {
  return valor === 'pdf' || valor === 'xlsx' || valor === 'csv' ? valor : 'html';
}

export function parametrosDescarga(url: string, hoy: string): { semana: string; formato: Formato } {
  const p = new URL(url).searchParams;
  return { semana: semanaDeUrl(p.get('semana'), hoy), formato: formatoDeUrl(p.get('formato')) };
}

const TIPO: Record<Formato, string> = {
  html: 'text/html; charset=utf-8',
  pdf: 'application/pdf',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  csv: 'text/csv; charset=utf-8',
};

export function respuestaArchivo(cuerpo: string | Uint8Array, nombre: string, formato: Formato): Response {
  return new Response(cuerpo as BodyInit, {
    headers: {
      'Content-Type': TIPO[formato],
      'Content-Disposition': `attachment; filename="${nombre}"`,
      'Cache-Control': 'no-store',
    },
  });
}

export const respuestaError = (estado: 401 | 403 | 409 | 500 | 502, mensaje: string) =>
  new Response(mensaje, { status: estado, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });
