import Link from 'next/link';
import { cn } from 'cn';
import { clave, iniciales, type Ticket } from '@/lib/soporte';
import { configDe } from '@/lib/sucursales/config';
import {
  IconoTipo,
  InsigniaEstado,
  InsigniaMarca,
  InsigniaNovedad,
  InsigniaPrioridad,
  LINEA_ESTADO,
  fecha,
} from './piezas';

export const nombreSucursal = (id: number | null) =>
  id === null ? null : (configDe(id)?.nombre ?? `Sucursal ${id}`);

/**
 * Tarjeta de un ticket. La clave HD-N nunca se parte (whitespace-nowrap) y las insignias bajan de renglón si no caben.
 * `soporte` muestra prioridad, marca y responsable; quien reporta ve estado y fecha. `children`: controles extra.
 */
export function TarjetaTicket({
  t,
  soporte,
  enTablero = false,
  children,
}: {
  t: Ticket;
  soporte: boolean;
  enTablero?: boolean;
  children?: React.ReactNode;
}) {
  const sucursal = nombreSucursal(t.company_id);
  return (
    <article className="relative overflow-hidden rounded-xl border border-line bg-surface shadow-card">
      <span aria-hidden="true" className={cn('absolute inset-x-0 top-0 h-1', LINEA_ESTADO[t.estado])} />
      <div className="space-y-2.5 p-3.5 pt-4">
        <div className="flex flex-wrap items-center gap-1.5">
          <Link
            href={`/soporte/${t.numero}`}
            draggable={false}
            className="whitespace-nowrap font-mono text-xs font-semibold text-ink-2 hover:text-ink hover:underline"
          >
            {clave(t.numero)}
          </Link>
          {t.sin_leer && <InsigniaNovedad soporte={soporte} />}
          {!enTablero && <InsigniaEstado estado={t.estado} />}
          {soporte && t.prioridad && <InsigniaPrioridad prioridad={t.prioridad} />}
          {soporte && t.marca === 'thecoffee' && <InsigniaMarca marca={t.marca} />}
        </div>
        <h3 className="text-[14px] font-semibold leading-snug text-ink">
          <Link href={`/soporte/${t.numero}`} draggable={false} className="hover:underline">
            {t.titulo}
          </Link>
        </h3>
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <IconoTipo tipo={t.tipo} />
          <span className="min-w-0 flex-1 truncate">
            {t.seccion}
            {soporte && sucursal ? ` · ${sucursal}` : ''}
          </span>
          {soporte ? (
            <span
              title={t.responsable_nombre ? `Atiende: ${t.responsable_nombre}` : 'Sin responsable'}
              className="grid size-6 shrink-0 place-items-center rounded-full bg-surface-2 text-[10px] font-bold text-ink-2"
            >
              {t.responsable_nombre ? iniciales(t.responsable_nombre) : '?'}
            </span>
          ) : (
            <time dateTime={t.creado_en} className="shrink-0 whitespace-nowrap">
              {fecha(t.creado_en)}
            </time>
          )}
        </div>
        {children}
      </div>
    </article>
  );
}
