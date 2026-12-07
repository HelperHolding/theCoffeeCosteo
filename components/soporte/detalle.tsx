import Link from 'next/link';
import { History, Lock, MessagesSquare } from 'lucide-react';
import { cn } from 'cn';
import { cambiarTicket, comentarTicket } from '@/app/(soporte)/soporte/acciones';
import {
  ESTADOS,
  MARCAS,
  NOMBRE_ROL,
  PRIORIDADES,
  TIPOS,
  siguientes,
  textoCambio,
  type Ticket,
} from '@/lib/soporte';
import type { EntradaHilo } from '@/lib/soporte/tipos';
import { Tarjeta } from '@/components/portal/piezas';
import { Button } from '@/components/ui/button';
import { IconoTipo, InsigniaEstado, InsigniaPrioridad, fechaHora } from './piezas';
import { nombreSucursal } from './tarjeta-ticket';

/** Detalle del ticket: datos, captura, hilo e historial; soporte atiende (estado, prioridad, responsable). */
export function DetalleTicket({
  t,
  hilo,
  captura,
  soporte,
  responsables,
}: {
  t: Ticket;
  hilo: EntradaHilo[];
  captura: string | null;
  soporte: boolean;
  responsables: { id: string; nombre: string }[];
}) {
  const sucursal = nombreSucursal(t.company_id);
  const puedeComentar = soporte || t.estado !== 'descartado';
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="min-w-0 space-y-6">
        <Tarjeta>
          <div className="mb-4 flex flex-wrap items-center gap-2 text-sm">
            <IconoTipo tipo={t.tipo} />
            <span className="font-medium text-ink-2">{TIPOS[t.tipo]}</span>
            <InsigniaEstado estado={t.estado} />
            {soporte && t.prioridad && <InsigniaPrioridad prioridad={t.prioridad} />}
          </div>
          <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
            <Dato nombre="Levantó">
              {t.creador} · {NOMBRE_ROL[t.rol_creador] ?? t.rol_creador}
              {sucursal ? ` · ${sucursal}` : ''}
            </Dato>
            <Dato nombre="Sección">
              {t.seccion}
              {soporte && t.ruta_origen && (
                <>
                  {' · '}
                  <Link href={t.ruta_origen} className="underline underline-offset-2 hover:text-ink">
                    abrir pantalla
                  </Link>
                </>
              )}
            </Dato>
            {t.tipo === 'problema' && <Dato nombre="¿Le impide trabajar?">{t.bloquea ? 'Sí' : 'No'}</Dato>}
            <Dato nombre="Atiende">{t.responsable_nombre ?? 'Sin asignar'}</Dato>
            {soporte && <Dato nombre="Marca">{MARCAS[t.marca]}</Dato>}
            <Dato nombre="Levantado">{fechaHora(t.creado_en)}</Dato>
          </dl>
          <div className="mt-5 border-t border-line pt-4">
            <p className="mb-1.5 text-[0.8rem] font-semibold text-ink-2">Descripción</p>
            <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-ink">
              {t.descripcion}
            </p>
          </div>
          {captura && (
            <a href={captura} target="_blank" rel="noreferrer" className="mt-5 block w-fit">
              {/* URL firmada de Storage (10 min): no pasa por next/image. */}
              <img
                src={captura}
                alt="Captura adjunta al ticket"
                className="max-h-96 rounded-xl border border-line object-contain"
              />
            </a>
          )}
          {t.captura && !captura && (
            <p className="mt-5 text-xs text-muted-foreground">
              La captura no se pudo cargar. Recarga la página.
            </p>
          )}
        </Tarjeta>

        <Tarjeta
          titulo={
            <span className="flex items-center gap-2">
              <MessagesSquare size={16} aria-hidden="true" /> Seguimiento
            </span>
          }
        >
          <ol className="space-y-4">
            {hilo.map((h, i) =>
              h.tipo === 'comentario' ? (
                <li
                  key={i}
                  className={cn(
                    'rounded-xl border p-3.5',
                    h.interna
                      ? 'border-dashed border-warn/40 bg-warn-soft/40'
                      : h.es_soporte
                        ? 'border-line bg-surface-2'
                        : 'border-line bg-surface',
                  )}
                >
                  <p className="mb-1.5 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    <span className="font-semibold text-ink">{h.autor ?? 'Usuario'}</span>
                    {h.es_soporte && (
                      <span className="rounded-full bg-ink px-2 py-0.5 text-[10px] font-semibold text-paper">
                        Soporte
                      </span>
                    )}
                    {h.interna && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-warn-soft px-2 py-0.5 text-[10px] font-semibold text-warn">
                        <Lock size={10} aria-hidden="true" /> Nota interna
                      </span>
                    )}
                    <time dateTime={h.fecha}>{fechaHora(h.fecha)}</time>
                  </p>
                  <p className="whitespace-pre-wrap break-words text-sm text-ink">{h.texto}</p>
                </li>
              ) : (
                <li key={i} className="flex items-start gap-2 px-1 text-xs text-muted-foreground">
                  <History size={13} aria-hidden="true" className="mt-0.5 shrink-0" />
                  <span>
                    <span className="font-medium text-ink-2">{h.autor ?? 'Sistema'}</span> {textoCambio(h)} ·{' '}
                    <time dateTime={h.fecha}>{fechaHora(h.fecha)}</time>
                  </span>
                </li>
              ),
            )}
          </ol>
          {puedeComentar ? (
            <form action={comentarTicket} className="mt-5 space-y-3 border-t border-line pt-4">
              <input type="hidden" name="numero" value={t.numero} />
              <label>
                {soporte ? 'Responder' : 'Agregar un comentario'}
                <textarea
                  name="texto"
                  required
                  maxLength={4000}
                  rows={3}
                  placeholder={soporte ? 'Respuesta para quien reportó' : '¿Algo más que debamos saber?'}
                />
              </label>
              <div className="flex flex-wrap items-center gap-4">
                <Button type="submit" size="sm">
                  Enviar
                </Button>
                {soporte && (
                  <label className="flex items-center gap-2 font-normal">
                    <input type="checkbox" name="interna" value="1" /> Nota interna (solo soporte la ve)
                  </label>
                )}
              </div>
            </form>
          ) : (
            <p className="mt-5 border-t border-line pt-4 text-sm text-muted-foreground">
              Este ticket se descartó. Si vuelve a pasar, levanta uno nuevo.
            </p>
          )}
        </Tarjeta>
      </div>

      {soporte && (
        <aside className="lg:sticky lg:top-24 lg:self-start">
          <Tarjeta titulo="Atender">
            <form action={cambiarTicket} className="space-y-4">
              <input type="hidden" name="numero" value={t.numero} />
              <input type="hidden" name="revision" value={t.revision} />
              <input type="hidden" name="volver_a" value={`/soporte/${t.numero}`} />
              <label>
                Estado
                <select name="estado" defaultValue={t.estado}>
                  <option value={t.estado}>{ESTADOS[t.estado]} (actual)</option>
                  {siguientes(t.estado).map((e) => (
                    <option key={e} value={e}>
                      {ESTADOS[e]}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Prioridad
                <select name="prioridad" defaultValue={t.prioridad ?? 'media'}>
                  {Object.entries(PRIORIDADES).map(([v, n]) => (
                    <option key={v} value={v}>
                      {n}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Responsable
                <select name="responsable" defaultValue={t.responsable ?? ''}>
                  <option value="">Sin asignar</option>
                  {t.responsable && !responsables.some((p) => p.id === t.responsable) && (
                    <option value={t.responsable}>
                      {t.responsable_nombre ?? 'Responsable actual'} (ya no está en soporte)
                    </option>
                  )}
                  {responsables.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nombre}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Respuesta para quien reportó
                <textarea
                  name="comentario"
                  maxLength={4000}
                  rows={3}
                  placeholder="Obligatoria para Resuelto o Descartado (5 caracteres o más)"
                />
              </label>
              <Button type="submit" className="w-full">
                Guardar
              </Button>
            </form>
          </Tarjeta>
        </aside>
      )}
    </div>
  );
}

function Dato({ nombre, children }: { nombre: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{nombre}</dt>
      <dd className="mt-0.5 break-words text-ink">{children}</dd>
    </div>
  );
}
