// lib/comercializadora/tutoriales.ts
// Catálogo de tutoriales en video de la Comercializadora. Los archivos viven en el bucket privado `com-tutoriales`
// (migración 134); cada capítulo salta a su minuto y enlaza a la pantalla de la que habla.

export const BUCKET_TUTORIALES = 'com-tutoriales';

export interface Capitulo {
  /** Segundo en que empieza. */
  inicio: number;
  titulo: string;
  /** Pantalla del portal de la que trata el capítulo (ruta interna, sin el prefijo /thecoffee). */
  href?: string;
}

export interface Tutorial {
  slug: string;
  titulo: string;
  descripcion: string;
  /** Duración total en segundos. */
  duracion: number;
  /** Ruta del video y de la portada dentro del bucket. */
  video: string;
  portada: string;
  actualizado: string;
  capitulos: Capitulo[];
}

export const TUTORIALES: Tutorial[] = [
  {
    slug: 'forecast',
    titulo: 'Forecast de compras',
    descripcion:
      'Cómo decide el portal qué comprar: los datos de Zoho, la fórmula del mínimo y el máximo (venta, kits de apertura, ' +
      'seguridad y lead time por artículo), la simulación, Qué pedir, el reporte de Compras y la OC automática.',
    duracion: 371.68,
    video: 'forecast/forecast-compras-v2.mp4',
    portada: 'forecast/portada.jpg',
    actualizado: '2026-12-21',
    capitulos: [
      { inicio: 0, titulo: 'El caso' },
      { inicio: 22.78, titulo: 'Los datos de Zoho', href: '/comercializadora/inventario' },
      { inicio: 67.98, titulo: 'La fórmula', href: '/comercializadora/configuracion' },
      { inicio: 200.44, titulo: 'La simulación', href: '/comercializadora/plan-abastos' },
      { inicio: 236.76, titulo: 'Qué pedir', href: '/comercializadora' },
      { inicio: 268.16, titulo: 'Reporte de Compras', href: '/comercializadora/compras' },
      { inicio: 315.75, titulo: 'OC automática', href: '/comercializadora/oc-automaticas' },
      { inicio: 351.07, titulo: 'De regreso a Zoho', href: '/comercializadora/ordenes' },
    ],
  },
];

export const tutorialPorSlug = (slug: string | null | undefined) => TUTORIALES.find((t) => t.slug === slug) ?? null;

/** «1:07» o «1:02:03». */
export function reloj(seg: number): string {
  const s = Math.max(0, Math.floor(seg));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  const dd = (x: number) => String(x).padStart(2, '0');
  return h ? `${h}:${dd(m)}:${dd(r)}` : `${m}:${dd(r)}`;
}

const tsVtt = (seg: number) => {
  const ms = Math.round(seg * 1000);
  const h = Math.floor(ms / 3600000), m = Math.floor((ms % 3600000) / 60000), s = Math.floor((ms % 60000) / 1000), x = ms % 1000;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(x).padStart(3, '0')}`;
};

/** Pista de capítulos (WebVTT) para el menú nativo del reproductor. */
export function vttCapitulos(t: Tutorial): string {
  const cues = t.capitulos.map((c, i) => {
    const fin = t.capitulos[i + 1]?.inicio ?? t.duracion;
    return `${i + 1}\n${tsVtt(c.inicio)} --> ${tsVtt(fin)}\n${c.titulo}\n`;
  });
  return `WEBVTT\n\n${cues.join('\n')}`;
}

/** Índice del capítulo que corre en el segundo dado. */
export function capituloEn(t: Tutorial, seg: number): number {
  let i = 0;
  t.capitulos.forEach((c, k) => { if (seg >= c.inicio) i = k; });
  return i;
}
