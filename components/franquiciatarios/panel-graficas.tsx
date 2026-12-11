import { cn } from 'cn';
import type { Origen } from '@/lib/sucursales/normalizar';
import type { DiaSerie } from '@/lib/franquiciatarios/panel/tipos';

/**
 * Gráficas de la vista del franquiciatario, en HTML y CSS (sin librería): escalan sin deformar el texto y toman los
 * tokens del tema (claro y noche). Marcas delgadas con punta redondeada, ejes recesivos, etiquetas selectivas y el
 * detalle de cada marca en su `title` (al pasar el cursor). El texto siempre va en tinta; el color, en las marcas.
 */

// ─── Formatos ────────────────────────────────────────────────────────────────────────────────────────────────────

export const pesos = (cent: number) =>
  (cent / 100).toLocaleString('es-MX', { style: 'currency', currency: 'MXN', maximumFractionDigits: 0 });
export const compacto = (cent: number) => {
  const v = cent / 100;
  if (Math.abs(v) >= 1_000_000)
    return `$${(v / 1_000_000).toLocaleString('es-MX', { maximumFractionDigits: 2 })} M`;
  if (Math.abs(v) >= 10_000)
    return `$${(v / 1000).toLocaleString('es-MX', { maximumFractionDigits: 1 })} mil`;
  return pesos(cent);
};
/** Para ejes: «$12k», «$1.2 M». */
export const eje = (cent: number) => {
  const v = cent / 100;
  if (v >= 1_000_000) return `$${(v / 1_000_000).toLocaleString('es-MX', { maximumFractionDigits: 1 })} M`;
  if (v >= 1000) return `$${(v / 1000).toLocaleString('es-MX', { maximumFractionDigits: 1 })}k`;
  return `$${Math.round(v)}`;
};
export const pct = (x: number, d = 0) =>
  `${(x * 100).toLocaleString('es-MX', { minimumFractionDigits: d, maximumFractionDigits: d })} %`;

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
export const fechaCorta = (iso: string) =>
  `${Number(iso.slice(8, 10))} ${MESES[Number(iso.slice(5, 7)) - 1]}`;
export const diaSemana = (iso: string) => DIAS[new Date(`${iso}T12:00:00Z`).getUTCDay()];

