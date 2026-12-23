'use client';
import { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, CircleAlert, CircleCheck, CircleDashed, ExternalLink } from 'lucide-react';
import { AZUL, COLOR_ORIGEN } from '@/components/sucursales/colores';
import { Tooltip } from '@/components/sucursales/graficas';
import { numero, porcentaje } from '@/components/sucursales/formato';
import {
  LINEA_REJILLA,
  TEXTO_EJE,
  TablaEquivalente,
  Leyenda,
  useAncho,
} from '@/components/bi/graficas-bi-piezas';
import { dias, type FilaNomina, type FilaPuesto, type ResumenRh } from '@/lib/rh/calculos';
import { titulo } from '@/lib/rh/normalizar';
import type { OrigenSheet, Persona, Problema, TipoProblema } from '@/lib/rh/tipos';
import { nombreMes } from './graficas-rh';

/**
 * Paneles 6–10 del tablero RH (F3). Mismas reglas que graficas-rh.tsx (skill dataviz): activos/nómina = azul, bajas y
 * su costo = naranja (la misma serie que «Bajas» en Altas contra bajas), referencia (plantilla, presupuesto) = tinta.
 * Los estados llevan ícono y texto. Cada gráfica tiene tooltip con hover y teclado y su tabla equivalente. Sin nombres
 * de personas (D9): las filas se identifican por su número de fila del Sheet.
 */

const SERIE_ACTIVOS = AZUL.fuerte;
const SERIE_BAJAS = COLOR_ORIGEN.app;

export const pesos = new Intl.NumberFormat('es-MX', {
  style: 'currency',
  currency: 'MXN',
  maximumFractionDigits: 0,
});
const pesosCorto = new Intl.NumberFormat('es-MX', {
  style: 'currency',
  currency: 'MXN',
  notation: 'compact',
  maximumFractionDigits: 1,
});
const fechaCorta = (iso: string | null) => (iso ? `${+iso.slice(8, 10)} ${nombreMes(iso.slice(0, 7))}` : '—');
export const duracion = (d: number | null) =>
  d === null
    ? '—'
    : d < 60
      ? `${Math.round(d)} ${Math.round(d) === 1 ? 'día' : 'días'}`
      : `${(d / 30.44).toLocaleString('es-MX', { maximumFractionDigits: 1 })} meses`;

export const plural = (n: number, uno: string, varios: string) => `${numero(n)} ${n === 1 ? uno : varios}`;

/** Enlace a una fila de «Contador base» en el Sheet (solo cuando el libro se leyó por la API). */
export const enlaceFila = (origen: OrigenSheet | null, fila: number) =>
  origen && origen.gidContador !== null
    ? `https://docs.google.com/spreadsheets/d/${encodeURIComponent(origen.id)}/edit#gid=${origen.gidContador}&range=A${fila}`
    : null;

function Fila({ origen, fila }: { origen: OrigenSheet | null; fila: number }) {
  const url = enlaceFila(origen, fila);
  return url ? (
    <a
      href={url}
      target="_blank"
      rel="noreferrer"
      className="inline-flex items-center gap-1 font-medium text-ink underline decoration-line underline-offset-2 hover:decoration-ink"
    >
      Fila {fila}
      <ExternalLink size={12} aria-hidden="true" />
      <span className="sr-only">(abre el Sheet)</span>
    </a>
  ) : (
    <span className="font-medium">Fila {fila}</span>
  );
}

// ———————————————————————————————————————————— 6. Rotación por puesto y turno

export const etiquetaPuesto = (f: Pick<FilaPuesto, 'puesto' | 'turno'>) =>
  `${titulo(f.puesto)}${f.turno ? ` · ${f.turno}` : ''}`;

