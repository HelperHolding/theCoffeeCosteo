'use client';
import { useId, useState } from 'react';
import { usePastilla } from '@/components/ui/use-pastilla';

export function Pestanas({
  pestanas,
  inicial,
  parametro = 'tab',
  alCambiar,
}: {
  pestanas: { id: string; nombre: string; contenido: React.ReactNode; contador?: number }[];
  inicial?: string;
  parametro?: string;
  /** Aviso opcional del cambio de pestaña (p. ej. para montar solo el contenido activo). */
  alCambiar?: (id: string) => void;
}) {
  const base = useId();
  const [elegida, setElegida] = useState(inicial);
  // Una pestaña puede desaparecer al refrescar los datos: se muestra la primera, no una ficha vacía.
  const actual = pestanas.some((p) => p.id === elegida) ? elegida : pestanas[0]?.id;
  const { ref, medido, animar, estilo } = usePastilla<HTMLDivElement>('[aria-selected="true"]', actual);
  const elegir = (id: string) => {
    setElegida(id);
    alCambiar?.(id);
    const params = new URLSearchParams(window.location.search);
    params.set(parametro, id);
    window.history.replaceState(null, '', `${window.location.pathname}?${params}`);
  };
  return (
    <div className="space-y-6">
      <div
        ref={ref}
        role="tablist"
        aria-orientation="horizontal"
        className="placa relative flex gap-1 overflow-x-auto overflow-y-hidden rounded-b-none border-b border-line px-2 [scrollbar-width:none]"
        onKeyDown={(e) => {
          if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
          const i = pestanas.findIndex((p) => p.id === actual);
          const siguiente =
            pestanas[(i + (e.key === 'ArrowRight' ? 1 : -1) + pestanas.length) % pestanas.length];
          elegir(siguiente.id);
          document.getElementById(`${base}-${siguiente.id}`)?.focus();
        }}
      >
        {/* Subrayado que se desliza a la pestaña elegida; antes de medir, la pestaña lleva su propio borde. */}
        {medido && (
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute bottom-0 left-0 h-0.5 rounded-full bg-crema ${
              animar ? 'transition-[transform,width] duration-(--dur-corta) ease-salida' : ''
            }`}
            style={estilo}
          />
        )}
        {pestanas.map((p) => {
          const activa = p.id === actual;
          return (
            <button
              key={p.id}
              id={`${base}-${p.id}`}
              role="tab"
              type="button"
              aria-selected={activa}
              aria-controls={`${base}-${p.id}-panel`}
              tabIndex={activa ? 0 : -1}
              onClick={() => elegir(p.id)}
              className={`relative -mb-px flex shrink-0 items-center gap-2 border-b-2 px-4 py-3 text-sm font-semibold transition-colors duration-(--dur-corta) ${
                activa
                  ? `text-ink ${medido ? 'border-transparent' : 'border-crema'}`
                  : 'border-transparent text-muted-foreground hover:text-ink'
              }`}
            >
              {p.nombre}
              {p.contador !== undefined && (
                <span
                  className={`rounded-full px-1.5 text-[11px] tabular ${activa ? 'bg-ink text-white' : 'bg-surface-2 text-ink-2'}`}
                >
                  {p.contador}
                </span>
              )}
            </button>
          );
        })}
      </div>
      {pestanas.map((p) => (
        <div
          key={p.id}
          id={`${base}-${p.id}-panel`}
          role="tabpanel"
          aria-labelledby={`${base}-${p.id}`}
          hidden={p.id !== actual}
          className="space-y-6"
        >
          {p.contenido}
        </div>
      ))}
    </div>
  );
}
