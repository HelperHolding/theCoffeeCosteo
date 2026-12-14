'use client';
import { useState, type RefObject } from 'react';
import { Download, LoaderCircle } from 'lucide-react';
import { cn } from '@/lib/utils';
import { publica } from '@/lib/ruta';
import { armarHtmlReporte, comprimir } from '@/lib/reportes/armar-html';

const fechaHora = (d: Date) =>
  new Intl.DateTimeFormat('es-MX', { dateStyle: 'long', timeStyle: 'short' }).format(d);
const fechaArchivo = (d: Date) => {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}${p(d.getMinutes())}`;
};

/**
 * «Descargar PDF» de la vista que se ve: copia la vista con sus filtros y gráficas (lib/reportes/armar-html.ts), el
 * servidor la imprime (POST /api/sucursales/reporte-pdf) y se baja el archivo. El botón no sale en el PDF.
 */
export function DescargarReporte({
  objetivo,
  titulo,
  vista,
  className,
}: {
  /** Contenedor de la vista que va al PDF. */
  objetivo: RefObject<HTMLElement | null>;
  /** Nombre de la pantalla («Tablero de México», «Plaza Norte»…), para el archivo y el pie de página. */
  titulo: string;
  /** Vista elegida («Ventas», «Consumo»…). */
  vista: string;
  className?: string;
}) {
  const [estado, setEstado] = useState<'listo' | 'armando' | 'error'>('listo');
  const [error, setError] = useState('');

  const descargar = async () => {
    const raiz = objetivo.current;
    if (!raiz || estado === 'armando') return;
    setEstado('armando');
    setError('');
    try {
      const ahora = new Date();
      const generado = fechaHora(ahora);
      const { html, ancho } = await armarHtmlReporte(raiz, { vista, generado });
      const archivo = `${titulo} - ${vista} - ${fechaArchivo(ahora)}.pdf`;
      const cuerpo = await comprimir(
        JSON.stringify({ html, ancho, archivo, pie: `${titulo} · ${vista} · ${generado}` }),
      );
      const r = await fetch(publica('/api/sucursales/reporte-pdf'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/octet-stream', 'x-cuerpo': 'gzip' },
        body: cuerpo,
      });
      if (!r.ok) {
        const m = await r
          .json()
          .then((x: { error?: string }) => x.error)
          .catch(() => null);
        throw new Error(m || 'No se pudo armar el PDF. Intenta de nuevo en un momento.');
      }
      const url = URL.createObjectURL(await r.blob());
      const a = document.createElement('a');
      a.href = url;
      a.download = archivo;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30_000);
      setEstado('listo');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo armar el PDF.');
      setEstado('error');
    }
  };

  const armando = estado === 'armando';
  return (
    <div data-reporte-omitir className={cn('flex flex-wrap items-center justify-end gap-3', className)}>
      <p aria-live="polite" className="text-xs text-muted-foreground">
        {armando ? (
          'Armando el PDF con lo que ves…'
        ) : estado === 'error' ? (
          <span className="text-destructive">{error}</span>
        ) : (
          ''
        )}
      </p>
      <button
        type="button"
        onClick={descargar}
        disabled={armando}
        aria-busy={armando}
        className="inline-flex items-center gap-2 rounded-xl border border-line-strong bg-surface px-3.5 py-2 text-sm font-semibold text-ink shadow-card hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-crema disabled:cursor-wait disabled:opacity-70"
      >
        {armando ? (
          <LoaderCircle size={16} aria-hidden="true" className="animate-spin motion-reduce:animate-none" />
        ) : (
          <Download size={16} aria-hidden="true" />
        )}
        {armando ? 'Armando…' : 'Descargar PDF'}
      </button>
    </div>
  );
}
