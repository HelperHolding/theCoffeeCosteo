'use client';
import { useEffect, useMemo, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { CircleAlert, CircleCheck, ClipboardCheck, LoaderCircle, Search } from 'lucide-react';
import { cn } from 'cn';
import { Button } from '@/components/ui/button';
import { contar, type Resultado } from '@/app/(franquiciatarios)/franquiciatarios/acciones';
import type { FranqInsumo } from '@/lib/franquiciatarios/tipos';
import type { InventarioCompleto } from '@/lib/franquiciatarios/conteos';
import { gruposInsumos, TONOS } from './inventario';
import { Franja, TONO } from './colores';
import { diaCorto, hora } from './formato';

type InsumoInventario = Pick<FranqInsumo, 'id' | 'nombre' | 'unidad' | 'orden' | 'activo' | 'categoria'>;

const SIN_RED = 'No se guardó: no hay conexión. Lo capturado sigue aquí; reintenta cuando vuelva la red.';
const cantidad = (n: number) => n.toLocaleString('es-MX', { maximumFractionDigits: 3 });
/** Solo llaves de insumo (número) con texto: un borrador viejo o alterado no rompe la pantalla. */
const deTexto = (x: unknown): Record<number, string> =>
  x && typeof x === 'object' && !Array.isArray(x)
    ? Object.fromEntries(Object.entries(x).filter(([k, v]) => /^\d+$/.test(k) && typeof v === 'string'))
    : {};
const leer = (v: string | undefined) => {
  const t = (v ?? '').trim().replace(',', '.');
  return t === '' ? null : Number(t);
};

/**
 * Inventario completo (a cualquier hora): TODOS los insumos activos en una sola captura, por categoría, en lugar de entrar a cada
 * uno. Se guarda como el conteo de apertura de hoy (franq_contar), así que es la nueva base de Existencias. Lo
 * capturado se guarda en el dispositivo mientras se cuenta (si se cierra la pantalla, sigue ahí).
 */
export function InventarioSemanal({
  companyId,
  hoy,
  insumos,
  anteriores,
  ultimo,
  gestor = true,
}: {
  companyId: number;
  hoy: string;
  insumos: InsumoInventario[];
  /** Último conteo vigente de apertura por insumo (para detectar un dedazo). */
  anteriores: Record<number, { cantidad: number; dia: string }>;
  ultimo: InventarioCompleto | null;
  /** false = cuenta de baristas: captura a ciegas y sin enlaces a Existencias ni a la lista (son de gerencia). */
  gestor?: boolean;
}) {
  const clave = `franq-inventario-${companyId}-${hoy}`;
  const [valores, setValores] = useState<Record<number, string>>({});
  // Hora en que se capturó cada cantidad: Existencias descuenta solo lo vendido después (migración 126).
  const [horas, setHoras] = useState<Record<number, string>>({});
  const [busca, setBusca] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [listo, setListo] = useState<number | null>(null);
  const [pendiente, iniciar] = useTransition();
  const [cargado, setCargado] = useState(false);
  const router = useRouter();

  // Borrador del dispositivo: se recupera al abrir y se guarda con cada cambio. `cargado` es estado (no ref) para
  // que el guardado corra hasta el render que ya trae lo recuperado y no lo borre antes.
  useEffect(() => {
    try {
      const b: unknown = JSON.parse(localStorage.getItem(clave) ?? '{}');
      // Formato { v: cantidades, h: horas }; el primero guardaba solo las cantidades.
      const nuevo = !!b && typeof b === 'object' && 'v' in b;
      setValores(deTexto(nuevo ? (b as { v: unknown }).v : b));
      setHoras(nuevo ? deTexto((b as { h?: unknown }).h) : {});
    } catch {
      /* sin borrador */
    }
    setCargado(true);
  }, [clave]);
  useEffect(() => {
    if (!cargado) return;
    try {
      if (Object.keys(valores).length) localStorage.setItem(clave, JSON.stringify({ v: valores, h: horas }));
      else localStorage.removeItem(clave);
    } catch {
      /* almacenamiento lleno o bloqueado: se sigue sin borrador */
    }
  }, [cargado, clave, valores, horas]);

  const activos = useMemo(() => insumos.filter((i) => i.activo), [insumos]);
  const todos = useMemo(() => gruposInsumos(activos), [activos]);
  const grupos = busca ? gruposInsumos(activos, busca) : todos;
  const numeros = activos.map((i) => leer(valores[i.id]));
  const contados = numeros.filter((n) => n !== null && Number.isFinite(n) && n >= 0).length;
  const invalidos = numeros.filter((n) => n !== null && (!Number.isFinite(n) || n < 0)).length;
  const faltan = activos.length - contados - invalidos;
  const avance = activos.length ? contados / activos.length : 0;

  const irAlPrimeroVacio = () => {
    const i = activos.find((x) => leer(valores[x.id]) === null);
    if (!i) return;
    setBusca('');
    requestAnimationFrame(() => document.getElementById(`inv-${i.id}`)?.focus());
  };

  const guardar = () =>
    iniciar(async () => {
      setError(null);
      let r: Resultado;
      try {
        r =
          typeof navigator !== 'undefined' && navigator.onLine === false
            ? { error: SIN_RED }
            : await contar({
                companyId,
                momento: 'apertura',
                enviado_en: new Date().toISOString(),
                conteos: activos.map((i, k) => ({
                  insumo: i.id,
                  cantidad: numeros[k] as number,
                  contado_en: horas[i.id] ?? null,
                })),
              });
      } catch {
        r = { error: SIN_RED };
      }
      if ('error' in r) setError(r.error);
      else {
        setListo(activos.length);
        setValores({});
        setHoras({});
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    });

  if (listo !== null)
    return (
      <div className="relative overflow-hidden rounded-2xl border border-ok/40 bg-linear-to-t from-ok-soft to-surface p-5 shadow-card sm:p-6">
        <Franja tono="apertura" />
        <p className="flex items-center gap-2 font-display text-xl font-bold text-ink">
          <CircleCheck className="text-ok" aria-hidden="true" /> Inventario guardado
        </p>
        <p className="mt-1 text-sm text-ink-2">
          Se contaron {listo} insumos.{' '}
          {gestor
            ? 'Desde hoy, Existencias calcula lo esperado a partir de este inventario.'
            : 'Tu gerente ya puede verlo.'}
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          {gestor ? (
            <>
              <Button asChild size="lg">
                <Link href={`/franquiciatarios/${companyId}/existencias`}>Ver existencias</Link>
              </Button>
              <Button asChild size="lg" variant="outline">
                <Link href={`/franquiciatarios/${companyId}/inventario`}>Volver a la lista</Link>
              </Button>
            </>
          ) : (
            <Button asChild size="lg">
              <Link href={`/franquiciatarios/${companyId}`}>Volver a Hoy</Link>
            </Button>
          )}
        </div>
      </div>
    );

  if (!activos.length)
    return (
      <p className="aviso">
        {gestor
          ? 'La sucursal aún no tiene insumos en su lista. Agrégalos en «Lista y conteos».'
          : 'La sucursal aún no tiene insumos en su lista. Pide a tu gerente que los agregue.'}
      </p>
    );

  return (
    <div className="space-y-4">
      <div className="relative overflow-hidden rounded-2xl border border-apertura/40 bg-linear-to-t from-apertura/15 to-surface p-4 pl-5 shadow-card sm:p-5 sm:pl-6">
        <Franja tono="apertura" />
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="flex items-center gap-2 text-lg">
              <ClipboardCheck size={18} className="text-apertura" aria-hidden="true" /> Inventario completo
            </h2>
            <p className="mt-1 max-w-prose text-sm text-ink-2">
              Hazlo a la hora que quieras: cada cantidad guarda la hora en que la escribiste y lo vendido
              antes ya no se descuenta. Escribe cada cantidad al momento de contarla. Queda como el conteo de
              hoy{gestor && ' y es la nueva base de Existencias'}. Si de algo no hay, escribe 0.
            </p>
          </div>
          <p className="text-right text-xs text-ink-2">
            {ultimo ? (
              <>
                Último inventario: <span className="font-semibold text-ink">{diaCorto(ultimo.dia)}</span>
                <span className="block">
                  {ultimo.insumos} insumos · {ultimo.nombre}
                </span>
              </>
            ) : (
              gestor && 'Aún no hay un inventario completo.'
            )}
          </p>
        </div>
        {ultimo?.dia === hoy && (
          <p className="mt-3 rounded-xl border border-ok/30 bg-ok-soft px-3 py-2 text-sm text-ink">
            Hoy ya se guardó el inventario a las {hora(ultimo.registrado_en)}. Si lo vuelves a guardar, el
            nuevo reemplaza al anterior.
          </p>
        )}
      </div>

      <label className="relative block max-w-md">
        <span className="sr-only">Buscar insumo</span>
        <Search
          size={16}
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted-foreground"
        />
        <input
          type="search"
          className="h-11 w-full rounded-xl border border-line-strong bg-surface pr-3 pl-9 text-[15px] text-ink outline-none placeholder:text-muted-foreground focus-visible:ring-[3px] focus-visible:ring-crema/35"
          placeholder="Buscar insumo o categoría"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
        />
      </label>
      {busca && grupos.length === 0 && (
        <p className="text-sm text-ink-2">Ningún insumo coincide con «{busca}».</p>
      )}

      {grupos.map((g) => {
        const tono =
          TONOS[
            Math.max(
              0,
              todos.findIndex((x) => x.categoria === g.categoria),
            ) % TONOS.length
          ];
        const hechos = g.filas.filter((i) => leer(valores[i.id]) !== null).length;
        return (
          <section
            key={g.categoria}
            aria-label={g.categoria}
            className={cn(
              'relative overflow-hidden rounded-2xl border bg-surface shadow-card',
              TONO[tono].borde,
            )}
          >
            <Franja tono={tono} />
            <header className="flex items-center justify-between gap-3 border-b border-line py-2.5 pr-4 pl-5 sm:pl-6">
              <h3 className="font-semibold text-ink">{g.categoria}</h3>
              <span
                className={cn(
                  'rounded-full px-2 py-0.5 text-xs font-semibold tabular',
                  hechos === g.filas.length ? 'bg-ok-soft text-ok' : 'bg-surface-2 text-ink-2',
                )}
              >
                {hechos} de {g.filas.length}
              </span>
            </header>
            <ul className="divide-y divide-line">
              {g.filas.map((i) => {
                const n = leer(valores[i.id]);
                const malo = n !== null && (!Number.isFinite(n) || n < 0);
                const previo = anteriores[i.id];
                const lejos =
                  !malo && n !== null && previo && previo.cantidad > 0 && (n > previo.cantidad * 3 || n === 0)
                    ? true
                    : false;
                return (
                  <li key={i.id} className="flex items-center gap-3 py-2 pr-3 pl-5 sm:pr-4 sm:pl-6">
                    <label htmlFor={`inv-${i.id}`} className="min-w-0 flex-1">
                      <span className="block text-[15px] font-medium text-ink">{i.nombre}</span>
                      <span className="block text-xs text-muted-foreground">
                        En {i.unidad}
                        {previo && ` · antes ${cantidad(previo.cantidad)} (${diaCorto(previo.dia)})`}
                      </span>
                      {lejos && (
                        <span className="block text-xs font-medium text-warn">
                          Muy distinto de la vez anterior: revisa que esté bien.
                        </span>
                      )}
                    </label>
                    <input
                      id={`inv-${i.id}`}
                      inputMode="decimal"
                      enterKeyHint="next"
                      autoComplete="off"
                      aria-invalid={malo || undefined}
                      value={valores[i.id] ?? ''}
                      onChange={(e) => {
                        const t = e.target.value;
                        setValores((v) => ({ ...v, [i.id]: t }));
                        // La hora es la de la PRIMERA captura: corregir un dedazo no la mueve; vaciar el renglón
                        // y volver a escribirlo sí (se volvió a contar).
                        setHoras((h) => {
                          if (t.trim() === '') {
                            const { [i.id]: _, ...resto } = h;
                            return resto;
                          }
                          return h[i.id] ? h : { ...h, [i.id]: new Date().toISOString() };
                        });
                      }}
                      placeholder="—"
                      className={cn(
                        'h-12 w-24 shrink-0 rounded-xl border bg-surface px-3 text-right text-base tabular text-ink outline-none placeholder:text-muted-foreground focus-visible:ring-[3px] focus-visible:ring-crema/35',
                        malo ? 'border-bad' : n !== null ? 'border-ok/60' : 'border-line-strong',
                      )}
                    />
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}

      <div className="sticky bottom-3 z-30 rounded-2xl border border-line-strong bg-surface/95 px-4 py-3 shadow-card backdrop-blur supports-[backdrop-filter]:bg-surface/85">
        <div className="flex flex-wrap items-center gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-ink tabular">
              {contados} de {activos.length} contados
              {faltan > 0 && (
                <button
                  type="button"
                  onClick={irAlPrimeroVacio}
                  className="ml-2 text-xs font-semibold text-warn underline underline-offset-2"
                >
                  Faltan {faltan}
                </button>
              )}
              {invalidos > 0 && <span className="ml-2 text-xs text-bad">{invalidos} con error</span>}
            </p>
            <div
              className="mt-1.5 h-2 overflow-hidden rounded-full bg-surface-2"
              role="progressbar"
              aria-label="Avance del inventario"
              aria-valuemin={0}
              aria-valuemax={activos.length}
              aria-valuenow={contados}
            >
              <div
                className={cn(
                  'h-full rounded-full transition-[width]',
                  avance === 1 ? 'bg-ok' : 'bg-apertura',
                )}
                style={{ width: `${Math.round(avance * 100)}%` }}
              />
            </div>
          </div>
          <Button
            size="lg"
            disabled={pendiente || faltan > 0 || invalidos > 0 || !activos.length}
            onClick={guardar}
          >
            {pendiente ? (
              <LoaderCircle className="animate-spin" aria-hidden="true" />
            ) : (
              <ClipboardCheck aria-hidden="true" />
            )}
            Guardar inventario
          </Button>
          {error && (
            <div
              role="alert"
              className="flex w-full flex-wrap items-center gap-2 text-sm font-medium text-bad"
            >
              <CircleAlert size={14} aria-hidden="true" /> <span className="min-w-0 flex-1">{error}</span>
              {/* Si la lista de insumos cambió mientras contaban: trae la nueva; lo capturado sigue en el borrador. */}
              <Button type="button" size="sm" variant="outline" onClick={() => router.refresh()}>
                Actualizar lista
              </Button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
