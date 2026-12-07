'use client';
import { useOptimistic, useState, useTransition } from 'react';
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type KeyboardCoordinateGetter,
} from '@dnd-kit/core';
import { cn } from 'cn';
import { cambiarTicket } from '@/app/(soporte)/soporte/acciones';
import {
  COLUMNAS,
  ESTADOS,
  MIN_COMENTARIO_CIERRE,
  clave,
  pideComentario,
  siguientes,
  type EstadoTicket,
  type Ticket,
} from '@/lib/soporte';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { TarjetaTicket } from './tarjeta-ticket';
import { LINEA_ESTADO } from './piezas';

type Movimiento = { numero: number; estado: EstadoTicket };
type Visto = Ticket & { moviendo?: boolean };

/** Teclado: ← y → saltan a la columna vecina (en lugar de avanzar 25 px); ↑ y ↓ no mueven. */
const deColumnaEnColumna: KeyboardCoordinateGetter = (e, { context: { droppableRects, collisionRect } }) => {
  if (!collisionRect || (e.code !== 'ArrowRight' && e.code !== 'ArrowLeft')) return undefined;
  e.preventDefault();
  const columnas = [...droppableRects.values()].sort((a, b) => a.left - b.left);
  const centro = collisionRect.left + collisionRect.width / 2;
  const actual = columnas.findIndex((r) => centro >= r.left && centro <= r.left + r.width);
  const destino =
    columnas[Math.max(0, Math.min(columnas.length - 1, actual + (e.code === 'ArrowRight' ? 1 : -1)))];
  if (!destino) return undefined;
  return {
    x: destino.left + destino.width / 2 - collisionRect.width / 2,
    y: Math.max(destino.top + 48, collisionRect.top),
  };
};

/**
 * Tablero de soporte: columnas Nuevo → En revisión → En progreso → Resuelto. Se arrastra con mouse, dedo o teclado
 * (espacio para tomar, flechas, espacio para soltar) y cada tarjeta tiene «Mover a» como alternativa. Resuelto pide la
 * respuesta para quien reportó. La base vuelve a validar la transición y la revisión (bloqueo optimista).
 */
export function TableroSoporte({ tickets, volverA }: { tickets: Ticket[]; volverA: string }) {
  const [, iniciar] = useTransition();
  // Mientras su cambio va al servidor la tarjeta queda «moviendo»: no se puede volver a mover con la revisión vieja.
  const [vistos, mover] = useOptimistic<Visto[], Movimiento>(tickets, (ts, m) =>
    ts.map((t) => (t.numero === m.numero ? { ...t, estado: m.estado, moviendo: true } : t)),
  );
  const [cerrar, setCerrar] = useState<{ t: Ticket; estado: EstadoTicket } | null>(null);
  const [respuesta, setRespuesta] = useState('');
  const [columna, setColumna] = useState<EstadoTicket>('nuevo');
  const sensores = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: deColumnaEnColumna }),
  );

  const enviar = (t: Ticket, estado: EstadoTicket, comentario?: string) => {
    const fd = new FormData();
    fd.set('numero', String(t.numero));
    fd.set('revision', String(t.revision));
    fd.set('estado', estado);
    if (comentario) fd.set('comentario', comentario);
    fd.set('volver_a', volverA);
    iniciar(async () => {
      mover({ numero: t.numero, estado });
      await cambiarTicket(fd);
    });
  };
  const pedir = (t: Visto, estado: EstadoTicket) => {
    if (t.moviendo || estado === t.estado || !siguientes(t.estado).includes(estado)) return;
    if (pideComentario(estado)) {
      setRespuesta('');
      setCerrar({ t, estado });
    } else enviar(t, estado);
  };
  const alSoltar = (e: DragEndEvent) => {
    const t = vistos.find((x) => String(x.numero) === String(e.active.id));
    const destino = e.over?.id as EstadoTicket | undefined;
    if (t && destino) pedir(t, destino);
  };

  const porColumna = (c: EstadoTicket) => vistos.filter((t) => t.estado === c);

  return (
    <>
      {/* Celular: una columna a la vez. */}
      <div role="tablist" aria-label="Columnas del tablero" className="flex gap-1 overflow-x-auto md:hidden">
        {COLUMNAS.map((c) => (
          <button
            key={c}
            role="tab"
            aria-selected={columna === c}
            onClick={() => setColumna(c)}
            className={cn(
              'whitespace-nowrap rounded-full border px-3 py-1.5 text-xs font-semibold',
              columna === c
                ? 'border-ink/70 bg-surface text-ink shadow-card'
                : 'border-transparent bg-surface-2 text-muted-foreground',
            )}
          >
            {ESTADOS[c]} <span className="tabular-nums opacity-70">{porColumna(c).length}</span>
          </button>
        ))}
      </div>
      <DndContext
        sensors={sensores}
        onDragEnd={alSoltar}
        accessibility={{
          screenReaderInstructions: {
            draggable:
              'Para mover un ticket, presiona espacio o Enter, usa las flechas izquierda y derecha para elegir columna y vuelve a presionar espacio para soltarlo. Escape cancela.',
          },
          announcements: {
            onDragStart: ({ active }) => `Tomaste ${clave(Number(active.id))}.`,
            onDragOver: ({ active, over }) =>
              over ? `${clave(Number(active.id))} sobre ${ESTADOS[over.id as EstadoTicket]}.` : '',
            onDragEnd: ({ active, over }) =>
              over
                ? `${clave(Number(active.id))} soltado en ${ESTADOS[over.id as EstadoTicket]}.`
                : 'Sin cambios.',
            onDragCancel: ({ active }) => `Cancelado: ${clave(Number(active.id))} se queda donde estaba.`,
          },
        }}
      >
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {COLUMNAS.map((c) => (
            <Columna key={c} estado={c} visible={columna === c} tickets={porColumna(c)} alMover={pedir} />
          ))}
        </div>
      </DndContext>

      <Dialog open={!!cerrar} onOpenChange={(v) => !v && setCerrar(null)}>
        <DialogContent>
          {cerrar && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (respuesta.trim().length < MIN_COMENTARIO_CIERRE) return;
                enviar(cerrar.t, cerrar.estado, respuesta.trim());
                setCerrar(null);
              }}
              className="space-y-4"
            >
              <DialogHeader>
                <DialogTitle>
                  {ESTADOS[cerrar.estado]} · {clave(cerrar.t.numero)}
                </DialogTitle>
                <DialogDescription>
                  Escribe la respuesta para {cerrar.t.creador}. La verá en el ticket.
                </DialogDescription>
              </DialogHeader>
              <label className="block space-y-1.5 text-sm">
                <span className="font-medium">Respuesta</span>
                <textarea
                  required
                  minLength={MIN_COMENTARIO_CIERRE}
                  maxLength={4000}
                  rows={4}
                  value={respuesta}
                  onChange={(e) => setRespuesta(e.target.value)}
                  className="w-full"
                  placeholder="Qué se hizo o por qué se descarta"
                />
              </label>
              <DialogFooter>
                <Button type="button" variant="ghost" onClick={() => setCerrar(null)}>
                  Cancelar
                </Button>
                <Button type="submit" disabled={respuesta.trim().length < MIN_COMENTARIO_CIERRE}>
                  Mover a {ESTADOS[cerrar.estado]}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

