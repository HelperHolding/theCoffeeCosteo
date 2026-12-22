import Link from 'next/link';
import {
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  Bike,
  ChevronRight,
  CircleAlert,
  CircleCheck,
  CircleDashed,
  ClipboardCheck,
  Info,
  ShoppingBag,
  Percent,
  Receipt,
  Target,
  Timer,
  TrendingUp,
  TriangleAlert,
  Trophy,
  type LucideIcon,
} from 'lucide-react';
import { cn } from 'cn';
import { BASE } from '@/lib/ruta';
import type { Origen } from '@/lib/sucursales/normalizar';
import {
  BarraCanales,
  ColumnasDia,
  compacto,
  diaSemana,
  eje,
  fechaCorta,
  Medidor,
  ORDEN_ORIGEN,
  ORIGEN,
  pct,
  pesos,
  SemanaChecklist,
} from './panel-graficas';
import {
  PERIODOS,
  UMBRALES,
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

// Formatos y gráficas: panel-graficas.tsx.

/**
 * Medallas y trofeo: objetos 3D renderizados a PNG (public/franquiciatarios/premios). medalla = con cinta (podio),
 * insignia = moneda con laurel (líder de cada ranking), ficha = moneda con el número grande (listas, 16–28 px).
 */
const PREMIOS = `${BASE}/franquiciatarios/premios`;
const LUGAR = ['1.er lugar', '2.º lugar', '3.er lugar'];
function Premio({
  tipo,
  lugar,
  className,
}: {
  tipo: 'medalla' | 'insignia' | 'ficha';
  /** 1, 2 o 3. */
  lugar: number;
  className?: string;
}) {
  const [w, h] = tipo === 'medalla' ? [146, 256] : tipo === 'insignia' ? [125, 128] : [78, 80];
  return (
    <img
      src={`${PREMIOS}/${tipo}-${lugar}.png`}
      width={w}
      height={h}
      alt={LUGAR[lugar - 1]}
      loading="lazy"
      decoding="async"
      draggable={false}
      className={cn('premio shrink-0 select-none', className)}
    />
  );
}

/** Lugar de una fila: medalla para los tres primeros, número para los demás (mismo ancho para alinear). */
function Lugar({ i, className }: { i: number; className?: string }) {
  return i < 3 ? (
    <Premio tipo="ficha" lugar={i + 1} className={cn('h-[22px] w-auto', className)} />
  ) : (
    <span
      className={cn('w-[22px] text-center text-xs font-semibold text-muted-foreground tabular', className)}
      aria-label={`${i + 1}.º lugar`}
    >
      {i + 1}
    </span>
  );
}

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
    <div className="min-w-0 space-y-2.5 bg-surface p-5 sm:p-6">
      <p className="text-sm text-ink-2">{etiqueta}</p>
      <p className="font-display text-[2rem] leading-none font-bold tracking-tight tabular">{valor}</p>
      {children}
    </div>
  );
}

/** Color de cada fase del checklist (mismo que en la operación de la sucursal); el nombre siempre va escrito. */
const FASE: Record<string, string> = {
  apertura: 'bg-apertura',
  durante: 'bg-durante',
  cambio: 'bg-cambio',
  medio: 'bg-cambio',
  cierre: 'bg-cierre',
};

/** Nombres cortos de las fases para la tarjeta (el completo queda en el title). */
const CORTO: Record<string, string> = { durante: 'Durante', medio: 'Medio turno', cambio: 'Cambio' };

function Cuadro({
  titulo,
  extra,
  children,
}: {
  titulo: string;
  extra?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="min-w-0 space-y-3 rounded-xl bg-paper/50 p-3.5">
      <header className="flex items-baseline justify-between gap-2">
        <h3 className="min-w-0 truncate text-xs font-semibold">{titulo}</h3>
        {extra}
      </header>
      {children}
    </section>
  );
}

