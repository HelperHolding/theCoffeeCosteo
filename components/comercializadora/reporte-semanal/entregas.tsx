// components/comercializadora/reporte-semanal/entregas.tsx
import { Tarjeta } from '@/components/portal/piezas';
import type { Reporte } from '../../../supabase/functions/_shared/reporte/reporte.ts';
import { ErrorSeccion, porcentaje } from './piezas';

/** KPI de entregas a tiempo de Tres Guerras (HD-4). Un reporte en caché de antes del cambio no lo trae. */
export function EntregasVista({ e }: { e: Reporte['entregas'] }) {
  if (!e) return null;
  if (!e.ok) return <ErrorSeccion error={e.error} />;
  const { valor, aTiempo, universo } = e.datos;
  return (
    <Tarjeta>
      <p className="text-xs uppercase tracking-wider text-muted-foreground">Entregas a tiempo · Tres Guerras</p>
      <p className="mt-1 font-display text-3xl font-black tabular">{porcentaje(valor)}</p>
      <p className="mt-1 text-xs text-muted-foreground">
        {universo
          ? `${aTiempo} de ${universo} guías con entrega estimada ya vencida en la semana`
          : 'Sin guías con entrega estimada ya vencida en la semana.'}
      </p>
    </Tarjeta>
  );
}
