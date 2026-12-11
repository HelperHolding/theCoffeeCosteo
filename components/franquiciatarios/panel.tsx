import Link from 'next/link';
import {
  ArrowDownRight,
  ArrowUpRight,
  ChevronRight,
  CircleAlert,
  CircleDashed,
  Info,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react';
import { cn } from 'cn';
import type { Origen } from '@/lib/sucursales/normalizar';
import {
  PERIODOS,
  type ClavePeriodo,
  type Comparativa as DatosComparativa,
  type FilaRendimiento,
  type Hallazgo,
  type Panel,
  type Ranking,
  type Rendimiento as DatosRendimiento,
  type Severidad,
  type TarjetaPanel,
  type Tono,
} from '@/lib/franquiciatarios/panel/tipos';

/**
 * Vista del franquiciatario: panel de inicio, rendimiento y comparativa. Presentacional (sin servidor): la usan las
 * páginas y el arnés visual. Todo color sale de los tokens del tema (claro y noche); nada de blancos fijos.
 */

// ─── Formatos ────────────────────────────────────────────────────────────────────────────────────────────────────

const pesos = (cent: number) =>
  (cent / 100).toLocaleString('es-MX', { style: 'currency', currency: 'MXN', maximumFractionDigits: 0 });
const compacto = (cent: number) => {
  const v = cent / 100;
  if (Math.abs(v) >= 1_000_000)
    return `$${(v / 1_000_000).toLocaleString('es-MX', { maximumFractionDigits: 2 })} M`;
  if (Math.abs(v) >= 10_000)
    return `$${(v / 1000).toLocaleString('es-MX', { maximumFractionDigits: 1 })} mil`;
  return pesos(cent);
};
const pct = (x: number, d = 0) =>
  `${(x * 100).toLocaleString('es-MX', { minimumFractionDigits: d, maximumFractionDigits: d })} %`;
const hhmm = (seg: number) =>
  `${String(Math.floor(seg / 3600)).padStart(2, '0')}:${String(Math.floor((seg % 3600) / 60)).padStart(2, '0')}`;

const TONO: Record<Tono, string> = {
  bad: 'bg-bad-soft text-bad',
  warn: 'bg-warn-soft text-warn',
  ok: 'bg-ok-soft text-ok',
  neutro: 'bg-surface-2 text-ink-2',
};
const ICONO_TONO: Record<Tono, LucideIcon> = {
  bad: TriangleAlert,
  warn: CircleAlert,
  ok: ArrowUpRight,
  neutro: CircleDashed,
};
const ORIGEN: Record<Origen, { nombre: string; clase: string }> = {
  mostrador: { nombre: 'Punto de venta', clase: 'bg-ventas' },
  app: { nombre: 'App The Coffee', clase: 'bg-cambio' },
  rappi: { nombre: 'Rappi', clase: 'bg-incidencia' },
  desconocido: { nombre: 'Sin origen', clase: 'bg-line-strong' },
};

// ─── Piezas ──────────────────────────────────────────────────────────────────────────────────────────────────────

function Etiqueta({ tono, children }: { tono: Tono; children: React.ReactNode }) {
  const Icono = ICONO_TONO[tono];
  return (
    <span
      className={cn(
        'inline-flex max-w-full items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold',
        TONO[tono],
      )}
    >
      <Icono size={12} aria-hidden="true" className="shrink-0" />
      <span className="truncate">{children}</span>
    </span>
  );
}

/** Cambio con flecha; sin base, una raya. */
function Cambio({ valor, contra }: { valor: number | null; contra?: string }) {
  if (valor === null) return <span className="text-xs text-muted-foreground">sin base para comparar</span>;
  const sube = valor >= 0;
  const Icono = sube ? ArrowUpRight : ArrowDownRight;
  return (
    <span
      className={cn('inline-flex items-center gap-0.5 text-xs font-semibold', sube ? 'text-ok' : 'text-bad')}
    >
      <Icono size={14} aria-hidden="true" />
      {pct(Math.abs(valor), 1)}
      {contra && <span className="ml-1 font-normal text-muted-foreground">{contra}</span>}
    </span>
  );
}

/** Línea de los últimos días: forma, no cifras (la cifra está al lado). */
function Serie({ valores, etiqueta }: { valores: number[]; etiqueta: string }) {
  const max = Math.max(...valores, 1);
  const puntos = valores.map(
    (v, i) => `${(i / Math.max(valores.length - 1, 1)) * 100},${30 - (v / max) * 26}`,
  );
  return (
    <svg
      viewBox="0 0 100 32"
      preserveAspectRatio="none"
      className="h-8 w-full text-ink-2"
      role="img"
      aria-label={etiqueta}
    >
      <polyline
        points={puntos.join(' ')}
        fill="none"
        stroke="currentColor"
        strokeWidth={1.5}
        strokeLinejoin="round"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

/** Barra del mes: avance contra la meta, con la marca de dónde debería ir hoy. */
function BarraMeta({
  avance,
  esperado,
  ritmo,
}: {
  avance: number;
  esperado: number | null;
  ritmo: number | null;
}) {
  const tono = ritmo === null ? 'bg-ink-2' : ritmo < 0.9 ? 'bg-bad' : ritmo < 1 ? 'bg-warn' : 'bg-ok';
  const a = Math.min(1, Math.max(0, avance));
  return (
    <div className="relative h-2.5 w-full rounded-full bg-surface-2" aria-hidden="true">
      <div className={cn('h-full rounded-full', tono)} style={{ width: `${a * 100}%` }} />
      {esperado !== null && (
        <div
          className="absolute -top-1 h-[18px] w-0.5 rounded-full bg-ink"
          style={{ left: `calc(${Math.min(1, esperado) * 100}% - 1px)` }}
        />
      )}
    </div>
  );
}

/** Selector del periodo (enlaces: el periodo vive en la URL). */
export function SelectorPeriodo({ actual, ruta }: { actual: ClavePeriodo; ruta: string }) {
  return (
    <nav
      aria-label="Periodo"
      className="inline-flex max-w-full overflow-x-auto rounded-xl border border-line bg-surface p-1 shadow-card"
    >
      {(Object.keys(PERIODOS) as ClavePeriodo[]).map((k) => (
        <Link
          key={k}
          href={k === 'mes' ? ruta : `${ruta}?periodo=${k}`}
          aria-current={k === actual ? 'page' : undefined}
          className={cn(
            'rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-crema/45',
            k === actual ? 'bg-ink text-white' : 'text-ink-2 hover:bg-surface-2',
          )}
        >
          {PERIODOS[k]}
        </Link>
      ))}
    </nav>
  );
}

// ─── Panel de inicio ─────────────────────────────────────────────────────────────────────────────────────────────

function Resumen({
  etiqueta,
  valor,
  children,
}: {
  etiqueta: string;
  valor: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <div className="min-w-0 space-y-2 bg-surface p-5">
      <p className="text-sm font-medium text-ink-2">{etiqueta}</p>
      <p className="font-display text-[1.9rem] leading-none font-black tracking-tight tabular">{valor}</p>
      {children}
    </div>
  );
}

function TarjetaSucursalPanel({ t }: { t: TarjetaPanel }) {
  return (
    <Link
      href={`/franquiciatarios/${t.companyId}`}
      className="group flex h-full flex-col gap-4 rounded-2xl border border-line bg-surface p-5 shadow-card transition-[border-color,box-shadow,transform] duration-200 hover:-translate-y-0.5 hover:border-line-strong hover:shadow-lift focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-crema/45"
    >
      <span className="flex items-start justify-between gap-3">
        <span className="min-w-0">
          <span className="block truncate font-display text-lg font-bold">{t.nombre}</span>
          {t.ubicacion && <span className="block truncate text-xs text-muted-foreground">{t.ubicacion}</span>}
        </span>
        <ChevronRight
          size={18}
          aria-hidden="true"
          className="mt-1 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5"
        />
      </span>

      <span className="grid grid-cols-[1fr_auto] items-end gap-3">
        <span className="min-w-0">
          <span className="block text-xs font-semibold text-ink-2">Venta de hoy</span>
          <span className="block font-display text-2xl leading-tight font-black tabular">
            {t.ventaHoyCent === null ? '—' : pesos(t.ventaHoyCent)}
          </span>
          {t.ventaHoyCent === null ? (
            <span className="text-xs text-muted-foreground">el corte aún no lee el día</span>
          ) : (
            <Cambio valor={t.cambioHoy} contra="vs. semana pasada" />
          )}
        </span>
        <span className="w-24 sm:w-28">
          <Serie valores={t.serie} etiqueta={`Venta de los últimos 14 días de ${t.nombre}`} />
          <span className="block text-right text-[10px] text-muted-foreground">14 días</span>
        </span>
      </span>

      <span className="space-y-2">
        <span className="flex items-baseline justify-between gap-2 text-xs">
          <span className="text-ink-2">
            Mes <b className="font-semibold text-ink tabular">{compacto(t.ventaMesCent)}</b>
            {t.metaMesCent !== null && <> de {compacto(t.metaMesCent)}</>}
          </span>
          {t.avanceMes !== null && <span className="font-semibold tabular">{pct(t.avanceMes)}</span>}
        </span>
        {t.avanceMes !== null ? (
          <BarraMeta avance={t.avanceMes} esperado={t.esperadoMes} ritmo={t.ritmo} />
        ) : (
          <span className="block text-xs text-muted-foreground">Sin meta cargada este mes</span>
        )}
      </span>

      {t.insignias.length > 0 && (
        <span className="mt-auto flex flex-wrap gap-1.5">
          {t.insignias.map((i) => (
            <Etiqueta key={i.texto} tono={i.tono}>
              {i.texto}
            </Etiqueta>
          ))}
        </span>
      )}
    </Link>
  );
}

const SEVERIDAD: Record<Severidad, { tono: Tono; nombre: string; icono: LucideIcon }> = {
  alta: { tono: 'bad', nombre: 'Atender hoy', icono: TriangleAlert },
  media: { tono: 'warn', nombre: 'Revisar esta semana', icono: CircleAlert },
  info: { tono: 'neutro', nombre: 'Para saber', icono: Info },
};

export function PanelSucursales({ panel, hallazgos }: { panel: Panel; hallazgos: Hallazgo[] }) {
  const urgentes = hallazgos.filter((h) => h.severidad !== 'info').slice(0, 4);
  return (
    <div className="space-y-7">
      <section
        aria-label="Resumen de tus sucursales"
        className="grid gap-px overflow-hidden rounded-2xl border border-line bg-line shadow-card sm:grid-cols-3"
      >
        <Resumen etiqueta="Venta de hoy" valor={pesos(panel.ventaHoyCent)}>
          <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
            <Cambio valor={panel.cambioHoy} contra="vs. semana pasada" />
            {panel.corteSegundo !== null && panel.corteSegundo < 86_400 && (
              <span>al corte de las {hhmm(panel.corteSegundo)}</span>
            )}
          </p>
        </Resumen>
        <Resumen etiqueta="Venta del mes" valor={compacto(panel.ventaMesCent)}>
          {panel.avanceMes !== null && panel.metaMesCent !== null ? (
            <>
              <BarraMeta avance={panel.avanceMes} esperado={panel.esperadoMes} ritmo={panel.ritmo} />
              <p className="text-xs text-muted-foreground">
                {pct(panel.avanceMes)} de la meta de {compacto(panel.metaMesCent)}
                {panel.ritmo !== null && <> · ritmo {pct(panel.ritmo)}</>}
              </p>
            </>
          ) : (
            <p className="text-xs text-muted-foreground">Sin meta cargada este mes</p>
          )}
        </Resumen>
        <Resumen etiqueta="Sucursales por atender" valor={`${panel.alertas} de ${panel.tarjetas.length}`}>
          <p className="text-xs text-muted-foreground">
            {panel.sinPlataforma > 0
              ? `${panel.sinPlataforma} todavía no usan la plataforma (sin checklist ni conteos).`
              : 'Todas registran checklist y conteos.'}
          </p>
        </Resumen>
      </section>

      {urgentes.length > 0 && (
        <section aria-labelledby="atender" className="space-y-3">
          <div className="flex items-baseline justify-between gap-3">
            <h2 id="atender" className="text-lg">
              Qué atender
            </h2>
            <Link
              href="/franquiciatarios/mis-sucursales"
              className="inline-flex items-center gap-1 rounded-md text-xs font-semibold text-crema-strong hover:underline focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-crema/45"
            >
              Ver todo lo que hay que revisar <ChevronRight size={13} aria-hidden="true" />
            </Link>
          </div>
          <ul className="grid gap-2 md:grid-cols-2">
            {urgentes.map((h) => (
              <li key={h.id}>
                <FilaHallazgo h={h} compacto />
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="sucursales" className="space-y-3">
        <h2 id="sucursales" className="text-lg">
          Tus sucursales
        </h2>
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {panel.tarjetas.map((t) => (
            <li key={t.companyId}>
              <TarjetaSucursalPanel t={t} />
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

// ─── Qué revisar ─────────────────────────────────────────────────────────────────────────────────────────────────

function FilaHallazgo({ h, compacto: corto = false }: { h: Hallazgo; compacto?: boolean }) {
  const s = SEVERIDAD[h.severidad];
  const Icono = s.icono;
  const visibles = corto ? h.sucursales.slice(0, 4) : h.sucursales;
  return (
    <div className="flex h-full gap-3 rounded-2xl border border-line bg-surface p-4 shadow-card">
      <span className={cn('grid size-9 shrink-0 place-items-center rounded-xl', TONO[s.tono])}>
        <Icono size={17} aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1 space-y-2">
        <div>
          <p className="font-semibold leading-snug">{h.titulo}</p>
          {!corto && <p className="mt-0.5 text-xs text-muted-foreground">{h.detalle}</p>}
        </div>
        {visibles.length > 0 && (
          <ul className="flex flex-wrap gap-1.5">
            {visibles.map((x) => (
              <li key={x.companyId} className="min-w-0 max-w-full">
                <Link
                  href={x.href}
                  className="inline-flex max-w-full items-center gap-1 rounded-full border border-line px-2.5 py-0.5 text-xs transition-colors hover:border-line-strong hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-crema/45"
                >
                  <span className="truncate font-semibold">{x.nombre}</span>
                  {x.dato && <span className="truncate text-muted-foreground">{x.dato}</span>}
                </Link>
              </li>
            ))}
            {h.sucursales.length > visibles.length && (
              <li className="px-1 py-0.5 text-xs text-muted-foreground">
                +{h.sucursales.length - visibles.length} más
              </li>
            )}
          </ul>
        )}
        {!corto && <p className="text-[11px] text-muted-foreground">Fuente: {h.fuente}</p>}
      </div>
    </div>
  );
}

function QueRevisar({ hallazgos }: { hallazgos: Hallazgo[] }) {
  if (!hallazgos.length)
    return (
      <p className="rounded-2xl border border-line bg-surface p-5 text-sm text-ink-2 shadow-card">
        Nada pendiente: metas, Rappi, checklist y conteos van en orden.
      </p>
    );
  return (
    <div className="space-y-5">
      {(['alta', 'media', 'info'] as const).map((sev) => {
        const lista = hallazgos.filter((h) => h.severidad === sev);
        if (!lista.length) return null;
        return (
          <div key={sev} className="space-y-2">
            <h3 className="text-sm font-semibold text-ink-2">
              {SEVERIDAD[sev].nombre}{' '}
              <span className="font-normal text-muted-foreground">({lista.length})</span>
            </h3>
            <ul className="grid gap-2 lg:grid-cols-2">
              {lista.map((h) => (
                <li key={h.id}>
                  <FilaHallazgo h={h} />
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </div>
  );
}

// ─── Rendimiento ─────────────────────────────────────────────────────────────────────────────────────────────────

function Mezcla({ mezcla, nombre }: { mezcla: FilaRendimiento['mezcla']; nombre: string }) {
  const partes = (Object.entries(mezcla) as [Origen, number][]).filter(([, v]) => v > 0);
  return (
    <div
      className="flex h-2 w-full min-w-16 overflow-hidden rounded-full bg-surface-2"
      role="img"
      aria-label={`Canales de ${nombre}: ${partes.map(([o, v]) => `${ORIGEN[o].nombre} ${pct(v)}`).join(', ')}`}
    >
      {partes.map(([o, v]) => (
        <span key={o} className={ORIGEN[o].clase} style={{ width: `${v * 100}%` }} />
      ))}
    </div>
  );
}

const celda = 'px-3 py-2.5 text-right tabular whitespace-nowrap';
const vacio = <span className="text-muted-foreground">—</span>;

function tonoTasa(v: number | null, umbral: number, mayorEsMalo = true) {
  if (v === null) return '';
  return (mayorEsMalo ? v > umbral : v < umbral) ? 'font-semibold text-bad' : '';
}

export function RendimientoSucursales({ datos }: { datos: DatosRendimiento }) {
  const t = datos.total;
  const conMeta = datos.filas.some((f) => f.metaCent !== null);
  return (
    <div className="space-y-8">
      <section
        aria-label="Totales del periodo"
        className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-line bg-line shadow-card lg:grid-cols-5 max-lg:[&>*:last-child]:col-span-2"
      >
        <Resumen etiqueta="Venta" valor={compacto(t.ventaCent)}>
          <Cambio valor={t.crecimiento} contra="vs. periodo anterior" />
        </Resumen>
        <Resumen etiqueta="Pedidos" valor={t.pedidos.toLocaleString('es-MX')}>
          <p className="text-xs text-muted-foreground">POS + Rappi</p>
        </Resumen>
        <Resumen etiqueta="Ticket promedio" valor={t.ticketCent === null ? '—' : pesos(t.ticketCent)}>
          <p className="text-xs text-muted-foreground">Venta ÷ pedidos</p>
        </Resumen>
        <Resumen etiqueta="Avance de meta" valor={t.cumplimiento === null ? '—' : pct(t.cumplimiento)}>
          <p className="text-xs text-muted-foreground">
            {t.metaCent === null ? 'Sin meta cargada' : `Meta del periodo ${compacto(t.metaCent)}`}
          </p>
        </Resumen>
        <Resumen etiqueta="Margen bruto" valor={t.margen === null ? '—' : pct(t.margen, 1)}>
          <p className="text-xs text-muted-foreground">Costeo con precios de cada sucursal</p>
        </Resumen>
      </section>

      <section aria-labelledby="revisar" className="space-y-3">
        <div>
          <h2 id="revisar" className="text-lg">
            Qué revisar
          </h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Meta: mes en curso a ayer · Rappi: últimos 7 días · Checklist y conteo: ayer y hoy · Margen:
            último mes calculado. No cambia con el periodo.
          </p>
        </div>
        <QueRevisar hallazgos={datos.hallazgos} />
      </section>

      <section aria-labelledby="tabla" className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="tabla" className="text-lg">
              Sucursal por sucursal
            </h2>
            <p className="mt-1 text-xs text-muted-foreground">
              {datos.periodo.etiqueta}, días cerrados. Rappi: % de pedidos con cocina demorada y reclamos por
              pedido.
            </p>
          </div>
          <ul className="flex flex-wrap gap-3 text-xs text-ink-2" aria-label="Canales">
            {(['mostrador', 'app', 'rappi'] as const).map((o) => (
              <li key={o} className="inline-flex items-center gap-1.5">
                <span className={cn('size-2.5 rounded-full', ORIGEN[o].clase)} aria-hidden="true" />
                {ORIGEN[o].nombre}
              </li>
            ))}
          </ul>
        </div>
        <div className="overflow-x-auto rounded-2xl border border-line bg-surface shadow-card">
          <table className="w-full min-w-[980px] text-sm">
            <thead className="border-b border-line text-xs text-ink-2">
              <tr>
                <th scope="col" className="sticky left-0 bg-surface px-3 py-2.5 text-left font-semibold">
                  Sucursal
                </th>
                <th scope="col" className={cn(celda, 'font-semibold')}>
                  Venta
                </th>
                <th scope="col" className={cn(celda, 'font-semibold')}>
                  vs. anterior
                </th>
                <th scope="col" className={cn(celda, 'font-semibold')}>
                  Ticket
                </th>
                <th scope="col" className="px-3 py-2.5 text-left font-semibold">
                  Canales
                </th>
                {conMeta && (
                  <th scope="col" className={cn(celda, 'font-semibold')}>
                    Meta
                  </th>
                )}
                <th scope="col" className={cn(celda, 'font-semibold')}>
                  Margen
                </th>
                <th scope="col" className={cn(celda, 'font-semibold')}>
                  Cocina Rappi
                </th>
                <th scope="col" className={cn(celda, 'font-semibold')}>
                  Reclamos
                </th>
                <th scope="col" className={cn(celda, 'font-semibold')}>
                  Checklist
                </th>
                <th scope="col" className={cn(celda, 'font-semibold')}>
                  Conteo
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {datos.filas.map((f) => (
                <tr key={f.companyId} className="group hover:bg-surface-2">
                  <th
                    scope="row"
                    className="sticky left-0 bg-surface px-3 py-2.5 text-left font-normal group-hover:bg-surface-2"
                  >
                    <Link
                      href={`/franquiciatarios/${f.companyId}`}
                      className="rounded font-semibold hover:underline focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-crema/45"
                    >
                      {f.nombre}
                    </Link>
                  </th>
                  <td className={celda}>{pesos(f.ventaCent)}</td>
                  <td className={celda}>
                    <Cambio valor={f.crecimiento} />
                  </td>
                  <td className={celda}>{f.ticketCent === null ? vacio : pesos(f.ticketCent)}</td>
                  <td className="px-3 py-2.5">
                    <Mezcla mezcla={f.mezcla} nombre={f.nombre} />
                  </td>
                  {conMeta && (
                    <td className={cn(celda, tonoTasa(f.cumplimiento, 0.9, false))}>
                      {f.cumplimiento === null ? vacio : pct(f.cumplimiento)}
                    </td>
                  )}
                  <td className={cn(celda, tonoTasa(f.margen, 0.6, false))}>
                    {f.margen === null ? vacio : pct(f.margen, 1)}
                  </td>
                  <td className={cn(celda, tonoTasa(f.rappi?.cocina ?? null, 0.15))}>
                    {f.rappi?.cocina == null ? vacio : pct(f.rappi.cocina, 1)}
                  </td>
                  <td className={cn(celda, tonoTasa(f.rappi?.reclamos ?? null, 0.03))}>
                    {f.rappi?.reclamos == null ? vacio : pct(f.rappi.reclamos, 1)}
                  </td>
                  {f.usaPlataforma ? (
                    <>
                      <td className={celda}>{f.checklist === null ? vacio : pct(f.checklist)}</td>
                      <td className={celda}>{f.conteos === null ? vacio : pct(f.conteos)}</td>
                    </>
                  ) : (
                    <td
                      colSpan={2}
                      className="px-3 py-2.5 text-right text-xs whitespace-nowrap text-muted-foreground"
                    >
                      Sin plataforma
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-[11px] text-muted-foreground">
          Fuentes: ventas del POS y portal de Rappi (neto), metas BI, costeo mensual por sucursal, Nivel de
          servicio de Rappi y checklist/conteos de la plataforma. Checklist = avance promedio por día; conteo
          = días con conteo.
        </p>
      </section>
    </div>
  );
}

// ─── Comparativa ─────────────────────────────────────────────────────────────────────────────────────────────────

function TarjetaRanking({ r }: { r: Ranking }) {
  const max = Math.max(...r.filas.map((f) => Math.abs(f.valor)), 1e-9);
  return (
    <section className="flex h-full flex-col rounded-2xl border border-line bg-surface p-5 shadow-card">
      <header>
        <h2 className="text-base">{r.titulo}</h2>
        <p className="mt-1 text-xs text-muted-foreground">{r.criterio}</p>
      </header>
      {r.filas.length === 0 ? (
        <p className="mt-4 text-sm text-ink-2">Ninguna sucursal tiene datos en el periodo.</p>
      ) : (
        <ol className="mt-4 space-y-3">
          {r.filas.map((f, i) => (
            <li key={f.companyId}>
              <Link
                href={`/franquiciatarios/${f.companyId}`}
                className="group block rounded-lg focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-crema/45"
              >
                <span className="flex items-baseline gap-2">
                  <span
                    className={cn(
                      'grid size-5 shrink-0 place-items-center rounded-full text-[11px] font-bold tabular',
                      i === 0 ? 'bg-ink text-white' : 'bg-surface-2 text-ink-2',
                    )}
                  >
                    {i + 1}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-sm font-semibold group-hover:underline">
                    {f.nombre}
                  </span>
                  <span className="shrink-0 text-sm font-semibold tabular">{f.texto}</span>
                </span>
                <span className="mt-1.5 ml-7 block h-1.5 rounded-full bg-surface-2" aria-hidden="true">
                  <span
                    className={cn('block h-full rounded-full', i === 0 ? 'bg-crema' : 'bg-line-strong')}
                    style={{
                      // En «menor» gana el valor más bajo: la barra más larga es la del primero.
                      width: `${Math.max(4, (r.orden === 'menor' ? 1 - Math.abs(f.valor) / (max * 1.15) : Math.abs(f.valor) / max) * 100)}%`,
                    }}
                  />
                </span>
                {f.detalle && (
                  <span className="mt-1 ml-7 block text-[11px] text-muted-foreground">{f.detalle}</span>
                )}
              </Link>
            </li>
          ))}
        </ol>
      )}
      <footer className="mt-auto space-y-1 pt-4 text-[11px] text-muted-foreground">
        {r.aviso && <p className="text-ink-2">{r.aviso}</p>}
        <p>
          {r.conDatos} de {r.total} con datos · {r.fuente}
        </p>
      </footer>
    </section>
  );
}

export function ComparativaSucursales({ datos }: { datos: DatosComparativa }) {
  return (
    <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
      {datos.rankings.map((r) => (
        <li key={r.id}>
          <TarjetaRanking r={r} />
        </li>
      ))}
    </ul>
  );
}

// ─── Carga ───────────────────────────────────────────────────────────────────────────────────────────────────────

export function EsqueletoPanel({ tarjetas = 6 }: { tarjetas?: number }) {
  return (
    <div className="space-y-7" aria-busy="true" aria-label="Cargando tus sucursales">
      <div className="h-36 animate-pulse rounded-2xl border border-line bg-surface-2" />
      <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: tarjetas }, (_, i) => (
          <li key={i} className="h-64 animate-pulse rounded-2xl border border-line bg-surface-2" />
        ))}
      </ul>
    </div>
  );
}

export function FalloPanel({ texto }: { texto: string }) {
  return (
    <p role="alert" className="rounded-2xl border border-bad/30 bg-bad-soft p-5 text-sm text-bad">
      {texto}
    </p>
  );
}
