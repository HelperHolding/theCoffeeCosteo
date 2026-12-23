'use client';
import { useState, useTransition } from 'react';
import {
  Check,
  ChevronDown,
  CircleAlert,
  ClipboardCheck,
  LoaderCircle,
  Pencil,
  Plus,
  Search,
  Sparkles,
} from 'lucide-react';
import Link from 'next/link';
import { cn } from 'cn';
import { Button } from '@/components/ui/button';
import {
  guardarInsumo,
  sugerirInsumos,
  type Resultado,
} from '@/app/(franquiciatarios)/franquiciatarios/acciones';
import type { FranqInsumo } from '@/lib/franquiciatarios/tipos';
import type { ColumnaConteo, FilaHistorial, InventarioCompleto } from '@/lib/franquiciatarios/conteos';
import { TONO, type Tono } from './colores';
import { diaCorto, hora } from './formato';

const SIN_RED = 'No se guardó: no hay conexión. Intenta de nuevo cuando vuelva la red.';
async function intentar(fn: () => Promise<Resultado>): Promise<Resultado> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return { error: SIN_RED };
  try {
    return await fn();
  } catch {
    return { error: SIN_RED };
  }
}
const campo =
  'h-11 w-full rounded-xl border border-line-strong bg-surface px-3 text-[15px] text-ink outline-none placeholder:text-muted-foreground focus-visible:ring-[3px] focus-visible:ring-crema/35';
const cantidad = (n: number) => n.toLocaleString('es-MX', { maximumFractionDigits: 2 });

/** Un color por categoría (cíclico, igual que «Valor y costeo») para distinguir grupos sin saturar. */
export const TONOS: Tono[] = [
  'ventas',
  'apertura',
  'durante',
  'cambio',
  'cierre',
  'tira',
  'pedidos',
  'incidencia',
];
const SIN_CATEGORIA = 'Sin categoría';
const normal = (t: string) =>
  t
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

/** Insumos agrupados por categoría (orden alfabético; «Sin categoría» al final), filtrados por la búsqueda. */
export function gruposInsumos<T extends Pick<FranqInsumo, 'nombre' | 'orden' | 'categoria'>>(
  insumos: T[],
  busca = '',
) {
  const q = normal(busca.trim());
  const m = new Map<string, T[]>();
  for (const i of [...insumos].sort((a, b) => a.orden - b.orden)) {
    if (q && !normal(`${i.nombre} ${i.categoria ?? ''}`).includes(q)) continue;
    const k = i.categoria?.trim() || SIN_CATEGORIA;
    m.set(k, [...(m.get(k) ?? []), i]);
  }
  return [...m.entries()]
    .sort(([a], [b]) => (a === SIN_CATEGORIA ? 1 : b === SIN_CATEGORIA ? -1 : a.localeCompare(b, 'es')))
    .map(([categoria, filas]) => ({ categoria, filas }));
}