export function PuestoTurno({ filas }: { filas: FilaPuesto[] }) {
  const [activa, setActiva] = useState<number | null>(null);
  if (!filas.length)
    return <p className="py-8 text-center text-sm text-muted-foreground">Sin personas en el Contador.</p>;
  const max = Math.max(1, ...filas.map((f) => Math.max(f.activos, f.bajas)));
  return (
    <figure className="space-y-3">
      <Leyenda
        series={[
          { etiqueta: 'Activos hoy', color: SERIE_ACTIVOS },
          { etiqueta: 'Bajas en 12 meses', color: SERIE_BAJAS },
        ]}
        linea={() => false}
      />
      <ul className="space-y-1" aria-label="Activos y bajas por puesto y turno">
        {filas.map((f, k) => (
          <li
            key={`${f.puesto}|${f.turno}`}
            tabIndex={0}
            onMouseEnter={() => setActiva(k)}
            onMouseLeave={() => setActiva(null)}
            onFocus={() => setActiva(k)}
            onBlur={() => setActiva(null)}
            className="relative grid grid-cols-[8.5rem_1fr_auto] items-center gap-3 rounded-lg px-1.5 py-1 outline-none hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-ring sm:grid-cols-[11rem_1fr_7.5rem]"
          >
            <span className="truncate text-sm">{etiquetaPuesto(f)}</span>
            <span className="space-y-1" aria-hidden="true">
              {[
                [f.activos, SERIE_ACTIVOS],
                [f.bajas, SERIE_BAJAS],
              ].map(([v, color], i) => (
                <span key={i} className="flex h-2.5 items-center">
                  <span
                    className="h-2.5 rounded-r-[4px]"
                    style={{ width: `${((v as number) / max) * 100}%`, backgroundColor: color as string }}
                  />
                </span>
              ))}
            </span>
            <span className="text-right text-xs tabular-nums text-ink-2">
              <b className="text-sm text-ink">
                {f.tasa === null ? '—' : `${f.tasa.toLocaleString('es-MX', { maximumFractionDigits: 1 })}×`}
              </b>
              <span className="block">
                {f.activos} act. · {f.bajas} {f.bajas === 1 ? 'baja' : 'bajas'}
              </span>
            </span>
            {activa === k && (
              <span className="pointer-events-none absolute bottom-full left-0 z-10 mb-1 w-max max-w-[min(24rem,calc(100vw-4rem))] rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs shadow-lift">
                <b className="block text-ink">{etiquetaPuesto(f)}</b>
                {plural(f.activos, 'activo hoy', 'activos hoy')} · {plural(f.bajas, 'baja', 'bajas')} en 12
                meses
                <br />
                Rotación: {f.tasa === null ? 'sin activos hoy' : `${porcentaje(f.tasa, 0)} de los activos`}
                <br />
                Se fueron antes de 90 días: {f.tempranas} · al irse (mediana): {duracion(f.medianaAlIrse)}
              </span>
            )}
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted-foreground">
        Rotación = bajas de los últimos 12 meses ÷ activos de hoy en ese puesto.
      </p>
      <TablaEquivalente
        resumen="Rotación por puesto y turno"
        categorias={filas.map((f) => ({
          clave: `${f.puesto}|${f.turno}`,
          eje: '',
          titulo: etiquetaPuesto(f),
        }))}
        series={[
          {
            etiqueta: 'Activos',
            color: SERIE_ACTIVOS,
            valores: filas.map((f) => f.activos),
            formato: numero,
          },
          { etiqueta: 'Bajas 12 m', color: SERIE_BAJAS, valores: filas.map((f) => f.bajas), formato: numero },
          {
            etiqueta: 'Rotación',
            color: '',
            valores: filas.map((f) => f.tasa),
            formato: (v) => porcentaje(v, 0),
          },
          { etiqueta: '≤ 90 días', color: '', valores: filas.map((f) => f.tempranas), formato: numero },
          { etiqueta: 'Al irse', color: '', valores: filas.map((f) => f.medianaAlIrse), formato: duracion },
        ]}
      />
    </figure>
  );
}

// ———————————————————————————————————————————— 7. Nómina contra presupuesto por sucursal

const ESTADO_NOMINA = {
  dentro: { texto: 'Dentro', icono: CircleCheck, clase: 'bg-ok-soft text-ok' },
  excede: { texto: 'Excede', icono: CircleAlert, clase: 'bg-bad-soft text-bad' },
  incompleta: { texto: 'Faltan sueldos', icono: CircleDashed, clase: 'bg-warn-soft text-ink' },
  'sin-presupuesto': { texto: 'Sin P.E.', icono: CircleDashed, clase: 'bg-surface-2 text-ink-2' },
} as const;

export function NominaSucursal({ filas }: { filas: FilaNomina[] }) {
  const [activa, setActiva] = useState<number | null>(null);
  if (!filas.length)
    return <p className="py-8 text-center text-sm text-muted-foreground">Sin sucursales en la Plantilla.</p>;
  const max = Math.max(1, ...filas.map((f) => Math.max(f.nomina, f.presupuesto ?? 0)));
  const hayPresupuesto = filas.some((f) => f.presupuesto !== null);
  const hayVentas = filas.some((f) => f.ventas !== null);
  return (
    <figure className="space-y-3">
      <Leyenda
        series={[
          { etiqueta: 'Nómina estimada', color: SERIE_ACTIVOS },
          ...(hayPresupuesto ? [{ etiqueta: 'Presupuesto (P.E.)', color: 'var(--color-ink)' }] : []),
        ]}
        linea={(i) => i === 1}
      />
      <ul className="space-y-1.5" aria-label="Nómina estimada contra presupuesto por sucursal">
        {filas.map((f, k) => {
          const e = ESTADO_NOMINA[f.estado];
          const Icono = e.icono;
          return (
            <li
              key={f.sucursal}
              tabIndex={0}
              onMouseEnter={() => setActiva(k)}
              onMouseLeave={() => setActiva(null)}
              onFocus={() => setActiva(k)}
              onBlur={() => setActiva(null)}
              className="relative grid grid-cols-[7.5rem_1fr_auto] items-center gap-3 rounded-lg px-1.5 py-1 outline-none hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-ring sm:grid-cols-[10rem_1fr_10rem]"
            >
              <span className="truncate text-sm">{titulo(f.sucursal)}</span>
              <span className="relative h-5" aria-hidden="true">
                <span className="absolute inset-y-1.5 left-0 right-0 rounded-full bg-surface-2" />
                <span
                  className="absolute inset-y-1.5 left-0 rounded-r-[4px]"
                  style={{ width: `${(f.nomina / max) * 100}%`, backgroundColor: SERIE_ACTIVOS }}
                />
                {f.presupuesto !== null && (
                  <span
                    className="absolute -inset-y-0.5 w-0.5 rounded-full bg-ink"
                    style={{ left: `calc(${(f.presupuesto / max) * 100}% - 1px)` }}
                  />
                )}
              </span>
              <span className="flex items-center justify-end gap-2 text-xs tabular-nums">
                <span className="hidden text-ink-2 sm:inline">
                  {f.labor === null ? '' : `${porcentaje(f.labor, 0)} MO`}
                </span>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-semibold ${e.clase}`}
                >
                  <Icono size={12} aria-hidden="true" />
                  {e.texto}
                </span>
              </span>
              {activa === k && (
                <span className="pointer-events-none absolute bottom-full left-0 z-10 mb-1 w-max max-w-[min(24rem,calc(100vw-4rem))] rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs shadow-lift">
                  <b className="block text-ink">{titulo(f.sucursal)}</b>
                  Nómina estimada: {pesos.format(f.nomina)} ({plural(f.activos, 'activo', 'activos')}
                  {f.sinSueldo ? `, ${f.sinSueldo} sin sueldo en Inputs` : ''})
                  <br />
                  {f.presupuesto === null
                    ? 'Sin presupuesto en el P.E.'
                    : `Presupuesto: ${pesos.format(f.presupuesto)} · ${f.diferencia! >= 0 ? 'sobran' : 'faltan'} ${pesos.format(Math.abs(f.diferencia!))}`}
                  {f.labor !== null && (
                    <>
                      <br />
                      Mano de obra: {porcentaje(f.labor, 1)} de la venta del P.E.
                      {f.laborPresupuesto !== null &&
                        ` (el P.E. supone ${porcentaje(f.laborPresupuesto, 1)})`}
                    </>
                  )}
                </span>
              )}
            </li>
          );
        })}
      </ul>
      {hayVentas && (
        <p className="text-xs text-muted-foreground">
          MO = nómina estimada ÷ venta mensual del P.E. de la sucursal.
        </p>
      )}
      <TablaEquivalente
        resumen="Nómina estimada contra presupuesto por sucursal"
        categorias={filas.map((f) => ({ clave: f.sucursal, eje: '', titulo: titulo(f.sucursal) }))}
        series={[
          {
            etiqueta: 'Nómina',
            color: SERIE_ACTIVOS,
            valores: filas.map((f) => f.nomina),
            formato: (v) => (v === null ? '—' : pesos.format(v)),
          },
          {
            etiqueta: 'Presupuesto',
            color: '',
            valores: filas.map((f) => f.presupuesto),
            formato: (v) => (v === null ? '—' : pesos.format(v)),
          },
          {
            etiqueta: 'Diferencia',
            color: '',
            valores: filas.map((f) => f.diferencia),
            formato: (v) => (v === null ? '—' : pesos.format(v)),
          },
          {
            etiqueta: 'Venta P.E.',
            color: '',
            valores: filas.map((f) => f.ventas),
            formato: (v) => (v === null ? '—' : pesos.format(v)),
          },
          {
            etiqueta: '% MO',
            color: '',
            valores: filas.map((f) => f.labor),
            formato: (v) => porcentaje(v, 1),
          },
          {
            etiqueta: '% MO del P.E.',
            color: '',
            valores: filas.map((f) => f.laborPresupuesto),
            formato: (v) => porcentaje(v, 1),
          },
        ]}
      />
    </figure>
  );
}

// ———————————————————————————————————————————— 8. Costo de la rotación

export function CostoRotacion({ costo }: { costo: ResumenRh['costo'] }) {
  const { ref, ancho } = useAncho<HTMLDivElement>();
  const [i, setI] = useState<number | null>(null);
  const datos = costo.porMes;
  // Sin bajas en la ventana, o ninguna con sueldo en Inputs: no hay costo que graficar (un eje en $0 lo haría ver «gratis»).
  const sinCosto = costo.reemplazos.length === costo.sinSueldo;
  const alto = 200;
  const m = { l: 52, r: 8, t: 12, b: 26 };
  const max = Math.max(1, ...datos.map((d) => d.costo));
  const tope = (() => {
    const paso = 10 ** Math.floor(Math.log10(max));
    return Math.ceil(max / paso) * paso;
  })();
  const y = (v: number) => alto - m.b - (v / tope) * (alto - m.t - m.b);
  const banda = (ancho - m.l - m.r) / datos.length;
  const col = Math.min(24, banda * 0.55);
  const x = (k: number) => m.l + banda * k + banda / 2;
  const abiertas = costo.reemplazos.filter((r) => !r.cubierta);
  return (
    <figure className="space-y-4">
      <dl className="grid grid-cols-3 gap-3 text-sm">
        {[
          ['Costo en 12 meses', sinCosto ? '—' : pesos.format(costo.total)],
          ['Tiempo para cubrir (mediana)', duracion(costo.medianaCubrir)],
          ['Vacantes sin cubrir', numero(costo.abiertas)],
        ].map(([k, v]) => (
          <div key={k} className="rounded-xl bg-surface-2 px-3 py-2">
            <dt className="text-xs text-muted-foreground">{k}</dt>
            <dd className="font-display text-lg font-bold tabular-nums text-ink">{v}</dd>
          </div>
        ))}
      </dl>
      <div ref={ref} className="relative" onMouseLeave={() => setI(null)}>
        {sinCosto ? (
          <p className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-line px-4 py-8 text-center text-sm text-ink-2">
            <CircleDashed size={16} aria-hidden="true" />
            {costo.reemplazos.length
              ? 'No se puede estimar el costo: los puestos de estas bajas no tienen sueldo en Inputs.'
              : 'Sin bajas con fecha en los últimos 12 meses.'}
          </p>
        ) : (
          <svg
            viewBox={`0 0 ${ancho} ${alto}`}
            width="100%"
            height={alto}
            role="img"
            aria-label="Costo estimado de la rotación por mes de la baja"
            tabIndex={0}
            onFocus={() => setI(datos.length - 1)}
            onBlur={() => setI(null)}
            onKeyDown={(e) => {
              if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
              e.preventDefault();
              setI((v) =>
                Math.min(
                  datos.length - 1,
                  Math.max(0, (v ?? datos.length - 1) + (e.key === 'ArrowRight' ? 1 : -1)),
                ),
              );
            }}
            className="outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {[0, tope / 2, tope].map((v) => (
              <g key={v}>
                <line
                  x1={m.l}
                  x2={ancho - m.r}
                  y1={y(v)}
                  y2={y(v)}
                  className={LINEA_REJILLA}
                  strokeWidth={v === 0 ? 1.25 : 0.75}
                />
                <text x={m.l - 6} y={y(v)} dy="0.32em" textAnchor="end" className={TEXTO_EJE}>
                  {pesosCorto.format(v)}
                </text>
              </g>
            ))}
            {datos.map((d, k) => (
              <g key={d.mes} opacity={i === null || i === k ? 1 : 0.45}>
                {d.costo > 0 && (
                  <rect
                    x={x(k) - col / 2}
                    y={y(d.costo)}
                    width={col}
                    height={Math.max(0, y(0) - y(d.costo) - 1)}
                    rx={4}
                    fill={SERIE_BAJAS}
                  />
                )}
                <text x={x(k)} y={alto - 8} textAnchor="middle" className={TEXTO_EJE}>
                  {nombreMes(d.mes, false)}
                </text>
                <rect
                  x={m.l + banda * k}
                  y={m.t}
                  width={banda}
                  height={alto - m.t - m.b}
                  fill="transparent"
                  onMouseEnter={() => setI(k)}
                />
              </g>
            ))}
          </svg>
        )}
        {i !== null && (
          <Tooltip
            x={x(i)}
            ancho={ancho}
            titulo={nombreMes(datos[i].mes)}
            filas={[
              { color: SERIE_BAJAS, etiqueta: 'costo estimado', valor: pesos.format(datos[i].costo) },
              { color: 'var(--color-ink)', etiqueta: 'bajas', valor: numero(datos[i].bajas), linea: true },
            ]}
          />
        )}
      </div>
      <p className="text-xs text-muted-foreground">
        Estimado: días sin cubrir × sueldo diario del puesto (Inputs ÷ 30.4). Una baja abre vacante solo si la
        sucursal queda por debajo de su plantilla autorizada; la cubre la siguiente alta de esa sucursal y, si
        no llega, cuenta hasta hoy. Las bajas sin fecha o con fecha antes del ingreso no entran (están en
        Calidad de captura).
        {costo.sinSueldo > 0 &&
          ` ${costo.sinSueldo} ${costo.sinSueldo === 1 ? 'baja no suma' : 'bajas no suman'} porque su puesto no tiene sueldo en Inputs.`}
      </p>
      {abiertas.length > 0 && (
        <p className="text-xs text-ink-2">
          Sin cubrir:{' '}
          {abiertas
            .slice(0, 4)
            .map((r) => `${titulo(r.sucursal)} (${titulo(r.puesto)}, ${duracion(r.dias)})`)
            .join(' · ')}
          {abiertas.length > 4 && ` y ${abiertas.length - 4} más`}.
        </p>
      )}
      <TablaEquivalente
        resumen="Costo estimado de la rotación por mes"
        categorias={datos.map((d) => ({ clave: d.mes, eje: '', titulo: nombreMes(d.mes) }))}
        series={[
          { etiqueta: 'Bajas', color: '', valores: datos.map((d) => d.bajas), formato: numero },
          {
            etiqueta: 'Costo',
            color: SERIE_BAJAS,
            valores: datos.map((d) => d.costo),
            formato: (v) => (v === null ? '—' : pesos.format(v)),
          },
        ]}
      />
    </figure>
  );
}

// ———————————————————————————————————————————— 9. Calidad de captura

export const PROBLEMAS: Record<TipoProblema, { texto: string; arreglo: string }> = {
  'baja-sin-fecha': { texto: 'Baja sin fecha', arreglo: 'Captura la fecha de baja.' },
  'activo-con-baja': {
    texto: 'Activo con fecha de baja',
    arreglo: 'Cambia el estatus a Baja o borra la fecha.',
  },
  'baja-antes-ingreso': { texto: 'Baja antes del ingreso', arreglo: 'Revisa las dos fechas.' },
  'sin-ingreso': { texto: 'Sin fecha de ingreso', arreglo: 'Captura la fecha de ingreso.' },
  'sin-estatus': { texto: 'Sin estatus', arreglo: 'Elige Activo o Baja en el desplegable.' },
  'fecha-invalida': { texto: 'Fecha que no se entiende', arreglo: 'Escríbela como dd/mm/aaaa.' },
  'puesto-sin-sueldo': {
    texto: 'Puesto sin sueldo en Inputs',
    arreglo: 'Agrega el puesto en Inputs o corrige el nombre.',
  },
  espacios: { texto: 'Espacios de más', arreglo: 'Quita los espacios en sucursal o puesto.' },
};

export function CalidadCaptura({ problemas, origen }: { problemas: Problema[]; origen: OrigenSheet | null }) {
  const [tipo, setTipo] = useState<TipoProblema | null>(null);
  const [todos, setTodos] = useState(false);
  const conteo = useMemo(() => {
    const c = new Map<TipoProblema, number>();
    for (const p of problemas) c.set(p.tipo, (c.get(p.tipo) ?? 0) + 1);
    return [...c.entries()].sort((a, b) => b[1] - a[1]);
  }, [problemas]);
  if (!problemas.length)
    return (
      <p className="flex items-center justify-center gap-2 py-8 text-sm text-ink-2">
        <CircleCheck size={16} aria-hidden="true" className="text-ok" />
        Sin avisos: el Contador base está bien capturado.
      </p>
    );
  const lista = problemas.filter((p) => !tipo || p.tipo === tipo).sort((a, b) => a.fila - b.fila);
  const visibles = todos ? lista : lista.slice(0, 12);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filtrar por tipo de aviso">
        {conteo.map(([t, n]) => (
          <button
            key={t}
            type="button"
            aria-pressed={tipo === t}
            onClick={() => setTipo(tipo === t ? null : t)}
            className={`rounded-full border px-2.5 py-1 text-xs font-semibold transition-colors ${
              tipo === t
                ? 'border-ink bg-ink text-surface'
                : 'border-line bg-surface text-ink-2 hover:bg-surface-2'
            }`}
          >
            {PROBLEMAS[t].texto} <span className="tabular-nums">{n}</span>
          </button>
        ))}
      </div>
      <ul className="divide-y divide-line text-sm">
        {visibles.map((p, k) => (
          <li
            key={`${p.fila}-${p.tipo}-${k}`}
            className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 py-1.5"
          >
            <Fila origen={origen} fila={p.fila} />
            <span className="text-ink-2">{p.sucursal ? titulo(p.sucursal) : '—'}</span>
            <span className="font-semibold text-ink">{PROBLEMAS[p.tipo].texto}</span>
            <span className="text-xs text-muted-foreground">{PROBLEMAS[p.tipo].arreglo}</span>
          </li>
        ))}
      </ul>
      {lista.length > 12 && (
        <button
          type="button"
          onClick={() => setTodos(!todos)}
          className="text-xs font-semibold text-ink-2 hover:text-ink"
        >
          {todos ? 'Ver menos' : `Ver los ${lista.length}`}
        </button>
      )}
      {!origen && (
        <p className="text-xs text-muted-foreground">
          El enlace a cada fila aparece cuando el libro se lee del Sheet.
        </p>
      )}
    </div>
  );
}

// ———————————————————————————————————————————— 10. Tabla de plantilla

type Columna = 'fila' | 'sucursal' | 'puesto' | 'turno' | 'estatus' | 'ingreso' | 'baja' | 'antiguedad';
const COLUMNAS: { clave: Columna; texto: string; numero?: boolean }[] = [
  { clave: 'fila', texto: 'Fila', numero: true },
  { clave: 'sucursal', texto: 'Sucursal' },
  { clave: 'puesto', texto: 'Puesto' },
  { clave: 'turno', texto: 'Turno' },
  { clave: 'estatus', texto: 'Estatus' },
  { clave: 'ingreso', texto: 'Ingreso' },
  { clave: 'baja', texto: 'Baja' },
  { clave: 'antiguedad', texto: 'Antigüedad', numero: true },
];

export function antiguedadDe(p: Persona, hoy: string): number | null {
  if (!p.ingreso || p.ingreso > hoy) return null;
  if (p.estatus === 'baja') return p.baja && p.baja >= p.ingreso ? dias(p.ingreso, p.baja) : null;
  return dias(p.ingreso, hoy);
}

export function TablaPlantilla({
  personas,
  hoy,
  origen,
}: {
  personas: Persona[];
  hoy: string;
  origen: OrigenSheet | null;
}) {
  const [estatus, setEstatus] = useState<'activo' | 'baja' | 'todos'>('activo');
  const [puesto, setPuesto] = useState('');
  const [orden, setOrden] = useState<{ col: Columna; asc: boolean }>({ col: 'sucursal', asc: true });
  const [limite, setLimite] = useState(25);
  const puestos = useMemo(() => [...new Set(personas.map((p) => p.puesto))].sort(), [personas]);
  const filas = useMemo(() => {
    const valor = (p: Persona): string | number => {
      if (orden.col === 'antiguedad') return antiguedadDe(p, hoy) ?? -1;
      if (orden.col === 'fila') return p.fila;
      return p[orden.col] ?? '';
    };
    return personas
      .filter((p) => (estatus === 'todos' || p.estatus === estatus) && (!puesto || p.puesto === puesto))
      .sort((a, b) => {
        const [x, y] = [valor(a), valor(b)];
        const c = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y));
        return (orden.asc ? c : -c) || a.fila - b.fila;
      });
  }, [personas, estatus, puesto, orden, hoy]);
  const ordenar = (col: Columna) => setOrden((o) => ({ col, asc: o.col === col ? !o.asc : true }));
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-3">
        <div
          className="flex rounded-lg border border-line p-0.5 text-xs font-semibold"
          role="group"
          aria-label="Estatus"
        >
          {(
            [
              ['activo', 'Activos'],
              ['baja', 'Bajas'],
              ['todos', 'Todos'],
            ] as const
          ).map(([v, t]) => (
            <button
              key={v}
              type="button"
              aria-pressed={estatus === v}
              onClick={() => {
                setEstatus(v);
                setLimite(25);
              }}
              className={`rounded-md px-2.5 py-1 ${estatus === v ? 'bg-ink text-surface' : 'text-ink-2 hover:bg-surface-2'}`}
            >
              {t}
            </button>
          ))}
        </div>
        <label className="text-xs font-semibold text-muted-foreground">
          <span className="sr-only">Puesto</span>
          <select
            value={puesto}
            onChange={(e) => {
              setPuesto(e.target.value);
              setLimite(25);
            }}
            className="rounded-md border border-line bg-surface px-2.5 py-1 text-xs font-normal text-ink"
          >
            <option value="">Todos los puestos</option>
            {puestos.map((p) => (
              <option key={p} value={p}>
                {titulo(p)}
              </option>
            ))}
          </select>
        </label>
        <p className="ml-auto text-xs text-muted-foreground">
          {numero(filas.length)} {filas.length === 1 ? 'persona' : 'personas'} · sin nombres; el detalle está
          en el Sheet
        </p>
      </div>
      <div className="overflow-x-auto">
        <table className="tabla tabla-bi w-full text-sm">
          <caption className="sr-only">Plantilla por persona, sin nombres</caption>
          <thead>
            <tr>
              {COLUMNAS.map((c) => (
                <th
                  key={c.clave}
                  scope="col"
                  className={c.numero ? 'numero' : undefined}
                  aria-sort={orden.col === c.clave ? (orden.asc ? 'ascending' : 'descending') : undefined}
                >
                  <button
                    type="button"
                    onClick={() => ordenar(c.clave)}
                    className="inline-flex items-center gap-1 font-semibold"
                  >
                    {c.texto}
                    {orden.col === c.clave &&
                      (orden.asc ? (
                        <ArrowUp size={12} aria-hidden="true" />
                      ) : (
                        <ArrowDown size={12} aria-hidden="true" />
                      ))}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filas.slice(0, limite).map((p) => (
              <tr key={p.fila}>
                <td className="numero">
                  <Fila origen={origen} fila={p.fila} />
                </td>
                <td>{titulo(p.sucursal)}</td>
                <td>{titulo(p.puesto)}</td>
                <td>{p.turno ?? '—'}</td>
                <td>
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      aria-hidden="true"
                      className="size-2 rounded-full"
                      style={{ backgroundColor: p.estatus === 'activo' ? SERIE_ACTIVOS : SERIE_BAJAS }}
                    />
                    {p.estatus === 'activo' ? 'Activo' : 'Baja'}
                  </span>
                </td>
                <td className="whitespace-nowrap">{fechaCorta(p.ingreso)}</td>
                <td className="whitespace-nowrap">{fechaCorta(p.baja)}</td>
                <td className="numero whitespace-nowrap">{duracion(antiguedadDe(p, hoy))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {filas.length > limite && (
        <button
          type="button"
          onClick={() => setLimite((l) => l + 50)}
          className="text-xs font-semibold text-ink-2 hover:text-ink"
        >
          Mostrar más ({numero(filas.length - limite)} restantes)
        </button>
      )}
    </div>
  );
}