/** Tope «redondo» del eje (1, 1.5, 2, 2.5, 3, 4, 5, 6 u 8 × 10ⁿ) por encima del máximo. */
function topeRedondo(max: number) {
  if (max <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(max));
  for (const m of [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) if (m * p >= max) return m * p;
  return 10 * p;
}

export const ORIGEN: Record<Origen, { nombre: string; clase: string }> = {
  mostrador: { nombre: 'Punto de venta', clase: 'bg-ventas' },
  app: { nombre: 'App The Coffee', clase: 'bg-cambio' },
  rappi: { nombre: 'Rappi', clase: 'bg-incidencia' },
  desconocido: { nombre: 'Sin origen', clase: 'bg-line-strong' },
};

// ─── Columnas por día (venta contra meta) ────────────────────────────────────────────────────────────────────────

/**
 * Venta de cada día en columnas, con la meta del día como una marca horizontal. Columna sólida = llegó a su meta;
 * clara = quedó abajo (la leyenda lo dice). Eje con tope redondo, fechas en los extremos y al centro, y la cifra del
 * último día y del mejor día sobre su columna.
 */
export function ColumnasDia({
  dias,
  nombre,
  alto = 'h-32',
  leyenda = true,
}: {
  dias: DiaSerie[];
  nombre: string;
  alto?: string;
  leyenda?: boolean;
}) {
  if (!dias.length) return null;
  const max = Math.max(...dias.map((d) => Math.max(d.ventaCent, d.metaCent ?? 0)), 1);
  const tope = topeRedondo(max);
  const ultimo = dias.length - 1;
  const mejor = dias.reduce((m, d, i) => (d.ventaCent > dias[m].ventaCent ? i : m), 0);
  const conMeta = dias.some((d) => d.metaCent !== null);
  const enMeta = (d: DiaSerie) => d.metaCent === null || d.ventaCent >= d.metaCent;
  const medio = Math.floor(ultimo / 2);
  const resumen = dias
    .map(
      (d) =>
        `${fechaCorta(d.fecha)} ${eje(d.ventaCent)}${d.metaCent !== null ? ` (meta ${eje(d.metaCent)})` : ''}`,
    )
    .join('; ');
  return (
    <figure className="space-y-1.5">
      <div className="grid grid-cols-[auto_1fr] gap-x-2">
        <div
          className={cn('relative w-9 text-right text-[10px] text-muted-foreground tabular', alto)}
          aria-hidden="true"
        >
          <span className="absolute right-0 -translate-y-1/2" style={{ top: 0 }}>
            {eje(tope)}
          </span>
          <span className="absolute right-0 -translate-y-1/2" style={{ top: '50%' }}>
            {eje(tope / 2)}
          </span>
          <span className="absolute right-0 bottom-0 translate-y-1/2">$0</span>
        </div>
        <div className={cn('relative', alto)} role="img" aria-label={`Venta diaria de ${nombre}: ${resumen}`}>
          <span className="absolute inset-x-0 top-0 border-t border-line" aria-hidden="true" />
          <span className="absolute inset-x-0 top-1/2 border-t border-line" aria-hidden="true" />
          <span className="absolute inset-x-0 bottom-0 border-t border-line-strong" aria-hidden="true" />
          <ol className="absolute inset-0 flex items-end gap-[2px]">
            {dias.map((d, i) => {
              const h = (d.ventaCent / tope) * 100;
              // El mejor día solo lleva cifra si no queda pegado al último (se encimarían).
              const etiqueta =
                (i === ultimo || (i === mejor && (ultimo - mejor > 2 || dias[ultimo].ventaCent <= 0))) &&
                d.ventaCent > 0;
              return (
                <li
                  key={d.fecha}
                  className="relative flex h-full min-w-0 flex-1 items-end justify-center hover:bg-surface-2/70"
                  title={`${diaSemana(d.fecha)} ${fechaCorta(d.fecha)}: ${pesos(d.ventaCent)}${d.metaCent !== null ? ` · meta ${pesos(d.metaCent)} (${pct(d.metaCent > 0 ? d.ventaCent / d.metaCent : 0)})` : ''}`}
                >
                  <span
                    className={cn(
                      'block w-full max-w-6 rounded-t-[4px]',
                      enMeta(d) ? 'bg-ventas' : 'bg-ventas/40',
                    )}
                    style={{ height: `${Math.max(d.ventaCent > 0 ? 1.5 : 0, h)}%` }}
                  />
                  {d.metaCent !== null && (
                    <span
                      className="absolute inset-x-0 mx-auto h-[2px] max-w-7 rounded-full bg-ink"
                      style={{ bottom: `calc(${(d.metaCent / tope) * 100}% - 1px)` }}
                      aria-hidden="true"
                    />
                  )}
                  {etiqueta && (
                    <span
                      className={cn(
                        'pointer-events-none absolute z-10 text-[10px] font-semibold whitespace-nowrap text-ink tabular',
                        i === ultimo ? 'right-0' : i === 0 ? 'left-0' : 'left-1/2 -translate-x-1/2',
                      )}
                      style={{ bottom: `calc(${Math.max(h, ((d.metaCent ?? 0) / tope) * 100)}% + 3px)` }}
                    >
                      {eje(d.ventaCent)}
                    </span>
                  )}
                </li>
              );
            })}
          </ol>
        </div>
        <span />
        <div className="flex justify-between text-[10px] text-muted-foreground tabular" aria-hidden="true">
          <span>{fechaCorta(dias[0].fecha)}</span>
          {ultimo > 2 && <span>{fechaCorta(dias[medio].fecha)}</span>}
          <span>{fechaCorta(dias[ultimo].fecha)}</span>
        </div>
      </div>
      {leyenda && (
        <figcaption className="flex flex-wrap gap-x-3 gap-y-1 pl-11 text-[10px] text-ink-2">
          {conMeta ? (
            <>
              <span className="inline-flex items-center gap-1">
                <span className="size-2.5 rounded-[3px] bg-ventas" aria-hidden="true" /> Llegó a su meta
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="size-2.5 rounded-[3px] bg-ventas/40" aria-hidden="true" /> Abajo de la meta
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-[2px] w-3 rounded-full bg-ink" aria-hidden="true" /> Meta del día
              </span>
            </>
          ) : (
            <span className="inline-flex items-center gap-1">
              <span className="size-2.5 rounded-[3px] bg-ventas" aria-hidden="true" /> Venta del día (sin meta
              cargada)
            </span>
          )}
        </figcaption>
      )}
    </figure>
  );
}

// ─── Canales ─────────────────────────────────────────────────────────────────────────────────────────────────────

/** Barra apilada de canales (2 px de separación entre tramos) con leyenda y porcentaje de cada uno. */
export function BarraCanales({
  mezcla,
  nombre,
  leyenda = true,
  alto = 'h-2.5',
}: {
  mezcla: Partial<Record<Origen, number>>;
  nombre: string;
  leyenda?: boolean;
  alto?: string;
}) {
  const partes = (Object.entries(mezcla) as [Origen, number][])
    .filter(([, v]) => v > 0)
    .sort((a, b) => ORDEN_ORIGEN.indexOf(a[0]) - ORDEN_ORIGEN.indexOf(b[0]));
  if (!partes.length) return <p className="text-xs text-muted-foreground">Sin venta</p>;
  const texto = partes.map(([o, v]) => `${ORIGEN[o].nombre} ${pct(v)}`).join(', ');
  return (
    <div className="space-y-1.5">
      <div
        className={cn('flex w-full gap-[2px]', alto)}
        role="img"
        aria-label={`Canales de ${nombre}: ${texto}`}
      >
        {partes.map(([o, v], i) => (
          <span
            key={o}
            title={`${ORIGEN[o].nombre}: ${pct(v, 1)}`}
            className={cn(
              'block h-full min-w-[3px]',
              ORIGEN[o].clase,
              i === 0 && 'rounded-l-full',
              i === partes.length - 1 && 'rounded-r-full',
            )}
            style={{ width: `${v * 100}%` }}
          />
        ))}
      </div>
      {leyenda && (
        <ul className="flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-ink-2">
          {partes.map(([o, v]) => (
            <li key={o} className="inline-flex items-center gap-1">
              <span className={cn('size-2 rounded-full', ORIGEN[o].clase)} aria-hidden="true" />
              {ORIGEN[o].nombre} <b className="font-semibold text-ink tabular">{pct(v)}</b>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
export const ORDEN_ORIGEN: Origen[] = ['mostrador', 'app', 'rappi', 'desconocido'];

// ─── Medidor con umbral ──────────────────────────────────────────────────────────────────────────────────────────

/**
 * Valor 0–1 contra un umbral. El estado va con punto de color y, si hay que revisar, la palabra «revisar»; la barra usa el color
 * del tipo de dato (`clase`) y una marca en el umbral.
 */
export function Medidor({
  etiqueta,
  valor,
  umbral,
  mayorEsMejor,
  escala = 1,
  texto,
  clase,
}: {
  etiqueta: string;
  valor: number | null;
  umbral: number;
  mayorEsMejor: boolean;
  /** Tope de la barra (p. ej. 0.3 para reclamos, que se mueven en pocos puntos). */
  escala?: number;
  texto?: string;
  clase: string;
}) {
  const malo = valor !== null && (mayorEsMejor ? valor < umbral : valor > umbral);
  return (
    <div className="space-y-1">
      <div className="flex items-baseline justify-between gap-2 text-xs">
        <span className="truncate text-ink-2">{etiqueta}</span>
        <span className="inline-flex shrink-0 items-center gap-1 font-semibold tabular">
          {valor !== null && malo && (
            <span className="rounded-full bg-bad-soft px-1.5 text-[10px] font-semibold text-bad">
              revisar
            </span>
          )}
          {valor !== null && (
            <span className={cn('size-1.5 rounded-full', malo ? 'bg-bad' : 'bg-ok')} aria-hidden="true" />
          )}
          {valor === null ? (
            <span className="font-normal text-muted-foreground">sin datos</span>
          ) : (
            (texto ?? pct(valor, 1))
          )}
        </span>
      </div>
      <div className="relative h-1.5 rounded-full bg-surface-2" aria-hidden="true">
        {valor !== null && (
          <span
            className={cn('block h-full rounded-full', clase)}
            style={{ width: `${Math.min(1, Math.max(0.02, valor / escala)) * 100}%` }}
          />
        )}
        <span
          className="absolute -top-0.5 h-2.5 w-[2px] rounded-full bg-ink/70"
          style={{ left: `calc(${Math.min(1, umbral / escala) * 100}% - 1px)` }}
          title={`Umbral ${pct(umbral)}`}
        />
      </div>
    </div>
  );
}

// ─── Estado de un avance (checklist) ─────────────────────────────────────────────────────────────────────────────

export const tonoAvance = (a: number | null) =>
  a === null ? 'bg-surface-2' : a >= 0.9 ? 'bg-ok' : a >= 0.5 ? 'bg-warn' : 'bg-bad';

/** Últimos días de checklist: un cuadro por día (verde ≥ 90 %, ámbar 50–89 %, rojo < 50 %, gris sin checklist). */
export function SemanaChecklist({ semana }: { semana: { dia: string; avance: number | null }[] }) {
  return (
    <ol className="flex gap-1">
      {semana.map((d) => (
        <li key={d.dia} className="flex min-w-0 flex-1 flex-col items-center gap-0.5">
          <span
            className={cn(
              'grid h-6 w-full max-w-8 place-items-center rounded-md text-[9px] font-bold tabular',
              tonoAvance(d.avance),
              d.avance === null ? 'text-muted-foreground' : 'text-primary-foreground',
            )}
            title={`${diaSemana(d.dia)} ${fechaCorta(d.dia)}: ${d.avance === null ? 'sin checklist' : pct(d.avance)}`}
          >
            {d.avance === null ? '—' : Math.round(d.avance * 100)}
          </span>
          <span className="text-[9px] text-muted-foreground">{diaSemana(d.dia).slice(0, 2)}</span>
        </li>
      ))}
    </ol>
  );
}
