import Link from 'next/link';
import { cn } from 'cn';
import { ID_LIBROS, LIBROS, type IdLibro } from '@/lib/rh/tipos';

/** Pestañas de libro (The Coffee / Dodo Pizza): cada una es una lectura independiente; el libro va en la URL. */
export function SelectorLibro({ actual, hrefDe }: { actual: IdLibro; hrefDe: Record<IdLibro, string> }) {
  return (
    <nav
      aria-label="Libro de RH"
      className="inline-flex rounded-xl border border-line bg-surface p-1 shadow-card"
    >
      {ID_LIBROS.map((id) => (
        <Link
          key={id}
          href={hrefDe[id]}
          aria-current={id === actual ? 'page' : undefined}
          className={cn(
            'rounded-lg px-3.5 py-1.5 text-sm font-semibold transition-colors',
            id === actual ? 'bg-ink text-surface' : 'text-ink-2 hover:bg-surface-2',
          )}
        >
          {LIBROS[id].corto}
        </Link>
      ))}
    </nav>
  );
}
