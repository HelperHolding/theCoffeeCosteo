'use client';
import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Download, Search } from 'lucide-react';
import { cn } from 'cn';
import { claseCampo } from '@/lib/crm/formato';
import {
  cambioContra,
  esCuentaAds,
  type CuentaAds,
  ESTADO_INVERSION,
  hojasAds,
  quienPaga,
  roasDe,
  type FilaSucursalAds,
  type InversionAds,
  type Metricas,
  type RespuestaAds,
} from '@/lib/sucursales/ads';
import { Tarjeta, Vacio } from '@/components/portal/piezas';
import { AZUL, BarraCelda, Etiqueta } from './colores';
import { ErrorCarga, Esqueleto } from './estados';
import { dinero, diaMes, fechaCorta, hace, numero, porcentaje } from './formato';
import { Tooltip } from './graficas';
import { Cifra, escala, useAncho } from './graficas-mexico';
import { etiquetaSemana } from './graficas-tendencias';
import { CANAL } from './nivel-servicio';
import { EnlaceSucursal } from './enlace-sucursal';
import { useLectura } from './use-lectura';

/**
 * Tablero de México · Ads (docs/rappi-portal/10). Responde: ¿cuánto regresa lo que ponemos en RappiAds, quién lo paga
 * y dónde funciona? Arriba, el regreso de la semana (ventas atribuibles por peso de la marca) y quién pone el dinero;
 * luego el día por día y la tendencia, quién compra, el ranking de sucursales y las inversiones activas e inactivas.
 *
 * Color (skill dataviz, validado con validate_palette.js en claro y oscuro): el desempeño en la rampa azul, con lo
 * directo en azul fuerte dentro de lo atribuible en azul claro (dos tonos de una serie); el dinero de Rappi en verde
 * (el verde de Rappi del Tablero) y el de la marca en tinta. El texto siempre en tinta.
 */
