'use client';
import { CircleCheck, Store, TriangleAlert } from 'lucide-react';
import { motivoEstado, sucursalesCerradas, type SucursalCerrada } from '@/lib/sucursales/cerradas';
import type { RespuestaServicioNacional } from '@/lib/sucursales/servicio-nacional';
import { EnlaceSucursal } from './enlace-sucursal';
import { hace, numero } from './formato';

const CANAL = { normal: 'Rappi', turbo: 'Turbo' } as const;
const segundos = (iso: string, ahora: number) =>
  Math.max(0, Math.round((ahora - new Date(iso).getTime()) / 1000));
const canales = (s: SucursalCerrada) =>
  `${s.parcial ? 'solo ' : ''}${s.tiendas.map((t) => CANAL[t.canal]).join(' y ')}`;

/**
 * Hasta arriba de Nivel de servicio: qué sucursales se cerraron en Rappi dentro de su horario y no han vuelto a encender;
 * cada una se queda aunque llegue su hora normal de cierre. Sin cierres queda en un renglón; si la última foto es vieja no afirma que todo esté abierto.
 */
export function AlertaCerradas({
  d,
  ahora = Date.now(),
}: {
  d: Pick<RespuestaServicioNacional, 'desactivadas' | 'sucursales' | 'fotoEn' | 'cierres'>;
  ahora?: number;
}) {
  if (!d.fotoEn) return null;
  const { cerradas, sinActivar, fueraDeHorario } = sucursalesCerradas(d, ahora);
  const foto = segundos(d.fotoEn, ahora);
  const atrasada = foto > 30 * 60;
  const notas = [
    atrasada
      ? `La última lectura de Rappi fue ${hace(foto)}: el estado pudo cambiar.`
      : `Última lectura de Rappi ${hace(foto)}.`,
    fueraDeHorario > 0 &&
      `${numero(fueraDeHorario)} ${fueraDeHorario === 1 ? 'tienda está' : 'tiendas están'} fuera de su horario normal.`,
    sinActivar.length > 0 &&
      `Desactivadas hace más de una semana: ${sinActivar.map((s) => `${s.sucursal} (${canales(s)})`).join(', ')}.`,
  ].filter(Boolean);
  const nota = <p className="mt-1 text-xs text-ink-2">{notas.join(' ')}</p>;

  if (!cerradas.length)
    return (
      <section
        aria-label="Sucursales cerradas en Rappi"
        className="flex items-start gap-3 rounded-2xl border border-line bg-surface px-5 py-3"
      >
        {atrasada ? (
          <TriangleAlert size={18} aria-hidden="true" className="mt-0.5 shrink-0 text-[var(--color-warn)]" />
        ) : (
          <CircleCheck size={18} aria-hidden="true" className="mt-0.5 shrink-0 text-[var(--color-ok)]" />
        )}
        <div className="min-w-0">
          <p className="text-sm font-semibold">
            {atrasada
              ? 'Sin lectura reciente de Rappi'
              : 'Ninguna sucursal cerrada en Rappi dentro de su horario'}
          </p>
          {nota}
        </div>
      </section>
    );

  const n = cerradas.length;
  const todas = cerradas.every((s) => !s.parcial);
  return (
    <section
      aria-labelledby="cerradas-rappi"
      className="rounded-2xl border border-bad/40 bg-bad-soft p-5 shadow-card"
    >
      <div className="flex items-start gap-3">
        <Store size={24} aria-hidden="true" className="mt-0.5 shrink-0 text-bad" />
        <div className="min-w-0">
          <h2 id="cerradas-rappi" aria-live="polite">
            {n === 1 ? '1 sucursal' : `${numero(n)} sucursales`}{' '}
            {todas ? (n === 1 ? 'cerrada' : 'cerradas') : 'con tienda cerrada'} en Rappi
          </h2>
          {nota}
          <p className="text-xs text-ink-2">Cada una se queda aquí hasta que vuelve a encender.</p>
        </div>
      </div>
      <ul className="mt-4 grid max-h-80 gap-2 overflow-auto sm:grid-cols-2 xl:grid-cols-3">
        {cerradas.map((s) => (
          <li key={s.companyId} className="rounded-xl border border-line bg-surface px-4 py-3 text-sm">
            <p className="flex flex-wrap items-baseline justify-between gap-x-3">
              <EnlaceSucursal
                companyId={s.companyId}
                href={`/sucursales/${s.companyId}?seccion=servicio`}
                className="font-semibold underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-ink"
              >
                {s.sucursal}
              </EnlaceSucursal>
              <span className="text-xs font-semibold text-bad">{canales(s)}</span>
            </p>
            <p className="mt-0.5 text-xs text-ink-2">
              {[...new Set(s.tiendas.map((t) => motivoEstado(t.estado, t.motivo)))].join('; ')}
              <span className="tabular"> · apagada {hace(segundos(s.tiendas[0].desde, ahora))}</span>
            </p>
            {s.fueraAhora && (
              <p className="mt-0.5 text-xs text-muted-foreground">
                Ya pasó su hora de cierre y no volvió a encender.
              </p>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
