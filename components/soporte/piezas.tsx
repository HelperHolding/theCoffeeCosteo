import Link from 'next/link';
import {
  CircleAlert,
  CircleCheck,
  Lightbulb,
  MessageSquarePlus,
  Settings2,
  TriangleAlert,
} from 'lucide-react';
import { cn } from 'cn';
import { Encabezado } from '@/components/portal/piezas';
import { Button } from '@/components/ui/button';
import {
  ESTADOS,
  MARCAS,
  PRIORIDADES,
  TIPOS,
  type EstadoTicket,
  type Marca,
  type Prioridad,
  type TipoTicket,
} from '@/lib/soporte';

const base =
  'inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold leading-5';

export const TONO_PRIORIDAD: Record<Prioridad, string> = {
  alta: 'bg-bad-soft text-bad',
  media: 'bg-warn-soft text-warn',
  baja: 'bg-surface-2 text-ink-2',
};
export const TONO_ESTADO: Record<EstadoTicket, string> = {
  nuevo: 'bg-incidencia-soft text-incidencia',
  en_revision: 'bg-cambio-soft text-cambio',
  en_progreso: 'bg-ventas-soft text-ventas',
  resuelto: 'bg-ok-soft text-ok',
  descartado: 'bg-surface-2 text-muted-foreground',
};
/** Línea superior de la tarjeta por estado. */
export const LINEA_ESTADO: Record<EstadoTicket, string> = {
  nuevo: 'bg-incidencia',
  en_revision: 'bg-cambio',
  en_progreso: 'bg-ventas',
  resuelto: 'bg-ok',
  descartado: 'bg-line-strong',
};

export function InsigniaPrioridad({ prioridad }: { prioridad: Prioridad }) {
  return <span className={cn(base, TONO_PRIORIDAD[prioridad])}>{PRIORIDADES[prioridad]}</span>;
}
export function InsigniaEstado({ estado }: { estado: EstadoTicket }) {
  return <span className={cn(base, TONO_ESTADO[estado])}>{ESTADOS[estado]}</span>;
}
export function InsigniaNovedad({ soporte }: { soporte: boolean }) {
  return (
    <span className={cn(base, 'bg-crema-soft text-crema-strong')}>
      <span aria-hidden="true" className="size-1.5 rounded-full bg-crema-strong" />
      {soporte ? 'Novedad' : 'Respuesta nueva'}
    </span>
  );
}
export function InsigniaMarca({ marca }: { marca: Marca }) {
  return <span className={cn(base, 'border border-line text-ink-2')}>{MARCAS[marca]}</span>;
}
export function IconoTipo({ tipo, className }: { tipo: TipoTicket; className?: string }) {
  const Icono = tipo === 'problema' ? TriangleAlert : Lightbulb;
  return (
    <Icono size={14} aria-label={TIPOS[tipo]} className={cn('shrink-0 text-muted-foreground', className)} />
  );
}

/** Aviso tras una acción (?ok= / ?error=). */
export function Mensaje({ ok, error }: { ok?: string; error?: string }) {
  if (!ok && !error) return null;
  return error ? (
    <p
      role="alert"
      className="flex items-start gap-2 rounded-xl border border-bad/30 bg-bad-soft px-4 py-3 text-sm text-bad"
    >
      <CircleAlert size={18} aria-hidden="true" className="mt-px shrink-0" /> {error}
    </p>
  ) : (
    <p
      role="status"
      className="flex items-start gap-2 rounded-xl border border-ok/30 bg-ok-soft px-4 py-3 text-sm text-ok"
    >
      <CircleCheck size={18} aria-hidden="true" className="mt-px shrink-0" /> {ok}
    </p>
  );
}

/** Encabezado del módulo: migas Ayuda › …, botón Reportar y, para soporte, Ajustes. */
export function EncabezadoSoporte({
  titulo,
  descripcion,
  soporte,
  migas = [],
  reportar = true,
}: {
  titulo: string;
  descripcion?: React.ReactNode;
  soporte: boolean;
  migas?: { href: string; nombre: string }[];
  reportar?: boolean;
}) {
  return (
    <Encabezado
      titulo={titulo}
      descripcion={descripcion}
      migas={[{ href: '/soporte', nombre: 'Ayuda' }, ...migas]}
    >
      {soporte && (
        <Button asChild variant="ghost" size="sm">
          <Link href="/soporte/ajustes">
            <Settings2 aria-hidden="true" /> Ajustes
          </Link>
        </Button>
      )}
      {reportar && (
        <Button asChild variant="accent">
          <Link href="/soporte/nuevo">
            <MessageSquarePlus aria-hidden="true" /> Reportar
          </Link>
        </Button>
      )}
    </Encabezado>
  );
}

const fmtFecha = new Intl.DateTimeFormat('es-MX', {
  day: 'numeric',
  month: 'short',
  timeZone: 'America/Mexico_City',
});
const fmtFechaHora = new Intl.DateTimeFormat('es-MX', {
  day: 'numeric',
  month: 'short',
  hour: 'numeric',
  minute: '2-digit',
  timeZone: 'America/Mexico_City',
});
export const fecha = (iso: string) => fmtFecha.format(new Date(iso));
export const fechaHora = (iso: string) => fmtFechaHora.format(new Date(iso));