const DIRECTO = AZUL.fuerte;
const ATRIBUIBLE = AZUL.medio;
const RAPPI = '#1baf7a';
const MARCA = 'var(--color-ink-2)';
const pesos = (cent: number) => dinero(cent, 'MXN', false);
/** ROAS como en el portal, en pesos de venta por peso invertido: «$29.84». */
const roasTexto = (r: number | null) =>
  r === null ? '—' : `$${r.toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function AdsNacionalVista() {
  // La semana de la URL (?semana=lunes) se lee al montar; sin ella, el servidor abre la última cerrada.
  // También la cuenta (?cuenta=normal|turbo; sin ella, las dos sumadas).
  const [filtro, setFiltro] = useState<{ semana: string | null; cuenta: CuentaAds | null } | null>(null);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const c = q.get('cuenta');
    setFiltro({ semana: q.get('semana'), cuenta: esCuentaAds(c) ? c : null });
  }, []);
  const consulta = filtro
    ? new URLSearchParams(
        Object.entries(filtro).filter((e): e is [string, string] => e[1] !== null),
      ).toString()
    : '';
  const { datos, error, cargando, recargar } = useLectura<RespuestaAds>(
    filtro === null ? null : `/api/sucursales/ads-nacional${consulta ? `?${consulta}` : ''}`,
    { intervaloMs: 30 * 60_000 },
  );
  const cambiar = (x: Partial<{ semana: string | null; cuenta: CuentaAds | null }>) => {
    const nuevo = { semana: filtro?.semana ?? null, cuenta: filtro?.cuenta ?? null, ...x };
    setFiltro(nuevo);
    const p = new URLSearchParams(window.location.search);
    for (const [k, v] of Object.entries(nuevo)) {
      if (v === null) p.delete(k);
      else p.set(k, v);
    }
    window.history.replaceState(null, '', `${window.location.pathname}?${p.toString()}`);
  };
  const descargar = async () => {
    if (!datos) return;
    const h = hojasAds(datos);
    const XLSX = await import('xlsx');
    const libro = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(libro, XLSX.utils.json_to_sheet(h.resumen), 'Resumen');
    XLSX.utils.book_append_sheet(libro, XLSX.utils.json_to_sheet(h.dias), 'Por día');
    XLSX.utils.book_append_sheet(libro, XLSX.utils.json_to_sheet(h.semanas), 'Semanas');
    XLSX.utils.book_append_sheet(libro, XLSX.utils.json_to_sheet(h.porSucursal), 'Por sucursal');
    XLSX.utils.book_append_sheet(libro, XLSX.utils.json_to_sheet(h.activas), 'Activas');
    XLSX.utils.book_append_sheet(libro, XLSX.utils.json_to_sheet(h.historial), 'Historial');
    XLSX.writeFile(libro, h.nombreArchivo);
  };
  const sinLecturas =
    datos && !datos.leidoEn && !datos.diasHasta && !datos.activas.length && !datos.inactivas.length;
  return (
    <div className="space-y-6" aria-busy={cargando}>
      <div className="placa flex flex-wrap items-end justify-between gap-3 p-3">
        <div className="flex flex-wrap items-end gap-x-5 gap-y-3">
          <SelectorSemana d={datos} alElegir={(semana) => cambiar({ semana })} />
          <div className="text-sm">
            <span id="ads-cuenta" className="mb-1 block font-medium text-ink-2">
              Cuenta de RappiAds
            </span>
            <Segmentado
              etiqueta="ads-cuenta"
              valor={filtro?.cuenta ?? 'las-dos'}
              opciones={[
                ['las-dos', 'Las dos'],
                ['normal', 'Rappi'],
                ['turbo', 'Rappi Turbo'],
              ]}
              alCambiar={(v) => cambiar({ cuenta: esCuentaAds(v) ? v : null })}
              grande
            />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {datos?.leidoEn && (
            <p className="text-xs text-muted-foreground">
              RappiAds leído {hace(Math.round((Date.now() - new Date(datos.leidoEn).getTime()) / 1000))}
              {datos.ultimaConFallas && (
                <span className="mt-0.5 block font-semibold text-warn">
                  La lectura más reciente tuvo fallas: se muestra la última completa.
                </span>
              )}
            </p>
          )}
          <button
            type="button"
            onClick={descargar}
            disabled={!datos || !!sinLecturas}
            className="inline-flex items-center gap-2 rounded-lg border border-line-strong bg-surface px-3 py-2 text-sm font-semibold text-ink transition-colors hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:opacity-50"
          >
            <Download size={15} aria-hidden="true" />
            Descargar Excel
          </button>
        </div>
      </div>
      {!datos ? (
        error ? (
          <ErrorCarga error={error} alReintentar={recargar} />
        ) : (
          <Esqueleto filas={3} />
        )
      ) : sinLecturas ? (
        <Tarjeta>
          <Vacio titulo="Aún no hay lecturas de RappiAds">
            En cuanto el lector del portal de Rappi lea Marketing → RappiAds, aquí aparecen las inversiones y
            su desempeño.
          </Vacio>
        </Tarjeta>
      ) : (
        <>
          {error && <ErrorCarga error={error} alReintentar={recargar} />}
          <Regreso d={datos} />
          <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
            <DiaPorDia d={datos} />
            <SemanaASemana d={datos} />
          </div>
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <QuienCompra d={datos} />
            <Prime d={datos} />
          </div>
          <PorSucursal d={datos} />
          <Activas filas={datos.activas} />
          <Historial filas={datos.inactivas} />
          <p className="placa px-3 py-2 text-xs text-muted-foreground">
            Fuente: Marketing → RappiAds del portal de Rappi Partners, leído en solo lectura. Las inversiones
            se leen dos veces al día y el desempeño cada mañana (se releen los últimos 7 días porque Rappi
            ajusta la atribución). «Directo»: órdenes tras un clic en el anuncio. «Atribuible»: además, las de
            quien vio o tocó el anuncio en los días siguientes. El ROAS es ventas atribuibles entre lo que
            invirtió la marca, como en el portal. Los días son los de Rappi, en hora del centro.
          </p>
        </>
      )}
    </div>
  );
}

// ── Semana ──────────────────────────────────────────────────────────────────────────────────────────────────────
function SelectorSemana({ d, alElegir }: { d: RespuestaAds | null; alElegir: (lunes: string) => void }) {
  const semanas = d?.semanas ?? [];
  const i = d ? semanas.findIndex((s) => s.desde === d.semana.desde) : -1;
  const boton =
    'inline-flex size-10 items-center justify-center rounded-lg border border-line-strong bg-surface text-ink transition-colors hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:opacity-40';
  return (
    <div className="flex items-end gap-2">
      <label className="block text-sm">
        <span className="mb-1 block font-medium text-ink-2">Semana (lunes a domingo)</span>
        <select
          value={d?.semana.desde ?? ''}
          disabled={!d}
          onChange={(e) => alElegir(e.target.value)}
          className={`${claseCampo} block w-56`}
        >
          {!d && <option value="">Cargando…</option>}
          {d && i < 0 && (
            <option value={d.semana.desde}>{etiquetaSemana(d.semana.desde, d.semana.hasta)}</option>
          )}
          {semanas.map((s) => (
            <option key={s.desde} value={s.desde}>
              {etiquetaSemana(s.desde, s.hasta)}
              {s.enCurso ? ' (en curso)' : ''}
            </option>
          ))}
        </select>
      </label>
      <button
        type="button"
        className={boton}
        aria-label="Semana anterior"
        disabled={!d || i < 0 || i >= semanas.length - 1}
        onClick={() => alElegir(semanas[i + 1].desde)}
      >
        <ChevronLeft size={18} aria-hidden="true" />
      </button>
      <button
        type="button"
        className={boton}
        aria-label="Semana siguiente"
        disabled={!d || i <= 0}
        onClick={() => alElegir(semanas[i - 1].desde)}
      >
        <ChevronRight size={18} aria-hidden="true" />
      </button>
    </div>
  );
}

/** Cambio contra la semana anterior. `tono`: si subir es bueno, malo o ninguno (la inversión no es ni una ni otra). */
function CambioSemana({
  actual,
  base,
  tono = 'sube',
  contra,
}: {
  actual: number;
  base: number | null | undefined;
  tono?: 'sube' | 'baja' | 'neutro';
  contra: string;
}) {
  const c = cambioContra(actual, base);
  if (c === null) return <span className="text-xs text-muted-foreground">sin semana anterior</span>;
  const sube = c >= 0;
  const bueno = tono === 'neutro' ? null : tono === 'sube' ? sube : !sube;
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
      <span
        className={cn(
          'inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 font-semibold tabular',
          bueno === null ? 'bg-surface-2 text-ink-2' : bueno ? 'bg-ok-soft text-ok' : 'bg-bad-soft text-bad',
        )}
      >
        <span aria-hidden="true">{sube ? '▲' : '▼'}</span>
        <span className="sr-only">{sube ? 'sube' : 'baja'}</span>
        {porcentaje(Math.abs(c))}
      </span>
      {contra}
    </span>
  );
}

// ── El regreso de la semana ─────────────────────────────────────────────────────────────────────────────────────
function Regreso({ d }: { d: RespuestaAds }) {
  const t = d.totales;
  const a = d.anterior;
  // Una semana en curso se compara contra los mismos días de la anterior (lunes con lunes).
  const contra = d.parcial ? 'vs. mismos días de la semana anterior' : 'vs. semana anterior';
  const leidos = d.dias.filter((x) => x.leido);
  const ultimoLeido = leidos.length ? leidos[leidos.length - 1].fecha : null;
  const celdas: { titulo: string; valor: string; detalle: React.ReactNode }[] = [
    {
      titulo: 'Ventas atribuibles',
      valor: pesos(t.ventasAtrib),
      detalle: <CambioSemana actual={t.ventasAtrib} base={a?.ventasAtrib} contra={contra} />,
    },
    {
      titulo: 'Órdenes atribuibles',
      valor: numero(t.ordenesAtrib),
      detalle: <CambioSemana actual={t.ordenesAtrib} base={a?.ordenesAtrib} contra={contra} />,
    },
    {
      titulo: 'Ventas directas',
      valor: pesos(t.ventas),
      detalle: `${numero(t.ordenes)} órdenes tras un clic`,
    },
    {
      titulo: 'Clics',
      valor: numero(t.clics),
      detalle: t.clics ? `${porcentaje(t.ordenes / t.clics)} terminan en orden` : '—',
    },
    {
      titulo: 'Costo por orden',
      valor: t.costoOrden === null ? '—' : dinero(Math.round(t.costoOrden)),
      detalle: 'de la marca, por orden atribuible',
    },
    {
      titulo: 'Inversión de la marca',
      valor: pesos(t.inversion),
      detalle: <CambioSemana actual={t.inversion} base={a?.inversion} tono="neutro" contra={contra} />,
    },
  ];
  return (
    <section aria-labelledby="ads-regreso" className="rounded-2xl border border-line bg-surface shadow-card">
      <header className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2 px-5 pt-5">
        <h2 id="ads-regreso">RappiAds, semana del {etiquetaSemana(d.semana.desde, d.semana.hasta)}</h2>
        {d.parcial && (
          <span className="rounded-full bg-warn-soft px-2.5 py-0.5 text-xs font-semibold text-warn">
            {ultimoLeido ? `Parcial: leída hasta el ${fechaCorta(ultimoLeido)}` : 'Sin días leídos todavía'}
          </span>
        )}
      </header>
      <div className="grid grid-cols-1 gap-6 px-5 pb-5 pt-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-10">
        <div>
          <p className="text-sm text-ink-2">Por cada peso que invirtió la marca regresaron</p>
          <p className="mt-1 font-display text-[44px] font-black leading-none text-ink sm:text-[56px]">
            {t.roas === null ? '—' : <Cifra valor={t.roas} formato={roasTexto} />}
          </p>
          <p className="mt-2 text-sm text-ink-2">en ventas atribuibles (ROAS).</p>
          <p className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            {a?.roas !== null && a?.roas !== undefined && t.roas !== null && (
              <span>
                {d.parcial ? 'Los mismos días de la semana anterior' : 'La semana anterior'}:{' '}
                {roasTexto(a.roas)}.
              </span>
            )}
            {t.roasDirecto !== null && <span>Solo con clics: {roasTexto(t.roasDirecto)} por peso.</span>}
          </p>
        </div>
        <QuienPaga marca={t.inversion} rappi={t.coinversion} />
      </div>
      <dl className="grid grid-cols-2 border-t border-line md:grid-cols-3 xl:grid-cols-6">
        {celdas.map((c, i) => (
          <div
            key={c.titulo}
            className={cn(
              'border-line px-5 py-4',
              i % 2 === 1 && 'border-l',
              'md:border-l-0 md:[&:not(:nth-child(3n+1))]:border-l',
              'xl:[&:not(:first-child)]:border-l',
              i >= 2 && 'border-t md:border-t-0',
              i >= 3 && 'md:border-t xl:border-t-0',
            )}
          >
            <dt className="text-xs text-muted-foreground">{c.titulo}</dt>
            <dd className="mt-1 whitespace-nowrap font-display text-[22px] font-black leading-none tabular text-ink sm:text-[26px]">
              {c.valor}
            </dd>
            <dd className="mt-1.5 text-xs text-muted-foreground">{c.detalle}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** Quién pone el dinero de los anuncios: la marca contra la co-inversión de Rappi (descuentos y pruebas gratuitas). */
function QuienPaga({ marca, rappi }: { marca: number; rappi: number }) {
  const total = marca + rappi;
  const partes = [
    { clave: 'marca', nombre: 'La marca', valor: marca, color: MARCA },
    { clave: 'rappi', nombre: 'Rappi (co-inversión)', valor: rappi, color: RAPPI },
  ].filter((p) => p.valor > 0);
  return (
    <div>
      <p className="text-sm text-ink-2">Inversión total en anuncios</p>
      <p className="mt-1 font-display text-[28px] font-black leading-none tabular text-ink">{pesos(total)}</p>
      {total > 0 ? (
        <>
          <div
            className="mt-4 flex h-4 gap-[2px] overflow-hidden rounded-[4px] bg-surface-2"
            role="img"
            aria-label={partes
              .map((p) => `${p.nombre} ${pesos(p.valor)}, ${porcentaje(p.valor / total, 0)}`)
              .join('; ')}
          >
            {partes.map((p) => (
              <span
                key={p.clave}
                className="h-full"
                style={{ width: `${(p.valor / total) * 100}%`, backgroundColor: p.color }}
              />
            ))}
          </div>
          <ul className="mt-3 grid grid-cols-1 gap-2 text-sm sm:grid-cols-2">
            {partes.map((p) => (
              <li key={p.clave} className="flex items-start gap-2">
                <span
                  aria-hidden="true"
                  className="mt-1.5 size-2.5 shrink-0 rounded-[3px]"
                  style={{ backgroundColor: p.color }}
                />
                <span>
                  <span className="font-semibold tabular text-ink">{pesos(p.valor)}</span>{' '}
                  <span className="text-ink-2">{p.nombre}</span>
                  <span className="block text-xs text-muted-foreground tabular">
                    {porcentaje(p.valor / total, 0)} del total
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="mt-3 text-sm text-muted-foreground">Sin inversión esta semana.</p>
      )}
    </div>
  );
}

// ── Gráficas ────────────────────────────────────────────────────────────────────────────────────────────────────
type FilaTooltip = { color: string; etiqueta: string; valor: string; linea?: boolean };
interface ColumnaAds {
  clave: string;
  etiqueta: string;
  directo: number;
  atribuible: number;
  parcial?: boolean;
  elegida?: boolean;
  titulo: string;
  filas: FilaTooltip[];
}

function Leyenda() {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-2" aria-label="Leyenda">
      <li className="flex items-center gap-1.5">
        <span aria-hidden="true" className="size-2.5 rounded-[3px]" style={{ backgroundColor: DIRECTO }} />
        Directo (tras un clic)
      </li>
      <li className="flex items-center gap-1.5">
        <span aria-hidden="true" className="size-2.5 rounded-[3px]" style={{ backgroundColor: ATRIBUIBLE }} />
        Atribuible (además, quien vio el anuncio)
      </li>
    </ul>
  );
}

const barra = (x: number, w: number, arriba: number, abajo: number, r: number) => {
  const alto = abajo - arriba;
  if (alto < 0.5) return '';
  const k = Math.min(r, alto, w / 2);
  return `M${x},${abajo} L${x},${arriba + k} Q${x},${arriba} ${x + k},${arriba} L${x + w - k},${arriba} Q${x + w},${arriba} ${x + w},${arriba + k} L${x + w},${abajo} Z`;
};

/**
 * Columnas con lo directo (azul fuerte) dentro de lo atribuible (azul claro), separados 2 px. Dibuja al ancho real
 * (alto fijo, letra de 11 px); hover y teclado (←/→) muestran el tooltip; el valor atribuible va rotulado si cabe.
 */
function ColumnasAds({
  titulo,
  columnas,
  formato,
  alto = 200,
}: {
  titulo: string;
  columnas: ColumnaAds[];
  formato: (v: number) => string;
  alto?: number;
}) {
  const [ref, ancho] = useAncho<HTMLDivElement>();
  const [activa, setActiva] = useState<number | null>(null);
  const n = columnas.length;
  const max = Math.max(1, ...columnas.map((c) => Math.max(c.atribuible, c.directo)));
  const { tope } = escala(max, 4);
  const M = { izq: 2, der: 2, arr: 22, aba: 24 };
  const slot = Math.max(1, (ancho - M.izq - M.der) / Math.max(1, n));
  const w = Math.max(6, Math.min(44, slot * 0.62));
  const base = alto - M.aba;
  const y = (v: number) => base - (v / tope) * (alto - M.arr - M.aba);
  const cada = Math.max(1, Math.ceil(64 / slot));
  const rotular = slot >= 58;
  return (
    <div ref={ref} className="relative">
      <div
        role="group"
        tabIndex={0}
        aria-label={`${titulo}: usa ← y → para recorrer las columnas`}
        className="rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ink"
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight') setActiva((a) => Math.min(n - 1, (a ?? -1) + 1));
          if (e.key === 'ArrowLeft') setActiva((a) => Math.max(0, (a ?? n) - 1));
        }}
        onBlur={() => setActiva(null)}
      >
        {ancho > 0 && (
          <svg
            width={ancho}
            height={alto}
            role="img"
            aria-label={`${titulo}. La tabla y el Excel tienen las cifras.`}
          >
            <line x1={0} x2={ancho} y1={base} y2={base} stroke="var(--color-line)" />
            {columnas.map((c, i) => {
              const cx = M.izq + (i + 0.5) * slot;
              const x = cx - w / 2;
              const yd = y(c.directo);
              const ya = y(Math.max(c.atribuible, c.directo));
              const resto = yd - ya > 3;
              return (
                <g
                  key={c.clave}
                  onPointerEnter={() => setActiva(i)}
                  onPointerLeave={() => setActiva(null)}
                  opacity={activa !== null && activa !== i ? 0.45 : c.parcial ? 0.6 : 1}
                >
                  <rect x={cx - slot / 2} y={0} width={slot} height={alto} fill="transparent" />
                  {c.elegida && (
                    <rect
                      x={cx - slot / 2 + 2}
                      y={2}
                      width={slot - 4}
                      height={base - 2}
                      rx={6}
                      fill="var(--color-surface-2)"
                    />
                  )}
                  <path d={barra(x, w, yd, base, resto ? 0 : 4)} fill={DIRECTO} />
                  {resto && <path d={barra(x, w, ya, yd - 2, 4)} fill={ATRIBUIBLE} />}
                  {rotular && c.atribuible > 0 && (
                    <text
                      x={cx}
                      y={ya - 6}
                      textAnchor="middle"
                      className="fill-ink text-[11px] font-semibold tabular"
                    >
                      {formato(c.atribuible)}
                    </text>
                  )}
                  {i % cada === (n - 1) % cada && (
                    <text
                      x={cx}
                      y={alto - 7}
                      textAnchor="middle"
                      className="fill-muted-foreground text-[11px]"
                    >
                      {c.etiqueta}
                      {c.parcial ? '*' : ''}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>
        )}
      </div>
      {activa !== null && ancho > 0 && (
        <Tooltip
          x={M.izq + (activa + 0.5) * slot}
          ancho={ancho}
          titulo={columnas[activa].titulo}
          filas={columnas[activa].filas}
        />
      )}
    </div>
  );
}

function DiaPorDia({ d }: { d: RespuestaAds }) {
  const [medida, setMedida] = useState<'ventas' | 'ordenes'>('ventas');
  const ventas = medida === 'ventas';
  const fmt = (v: number) => (ventas ? pesos(v) : numero(v));
  const columnas: ColumnaAds[] = d.dias.map((x) => ({
    clave: x.fecha,
    etiqueta: fechaCorta(x.fecha).split(' ')[0].replace('.', ''),
    directo: ventas ? x.ventas : x.ordenes,
    atribuible: ventas ? x.ventasAtrib : x.ordenesAtrib,
    parcial: !x.leido,
    titulo: fechaCorta(x.fecha) + (x.leido ? '' : ' · sin leer'),
    filas: [
      { color: ATRIBUIBLE, etiqueta: 'atribuible', valor: fmt(ventas ? x.ventasAtrib : x.ordenesAtrib) },
      { color: DIRECTO, etiqueta: 'directo', valor: fmt(ventas ? x.ventas : x.ordenes) },
      { color: MARCA, etiqueta: 'inversión de la marca', valor: pesos(x.inversion) },
      {
        color: 'var(--color-line-strong)',
        etiqueta: 'ROAS',
        valor: roasTexto(roasDe(x.ventasAtrib, x.inversion)),
      },
    ],
  }));
  return (
    <Tarjeta
      titulo="Día por día"
      descripcion="Lo directo va dentro de lo atribuible: la parte clara son las compras de quien vio el anuncio sin tocarlo."
      acciones={
        <Segmentado
          etiqueta="Medida"
          valor={medida}
          opciones={[
            ['ventas', 'Ventas'],
            ['ordenes', 'Órdenes'],
          ]}
          alCambiar={setMedida}
        />
      }
    >
      <div className="mb-3">
        <Leyenda />
      </div>
      <ColumnasAds titulo={`${ventas ? 'Ventas' : 'Órdenes'} por día`} columnas={columnas} formato={fmt} />
      {columnas.some((c) => c.parcial) && (
        <p className="mt-2 text-[11px] text-muted-foreground">* Día sin leer todavía.</p>
      )}
    </Tarjeta>
  );
}

/** Botones de una sola opción (radiogroup). `etiqueta`: id del texto que lo nombra (ads-…) o el nombre mismo. */
function Segmentado<T extends string>({
  etiqueta,
  valor,
  opciones,
  alCambiar,
  grande = false,
}: {
  etiqueta: string;
  valor: T;
  opciones: readonly (readonly [T, string])[];
  alCambiar: (v: T) => void;
  grande?: boolean;
}) {
  const esId = etiqueta.startsWith('ads-');
  return (
    <div
      role="radiogroup"
      aria-label={esId ? undefined : etiqueta}
      aria-labelledby={esId ? etiqueta : undefined}
      className={cn(
        'inline-flex rounded-lg border border-line-strong bg-surface p-0.5',
        grande && 'h-10 items-stretch',
      )}
    >
      {opciones.map(([v, nombre]) => (
        <button
          key={v}
          type="button"
          role="radio"
          aria-checked={valor === v}
          onClick={() => alCambiar(v)}
          className={cn(
            'rounded-md font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ink',
            grande ? 'px-3 text-sm' : 'px-2.5 py-1 text-xs',
            valor === v ? 'bg-ink text-surface' : 'text-ink-2 hover:bg-surface-2',
          )}
        >
          {nombre}
        </button>
      ))}
    </div>
  );
}

/** Ventas por semana (columnas) y su ROAS (línea), con las mismas columnas para que se lean juntas. */
function SemanaASemana({ d }: { d: RespuestaAds }) {
  const sem = d.tendencia;
  const columnas: ColumnaAds[] = sem.map((s) => ({
    clave: s.desde,
    etiqueta: diaMes(s.desde).replace('.', ''),
    directo: s.ventas,
    atribuible: s.ventasAtrib,
    parcial: s.parcial,
    elegida: s.desde === d.semana.desde,
    titulo: `${etiquetaSemana(s.desde, s.hasta)}${s.parcial ? ' · parcial' : ''}`,
    filas: [
      { color: ATRIBUIBLE, etiqueta: 'ventas atribuibles', valor: pesos(s.ventasAtrib) },
      { color: DIRECTO, etiqueta: 'ventas directas', valor: pesos(s.ventas) },
      { color: MARCA, etiqueta: 'inversión de la marca', valor: pesos(s.inversion) },
      { color: RAPPI, etiqueta: 'co-inversión de Rappi', valor: pesos(s.coinversion) },
      { color: 'var(--color-line-strong)', etiqueta: 'ROAS', valor: roasTexto(s.roas) },
    ],
  }));
  return (
    <Tarjeta
      titulo="Semana a semana"
      descripcion={`Ventas de las últimas ${sem.length} semanas y cuánto regresó cada peso de la marca. La semana elegida va sombreada.`}
    >
      {sem.length < 2 ? (
        <p className="text-sm text-muted-foreground">
          Aún no hay suficientes semanas leídas para ver la tendencia.
        </p>
      ) : (
        <>
          <div className="mb-3">
            <Leyenda />
          </div>
          <ColumnasAds
            titulo="Ventas por semana"
            columnas={columnas}
            formato={(v) => compacto(v)}
            alto={180}
          />
          <p className="mb-1 mt-4 text-xs font-medium text-ink-2">
            ROAS por semana (ventas atribuibles por peso)
          </p>
          <LineaRoas
            semanas={sem.map((s) => ({
              clave: s.desde,
              valor: s.roas,
              parcial: s.parcial,
              titulo: etiquetaSemana(s.desde, s.hasta),
            }))}
          />
          {sem.some((s) => s.parcial) && (
            <p className="mt-2 text-[11px] text-muted-foreground">
              * Semana parcial (en curso o con días sin leer).
            </p>
          )}
        </>
      )}
    </Tarjeta>
  );
}

const compacto = (cent: number) =>
  new Intl.NumberFormat('es-MX', {
    style: 'currency',
    currency: 'MXN',
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format(cent / 100);

/** Línea del ROAS alineada con las columnas de arriba (mismo margen y mismo ancho por semana). */
function LineaRoas({
  semanas,
}: {
  semanas: { clave: string; valor: number | null; parcial: boolean; titulo: string }[];
}) {
  const [ref, ancho] = useAncho<HTMLDivElement>();
  const [activa, setActiva] = useState<number | null>(null);
  const alto = 96;
  const M = { izq: 2, der: 2, arr: 18, aba: 8 };
  const n = semanas.length;
  const slot = Math.max(1, (ancho - M.izq - M.der) / Math.max(1, n));
  const vals = semanas.map((s) => s.valor).filter((v): v is number => v !== null);
  const tope = Math.max(1, ...vals) * 1.15;
  const x = (i: number) => M.izq + (i + 0.5) * slot;
  const y = (v: number) => alto - M.aba - (v / tope) * (alto - M.arr - M.aba);
  const pts = semanas.map((s, i) => (s.valor === null ? null : ([x(i), y(s.valor)] as const)));
  const tramo = pts
    .filter((p): p is readonly [number, number] => p !== null)
    .map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`)
    .join(' ');
  const ultimo = [...pts.keys()].reverse().find((i) => pts[i] !== null);
  return (
    <div ref={ref} className="relative">
      {ancho > 0 && (
        <svg
          width={ancho}
          height={alto}
          role="img"
          aria-label="ROAS por semana. La tabla del Excel tiene las cifras."
        >
          <line x1={0} x2={ancho} y1={alto - M.aba} y2={alto - M.aba} stroke="var(--color-line)" />
          <polyline
            points={tramo}
            fill="none"
            stroke={DIRECTO}
            strokeWidth={2}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
          {semanas.map((s, i) => (
            <g
              key={s.clave}
              tabIndex={0}
              aria-label={`${s.titulo}: ROAS ${s.valor === null ? 'sin datos' : roasTexto(s.valor)}`}
              onPointerEnter={() => setActiva(i)}
              onPointerLeave={() => setActiva(null)}
              onFocus={() => setActiva(i)}
              onBlur={() => setActiva(null)}
              className="outline-none"
            >
              <rect x={x(i) - slot / 2} y={0} width={slot} height={alto} fill="transparent" />
              {pts[i] && (
                <circle
                  cx={pts[i]![0]}
                  cy={pts[i]![1]}
                  r={activa === i ? 5.5 : 4}
                  fill={s.parcial ? 'var(--color-surface)' : DIRECTO}
                  stroke={s.parcial ? DIRECTO : 'var(--color-surface)'}
                  strokeWidth={2}
                />
              )}
            </g>
          ))}
          {ultimo !== undefined && (
            <text
              x={pts[ultimo]![0]}
              y={pts[ultimo]![1] - 9}
              textAnchor={ultimo === n - 1 ? 'end' : 'middle'}
              className="fill-ink text-[11px] font-semibold tabular"
            >
              {roasTexto(semanas[ultimo].valor)}
            </text>
          )}
        </svg>
      )}
      {activa !== null && ancho > 0 && (
        <Tooltip
          x={x(activa)}
          ancho={ancho}
          titulo={semanas[activa].titulo}
          filas={[{ color: DIRECTO, etiqueta: 'ROAS', valor: roasTexto(semanas[activa].valor), linea: true }]}
        />
      )}
    </div>
  );
}

