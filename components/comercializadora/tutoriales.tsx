'use client';
// components/comercializadora/tutoriales.tsx
// Reproductor del tutorial con su índice de capítulos: cada capítulo salta a su minuto y enlaza a su pantalla.
import Link from 'next/link';
import { useRef, useState } from 'react';
import { ArrowUpRight, PlayCircle } from 'lucide-react';
import { publica } from '@/lib/ruta';
import { capituloEn, reloj, type Tutorial } from '@/lib/comercializadora/tutoriales';

export function Tutoriales({ tutorial: t, lista, video, portada }: { tutorial: Tutorial; lista: Tutorial[]; video: string | null; portada: string | null }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [actual, setActual] = useState(0);
  const saltar = (seg: number) => {
    const v = ref.current;
    if (!v) return;
    v.currentTime = seg;
    void v.play().catch(() => {});
  };
  return (
    <div className="grid gap-5 *:min-w-0 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <section>
        {video ? (
          <video
            ref={ref}
            controls
            preload="metadata"
            playsInline
            poster={portada ?? undefined}
            className="aspect-video w-full rounded-2xl border border-line bg-black"
            onTimeUpdate={(e) => setActual(capituloEn(t, e.currentTarget.currentTime))}
          >
            <source src={video} type="video/mp4" />
            <track kind="chapters" srcLang="es" label="Capítulos" default src={publica(`/comercializadora/tutoriales/capitulos/${t.slug}`)} />
          </video>
        ) : (
          <p role="alert" className="rounded-2xl border border-line bg-warn-soft px-4 py-6 text-sm text-warn">
            No se pudo cargar el video. Recarga la página; si sigue igual, avisa a soporte.
          </p>
        )}
        <h2 className="mt-4 font-display text-2xl font-black">{t.titulo}</h2>
        <p className="mt-1 max-w-3xl text-sm text-ink-2">{t.descripcion}</p>
        <p className="mt-1 text-xs text-muted-foreground">
          {reloj(t.duracion)} · sin audio · actualizado el {new Date(`${t.actualizado}T12:00:00`).toLocaleDateString('es-MX', { day: 'numeric', month: 'long', year: 'numeric' })}
        </p>
      </section>
      <aside className="space-y-4">
        <nav aria-label="Capítulos" className="rounded-2xl border border-line bg-surface p-3">
          <h3 className="px-2 pb-2 text-sm font-semibold">Capítulos</h3>
          <ol className="grid gap-1">
            {t.capitulos.map((c, i) => (
              <li key={c.inicio} className={`flex items-center gap-2 rounded-xl px-2 py-1.5 ${i === actual ? 'bg-surface-2' : ''}`}>
                <button
                  type="button"
                  onClick={() => saltar(c.inicio)}
                  disabled={!video}
                  aria-current={i === actual ? 'true' : undefined}
                  className="flex min-w-0 flex-1 items-baseline gap-3 text-left text-sm disabled:opacity-60"
                >
                  <span className="w-11 shrink-0 tabular-nums text-muted-foreground">{reloj(c.inicio)}</span>
                  <span className={i === actual ? 'font-semibold' : ''}>{c.titulo}</span>
                </button>
                {c.href && (
                  <Link href={c.href} className="shrink-0 rounded-lg p-1 text-ink-2 hover:bg-surface-2 hover:text-ink" title={`Ir a ${c.titulo}`} aria-label={`Ir a la pantalla de ${c.titulo}`}>
                    <ArrowUpRight className="size-4" />
                  </Link>
                )}
              </li>
            ))}
          </ol>
        </nav>
        {lista.length > 1 && (
          <nav aria-label="Otros tutoriales" className="rounded-2xl border border-line bg-surface p-3">
            <h3 className="px-2 pb-2 text-sm font-semibold">Más tutoriales</h3>
            <ul className="grid gap-1">
              {lista.map((x) => (
                <li key={x.slug}>
                  <Link href={`/comercializadora/tutoriales?t=${x.slug}`} aria-current={x.slug === t.slug ? 'page' : undefined}
                    className={`flex items-center gap-2 rounded-xl px-2 py-1.5 text-sm ${x.slug === t.slug ? 'bg-surface-2 font-semibold' : 'hover:bg-surface-2'}`}>
                    <PlayCircle className="size-4 shrink-0" />{x.titulo}<span className="ml-auto text-xs text-muted-foreground">{reloj(x.duracion)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        )}
      </aside>
    </div>
  );
}
