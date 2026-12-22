// components/comercializadora/reporte-semanal/nav-semana.tsx
import Link from 'next/link';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { fechaCorta } from '@/lib/comercializadora/fechas';
import { finSemana, sumar } from '../../../supabase/functions/_shared/reporte/fechas.ts';

/**
 * ‹ semana › de los reportes semanales. «Siguiente» se deshabilita (no se oculta) mientras la semana siguiente no ha
 * empezado, para que el control no cambie de ancho.
 */
export function NavSemana({ semana, hoy }: { semana: string; hoy: string }) {
  const siguiente = sumar(semana, 7);
  return (
    <nav aria-label="Semana" className="inline-flex items-center gap-1">
      <Button asChild variant="outline" size="icon-sm">
        <Link href={`?semana=${sumar(semana, -7)}`} aria-label="Semana anterior"><ChevronLeft aria-hidden="true" /></Link>
      </Button>
      <span className="min-w-28 px-1 text-center text-sm font-semibold tabular-nums">{fechaCorta(semana)} – {fechaCorta(finSemana(semana))}</span>
      {siguiente <= hoy ? (
        <Button asChild variant="outline" size="icon-sm">
          <Link href={`?semana=${siguiente}`} aria-label="Semana siguiente"><ChevronRight aria-hidden="true" /></Link>
        </Button>
      ) : (
        <Button variant="outline" size="icon-sm" disabled aria-label="Semana siguiente" title="La semana siguiente todavía no empieza">
          <ChevronRight aria-hidden="true" />
        </Button>
      )}
    </nav>
  );
}
