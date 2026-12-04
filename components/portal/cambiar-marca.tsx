import { ArrowLeft, ArrowLeftRight } from 'lucide-react';
import { SELECTOR_MARCAS } from '@/lib/ruta';

/**
 * Regreso al selector de marca de helperholding.com (The Coffee, Comercializadora, Dodo Pizza, Louis Crepe).
 * No cierra sesión. `icono`: botón junto a «Cerrar sesión» del menú lateral; `texto`: enlace del inicio de sesión.
 */
export function CambiarMarca({ variante = 'icono' }: { variante?: 'icono' | 'texto' }) {
  if (variante === 'texto')
    return (
      <a
        href={SELECTOR_MARCAS}
        className="inline-flex items-center gap-1.5 text-sm font-medium text-ink-2 hover:underline"
      >
        <ArrowLeft size={14} aria-hidden="true" /> Elegir otra marca
      </a>
    );
  return (
    <a
      href={SELECTOR_MARCAS}
      aria-label="Cambiar de marca"
      title="Cambiar de marca"
      className="grid size-8 place-items-center rounded-lg text-muted-foreground hover:bg-line hover:text-ink"
    >
      <ArrowLeftRight size={16} aria-hidden="true" />
    </a>
  );
}