function ChecklistTarjeta({ t }: { t: TarjetaPanel }) {
  const op = t.operacion;
  if (!op)
    return (
      <Cuadro titulo="Checklist y conteo">
        <p className="flex items-start gap-2 text-xs text-ink-2">
          <CircleDashed size={14} aria-hidden="true" className="mt-0.5 shrink-0 text-muted-foreground" />
          Sin checklist ni conteos en los últimos 14 días: todavía no usa la plataforma.
        </p>
      </Cuadro>
    );
  const noes = op.hoy?.secciones.reduce((s, x) => s + x.noes, 0) ?? 0;
  const atrasos = op.hoy?.secciones.reduce((s, x) => s + x.atrasos, 0) ?? 0;
  return (
    <Cuadro
      titulo="Checklist de hoy"
      extra={
        op.hoy && (
          <span className="font-display text-lg leading-none font-bold tabular">{pct(op.hoy.avance)}</span>
        )
      }
    >
      {op.hoy && op.hoy.secciones.length > 0 ? (
        <ul className="space-y-1.5">
          {op.hoy.secciones.map((x) => (
            <li key={x.clave} className="grid grid-cols-[5.5rem_1fr_auto] items-center gap-2 text-[11px]">
              <span className="truncate text-ink-2" title={x.nombre}>
                {CORTO[x.clave] ?? x.nombre}
              </span>
              <span className="h-1.5 rounded-full bg-surface-2" aria-hidden="true">
                <span
                  className={cn('block h-full rounded-full', FASE[x.clave] ?? 'bg-ink-2')}
                  style={{
                    width: `${x.total ? Math.max(x.hechos ? 4 : 0, (x.hechos / x.total) * 100) : 0}%`,
                  }}
                />
              </span>
              <span className="tabular">
                <b className="font-semibold">{x.hechos}</b>/{x.total}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs text-muted-foreground">El checklist de hoy aún no empieza.</p>
      )}
      {(noes > 0 || atrasos > 0 || (op.hoy?.avisos ?? 0) > noes) && (
        <p className="flex flex-wrap gap-1.5">
          {noes > 0 && <Etiqueta tono="bad">{`${noes} «No»`}</Etiqueta>}
          {atrasos > 0 && (
            <Etiqueta tono="warn">{`${atrasos} ${atrasos === 1 ? 'ronda atrasada' : 'rondas atrasadas'}`}</Etiqueta>
          )}
          {(op.hoy?.avisos ?? 0) > noes && (
            <Etiqueta tono="warn">{`${op.hoy!.avisos - noes} ${op.hoy!.avisos - noes === 1 ? 'incidencia' : 'incidencias'}`}</Etiqueta>
          )}
        </p>
      )}
      <div className="space-y-1 border-t border-line pt-2">
        <p className="text-[11px] text-ink-2">Últimos 7 días</p>
        <SemanaChecklist semana={op.semana} />
      </div>
      <p className="flex items-center gap-1.5 text-[11px]">
        {op.conteoAyer ? (
          <CircleCheck size={13} aria-hidden="true" className="shrink-0 text-ok" />
        ) : (
          <TriangleAlert size={13} aria-hidden="true" className="shrink-0 text-warn" />
        )}
        <span className="text-ink-2">
          {op.conteoAyer ? 'Conteo de ayer registrado' : 'Sin conteo ayer'}
          {!op.conteoAyer && op.ultimoConteo && <> · último {fechaCorta(op.ultimoConteo)}</>}
        </span>
      </p>
    </Cuadro>
  );
}

function RappiTarjeta({ t }: { t: TarjetaPanel }) {
  const r = t.rappi7;
  return (
    <Cuadro
      titulo="Rappi · 7 días"
      extra={
        r && (
          <span className="text-[11px] text-ink-2">
            <b className="font-semibold text-ink tabular">{r.pedidos.toLocaleString('es-MX')}</b> pedidos
          </span>
        )
      }
    >
      {r ? (
        <div className="space-y-2">
          <Medidor
            etiqueta="Tienda disponible"
            valor={r.disponibilidad}
            umbral={UMBRALES.disponibilidad}
            mayorEsMejor
            clase="bg-incidencia"
          />
          <Medidor
            etiqueta="Cocina demorada"
            valor={r.cocina}
            umbral={UMBRALES.cocina}
            mayorEsMejor={false}
            escala={0.5}
            clase="bg-incidencia"
          />
          <Medidor
            etiqueta="Reclamos por pedido"
            valor={r.reclamos}
            umbral={UMBRALES.reclamos}
            mayorEsMejor={false}
            escala={0.1}
            clase="bg-incidencia"
          />
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">Esta sucursal no tiene tienda en Rappi.</p>
      )}
    </Cuadro>
  );
}

function TarjetaSucursalPanel({ t }: { t: TarjetaPanel }) {
  const id = `suc-${t.companyId}`;
  return (
    <article
      aria-labelledby={id}
      className="flex h-full flex-col gap-4 rounded-2xl border border-line bg-surface p-4 shadow-card sm:p-5"
    >
      <header className="space-y-2">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 id={id} className="truncate font-display text-xl font-bold">
              {t.nombre}
            </h3>
            {t.ubicacion && <p className="truncate text-xs text-muted-foreground">{t.ubicacion}</p>}
          </div>
          <Link
            href={`/franquiciatarios/${t.companyId}`}
            className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-line px-2.5 py-1 text-xs font-semibold transition-colors hover:border-line-strong hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-crema/45"
          >
            Abrir <ChevronRight size={14} aria-hidden="true" />
            <span className="sr-only">{t.nombre}</span>
          </Link>
        </div>
        {t.insignias.length > 0 && (
          <p className="flex flex-wrap gap-1.5">
            {t.insignias.map((i) => (
              <Etiqueta key={i.texto} tono={i.tono}>
                {i.texto}
              </Etiqueta>
            ))}
          </p>
        )}
      </header>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-ink-2">Venta de hoy</p>
          <p className="font-display text-3xl leading-tight font-bold tabular">
            {t.ventaHoyCent === null ? '—' : pesos(t.ventaHoyCent)}
          </p>
          {t.ventaHoyCent === null ? (
            <span className="text-xs text-muted-foreground">el corte aún no lee el día</span>
          ) : (
            <Cambio valor={t.cambioHoy} contra="vs. mismo día semana pasada" />
          )}
        </div>
        <div className="min-w-0 space-y-2">
          <p className="flex items-baseline justify-between gap-2 text-xs">
            <span className="text-ink-2">
              Mes <b className="font-semibold text-ink tabular">{compacto(t.ventaMesCent)}</b>
              {t.metaMesCent !== null && <> de {compacto(t.metaMesCent)}</>}
            </span>
            {t.avanceMes !== null && (
              <b className="font-display text-lg leading-none font-bold tabular">{pct(t.avanceMes)}</b>
            )}
          </p>
          {t.avanceMes !== null ? (
            <>
              <BarraMeta avance={t.avanceMes} esperado={t.esperadoMes} ritmo={t.ritmo} />
              <p className="text-[11px] text-muted-foreground">
                {t.ritmo !== null ? (
                  <>
                    Ritmo <b className="font-semibold text-ink tabular">{pct(t.ritmo)}</b> de lo esperado a
                    ayer
                  </>
                ) : (
                  'Sin ritmo todavía (primer día del mes)'
                )}
              </p>
            </>
          ) : (
            <p className="text-xs text-muted-foreground">Sin meta cargada este mes</p>
          )}
        </div>
      </div>

      <section className="space-y-2" aria-label={`Venta diaria de ${t.nombre}, últimos 14 días`}>
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
          <h4 className="text-xs font-semibold">Venta diaria · últimos 14 días</h4>
          <p className="text-[11px] text-ink-2">
            {t.promedio14Cent !== null && (
              <>
                Promedio <b className="font-semibold text-ink tabular">{pesos(t.promedio14Cent)}</b>
              </>
            )}
            {t.diasConMeta > 0 && (
              <>
                {' '}
                · <b className="font-semibold text-ink tabular">{t.diasEnMeta}</b> de {t.diasConMeta} días en
                meta
              </>
            )}
          </p>
        </div>
        <ColumnasDia dias={t.dias} nombre={t.nombre} />
      </section>

      <div className="space-y-1.5">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
          <h4 className="text-xs font-semibold">Canales del mes</h4>
          <p className="text-[11px] text-ink-2">
            <b className="font-semibold text-ink tabular">{t.pedidosMes.toLocaleString('es-MX')}</b> pedidos ·
            ticket{' '}
            <b className="font-semibold text-ink tabular">
              {t.ticketMesCent === null ? '—' : pesos(t.ticketMesCent)}
            </b>
          </p>
        </div>
        <BarraCanales mezcla={t.mezclaMes} nombre={t.nombre} />
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <ChecklistTarjeta t={t} />
        <RappiTarjeta t={t} />
      </div>
    </article>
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
        <Resumen
          etiqueta="Sucursales por atender"
          valor={
            <span className={panel.alertas > 0 ? 'text-bad' : 'text-ok'}>
              {panel.alertas}
              <span className="ml-1.5 text-base font-medium text-muted-foreground">
                de {panel.tarjetas.length}
              </span>
            </span>
          }
        >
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
              <li key={h.id} className="min-w-0">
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
        <ul className="grid gap-4 lg:grid-cols-2">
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
      <Icono
        size={18}
        aria-hidden="true"
        className={cn(
          'mt-0.5 shrink-0',
          s.tono === 'bad' ? 'text-bad' : s.tono === 'warn' ? 'text-warn' : 'text-ink-2',
        )}
      />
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
                <li key={h.id} className="min-w-0">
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

/**
 * Recuadro de una gráfica: título y nota en tipografía, sin ícono decorativo; el color vive dentro de la gráfica.
 * `adorno` pone un objeto (el trofeo) a la derecha del título.
 */
function Grafica({
  titulo,
  nota,
  leyenda,
  adorno,
  className,
  children,
}: {
  titulo: string;
  nota?: React.ReactNode;
  leyenda?: React.ReactNode;
  adorno?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section
      className={cn(
        'min-w-0 space-y-5 rounded-2xl border border-line bg-surface p-5 shadow-card sm:p-6',
        className,
      )}
    >
      <header className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0 flex-1">
          <h3 className="font-display text-lg leading-tight font-bold">{titulo}</h3>
          {nota && <p className="mt-1 max-w-prose text-xs leading-relaxed text-ink-2">{nota}</p>}
        </div>
        {adorno}
        {leyenda}
      </header>
      {children}
    </section>
  );
}

function LeyendaCanales() {
  return (
    <ul className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-ink-2" aria-label="Canales">
      {(['mostrador', 'app', 'rappi'] as const).map((o) => (
        <li key={o} className="inline-flex items-center gap-1.5">
          <span className={cn('size-2.5 rounded-full', ORIGEN[o].clase)} aria-hidden="true" />
          {ORIGEN[o].nombre}
        </li>
      ))}
    </ul>
  );
}

/** Venta del periodo por sucursal: barra apilada por canal, con la meta del periodo como marca. */
function VentaPorSucursal({ filas }: { filas: FilaRendimiento[] }) {
  const max = Math.max(...filas.map((f) => Math.max(f.ventaCent, f.metaCent ?? 0)), 1);
  return (
    <ol className="space-y-2.5">
      {filas.map((f) => {
        const partes = (Object.entries(f.mezcla) as [Origen, number][])
          .filter(([, v]) => v > 0)
          .sort((a, b) => ORDEN_ORIGEN.indexOf(a[0]) - ORDEN_ORIGEN.indexOf(b[0]));
        return (
          <li
            key={f.companyId}
            className="grid grid-cols-[7.5rem_1fr] items-center gap-3 sm:grid-cols-[10rem_1fr]"
          >
            <Link
              href={`/franquiciatarios/${f.companyId}`}
              className="truncate rounded text-xs font-semibold hover:underline focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-crema/45"
            >
              {f.nombre}
            </Link>
            <div className="flex min-w-0 items-center gap-2">
              <div className="relative h-5 min-w-0 flex-1">
                <div
                  className="flex h-full gap-[2px]"
                  style={{ width: `${(f.ventaCent / max) * 100}%` }}
                  role="img"
                  aria-label={`${f.nombre}: ${pesos(f.ventaCent)}${f.cumplimiento !== null ? `, ${pct(f.cumplimiento)} de la meta` : ''}`}
                >
                  {partes.map(([o, v], i) => (
                    <span
                      key={o}
                      title={`${ORIGEN[o].nombre}: ${pesos(v * f.ventaCent)} (${pct(v)})`}
                      className={cn(
                        'block h-full min-w-[2px]',
                        ORIGEN[o].clase,
                        i === partes.length - 1 && 'rounded-r-[4px]',
                      )}
                      style={{ width: `${v * 100}%` }}
                    />
                  ))}
                </div>
                {f.metaCent !== null && (
                  <span
                    className="absolute -top-1 h-7 w-[2px] rounded-full bg-ink"
                    style={{ left: `calc(${(f.metaCent / max) * 100}% - 1px)` }}
                    title={`Meta del periodo: ${pesos(f.metaCent)}`}
                  />
                )}
              </div>
              <span className="w-[4.6rem] shrink-0 text-right text-xs font-semibold tabular">
                {compacto(f.ventaCent)}
              </span>
              <span
                className={cn(
                  'hidden w-12 shrink-0 text-right text-[11px] tabular sm:block',
                  f.cumplimiento !== null && f.cumplimiento < UMBRALES.metaRitmo
                    ? 'font-semibold text-bad'
                    : 'text-ink-2',
                )}
              >
                {f.cumplimiento === null ? '—' : pct(f.cumplimiento)}
              </span>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

/** Cumplimiento diario: venta ÷ meta del día. Rojo abajo, gris en la meta, verde arriba (5 escalones). */
const ESCALON_META = [
  { hasta: 0.8, clase: 'bg-bad', texto: '< 80 %' },
  { hasta: 0.95, clase: 'bg-bad/45', texto: '80–94 %' },
  { hasta: 1.05, clase: 'bg-line-strong', texto: '95–104 %' },
  { hasta: 1.2, clase: 'bg-ok/50', texto: '105–119 %' },
  { hasta: Infinity, clase: 'bg-ok', texto: '≥ 120 %' },
];
function MapaMeta({ filas }: { filas: FilaRendimiento[] }) {
  const dias = filas[0]?.diario ?? [];
  if (!dias.length) return null;
  return (
    <div className="space-y-3">
      <div className="overflow-x-auto">
        <table
          className="w-full border-separate border-spacing-[2px] text-[10px]"
          style={{ minWidth: 140 + dias.length * 16 }}
        >
          <thead>
            <tr>
              <th scope="col" className="sr-only">
                Sucursal
              </th>
              {dias.map((d, i) => (
                <th
                  key={d.fecha}
                  scope="col"
                  className="h-4 font-normal text-muted-foreground tabular"
                  title={`${diaSemana(d.fecha)} ${fechaCorta(d.fecha)}`}
                >
                  {i === 0 || i === dias.length - 1 || Number(d.fecha.slice(8)) % 5 === 0
                    ? Number(d.fecha.slice(8))
                    : ''}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filas.map((f) => (
              <tr key={f.companyId}>
                <th scope="row" className="w-32 max-w-32 truncate pr-2 text-left text-xs font-semibold">
                  {f.nombre}
                </th>
                {f.diario.map((d) => {
                  const r = d.metaCent ? d.ventaCent / d.metaCent : null;
                  const e = r === null ? null : ESCALON_META.find((x) => r < x.hasta)!;
                  return (
                    <td
                      key={d.fecha}
                      className={cn('h-6 min-w-3 rounded-[4px]', e ? e.clase : 'bg-surface-2')}
                      title={`${f.nombre} · ${diaSemana(d.fecha)} ${fechaCorta(d.fecha)}: ${pesos(d.ventaCent)}${d.metaCent ? ` de ${pesos(d.metaCent)} (${pct(r!)})` : ' · sin meta'}`}
                    >
                      <span className="sr-only">{r === null ? 'sin meta' : pct(r)}</span>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-ink-2" aria-label="Escala">
        {ESCALON_META.map((x) => (
          <li key={x.texto} className="inline-flex items-center gap-1">
            <span className={cn('size-3 rounded-[3px]', x.clase)} aria-hidden="true" /> {x.texto}
          </li>
        ))}
        <li className="inline-flex items-center gap-1">
          <span className="size-3 rounded-[3px] bg-surface-2" aria-hidden="true" /> sin meta
        </li>
      </ul>
    </div>
  );
}

/** Barras horizontales 0–1 de una medida por sucursal, con umbral. Para checklist, conteo y Rappi. */
function BarrasMedida({
  filas,
  valor,
  clase,
  umbral,
  mayorEsMejor,
  escala = 1,
  decimales = 0,
  sinDatos,
}: {
  filas: FilaRendimiento[];
  valor: (f: FilaRendimiento) => number | null | undefined;
  clase: string;
  umbral: number;
  mayorEsMejor: boolean;
  escala?: number;
  decimales?: number;
  /** Cómo se llaman las que no tienen el dato («Sin plataforma», «Sin Rappi»); se listan abajo, sin barra. */
  sinDatos: string;
}) {
  const con = filas
    .map((f) => ({ f, v: valor(f) ?? null }))
    .filter((x): x is { f: FilaRendimiento; v: number } => x.v !== null)
    .sort((a, b) => (mayorEsMejor ? b.v - a.v : a.v - b.v));
  const sin = filas.filter((f) => (valor(f) ?? null) === null);
  return (
    <div className="space-y-3">
      {con.length === 0 ? (
        <p className="text-sm text-ink-2">Ninguna sucursal tiene este dato en el periodo.</p>
      ) : (
        <ol className="space-y-1.5">
          {con.map(({ f, v }) => {
            const malo = mayorEsMejor ? v < umbral : v > umbral;
            return (
              <li key={f.companyId} className="grid grid-cols-[7.5rem_1fr_3.2rem] items-center gap-2 text-xs">
                <span className="truncate">{f.nombre}</span>
                <span className="relative h-3.5 rounded-[4px] bg-surface-2/60" aria-hidden="true">
                  <span
                    className={cn('block h-full rounded-r-[4px]', clase)}
                    style={{ width: `${Math.min(1, Math.max(0.01, v / escala)) * 100}%` }}
                  />
                  <span
                    className="absolute -top-0.5 h-[18px] w-[2px] rounded-full bg-ink/70"
                    style={{ left: `calc(${Math.min(1, umbral / escala) * 100}% - 1px)` }}
                  />
                </span>
                <span className={cn('text-right font-semibold tabular', malo && 'text-bad')}>
                  {pct(v, decimales)}
                </span>
              </li>
            );
          })}
        </ol>
      )}
      {sin.length > 0 && (
        <p className="flex items-start gap-1.5 border-t border-line pt-2 text-[11px] text-ink-2">
          <CircleDashed size={13} aria-hidden="true" className="mt-px shrink-0 text-muted-foreground" />
          <span>
            <b className="font-semibold">{sinDatos}</b> ({sin.length}): {sin.map((f) => f.nombre).join(', ')}
          </span>
        </p>
      )}
    </div>
  );
}

const Umbral = ({ children }: { children: React.ReactNode }) => (
  <span className="inline-flex items-center gap-1 text-[11px] text-ink-2">
    <span className="h-3 w-[2px] rounded-full bg-ink/70" aria-hidden="true" /> {children}
  </span>
);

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
          <Cambio
            valor={t.crecimiento}
            contra={`vs. periodo anterior${t.sinBase ? `, sin ${t.sinBase === 1 ? '1 sucursal nueva' : `${t.sinBase} sucursales nuevas`}` : ''}`}
          />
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

      <div className="grid gap-4 xl:grid-cols-5">
        <Grafica
          className="xl:col-span-3"
          titulo="Venta diaria de tus sucursales"
          nota={`${datos.periodo.etiqueta}, días cerrados. La marca es la suma de las metas del día.`}
        >
          <ColumnasDia dias={t.diario} nombre="tus sucursales" alto="h-44" />
        </Grafica>
        <Grafica
          className="xl:col-span-2"
          titulo="De dónde viene la venta"
          nota="Participación de cada canal en el periodo."
        >
          <div className="space-y-4">
            <p className="font-display text-3xl leading-none font-bold tabular">{compacto(t.ventaCent)}</p>
            <BarraCanales mezcla={t.mezcla} nombre="tus sucursales" alto="h-5" leyenda={false} />
            <ul className="space-y-1.5 border-t border-line pt-3 text-xs">
              {(Object.entries(t.mezcla) as [Origen, number][])
                .filter(([, v]) => v > 0)
                .sort((a, b) => ORDEN_ORIGEN.indexOf(a[0]) - ORDEN_ORIGEN.indexOf(b[0]))
                .map(([o, v]) => (
                  <li key={o} className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-ink-2">
                      <span className={cn('size-2.5 rounded-full', ORIGEN[o].clase)} aria-hidden="true" />
                      {ORIGEN[o].nombre}
                    </span>
                    <span className="tabular">
                      <b className="font-semibold">{compacto(v * t.ventaCent)}</b>{' '}
                      <span className="text-muted-foreground">{pct(v)}</span>
                    </span>
                  </li>
                ))}
            </ul>
          </div>
        </Grafica>
      </div>

      <Grafica
        titulo="Venta por sucursal y canal"
        nota={conMeta ? 'La marca es la meta del periodo; a la derecha, el avance contra ella.' : undefined}
        leyenda={<LeyendaCanales />}
      >
        <VentaPorSucursal filas={datos.filas} />
      </Grafica>

      {conMeta && (
        <Grafica
          titulo="Meta día por día"
          nota="Cada cuadro es un día: venta ÷ meta del día. Pasa el cursor para ver la cifra."
        >
          <MapaMeta filas={datos.filas} />
        </Grafica>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <Grafica
          titulo="Checklist"
          nota="Avance promedio por día del periodo (día sin checklist = 0)."
          leyenda={<Umbral>90 %</Umbral>}
        >
          <BarrasMedida
            filas={datos.filas}
            valor={(f) => f.checklist}
            clase="bg-cambio"
            umbral={0.9}
            mayorEsMejor
            sinDatos="Sin plataforma"
          />
        </Grafica>
        <Grafica
          titulo="Conteo de inventario"
          nota="Días del periodo con conteo registrado."
          leyenda={<Umbral>90 %</Umbral>}
        >
          <BarrasMedida
            filas={datos.filas}
            valor={(f) => f.conteos}
            clase="bg-apertura"
            umbral={0.9}
            mayorEsMejor
            sinDatos="Sin plataforma"
          />
        </Grafica>
        <Grafica
          titulo="Cocina demorada en Rappi"
          nota="% de pedidos con la cocina demorada. Menos es mejor."
          leyenda={<Umbral>{pct(UMBRALES.cocina)}</Umbral>}
        >
          <BarrasMedida
            filas={datos.filas}
            valor={(f) => f.rappi?.cocina}
            clase="bg-incidencia"
            umbral={UMBRALES.cocina}
            mayorEsMejor={false}
            escala={0.5}
            decimales={1}
            sinDatos="Sin Rappi"
          />
        </Grafica>
        <Grafica
          titulo="Reclamos en Rappi"
          nota="Reclamos por pedido. Menos es mejor."
          leyenda={<Umbral>{pct(UMBRALES.reclamos)}</Umbral>}
        >
          <BarrasMedida
            filas={datos.filas}
            valor={(f) => f.rappi?.reclamos}
            clase="bg-tira"
            umbral={UMBRALES.reclamos}
            mayorEsMejor={false}
            escala={0.15}
            decimales={1}
            sinDatos="Sin Rappi"
          />
        </Grafica>
      </div>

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
              Tabla completa
            </h2>
            <p className="mt-1 text-xs text-muted-foreground">
              {datos.periodo.etiqueta}, días cerrados. Rappi: % de pedidos con cocina demorada y reclamos por
              pedido.
            </p>
          </div>
          <LeyendaCanales />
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
                    <div className="min-w-24">
                      <BarraCanales mezcla={f.mezcla} nombre={f.nombre} leyenda={false} alto="h-2" />
                    </div>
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

/** Color e ícono de cada ranking (identidad por tema, igual en la matriz y en su tarjeta). */
const RANKING: Record<string, { corto: string; color: string; icono: LucideIcon }> = {
  ventas: { corto: 'Ventas', color: 'bg-ventas', icono: BarChart3 },
  tiempos: { corto: 'Tiempos', color: 'bg-incidencia', icono: Timer },
  checklist: { corto: 'Checklist', color: 'bg-cambio', icono: ClipboardCheck },
  'ventas-rappi': { corto: 'Ventas Rappi', color: 'bg-apertura', icono: ShoppingBag },
  meta: { corto: 'Meta', color: 'bg-crema', icono: Target },
  margen: { corto: 'Margen', color: 'bg-durante', icono: Percent },
  rappi: { corto: 'Rappi', color: 'bg-tira', icono: Bike },
  ticket: { corto: 'Ticket', color: 'bg-cierre', icono: Receipt },
  crecimiento: { corto: 'Crecimiento', color: 'bg-pedidos', icono: TrendingUp },
};
const temaDe = (id: string) => RANKING[id] ?? { corto: id, color: 'bg-ink-2', icono: Trophy };

/** Altura de cada escalón del podio (1.º, 2.º, 3.º) y tamaño de su medalla. */
const ESCALON = ['h-28', 'h-20', 'h-14'];
const MEDALLA_ALTO = ['h-24', 'h-20', 'h-[4.5rem]'];

function Podio({ general, periodo }: { general: DatosComparativa['general']; periodo: string }) {
  const top = general.slice(0, 3);
  if (!top.length) return null;
  // En pantallas anchas: 2.º, 1.º, 3.º (el primero al centro y más alto). En el teléfono, en orden.
  const orden = top.length === 3 ? [1, 0, 2] : top.map((_, i) => i);
  const texto = (g: (typeof top)[number]) =>
    g.primeros > 0
      ? `1.º en ${g.primeros} de ${g.rankings} ${g.rankings === 1 ? 'ranking' : 'rankings'}`
      : `Compite en ${g.rankings} ${g.rankings === 1 ? 'ranking' : 'rankings'}`;
  return (
    <section
      aria-labelledby="podio"
      className="podio overflow-hidden rounded-3xl border border-line shadow-card"
    >
      <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-1 px-5 pt-5 sm:px-8 sm:pt-7">
        <h2 id="podio" className="font-display text-2xl leading-tight font-bold">
          Las mejores del periodo
        </h2>
        <p className="text-xs text-ink-2">{periodo} · puntaje de 0 a 100 en los rankings con datos</p>
      </header>

      {/* Teléfono: lista con la medalla a la izquierda. */}
      <ol className="space-y-2 p-5 sm:hidden">
        {top.map((g, k) => (
          <li key={g.companyId}>
            <Link
              href={`/franquiciatarios/${g.companyId}`}
              className="flex items-center gap-4 rounded-2xl border border-line bg-surface/70 px-4 py-3 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-crema/45"
            >
              <Premio tipo="insignia" lugar={k + 1} className="h-10 w-auto" />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-display text-lg font-bold">{g.nombre}</span>
                <span className="text-xs text-ink-2">{texto(g)}</span>
              </span>
              <span className="font-display text-3xl font-bold tabular">{Math.round(g.puntaje * 100)}</span>
            </Link>
          </li>
        ))}
      </ol>

      {/* Escritorio: el podio. Las medallas cuelgan sobre su escalón y el número va grabado en el escalón. */}
      <ol className="mt-4 hidden grid-cols-3 items-end px-6 sm:grid lg:px-16">
        {orden.map((k) => {
          const g = top[k];
          return (
            <li key={g.companyId} className="min-w-0">
              <Link
                href={`/franquiciatarios/${g.companyId}`}
                className="group flex flex-col items-center rounded-t-2xl text-center focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-crema/45"
              >
                <Premio
                  tipo="medalla"
                  lugar={k + 1}
                  className={cn(
                    'w-auto transition-transform duration-300 ease-out group-hover:-translate-y-1 motion-reduce:transition-none',
                    MEDALLA_ALTO[k],
                  )}
                />
                <span
                  className={cn(
                    'mt-3 max-w-full truncate px-2 font-display font-bold group-hover:underline',
                    k === 0 ? 'text-2xl' : 'text-xl',
                  )}
                >
                  {g.nombre}
                </span>
                <span className="mt-1 flex items-baseline gap-1">
                  <span
                    className={cn(
                      'font-display leading-none font-bold tabular',
                      k === 0 ? 'text-5xl' : 'text-4xl',
                    )}
                  >
                    {Math.round(g.puntaje * 100)}
                  </span>
                  <span className="text-sm text-muted-foreground">/ 100</span>
                </span>
                <span className="mt-1.5 mb-4 text-xs text-ink-2">{texto(g)}</span>
                <span
                  className={cn(
                    'podio-escalon relative grid w-full place-items-center overflow-hidden rounded-t-xl',
                    ESCALON[k],
                    k === 0 ? 'z-10 -mx-px' : k === 1 ? 'rounded-tr-none' : 'rounded-tl-none',
                  )}
                  aria-hidden="true"
                >
                  <span
                    className={cn(
                      'font-display leading-none font-bold text-ink/20',
                      k === 0 ? 'text-6xl' : k === 1 ? 'text-5xl' : 'text-4xl',
                    )}
                  >
                    {k + 1}
                  </span>
                </span>
              </Link>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/** Puntaje general de todas: medalla para las tres primeras, barra en crema (la primera sólida). */
function PuntajeGeneral({ general }: { general: DatosComparativa['general'] }) {
  return (
    <ol className="divide-y divide-line/70">
      {general.map((g, i) => (
        <li
          key={g.companyId}
          className="grid grid-cols-[22px_7.5rem_1fr_2.25rem] items-center gap-3 py-2 text-sm first:pt-0 last:pb-0 sm:grid-cols-[22px_10rem_1fr_2.25rem]"
        >
          <Lugar i={i} />
          <Link
            href={`/franquiciatarios/${g.companyId}`}
            className={cn(
              'truncate rounded hover:underline focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-crema/45',
              i < 3 ? 'font-semibold' : 'text-ink-2',
            )}
          >
            {g.nombre}
          </Link>
          <span className="h-2 rounded-full bg-surface-2" aria-hidden="true">
            <span
              className={cn('block h-full rounded-full', i === 0 ? 'bg-crema' : 'bg-crema/50')}
              style={{ width: `${Math.max(2, g.puntaje * 100)}%` }}
            />
          </span>
          <span className={cn('text-right tabular', i < 3 ? 'font-bold' : 'font-medium text-ink-2')}>
            {Math.round(g.puntaje * 100)}
          </span>
        </li>
      ))}
    </ol>
  );
}

/** Intensidad por lugar (1.º más intensa). Un solo tono: es magnitud, no identidad. */
function claseLugar(lugar: number, total: number) {
  const q = total <= 1 ? 0 : (lugar - 1) / (total - 1);
  if (q < 0.2) return 'bg-crema/65';
  if (q < 0.4) return 'bg-crema/45';
  if (q < 0.6) return 'bg-crema/30';
  if (q < 0.8) return 'bg-crema/18';
  return 'bg-crema/8';
}

/** Matriz: cada sucursal (renglón) en cada ranking (columna), con su lugar. */
function MatrizLugares({ datos }: { datos: DatosComparativa }) {
  const rankings = datos.rankings.filter((r) => r.todas.length >= 2);
  const solos = datos.rankings.filter((r) => r.todas.length === 1);
  const lugar = new Map(rankings.map((r) => [r.id, new Map(r.todas.map((x, i) => [x.companyId, { i, x }]))]));
  const filas = [
    ...datos.general,
    ...datos.filas.filter((f) => !datos.general.some((g) => g.companyId === f.companyId)),
  ];
  return (
    <div className="space-y-3">
      <div className="overflow-x-auto">
        <table
          className="w-full table-fixed border-separate border-spacing-[3px] text-xs"
          style={{ minWidth: 150 + rankings.length * 64 }}
        >
          <colgroup>
            <col className="w-36" />
          </colgroup>
          <thead>
            <tr>
              <th scope="col" className="text-left text-[11px] font-semibold text-ink-2">
                Sucursal
              </th>
              {rankings.map((r) => {
                const t = temaDe(r.id);
                return (
                  <th
                    key={r.id}
                    scope="col"
                    className="px-1 pb-2 text-[11px] font-semibold text-ink-2"
                    title={r.criterio}
                  >
                    <span className="flex flex-col items-center gap-1.5">
                      {t.corto}
                      <span className={cn('h-[3px] w-6 rounded-full', t.color)} aria-hidden="true" />
                    </span>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {filas.map((f) => (
              <tr key={f.companyId}>
                <th scope="row" className="max-w-36 truncate pr-2 text-left font-semibold">
                  {f.nombre}
                </th>
                {rankings.map((r) => {
                  const l = lugar.get(r.id)!.get(f.companyId);
                  return (
                    <td
                      key={r.id}
                      className={cn(
                        'h-9 rounded-md text-center tabular',
                        l ? claseLugar(l.i + 1, r.todas.length) : 'bg-surface-2/50 text-muted-foreground',
                        l && l.i < 3 && 'font-bold',
                      )}
                      title={
                        l
                          ? `${f.nombre} · ${t(r)}: ${l.i + 1}.º de ${r.todas.length} (${l.x.texto})`
                          : `${f.nombre} · sin datos`
                      }
                    >
                      {l && l.i < 3 ? (
                        <Premio tipo="ficha" lugar={l.i + 1} className="mx-auto h-5 w-auto" />
                      ) : l ? (
                        `${l.i + 1}.º`
                      ) : (
                        '—'
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="flex flex-wrap items-center gap-2 text-[11px] text-ink-2">
        <span>Mejor lugar</span>
        {['bg-crema/65', 'bg-crema/45', 'bg-crema/30', 'bg-crema/18', 'bg-crema/8'].map((c) => (
          <span key={c} className={cn('h-3 w-6 rounded-[3px]', c)} aria-hidden="true" />
        ))}
        <span>Último lugar</span>
        <span className="ml-2 inline-flex items-center gap-1">
          {[1, 2, 3].map((n) => (
            <img
              key={n}
              src={`${PREMIOS}/ficha-${n}.png`}
              alt=""
              width={78}
              height={80}
              className="premio h-4 w-auto"
            />
          ))}
          1.º, 2.º y 3.º lugar
        </span>
      </p>
      {solos.length > 0 && (
        <p className="text-[11px] text-muted-foreground">
          Fuera de la matriz (solo una sucursal tiene datos):{' '}
          {solos.map((r) => `${temaDe(r.id).corto} (${r.todas[0].nombre})`).join(', ')}.
        </p>
      )}
    </div>
  );
}
const t = (r: Ranking) => temaDe(r.id).corto;

/** Venta (horizontal) contra crecimiento (vertical): cuatro cuadrantes, una sola escala por eje. */
function Dispersion({ filas }: { filas: FilaRendimiento[] }) {
  const puntos = filas.filter((f) => f.crecimiento !== null);
  if (puntos.length < 2)
    return <p className="text-sm text-ink-2">Hacen falta al menos 2 sucursales con el periodo anterior completo para comparar.</p>;
  const maxV = Math.max(...puntos.map((f) => f.ventaCent), 1) * 1.08;
  const cs = puntos.map((f) => f.crecimiento!);
  const lim = Math.max(0.05, ...cs.map(Math.abs)) * 1.15;
  const ordenV = [...puntos].sort((a, b) => a.ventaCent - b.ventaCent);
  const medio = ordenV.length / 2;
  // Mediana real: con número par, el promedio de los dos del centro.
  const mediana = Number.isInteger(medio)
    ? (ordenV[medio - 1].ventaCent + ordenV[medio].ventaCent) / 2
    : ordenV[Math.floor(medio)].ventaCent;
  const x = (v: number) => (v / maxV) * 100;
  const y = (c: number) => 50 - (c / lim) * 50;
  const signo = (c: number) => `${c >= 0 ? '+' : '−'}${pct(Math.abs(c), 1)}`;
  // Sin encimar: el nombre va junto al punto solo si no hay otro punto cerca; los demás, en la lista de abajo.
  const aislado = (f: FilaRendimiento) =>
    puntos.every(
      (o) =>
        o === f ||
        Math.abs(x(o.ventaCent) - x(f.ventaCent)) > 22 ||
        Math.abs(y(o.crecimiento!) - y(f.crecimiento!)) > 8,
    );
  return (
    <figure className="space-y-3">
      <div className="grid grid-cols-[auto_1fr] gap-x-2">
        <div
          className="relative h-72 w-11 text-right text-[10px] text-muted-foreground tabular"
          aria-hidden="true"
        >
          <span className="absolute right-0 top-0">{signo(lim)}</span>
          <span className="absolute right-0 top-1/2 -translate-y-1/2">0 %</span>
          <span className="absolute right-0 bottom-0">{signo(-lim)}</span>
        </div>
        <div
          className="relative h-72 rounded-xl border border-line"
          role="img"
          aria-label={`Venta contra crecimiento: ${puntos.map((f) => `${f.nombre} ${compacto(f.ventaCent)} ${signo(f.crecimiento!)}`).join('; ')}`}
        >
          <span className="absolute inset-x-0 top-0 h-1/2 rounded-t-xl bg-ok-soft/60" aria-hidden="true" />
          <span
            className="absolute inset-x-0 bottom-0 h-1/2 rounded-b-xl bg-bad-soft/50"
            aria-hidden="true"
          />
          <span className="absolute inset-x-0 top-1/2 border-t border-line-strong" aria-hidden="true" />
          <span
            className="absolute inset-y-0 border-l border-line-strong"
            style={{ left: `${x(mediana)}%` }}
            aria-hidden="true"
          />
          <span className="absolute top-2 left-2 hidden text-[10px] font-semibold text-ink-2 md:block">
            Crecen, venta menor
          </span>
          <span className="absolute top-2 right-2 hidden text-[10px] font-semibold text-ink-2 md:block">
            Crecen y venden más
          </span>
          <span className="absolute bottom-2 left-2 hidden text-[10px] font-semibold text-ink-2 md:block">
            Bajan, venta menor
          </span>
          <span className="absolute right-2 bottom-2 hidden text-[10px] font-semibold text-ink-2 md:block">
            Bajan, venta mayor
          </span>
          {puntos.map((f) => {
            const px = x(f.ventaCent);
            const py = y(f.crecimiento!);
            // El nombre va hacia adentro de la gráfica para no salirse del recuadro.
            const derecha = px > 55;
            return (
              <Link
                key={f.companyId}
                href={`/franquiciatarios/${f.companyId}`}
                className="group absolute z-10 -translate-x-1/2 -translate-y-1/2 rounded-full p-1.5 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-crema/45"
                style={{ left: `${px}%`, top: `${py}%` }}
                title={`${f.nombre}: ${pesos(f.ventaCent)} · ${signo(f.crecimiento!)} vs. periodo anterior`}
              >
                <span
                  className={cn(
                    'block size-3 rounded-full ring-2 ring-surface',
                    f.crecimiento! >= 0 ? 'bg-ventas' : 'bg-incidencia',
                  )}
                />
                {aislado(f) && (
                  <span
                    className={cn(
                      'pointer-events-none absolute top-1/2 -translate-y-1/2 text-[10px] font-semibold whitespace-nowrap text-ink group-hover:underline',
                      // Ancho tope: el nombre no se sale del recuadro aunque el punto quede a media gráfica.
                      'max-w-24 truncate',
                      derecha ? 'right-full mr-0.5' : 'left-full ml-0.5',
                    )}
                  >
                    {f.nombre}
                  </span>
                )}
              </Link>
            );
          })}
        </div>
        <span />
        <div className="relative h-4 text-[10px] text-muted-foreground tabular" aria-hidden="true">
          <span className="absolute left-0">$0</span>
          <span className="absolute -translate-x-1/2" style={{ left: `${x(mediana)}%` }}>
            mediana {eje(mediana)}
          </span>
          <span className="absolute right-0">{eje(maxV)}</span>
        </div>
      </div>
      <ol className="grid gap-x-4 gap-y-1 text-[11px] sm:grid-cols-2">
        {[...puntos]
          .sort((a, b) => b.crecimiento! - a.crecimiento!)
          .map((f) => (
            <li key={f.companyId} className="flex items-center gap-1.5">
              <span
                className={cn(
                  'size-2 shrink-0 rounded-full',
                  f.crecimiento! >= 0 ? 'bg-ventas' : 'bg-incidencia',
                )}
                aria-hidden="true"
              />
              <span className="min-w-0 flex-1 truncate font-semibold">{f.nombre}</span>
              <span className="text-ink-2 tabular">{compacto(f.ventaCent)}</span>
              <span className="w-14 text-right font-semibold tabular">{signo(f.crecimiento!)}</span>
            </li>
          ))}
      </ol>
      <figcaption className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-ink-2">
        <span className="inline-flex items-center gap-1">
          <span className="size-2.5 rounded-full bg-ventas" aria-hidden="true" /> Crece contra el periodo
          anterior
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="size-2.5 rounded-full bg-incidencia" aria-hidden="true" /> Baja contra el periodo
          anterior
        </span>
      </figcaption>
    </figure>
  );
}

function TarjetaRanking({ r }: { r: Ranking }) {
  const tema = temaDe(r.id);
  const valores = r.todas.map((f) => f.valor);
  const max = Math.max(...valores, 0);
  const min = Math.min(...valores, 0);
  // Una sola fila o todas iguales: barras completas (no hay nada que distinga).
  const iguales = max - min === 0 || new Set(valores).size === 1;
  const rango = max - min || 1;
  // Escala con el 0 (o el mínimo, si hay negativos, como en crecimiento) a la izquierda: un valor más bajo nunca
  // tiene la barra más larga. En «menor» gana el valor más bajo: la barra más larga es la del primero.
  const ancho = (v: number) =>
    iguales
      ? 100
      : Math.max(4, (r.orden === 'menor' ? 1 - (v - min) / (rango * 1.15) : (v - min) / rango) * 100);
  const fila = (f: Ranking['todas'][number], i: number) => (
    <li key={f.companyId}>
      <Link
        href={`/franquiciatarios/${f.companyId}`}
        className="group grid grid-cols-[22px_1fr_auto] items-center gap-x-3 rounded-lg py-0.5 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-crema/45"
      >
        <Lugar i={i} />
        <span
          className={cn(
            'min-w-0 truncate text-sm group-hover:underline',
            i < 3 ? 'font-semibold' : 'text-ink-2',
          )}
        >
          {f.nombre}
        </span>
        <span className={cn('text-sm tabular', i < 3 ? 'font-bold' : 'font-medium text-ink-2')}>
          {f.texto}
        </span>
        <span
          className="col-start-2 col-end-4 mt-1.5 block h-1.5 rounded-full bg-surface-2"
          aria-hidden="true"
        >
          <span
            className={cn('block h-full rounded-full', tema.color, i < 3 ? '' : 'opacity-45')}
            style={{ width: `${ancho(f.valor)}%` }}
          />
        </span>
        {f.detalle && (
          <span className="col-start-2 col-end-4 mt-1 block text-[11px] text-muted-foreground">
            {f.detalle}
          </span>
        )}
      </Link>
    </li>
  );
  const lider = r.todas[0];
  return (
    <section className="flex h-full flex-col rounded-2xl border border-line bg-surface p-5 shadow-card sm:p-6">
      <header>
        <h3 className="font-display text-lg leading-tight font-bold">{r.titulo}</h3>
        <p className="mt-1 text-xs leading-relaxed text-ink-2">{r.criterio}</p>
      </header>
      {!lider ? (
        <p className="mt-5 text-sm text-ink-2">Ninguna sucursal tiene datos en el periodo.</p>
      ) : (
        <>
          {/* El líder, como protagonista: su medalla con laurel, el nombre y la cifra grandes. */}
          <Link
            href={`/franquiciatarios/${lider.companyId}`}
            className="group mt-5 flex items-center gap-4 rounded-xl border border-line bg-paper/50 p-3.5 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-crema/45"
          >
            <Premio tipo="insignia" lugar={1} className="h-10 w-auto" />
            {/* Nombre arriba y cifra abajo: así ninguno de los dos se corta, por larga que sea la cifra. */}
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold group-hover:underline">
                {lider.nombre}
              </span>
              <span className="block font-display text-2xl leading-tight font-bold tabular">
                {lider.texto}
              </span>
              {lider.detalle && (
                <span className="block truncate text-[11px] text-muted-foreground">{lider.detalle}</span>
              )}
            </span>
          </Link>
          {r.todas.length > 1 && (
            <ol className="mt-4 space-y-3" start={2}>
              {r.todas.slice(1, 5).map((f, i) => fila(f, i + 1))}
            </ol>
          )}
          {r.todas.length > 5 && (
            <details className="group/mas mt-3">
              <summary className="cursor-pointer list-none rounded text-xs font-semibold text-crema-strong hover:underline focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-crema/45">
                <span className="group-open/mas:hidden">Ver las {r.todas.length}</span>
                <span className="hidden group-open/mas:inline">Ver solo el top 5</span>
              </summary>
              <ol className="mt-3 space-y-3" start={6}>
                {r.todas.slice(5).map((f, i) => fila(f, i + 5))}
              </ol>
            </details>
          )}
        </>
      )}
      <footer className="mt-auto pt-5 text-[11px] text-muted-foreground">
        <div className="space-y-1 border-t border-line/70 pt-3">
          {r.aviso && <p className="text-ink-2">{r.aviso}</p>}
          <p>
            {r.conDatos} de {r.total} {r.textos?.con ?? 'con datos'}. {r.fuente}
            {r.sinDatos.length > 0 && r.sinDatos.length <= 4 && (
              <>
                . {r.textos?.sin ?? 'Sin datos'}: {r.sinDatos.join(', ')}
              </>
            )}
          </p>
        </div>
      </footer>
    </section>
  );
}

export function ComparativaSucursales({ datos }: { datos: DatosComparativa }) {
  return (
    <div className="space-y-6">
      {datos.general.length > 0 && <Podio general={datos.general} periodo={datos.periodo.etiqueta} />}

      <div className="grid gap-6 xl:grid-cols-5">
        <Grafica
          className="xl:col-span-2"
          titulo="Puntaje general"
          nota="En cada ranking la primera vale 100 y la última 0; se promedia en los rankings donde tiene datos."
          adorno={
            <img
              src={`${PREMIOS}/trofeo.png`}
              alt=""
              width={136}
              height={192}
              className="premio h-11 w-auto"
            />
          }
        >
          <PuntajeGeneral general={datos.general} />
        </Grafica>
        <Grafica
          className="xl:col-span-3"
          titulo="Venta contra crecimiento"
          nota="Arriba crecen contra el periodo anterior; a la derecha de la línea venden más que la mitad del grupo."
        >
          <Dispersion filas={datos.filas} />
        </Grafica>
      </div>

      <Grafica
        titulo="Lugar en cada ranking"
        nota="Más intenso, mejor lugar. Pasa el cursor para ver la cifra."
      >
        <MatrizLugares datos={datos} />
      </Grafica>

      <section aria-labelledby="rankings" className="space-y-4 pt-2">
        <h2 id="rankings" className="font-display text-2xl leading-tight font-bold">
          Rankings
        </h2>
        <ul className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
          {datos.rankings.map((r) => (
            <li key={r.id}>
              <TarjetaRanking r={r} />
            </li>
          ))}
        </ul>
      </section>
    </div>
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
