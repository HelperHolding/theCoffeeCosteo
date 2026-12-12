'use client';
import { useEffect, useState, useTransition } from 'react';
import { RefreshCw } from 'lucide-react';

/** «hace X» en español; null mientras no se monta (evita diferencias entre el servidor y el navegador). */
export function haceCuanto(desde: string, ahora: number): string {
  const s = Math.max(0, Math.round((ahora - Date.parse(desde)) / 1000));
  if (s < 45) return 'hace unos segundos';
  const m = Math.round(s / 60);
  if (m < 60) return m === 1 ? 'hace 1 min' : `hace ${m} min`;
  const h = Math.round(m / 60);
  return h === 1 ? 'hace 1 hora' : `hace ${h} horas`;
}

/**
 * Estado de la conexión con el Sheet y botón «Actualizar ahora». La acción vacía la caché del libro en el servidor;
 * Next vuelve a pintar la página con la lectura nueva.
 */
export function BarraConexion({
  libro,
  fuente,
  leidoEn,
  actualizar,
}: {
  libro: string;
  fuente: 'prueba' | 'sheets' | 'error';
  leidoEn: string | null;
  actualizar: (libro: string) => Promise<void>;
}) {
  const [ahora, setAhora] = useState<number | null>(null);
  const [pendiente, iniciar] = useTransition();
  useEffect(() => {
    setAhora(Date.now());
    const t = setInterval(() => setAhora(Date.now()), 15_000);
    return () => clearInterval(t);
  }, [leidoEn]);

  const estado =
    fuente === 'sheets' ? (
      <>
        <span className="relative flex size-2" aria-hidden="true">
          <span className="absolute inline-flex size-full animate-ping rounded-full bg-ok opacity-60 motion-reduce:animate-none" />
          <span className="relative inline-flex size-2 rounded-full bg-ok" />
        </span>
        <span>
          <b className="text-ink">En vivo</b> desde Google Sheets
          {leidoEn && ahora !== null && <> · actualizado {haceCuanto(leidoEn, ahora)}</>}
        </span>
      </>
    ) : fuente === 'prueba' ? (
      <span>Sin conexión a Google Sheets: datos de prueba</span>
    ) : (
      <span>Sin datos de este libro</span>
    );

  return (
    <div
      className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted-foreground"
      aria-live="polite"
    >
      <p className="flex items-center gap-2">{estado}</p>
      <button
        type="button"
        disabled={pendiente}
        onClick={() => iniciar(() => actualizar(libro))}
        className="inline-flex items-center gap-1.5 rounded-md border border-line bg-surface px-2.5 py-1 font-semibold text-ink transition hover:bg-surface-2 disabled:opacity-60"
      >
        <RefreshCw
          size={13}
          aria-hidden="true"
          className={pendiente ? 'animate-spin motion-reduce:animate-none' : ''}
        />
        {pendiente ? 'Leyendo el Sheet…' : fuente === 'error' ? 'Reintentar' : 'Actualizar ahora'}
      </button>
    </div>
  );
}