/** Inventario de la sucursal (solo gerencia): lista de insumos por categoría y el historial de conteos. */
export function InventarioFranq({
  companyId,
  insumos,
  columnas,
  filas,
  ultimo = null,
}: {
  companyId: number;
  insumos: FranqInsumo[];
  columnas: ColumnaConteo[];
  filas: FilaHistorial[];
  /** Último inventario completo (a cualquier hora), para el botón de arriba. */
  ultimo?: InventarioCompleto | null;
}) {
  const [busca, setBusca] = useState('');
  const activos = insumos.filter((i) => i.activo);
  const inactivos = insumos.filter((i) => !i.activo);
  const diarios = activos.filter((i) => i.conteo_diario !== false).length;
  const todos = gruposInsumos(activos);
  const grupos = busca ? gruposInsumos(activos, busca) : todos;
  return (
    <div className="space-y-6">
      {activos.length > 0 && (
        <div className="relative flex flex-wrap items-center justify-between gap-3 overflow-hidden rounded-2xl border border-apertura/40 bg-linear-to-t from-apertura/15 to-surface p-4 pl-5 shadow-card sm:pl-6">
          <span aria-hidden="true" className="absolute inset-y-0 left-0 w-1 bg-apertura" />
          <div className="min-w-0">
            <p className="font-semibold text-ink">Inventario completo</p>
            <p className="text-sm text-ink-2">
              Cuenta los {activos.length} insumos en una sola pantalla, sin entrar a cada uno.
              {ultimo ? ` Último: ${diaCorto(ultimo.dia)} (${ultimo.insumos} insumos).` : ''}
            </p>
          </div>
          <Button asChild size="lg">
            <Link href={`/franquiciatarios/${companyId}/inventario?vista=semanal`}>
              <ClipboardCheck aria-hidden="true" /> Hacer inventario
            </Link>
          </Button>
        </div>
      )}
      <section aria-labelledby="lista" className="space-y-3">
        <div>
          <h2 id="lista" className="text-lg">
            Insumos de la sucursal
          </h2>
          <p className="text-sm text-ink-2">
            {activos.length} insumos en {todos.length} {todos.length === 1 ? 'categoría' : 'categorías'}. Los{' '}
            {diarios} marcados con «Conteo diario» se cuentan en la apertura y a medio turno; el resto, en el
            inventario de la sucursal.
          </p>
        </div>
        {activos.length === 0 ? (
          <Sugerir companyId={companyId} />
        ) : (
          <label className="relative block max-w-md">
            <span className="sr-only">Buscar insumo</span>
            <Search
              size={16}
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted-foreground"
            />
            <input
              type="search"
              className={cn(campo, 'pl-9')}
              placeholder="Buscar insumo o categoría"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
            />
          </label>
        )}
        {busca && grupos.length === 0 && (
          <p className="text-sm text-ink-2">Ningún insumo coincide con «{busca}».</p>
        )}
        <ul className="space-y-3">
          {grupos.map((g) => (
            <GrupoInsumos
              key={g.categoria}
              companyId={companyId}
              categoria={g.categoria}
              filas={g.filas}
              abiertoInicial={!!busca}
              tono={
                TONOS[
                  Math.max(
                    0,
                    todos.findIndex((x) => x.categoria === g.categoria),
                  ) % TONOS.length
                ]
              }
            />
          ))}
        </ul>
        <ul className="overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
          <NuevoInsumo companyId={companyId} />
        </ul>
        {inactivos.length > 0 && (
          <details className="text-sm text-ink-2">
            <summary className="cursor-pointer font-semibold">{inactivos.length} dados de baja</summary>
            <ul className="mt-2 divide-y divide-line rounded-2xl border border-line bg-surface">
              {inactivos.map((i) => (
                <Insumo key={i.id} companyId={companyId} insumo={i} />
              ))}
            </ul>
          </details>
        )}
      </section>

      <section aria-labelledby="historial" className="space-y-3">
        <h2 id="historial" className="text-lg">
          Conteos de los últimos 7 días
        </h2>
        {columnas.length === 0 ? (
          <p className="rounded-2xl border border-line bg-surface p-6 text-sm text-ink-2 shadow-card">
            Todavía no hay conteos. Los baristas cuentan desde «Conteo» en la apertura y a medio turno.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-line bg-surface shadow-card">
            <table className="w-full min-w-[36rem] text-sm">
              <thead>
                <tr className="border-b border-line text-left text-xs text-muted-foreground">
                  <th className="sticky left-0 bg-surface px-4 py-2 font-medium">Insumo</th>
                  {columnas.map((c) => (
                    <th
                      key={`${c.dia}-${c.momento}`}
                      className="px-3 py-2 text-right font-medium whitespace-nowrap"
                    >
                      <span className="block text-ink">{diaCorto(c.dia)}</span>
                      {c.momento === 'apertura' ? 'Apertura' : 'Medio'}
                      {c.registrado_en && <span className="block">{hora(c.registrado_en)}</span>}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {filas.map((f) => (
                  <tr key={f.insumo.id} className={cn(!f.insumo.activo && 'text-muted-foreground')}>
                    <td className="sticky left-0 bg-surface px-4 py-2">
                      {f.insumo.nombre}
                      <span className="block text-xs text-muted-foreground">{f.insumo.unidad}</span>
                    </td>
                    {f.cantidades.map((q, k) => (
                      <td key={k} className="px-3 py-2 text-right tabular">
                        {q === null ? '—' : cantidad(q)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

function GrupoInsumos({
  companyId,
  categoria,
  filas,
  abiertoInicial,
  tono,
}: {
  companyId: number;
  categoria: string;
  filas: FranqInsumo[];
  abiertoInicial: boolean;
  tono: Tono;
}) {
  const [abierto, setAbierto] = useState(false);
  const ver = abierto || abiertoInicial;
  const t = TONO[tono];
  const diarios = filas.filter((i) => i.conteo_diario !== false).length;
  return (
    <li className={cn('overflow-hidden rounded-2xl border bg-surface shadow-card', t.borde)}>
      <button
        type="button"
        aria-expanded={ver}
        onClick={() => setAbierto((x) => !x)}
        className="flex w-full items-center gap-3 px-4 py-3 text-left"
      >
        <span aria-hidden="true" className={cn('h-8 w-1.5 shrink-0 rounded-full', t.marca)} />
        <span className="min-w-0 flex-1">
          <span className="block font-display font-bold">{categoria}</span>
          <span className="block text-xs text-ink-2">
            {filas.length} {filas.length === 1 ? 'insumo' : 'insumos'}
            {diarios ? ` · ${diarios} en el conteo diario` : ''}
          </span>
        </span>
        <ChevronDown
          size={18}
          aria-hidden="true"
          className={cn('shrink-0 text-ink-2 transition-transform', ver && 'rotate-180')}
        />
      </button>
      {ver && (
        <ul className="divide-y divide-line border-t border-line">
          {filas.map((i) => (
            <Insumo key={i.id} companyId={companyId} insumo={i} />
          ))}
        </ul>
      )}
    </li>
  );
}

function Sugerir({ companyId }: { companyId: number }) {
  const [error, setError] = useState<string | null>(null);
  const [pendiente, iniciar] = useTransition();
  return (
    <div className="rounded-2xl border border-pedidos/40 bg-linear-to-t from-pedidos/20 to-surface p-5 shadow-card">
      <p className="font-display font-bold">Arma la lista con la sugerencia de las ventas</p>
      <p className="mt-1 text-sm text-ink-2">
        Toma los insumos que juntan el 80 % de lo consumido el último mes (entre 10 y 20) y los ordena por
        peso. Después puedes agregar, renombrar o dar de baja.
      </p>
      <Button
        size="lg"
        className="mt-3"
        disabled={pendiente}
        onClick={() =>
          iniciar(async () => {
            setError(null);
            const r = await intentar(() => sugerirInsumos(companyId));
            if ('error' in r) setError(r.error);
          })
        }
      >
        {pendiente ? (
          <LoaderCircle className="animate-spin" aria-hidden="true" />
        ) : (
          <Sparkles aria-hidden="true" />
        )}
        Usar la lista sugerida
      </Button>
      {error && <Error texto={error} />}
    </div>
  );
}

function Insumo({ companyId, insumo }: { companyId: number; insumo: FranqInsumo }) {
  const [editando, setEditando] = useState(false);
  const [nombre, setNombre] = useState(insumo.nombre);
  const [unidad, setUnidad] = useState(insumo.unidad);
  const [categoria, setCategoria] = useState(insumo.categoria ?? '');
  const [error, setError] = useState<string | null>(null);
  const [pendiente, iniciar] = useTransition();
  const diario = insumo.conteo_diario !== false;
  const guardar = (activo: boolean, conteoDiario: boolean = diario) =>
    iniciar(async () => {
      setError(null);
      const r = await intentar(() =>
        guardarInsumo({
          companyId,
          id: insumo.id,
          nombre,
          unidad,
          orden: insumo.orden,
          activo,
          categoria,
          conteoDiario,
        }),
      );
      if ('error' in r) setError(r.error);
      else setEditando(false);
    });
  return (
    <li className="px-4 py-3">
      {editando ? (
        <div className="grid gap-2 sm:grid-cols-[1fr_10rem_10rem_auto] sm:items-end">
          <label className="block text-sm font-medium text-ink">
            Nombre
            <input className={cn(campo, 'mt-1')} value={nombre} onChange={(e) => setNombre(e.target.value)} />
          </label>
          <label className="block text-sm font-medium text-ink">
            Se cuenta en
            <input className={cn(campo, 'mt-1')} value={unidad} onChange={(e) => setUnidad(e.target.value)} />
          </label>
          <label className="block text-sm font-medium text-ink">
            Categoría
            <input
              className={cn(campo, 'mt-1')}
              value={categoria}
              onChange={(e) => setCategoria(e.target.value)}
              placeholder="Ej.: LECHE"
            />
          </label>
          <div className="flex gap-2">
            <Button disabled={pendiente} onClick={() => guardar(insumo.activo)}>
              {pendiente && <LoaderCircle className="animate-spin" aria-hidden="true" />}
              Guardar
            </Button>
            <Button variant="ghost" disabled={pendiente} onClick={() => setEditando(false)}>
              Cancelar
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <span className="min-w-0 flex-1 basis-56">
            <span className="block text-[15px] font-medium text-ink">{insumo.nombre}</span>
            <span className="block text-xs text-muted-foreground">
              En {insumo.unidad} ·{' '}
              {insumo.origen === 'sugerido'
                ? 'sugerido por ventas'
                : insumo.origen === 'importado'
                  ? 'del inventario de la sucursal'
                  : 'agregado a mano'}
            </span>
          </span>
          {insumo.activo && (
            <button
              type="button"
              aria-pressed={diario}
              disabled={pendiente}
              onClick={() => guardar(insumo.activo, !diario)}
              title={diario ? 'Se cuenta en la apertura y a medio turno' : 'Agregar al conteo diario'}
              className={cn(
                'inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition-colors',
                diario
                  ? 'border-ok/40 bg-ok-soft text-ink'
                  : 'border-line-strong bg-surface text-muted-foreground hover:text-ink',
              )}
            >
              {diario ? <Check size={13} aria-hidden="true" /> : <Plus size={13} aria-hidden="true" />}
              Conteo diario
            </button>
          )}
          <span className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setEditando(true)}
              aria-label={`Editar ${insumo.nombre}`}
            >
              <Pencil aria-hidden="true" />
            </Button>
            <Button variant="outline" size="sm" disabled={pendiente} onClick={() => guardar(!insumo.activo)}>
              {insumo.activo ? 'Dar de baja' : 'Reactivar'}
            </Button>
          </span>
        </div>
      )}
      {error && <Error texto={error} />}
    </li>
  );
}

function NuevoInsumo({ companyId }: { companyId: number }) {
  const [nombre, setNombre] = useState('');
  const [unidad, setUnidad] = useState('');
  const [categoria, setCategoria] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pendiente, iniciar] = useTransition();
  return (
    <li className="bg-surface-2/50 px-4 py-3">
      <form
        className="grid gap-2 sm:grid-cols-[1fr_10rem_10rem_auto] sm:items-end"
        onSubmit={(e) => {
          e.preventDefault();
          iniciar(async () => {
            setError(null);
            const r = await intentar(() =>
              guardarInsumo({ companyId, id: null, nombre, unidad, orden: null, activo: true, categoria }),
            );
            if ('error' in r) setError(r.error);
            else {
              setNombre('');
              setUnidad('');
              setCategoria('');
            }
          });
        }}
      >
        <label className="block text-sm font-medium text-ink">
          Agregar insumo
          <input
            className={cn(campo, 'mt-1')}
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            placeholder="Ej.: Hielo"
          />
        </label>
        <label className="block text-sm font-medium text-ink">
          Se cuenta en
          <input
            className={cn(campo, 'mt-1')}
            value={unidad}
            onChange={(e) => setUnidad(e.target.value)}
            placeholder="Ej.: kg, litros, piezas"
          />
        </label>
        <label className="block text-sm font-medium text-ink">
          Categoría
          <input
            className={cn(campo, 'mt-1')}
            value={categoria}
            onChange={(e) => setCategoria(e.target.value)}
            placeholder="Ej.: PERECEDEROS"
          />
        </label>
        <Button type="submit" disabled={pendiente || nombre.trim().length < 2 || !unidad.trim()}>
          {pendiente ? (
            <LoaderCircle className="animate-spin" aria-hidden="true" />
          ) : (
            <Plus aria-hidden="true" />
          )}
          Agregar
        </Button>
      </form>
      {error && <Error texto={error} />}
    </li>
  );
}

function Error({ texto }: { texto: string }) {
  return (
    <p role="alert" className="mt-2 flex items-start gap-2 text-sm font-medium text-bad">
      <CircleAlert size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
      {texto}
    </p>
  );
}