// ── Quién compra ────────────────────────────────────────────────────────────────────────────────────────────────
function TablaGrupos({
  titulo,
  descripcion,
  filas,
  vacio,
}: {
  titulo: string;
  descripcion: string;
  filas: (Metricas & { clave: string; nombre: string })[];
  vacio: string;
}) {
  const total = filas.reduce((a, f) => a + f.ventasAtrib, 0);
  const max = Math.max(1, ...filas.map((f) => f.ventasAtrib));
  return (
    <Tarjeta titulo={titulo} descripcion={descripcion} cuerpo={false}>
      {filas.length === 0 ? (
        <p className="px-5 pb-5 pt-3 text-sm text-muted-foreground">{vacio}</p>
      ) : (
        <div className="relative mt-4 overflow-x-auto border-t border-line">
          <table className="w-full min-w-[420px] text-sm">
            <caption className="sr-only">{titulo}</caption>
            <thead>
              <tr className="text-left text-xs text-muted-foreground">
                <th className="px-4 py-2 font-medium sm:px-5">Clientes</th>
                <th className="px-3 py-2 font-medium">Ventas atribuibles</th>
                <th className="px-3 py-2 text-right font-medium">Órdenes</th>
                <th className="px-3 py-2 text-right font-medium">Inversión</th>
                <th className="px-4 py-2 text-right font-medium sm:px-5">ROAS</th>
              </tr>
            </thead>
            <tbody className="tabular">
              {filas.map((f) => (
                <tr key={f.clave} className="border-t border-line">
                  <th scope="row" className="px-4 py-2.5 text-left font-semibold sm:px-5">
                    {f.nombre}
                  </th>
                  <td className="px-3 py-2.5">
                    {/* El número arriba y la barra debajo: la columna queda angosta y cabe en media pantalla. */}
                    <span className="block whitespace-nowrap">
                      {pesos(f.ventasAtrib)}{' '}
                      <span className="text-xs text-muted-foreground">
                        {total ? porcentaje(f.ventasAtrib / total, 0) : ''}
                      </span>
                    </span>
                    <span className="mt-1.5 block w-28">
                      <BarraCelda valor={f.ventasAtrib} max={max} />
                    </span>
                  </td>
                  <td className="px-3 py-2.5 text-right">{numero(f.ordenesAtrib)}</td>
                  <td className="px-3 py-2.5 text-right">{pesos(f.inversion)}</td>
                  <td className="px-4 py-2.5 text-right sm:px-5">
                    {roasTexto(roasDe(f.ventasAtrib, f.inversion))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Tarjeta>
  );
}

function QuienCompra({ d }: { d: RespuestaAds }) {
  return (
    <TablaGrupos
      titulo="Quién compra por los anuncios"
      descripcion="Nuevos: primera compra en la marca. Recurrentes: ya compraban. Regresan: volvieron tras un tiempo sin comprar."
      filas={d.tipos.map((t) => ({ ...t, clave: t.tipo }))}
      vacio="Rappi no trae el desglose por tipo de cliente para esta semana."
    />
  );
}

function Prime({ d }: { d: RespuestaAds }) {
  return (
    <TablaGrupos
      titulo="Prime contra no Prime"
      descripcion="Clientes con suscripción Rappi Prime y sin ella."
      filas={
        d.prime
          ? [
              { ...d.prime.prime, clave: 'prime', nombre: 'Prime' },
              { ...d.prime.noPrime, clave: 'no_prime', nombre: 'No Prime' },
            ]
          : []
      }
      vacio="Rappi no trae el desglose Prime para esta semana."
    />
  );
}

// ── Por sucursal ────────────────────────────────────────────────────────────────────────────────────────────────
type Orden = 'ventasAtrib' | 'inversion' | 'clics' | 'ordenesAtrib' | 'roas' | 'cambio';
const COLUMNAS_SUC: { k: Orden; nombre: string }[] = [
  { k: 'inversion', nombre: 'Inversión' },
  { k: 'clics', nombre: 'Clics' },
  { k: 'ordenesAtrib', nombre: 'Órdenes atrib.' },
  { k: 'ventasAtrib', nombre: 'Ventas atribuibles' },
  { k: 'roas', nombre: 'ROAS' },
  { k: 'cambio', nombre: 'vs. semana anterior' },
];

function PorSucursal({ d }: { d: RespuestaAds }) {
  const [orden, setOrden] = useState<Orden>('ventasAtrib');
  const filas = useMemo(() => {
    const v = (f: FilaSucursalAds) => (f[orden] ?? -Infinity) as number;
    return [...d.porSucursal].sort((a, b) => v(b) - v(a) || a.nombre.localeCompare(b.nombre));
  }, [d.porSucursal, orden]);
  const max = Math.max(1, ...d.porSucursal.map((f) => f.ventasAtrib));
  return (
    <Tarjeta
      titulo="Por sucursal"
      descripcion={`${d.porSucursal.length} sucursales con anuncios esta semana (sus tiendas de Rappi y Rappi Turbo sumadas). Toca un encabezado para ordenar.`}
      cuerpo={false}
    >
      {filas.length === 0 ? (
        <p className="px-5 pb-5 pt-3 text-sm text-muted-foreground">
          Ninguna sucursal tuvo anuncios esta semana.
        </p>
      ) : (
        <div className="relative mt-4 max-h-[36rem] overflow-auto border-t border-line">
          <table className="w-full min-w-[820px] text-sm">
            <caption className="sr-only">Desempeño de RappiAds por sucursal</caption>
            <thead className="sticky top-0 z-[1] bg-surface">
              <tr className="text-left text-xs text-muted-foreground">
                <th className="px-5 py-2 font-medium">Sucursal</th>
                {COLUMNAS_SUC.map((c) => (
                  <th
                    key={c.k}
                    aria-sort={orden === c.k ? 'descending' : undefined}
                    className={cn(
                      'px-3 py-2 font-medium',
                      c.k !== 'ventasAtrib' && 'text-right',
                      c.k === 'cambio' && 'pr-5',
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => setOrden(c.k)}
                      className={cn(
                        'rounded hover:text-ink focus-visible:outline-2 focus-visible:outline-ink',
                        orden === c.k && 'font-semibold text-ink',
                      )}
                    >
                      {c.nombre}
                      {orden === c.k ? ' ↓' : ''}
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="tabular">
              {filas.map((f) => (
                <tr key={f.clave} className="border-t border-line">
                  <th scope="row" className="px-5 py-2.5 text-left font-semibold">
                    {f.companyId !== null ? (
                      <EnlaceSucursal companyId={f.companyId} className="hover:underline">
                        {f.nombre}
                      </EnlaceSucursal>
                    ) : (
                      f.nombre
                    )}
                    <span className="block text-xs font-normal text-muted-foreground">
                      {[f.ciudad, f.canales.map((c) => CANAL[c]).join(' y ')].filter(Boolean).join(' · ')}
                    </span>
                  </th>
                  <td className="px-3 py-2.5 text-right">{pesos(f.inversion)}</td>
                  <td className="px-3 py-2.5 text-right">{numero(f.clics)}</td>
                  <td className="px-3 py-2.5 text-right">{numero(f.ordenesAtrib)}</td>
                  <td className="px-3 py-2.5">
                    <span className="flex items-center gap-3">
                      <span className="w-24 shrink-0">
                        <BarraCelda valor={f.ventasAtrib} max={max} />
                      </span>
                      <span className="whitespace-nowrap">{pesos(f.ventasAtrib)}</span>
                    </span>
                  </td>
                  <td className="px-3 py-2.5 text-right">{roasTexto(f.roas)}</td>
                  <td className="px-3 py-2.5 pr-5 text-right">
                    <CambioCorto valor={f.cambio} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Tarjeta>
  );
}

function CambioCorto({ valor }: { valor: number | null }) {
  if (valor === null) return <span className="text-xs text-muted-foreground">—</span>;
  const sube = valor >= 0;
  return (
    <span
      className={cn(
        'inline-flex items-center gap-0.5 whitespace-nowrap rounded-full px-1.5 py-0.5 text-xs font-semibold',
        sube ? 'bg-ok-soft text-ok' : 'bg-bad-soft text-bad',
      )}
    >
      <span aria-hidden="true">{sube ? '▲' : '▼'}</span>
      <span className="sr-only">{sube ? 'sube' : 'baja'}</span>
      {porcentaje(Math.abs(valor))}
    </span>
  );
}

// ── Inversiones ─────────────────────────────────────────────────────────────────────────────────────────────────
function Paga({ x }: { x: InversionAds }) {
  return (
    <Etiqueta color={x.pagaRappi ? RAPPI : x.descuentoPct ? ATRIBUIBLE : MARCA}>{quienPaga(x)}</Etiqueta>
  );
}

/** Nombre de la inversión; las de la cuenta de Rappi Turbo lo dicen. */
function NombreInversion({ x }: { x: InversionAds }) {
  return (
    <span className="block font-semibold">
      {x.nombre}
      {x.cuenta === 'turbo' && (
        <span className="ml-2 rounded-full bg-surface-2 px-1.5 py-0.5 align-middle text-[11px] font-semibold text-ink-2">
          Turbo
        </span>
      )}
    </span>
  );
}

function Sucursales({ x }: { x: InversionAds }) {
  const nombres = [...x.sucursales.map((s) => s.nombre), ...x.tiendasSinSucursal.map((t) => `Tienda ${t}`)];
  if (!nombres.length) return <span className="text-xs text-muted-foreground">Sin tiendas ligadas</span>;
  if (nombres.length <= 2) return <span className="text-xs text-ink-2">{nombres.join(' y ')}</span>;
  return (
    <details className="text-xs text-ink-2">
      <summary className="cursor-pointer rounded hover:text-ink focus-visible:outline-2 focus-visible:outline-ink">
        {nombres.slice(0, 2).join(', ')} y {nombres.length - 2} más
      </summary>
      <p className="mt-1 max-w-md text-muted-foreground">{nombres.join(', ')}</p>
    </details>
  );
}

function Avance({ x }: { x: InversionAds }) {
  if (x.avance === null) return <span className="text-muted-foreground">—</span>;
  const pct = Math.max(0, Math.min(1, x.avance));
  return (
    <span className="flex min-w-40 items-center gap-3">
      <span
        aria-hidden="true"
        className="block h-1.5 w-24 shrink-0 overflow-hidden rounded-full bg-surface-2"
      >
        <span
          className="block h-full rounded-full"
          style={{ width: `${pct * 100}%`, backgroundColor: DIRECTO }}
        />
      </span>
      <span className="whitespace-nowrap">
        {pesos(x.consumido ?? 0)}{' '}
        <span className="text-xs text-muted-foreground">{porcentaje(x.avance, 0)}</span>
      </span>
    </span>
  );
}

const periodo = (x: InversionAds) =>
  x.inicio && x.fin ? `${diaMes(x.inicio)} a ${diaMes(x.fin)}` : x.fin ? `hasta ${diaMes(x.fin)}` : '—';

function Activas({ filas }: { filas: InversionAds[] }) {
  const presupuesto = filas.reduce((a, x) => a + (x.presupuesto ?? 0), 0);
  const consumido = filas.reduce((a, x) => a + (x.consumido ?? 0), 0);
  return (
    <Tarjeta
      titulo={`Inversiones activas hoy (${filas.length})`}
      descripcion={
        filas.length
          ? `Las que están activas hoy en RappiAds, sin importar la semana elegida arriba. Presupuesto de ${pesos(presupuesto)}, ${pesos(consumido)} consumido en todo el periodo de cada una.`
          : undefined
      }
      cuerpo={false}
    >
      {filas.length === 0 ? (
        <p className="px-5 pb-5 pt-3 text-sm text-muted-foreground">
          No hay inversiones activas en RappiAds.
        </p>
      ) : (
        <div className="relative mt-4 overflow-x-auto border-t border-line">
          <table className="w-full min-w-[860px] text-sm">
            <caption className="sr-only">Inversiones activas de RappiAds</caption>
            <thead>
              <tr className="text-left text-xs text-muted-foreground">
                <th className="px-5 py-2 font-medium">Inversión</th>
                <th className="px-3 py-2 font-medium">Periodo</th>
                <th className="px-3 py-2 text-right font-medium">Presupuesto</th>
                <th className="px-3 py-2 font-medium">Consumido</th>
                <th className="px-5 py-2 font-medium">Quién paga</th>
              </tr>
            </thead>
            <tbody className="tabular">
              {filas.map((x) => (
                <tr key={x.periodoId} className="border-t border-line align-top">
                  <th scope="row" className="px-5 py-2.5 text-left">
                    <NombreInversion x={x} />
                    <Sucursales x={x} />
                  </th>
                  <td className="px-3 py-2.5">
                    <span className="whitespace-nowrap">{periodo(x)}</span>
                    {x.diasRestantes !== null && (
                      <span className="block text-xs text-muted-foreground">
                        {x.diasRestantes === 0
                          ? 'termina hoy'
                          : `faltan ${x.diasRestantes} día${x.diasRestantes === 1 ? '' : 's'}`}
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2.5 text-right">
                    {x.presupuesto === null ? '—' : pesos(x.presupuesto)}
                    {x.tipoPresupuesto === 'NOMINAL' && (
                      <span className="block text-xs text-muted-foreground">fijo</span>
                    )}
                  </td>
                  <td className="px-3 py-2.5">
                    <Avance x={x} />
                  </td>
                  <td className="px-5 py-2.5">
                    <Paga x={x} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Tarjeta>
  );
}

const POR_PAGINA = 15;
function Historial({ filas }: { filas: InversionAds[] }) {
  const [buscar, setBuscar] = useState('');
  const [ver, setVer] = useState(POR_PAGINA);
  const q = buscar.trim().toLocaleLowerCase('es-MX');
  const visibles = q
    ? filas.filter((x) =>
        [x.nombre, ...x.sucursales.map((s) => s.nombre), String(x.periodoId), String(x.campanaId ?? '')].some(
          (t) => t.toLocaleLowerCase('es-MX').includes(q),
        ),
      )
    : filas;
  return (
    <Tarjeta
      titulo={`Historial de inversiones (${filas.length})`}
      descripcion="Las que ya terminaron o están por terminar, de la más reciente a la más vieja."
      acciones={
        filas.length > 0 && (
          <label className="relative block">
            <span className="sr-only">Buscar inversión o sucursal</span>
            <Search
              size={15}
              aria-hidden="true"
              className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground"
            />
            <input
              type="search"
              value={buscar}
              onChange={(e) => {
                setBuscar(e.target.value);
                setVer(POR_PAGINA);
              }}
              placeholder="Buscar inversión o sucursal"
              className={`${claseCampo} w-64 pl-8`}
            />
          </label>
        )
      }
      cuerpo={false}
    >
      {filas.length === 0 ? (
        <p className="px-5 pb-5 pt-3 text-sm text-muted-foreground">Aún no hay inversiones terminadas.</p>
      ) : visibles.length === 0 ? (
        <p className="px-5 pb-5 pt-3 text-sm text-muted-foreground">
          Ninguna inversión coincide con «{buscar}».
        </p>
      ) : (
        <>
          <div className="relative mt-4 overflow-x-auto border-t border-line">
            <table className="w-full min-w-[860px] text-sm">
              <caption className="sr-only">Historial de inversiones de RappiAds</caption>
              <thead>
                <tr className="text-left text-xs text-muted-foreground">
                  <th className="px-5 py-2 font-medium">Inversión</th>
                  <th className="px-3 py-2 font-medium">Periodo</th>
                  <th className="px-3 py-2 text-right font-medium">Presupuesto</th>
                  <th className="px-3 py-2 font-medium">Consumido</th>
                  <th className="px-3 py-2 font-medium">Quién paga</th>
                  <th className="px-5 py-2 font-medium">Estado</th>
                </tr>
              </thead>
              <tbody className="tabular">
                {visibles.slice(0, ver).map((x) => (
                  <tr key={x.periodoId} className="border-t border-line align-top">
                    <th scope="row" className="px-5 py-2.5 text-left">
                      <NombreInversion x={x} />
                      <Sucursales x={x} />
                    </th>
                    <td className="whitespace-nowrap px-3 py-2.5">{periodo(x)}</td>
                    <td className="px-3 py-2.5 text-right">
                      {x.presupuesto === null ? '—' : pesos(x.presupuesto)}
                    </td>
                    <td className="px-3 py-2.5">
                      <Avance x={x} />
                    </td>
                    <td className="px-3 py-2.5">
                      <Paga x={x} />
                    </td>
                    <td className="px-5 py-2.5 text-ink-2">{ESTADO_INVERSION[x.estado] ?? x.estado}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {visibles.length > ver && (
            <div className="border-t border-line px-5 py-3">
              <button
                type="button"
                onClick={() => setVer((v) => v + POR_PAGINA * 2)}
                className="rounded-lg border border-line-strong px-3 py-1.5 text-sm font-semibold text-ink hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
              >
                Ver más ({visibles.length - ver} restantes)
              </button>
            </div>
          )}
        </>
      )}
    </Tarjeta>
  );
}
