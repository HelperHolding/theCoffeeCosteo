import Link from 'next/link';
import type { LucideIcon } from 'lucide-react';
import { cn } from 'cn';

/** Pestañas de una página del módulo como enlaces (`?vista=`): una entrada de menú, varias vistas. */
export function Pestanas({
  base,
  actual,
  items,
}: {
  base: string;
  actual: string;
  items: { clave: string; nombre: string; icono?: LucideIcon; cuenta?: number }[];
}) {
  return (
    <nav aria-label="Vistas" className="flex flex-wrap gap-1.5">
      {items.map(({ clave, nombre, icono: Icono, cuenta }, i) => {
        const activo = clave === actual;
        return (
          <Link
            key={clave}
            href={i === 0 ? base : `${base}?vista=${clave}`}
            aria-current={activo ? 'page' : undefined}
            className={cn(
              'inline-flex h-10 items-center gap-2 rounded-full border px-4 text-sm font-semibold',
              activo
                ? 'border-ink bg-ink text-surface'
                : 'border-line-strong bg-surface text-ink-2 hover:text-ink',
            )}
          >
            {Icono && <Icono size={15} aria-hidden="true" />}
            {nombre}
            {cuenta !== undefined && cuenta > 0 && (
              <span
                className={cn(
                  'grid min-w-5 place-items-center rounded-full px-1.5 text-xs tabular',
                  activo ? 'bg-surface text-ink' : 'bg-warn-soft text-warn',
                )}
              >
                {cuenta}
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}
