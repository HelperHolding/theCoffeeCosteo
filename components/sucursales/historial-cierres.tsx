'use client';
import { useMemo, useState } from 'react';
import { cn } from 'cn';
import { claseCampo } from '@/lib/crm/formato';
import { cierresEntre, motivoEstado, type Cierre } from '@/lib/sucursales/cerradas';
import { enZona, sumarDias } from '@/lib/sucursales/tiempo';
import { EnlaceSucursal } from './enlace-sucursal';
import { duracion, fechaCorta, horaDe, numero } from './formato';
import { CANAL } from './nivel-servicio';

const ZONA = 'America/Mexico_City';
const PERIODOS = { hoy: 'Hoy', ayer: 'Ayer', semana: '7 días' } as const;
type PeriodoCierres = keyof typeof PERIODOS;

/** Medianoche del centro de una fecha, en ms (México ya no cambia de horario: UTC−6 todo el año). */
const medianoche = (fecha: string) => Date.parse(`${fecha}T00:00:00-06:00`);

/** «08:07» si fue hoy; si no, «lun 28 dic, 20:47». */
function Momento({ iso, hoy }: { iso: string; hoy: string }) {
  const ms = new Date(iso).getTime();
  const fecha = enZona(new Date(ms), ZONA).fecha;
  return (
    <>
      {horaDe(ms, ZONA)}
      {fecha !== hoy && <span className="block text-[11px] text-muted-foreground">{fechaCorta(fecha)}</span>}
    </>
  );
}

/**
 * Historial de cierres en Rappi (migración 143): cuándo se apagó cada tienda dentro de su horario, cuándo volvió a
 * encender y cuánto duró. Las que siguen apagadas van primero.
 */
export function HistorialCierres({
  cierres,
  ahora = Date.now(),
}: {
  cierres: Cierre[] | null | undefined;
  ahora?: number;
}) {
  const [periodo, setPeriodo] = useState<PeriodoCierres>('hoy');
  const [sucursal, setSucursal] = useState('');
  const hoy = enZona(new Date(ahora), ZONA).fecha;
  const filas = useMemo(() => {
    const ini = periodo === 'hoy' ? hoy : sumarDias(hoy, periodo === 'ayer' ? -1 : -6);
    const fin = periodo === 'ayer' ? hoy : sumarDias(hoy, 1);
    return cierresEntre(cierres ?? [], medianoche(ini), medianoche(fin), ahora).sort(
      (a, b) => Number(b.hasta === null) - Number(a.hasta === null) || b.desde.localeCompare(a.desde),
    );
  }, [cierres, periodo, hoy, ahora]);
  const nombres = useMemo(
    () =>
      [...new Map((cierres ?? []).map((c) => [String(c.companyId), c.sucursal]))].sort((a, b) =>
        a[1].localeCompare(b[1]),
      ),
    [cierres],
  );
  const visibles = sucursal ? filas.filter((c) => String(c.companyId) === sucursal) : filas;
  const siguen = visibles.filter((c) => c.hasta === null).length;

  return (
    <section
      aria-labelledby="historial-cierres"
      className="rounded-2xl border border-line bg-surface shadow-card"
    >
      <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 px-5 py-4">
        <div className="min-w-0">
          <h2 id="historial-cierres">Historial de apagados y encendidos</h2>
          {cierres && (
            <p className="mt-1 text-xs text-ink-2" aria-live="polite">
              {visibles.length === 0
                ? 'Ningún apagado dentro de su horario.'
                : `${numero(visibles.length)} ${visibles.length === 1 ? 'apagado' : 'apagados'}: ${numero(visibles.length - siguen)} ya ${visibles.length - siguen === 1 ? 'encendió' : 'encendieron'} y ${numero(siguen)} ${siguen === 1 ? 'sigue apagado' : 'siguen apagados'}.`}
            </p>
          )}
        </div>
        {cierres && (
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Sucursal del historial"
              value={sucursal}
              onChange={(e) => setSucursal(e.target.value)}
              className={cn(claseCampo, 'w-auto min-w-0 max-w-full sm:max-w-56')}
            >
              <option value="">Todas las sucursales</option>
              {nombres.map(([id, nombre]) => (
                <option key={id} value={id}>
                  {nombre}
                </option>
              ))}
            </select>
            <div
              role="group"
              aria-label="Días del historial"
              className="flex rounded-lg border border-line p-0.5"
            >
              {(Object.keys(PERIODOS) as PeriodoCierres[]).map((p) => (
                <button
                  key={p}
                  type="button"
                  aria-pressed={periodo === p}
                  onClick={() => setPeriodo(p)}
                  className={cn(
                    'h-8 rounded-md px-3 text-sm focus-visible:outline-2 focus-visible:outline-ink',
                    periodo === p ? 'bg-ink font-semibold text-surface' : 'text-ink-2 hover:text-ink',
                  )}
                >
                  {PERIODOS[p]}
                </button>
              ))}
            </div>
          </div>
        )}
      </header>
      {!cierres ? (
        <p className="border-t border-line px-5 py-4 text-sm text-ink-2">
          No se pudo leer el historial. La alarma de arriba sí está al día.
        </p>
      ) : (
        visibles.length > 0 && (
          <div className="relative max-h-96 overflow-auto border-t border-line">
            <table className="w-full min-w-[640px] text-sm">
              <caption className="sr-only">
                Apagados en Rappi dentro de su horario y cuándo volvieron a encender
              </caption>
              <thead className="sticky top-0 bg-surface">
                <tr className="text-left text-xs text-muted-foreground">
                  <th className="px-5 py-2 font-medium">Sucursal</th>
                  <th className="px-3 py-2 font-medium">Se apagó</th>
                  <th className="px-3 py-2 font-medium">Encendió</th>
                  <th className="px-3 py-2 text-right font-medium">Duró apagada</th>
                  <th className="px-5 py-2 font-medium">Motivo de Rappi</th>
                </tr>
              </thead>
              <tbody>
                {visibles.map((c) => (
                  <tr key={`${c.companyId}-${c.canal}-${c.desde}`} className="border-t border-line align-top">
                    <td className="px-5 py-2">
                      <EnlaceSucursal
                        companyId={c.companyId}
                        href={`/sucursales/${c.companyId}?seccion=servicio`}
                        className="font-semibold underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-ink"
                      >
                        {c.sucursal}
                      </EnlaceSucursal>
                      <span className="block text-xs text-muted-foreground">{CANAL[c.canal]}</span>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 tabular">
                      <Momento iso={c.desde} hoy={hoy} />
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 tabular">
                      {c.hasta ? (
                        <Momento iso={c.hasta} hoy={hoy} />
                      ) : (
                        <span className="font-semibold text-bad">Sigue apagada</span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 text-right tabular">{duracion(c.minutos)}</td>
                    <td className="px-5 py-2 text-ink-2">{motivoEstado(c.estado, c.motivo)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      )}
      <p className="border-t border-line px-5 py-3 text-xs text-muted-foreground">
        Horas del centro. Rappi se revisa cada 10 minutos, así que cada hora puede variar hasta 10 minutos. La
        duración cuenta solo el tiempo dentro de su horario en Rappi.
      </p>
    </section>
  );
}