function Columna({
  estado,
  visible,
  tickets,
  alMover,
}: {
  estado: EstadoTicket;
  visible: boolean;
  tickets: Visto[];
  alMover: (t: Visto, e: EstadoTicket) => void;
}) {
  const { setNodeRef, isOver, active } = useDroppable({ id: estado });
  const origen = active?.data.current as { estado: EstadoTicket } | undefined;
  const valida = origen ? siguientes(origen.estado).includes(estado) : false;
  return (
    <section
      ref={setNodeRef}
      aria-label={`${ESTADOS[estado]}: ${tickets.length}`}
      className={cn(
        'min-w-0 rounded-2xl border border-line bg-surface-2/60 p-2.5 transition-colors motion-reduce:transition-none',
        !visible && 'hidden md:block',
        origen && valida && 'border-dashed border-ink/30',
        isOver && valida && 'bg-surface-2 ring-2 ring-crema/40',
        origen && !valida && origen.estado !== estado && 'opacity-60',
      )}
    >
      <header className="mb-2.5 flex items-center gap-2 px-1">
        <span aria-hidden="true" className={cn('size-2 rounded-full', LINEA_ESTADO[estado])} />
        <h2 className="text-[13px] font-semibold text-ink">{ESTADOS[estado]}</h2>
        <span className="ml-auto text-xs tabular-nums text-muted-foreground">{tickets.length}</span>
      </header>
      <ul className="flex min-h-24 flex-col gap-2.5">
        {tickets.map((t) => (
          <Arrastrable key={t.numero} t={t} alMover={alMover} />
        ))}
        {tickets.length === 0 && (
          <li className="rounded-xl border border-dashed border-line px-3 py-6 text-center text-xs text-muted-foreground">
            {estado === 'resuelto' ? 'Nada resuelto en los últimos 30 días.' : 'Sin tickets.'}
          </li>
        )}
      </ul>
    </section>
  );
}

function Arrastrable({ t, alMover }: { t: Visto; alMover: (t: Visto, e: EstadoTicket) => void }) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: String(t.numero),
    data: { estado: t.estado },
    disabled: t.moviendo,
  });
  const estilo = transform ? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)` } : undefined;
  return (
    <li
      ref={setNodeRef}
      style={estilo}
      {...attributes}
      {...listeners}
      aria-roledescription="ticket arrastrable"
      aria-label={`${clave(t.numero)}: ${t.titulo}`}
      aria-busy={t.moviendo || undefined}
      className={cn(
        t.moviendo && 'pointer-events-none opacity-60',
        'cursor-grab touch-manipulation rounded-xl outline-none focus-visible:ring-[3px] focus-visible:ring-crema/45 active:cursor-grabbing',
        isDragging && 'z-10 opacity-90 shadow-2xl motion-safe:rotate-1',
      )}
    >
      <TarjetaTicket t={t} soporte enTablero>
        <label className="flex items-center gap-2 border-t border-line pt-2 text-xs text-muted-foreground">
          <span className="shrink-0">Mover a</span>
          <select
            value=""
            disabled={t.moviendo}
            aria-label={`Mover ${clave(t.numero)} a`}
            onChange={(e) => e.target.value && alMover(t, e.target.value as EstadoTicket)}
            onPointerDown={(e) => e.stopPropagation()}
            onKeyDown={(e) => e.stopPropagation()}
            className="min-w-0 flex-1 rounded-md border border-line bg-surface px-1.5 py-1 text-xs text-ink"
          >
            <option value="">Elegir…</option>
            {siguientes(t.estado).map((e) => (
              <option key={e} value={e}>
                {ESTADOS[e]}
              </option>
            ))}
          </select>
        </label>
      </TarjetaTicket>
    </li>
  );
}
