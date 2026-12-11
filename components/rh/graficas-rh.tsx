'use client';
import { useState } from 'react';
import { CircleCheck, CircleMinus, CirclePlus } from 'lucide-react';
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
import { titulo } from '@/lib/rh/normalizar';
import type { ResumenRh } from '@/lib/rh/calculos';

/**
 * Gráficas del tablero RH (skill dataviz, paleta validada de Sucursales: colores.tsx). El color sigue a la medida:
 * activos/altas = azul, bajas = naranja de la paleta categórica; la rotación usa la rampa secuencial azul. El estado de
 * cobertura (completa / falta / sobra) va con ícono y texto, nunca solo con color. Texto siempre en tinta.
 * Cada gráfica tiene tooltip en hover y foco de teclado, y su tabla equivalente.
 */

const SERIE_ALTAS = AZUL.fuerte;
const SERIE_BAJAS = COLOR_ORIGEN.app;

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
export const nombreMes = (mes: string, conAnio = true) =>
  `${MESES[+mes.slice(5, 7) - 1]}${conAnio ? ` ${mes.slice(0, 4)}` : ''}`;

// ———————————————————————————————————————————— 1. Cobertura por sucursal

const ESTADO = {
  completa: { texto: 'Completa', icono: CircleCheck, clase: 'bg-ok-soft text-ok' },
  falta: { texto: 'Falta', icono: CircleMinus, clase: 'bg-warn-soft text-warn' },
  sobra: { texto: 'Sobra', icono: CirclePlus, clase: 'bg-surface-2 text-ink-2' },
} as const;

export function Cobertura({ filas }: { filas: ResumenRh['filas'] }) {
  const max = Math.max(1, ...filas.map((f) => Math.max(f.activos, f.autorizados)));
  const [activa, setActiva] = useState<string | null>(null);
  return (
    <figure className="space-y-3">
      <Leyenda
        series={[
          { etiqueta: 'Activos', color: AZUL.fuerte },
          { etiqueta: 'Plantilla autorizada', color: 'var(--color-ink)' },
        ]}
        linea={(i) => i === 1}
      />
      <ul className="space-y-1.5" aria-label="Activos contra plantilla autorizada por sucursal">
        {filas.map((f) => {
          const e = ESTADO[f.estado];
          const Icono = e.icono;
          const detalle =
            f.estado === 'falta'
              ? `${f.vacantes} ${f.vacantes === 1 ? 'vacante' : 'vacantes'}`
              : f.estado === 'sobra'
                ? `${f.sobra} de más`
                : 'Completa';
          return (
            <li
              key={f.sucursal}
              tabIndex={0}
              onMouseEnter={() => setActiva(f.sucursal)}
              onMouseLeave={() => setActiva(null)}
              onFocus={() => setActiva(f.sucursal)}
              onBlur={() => setActiva(null)}
              aria-label={`${titulo(f.sucursal)}: ${f.activos} activos de ${f.autorizados} autorizados, ${detalle}`}
              className="grid grid-cols-[7.5rem_1fr_auto] items-center gap-3 rounded-lg px-1.5 py-1 outline-none hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-ring sm:grid-cols-[10rem_1fr_9rem]"
            >
              <span className="truncate text-sm text-ink-2">{titulo(f.sucursal)}</span>
              <span className="relative h-5">
                <span className="absolute inset-y-1.5 left-0 right-0 rounded-full bg-surface-2" />
                <span
                  className="absolute inset-y-1 left-0 rounded-r-[4px] rounded-l-sm"
                  style={{ width: `${(f.activos / max) * 100}%`, backgroundColor: AZUL.fuerte }}
                />
                <span
                  aria-hidden="true"
                  className="absolute -inset-y-0.5 w-0.5 rounded-full bg-ink"
                  style={{ left: `calc(${(f.autorizados / max) * 100}% - 1px)` }}
                />
                {activa === f.sucursal && (
                  <span className="pointer-events-none absolute bottom-full left-0 z-10 mb-1 whitespace-nowrap rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs shadow-lift">
                    <b className="tabular">{f.activos}</b> activos de{' '}
                    <b className="tabular">{f.autorizados}</b> · cobertura {porcentaje(f.cobertura)}
                  </span>
                )}
              </span>
              <span className="flex items-center justify-end gap-2">
                <span className="tabular text-sm font-semibold text-ink">
                  {f.activos}/{f.autorizados}
                </span>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${e.clase}`}
                >
                  <Icono size={12} aria-hidden="true" />
                  <span className="hidden sm:inline">{detalle}</span>
                </span>
              </span>
            </li>
          );
        })}
      </ul>
      <TablaEquivalente
        resumen="Activos y plantilla autorizada por sucursal"
        categorias={filas.map((f) => ({ clave: f.sucursal, eje: '', titulo: titulo(f.sucursal) }))}
        series={[
          { etiqueta: 'Activos', color: AZUL.fuerte, valores: filas.map((f) => f.activos), formato: numero },
          { etiqueta: 'Autorizados', color: '', valores: filas.map((f) => f.autorizados), formato: numero },
          {
            etiqueta: 'Cobertura',
            color: '',
            valores: filas.map((f) => f.cobertura),
            formato: (v) => porcentaje(v),
          },
        ]}
      />
    </figure>
  );
}

// ———————————————————————————————————————————— 2. Mapa de calor de rotación

/** Rampa secuencial azul (un solo tono, claro → oscuro); 0 bajas = superficie. Texto blanco en los dos pasos oscuros y
 * tinta oscura fija en los claros (en modo noche el texto del tema sería claro sobre azul claro). */
const PASOS = [
  { hasta: 0, fondo: 'var(--color-surface-2)', claro: false, etiqueta: '0 %' },
  { hasta: 0.1, fondo: AZUL.claro, claro: false, etiqueta: 'hasta 10 %' },
  { hasta: 0.25, fondo: AZUL.medio, claro: false, etiqueta: '10–25 %' },
  { hasta: 0.5, fondo: AZUL.fuerte, claro: true, etiqueta: '25–50 %' },
  { hasta: Infinity, fondo: AZUL.profundo, claro: true, etiqueta: 'más de 50 %' },
];
const paso = (tasa: number | null) => (tasa === null ? null : PASOS.find((p) => tasa <= p.hasta)!);

export function MapaCalor({ calor, meses }: { calor: ResumenRh['calor']; meses: string[] }) {
  const [activa, setActiva] = useState<{ s: string; m: string; bajas: number; tasa: number | null } | null>(
    null,
  );
  return (
    <figure className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <figcaption className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
          {PASOS.map((p) => (
            <span key={p.etiqueta} className="flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="size-3 rounded-[3px] border border-line"
                style={{ background: p.fondo }}
              />
              {p.etiqueta}
            </span>
          ))}
        </figcaption>
        <p className="min-h-5 text-xs text-ink-2" role="status">
          {activa
            ? `${titulo(activa.s)} · ${nombreMes(activa.m)}: ${activa.bajas} ${activa.bajas === 1 ? 'baja' : 'bajas'} (${porcentaje(activa.tasa)})`
            : 'Pasa el cursor por una celda'}
        </p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[40rem] table-fixed border-separate border-spacing-[2px] text-xs">
          <caption className="sr-only">
            Rotación mensual por sucursal: bajas del mes entre la plantilla autorizada
          </caption>
          <thead>
            <tr>
              <th scope="col" className="w-32 text-left font-medium text-muted-foreground">
                <span className="sr-only">Sucursal</span>
              </th>
              {meses.map((m) => (
                <th key={m} scope="col" className="pb-1 text-center font-medium text-muted-foreground">
                  {nombreMes(m, m.endsWith('-01') || m === meses[0])}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {calor.map((f) => (
              <tr key={f.sucursal}>
                <th scope="row" className="truncate pr-2 text-left font-medium text-ink-2">
                  {titulo(f.sucursal)}
                </th>
                {f.celdas.map((c) => {
                  const p = paso(c.tasa);
                  return (
                    <td
                      key={c.mes}
                      tabIndex={0}
                      onMouseEnter={() =>
                        setActiva({ s: f.sucursal, m: c.mes, bajas: c.bajas, tasa: c.tasa })
                      }
                      onFocus={() => setActiva({ s: f.sucursal, m: c.mes, bajas: c.bajas, tasa: c.tasa })}
                      onMouseLeave={() => setActiva(null)}
                      aria-label={`${titulo(f.sucursal)}, ${nombreMes(c.mes)}: ${c.bajas} bajas, rotación ${porcentaje(c.tasa)}`}
                      className="h-8 rounded-[4px] text-center tabular font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      style={{
                        background: p?.fondo ?? 'transparent',
                        // Texto fijo por paso (no del tema): los fondos azules son los mismos en claro y oscuro.
                        color: p?.claro ? '#ffffff' : '#1c1b19',
                      }}
                    >
                      {c.bajas > 0 ? c.bajas : ''}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted-foreground">
        El número de cada celda son las bajas del mes; el tono, la rotación (bajas ÷ plantilla autorizada).
      </p>
    </figure>
  );
}

// ———————————————————————————————————————————— 3. Altas contra bajas

const ticks = (max: number) => {
  const paso = max <= 4 ? 1 : max <= 10 ? 2 : max <= 25 ? 5 : 10;
  const tope = Math.max(paso, Math.ceil(max / paso) * paso);
  return { paso, tope };
};

export function AltasBajas({ datos }: { datos: ResumenRh['altasBajas'] }) {
  const { ref, ancho } = useAncho<HTMLDivElement>();
  const [i, setI] = useState<number | null>(null);
  const alto = 240;
  const m = { l: 32, r: 8, t: 12, b: 26 };
  const max = Math.max(1, ...datos.map((d) => Math.max(d.altas, d.bajas)));
  const { paso, tope } = ticks(max);
  const cero = m.t + (alto - m.t - m.b) / 2;
  const escala = (alto - m.t - m.b) / 2 / tope;
  const banda = (ancho - m.l - m.r) / datos.length;
  const col = Math.min(24, banda * 0.55);
  const x = (k: number) => m.l + banda * k + banda / 2;
  const marcasY = Array.from({ length: Math.floor(tope / paso) * 2 + 1 }, (_, k) => tope - k * paso);
  return (
    <figure className="space-y-3">
      <Leyenda
        series={[
          { etiqueta: 'Altas (ingresos)', color: SERIE_ALTAS },
          { etiqueta: 'Bajas', color: SERIE_BAJAS },
        ]}
        linea={() => false}
      />
      <div ref={ref} className="relative" onMouseLeave={() => setI(null)}>
        <svg
          viewBox={`0 0 ${ancho} ${alto}`}
          width="100%"
          height={alto}
          role="img"
          aria-label="Altas arriba y bajas abajo del cero, por mes"
          tabIndex={0}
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
          {marcasY.map((v) => (
            <g key={v}>
              <line
                x1={m.l}
                x2={ancho - m.r}
                y1={cero - v * escala}
                y2={cero - v * escala}
                className={LINEA_REJILLA}
                strokeWidth={v === 0 ? 1.25 : 0.75}
              />
              <text x={m.l - 6} y={cero - v * escala} dy="0.32em" textAnchor="end" className={TEXTO_EJE}>
                {Math.abs(v)}
              </text>
            </g>
          ))}
          {datos.map((d, k) => (
            <g key={d.mes} opacity={i === null || i === k ? 1 : 0.45}>
              {d.altas > 0 && (
                <rect
                  x={x(k) - col / 2}
                  y={cero - d.altas * escala}
                  width={col}
                  height={Math.max(0, d.altas * escala - 1)}
                  rx={4}
                  fill={SERIE_ALTAS}
                />
              )}
              {d.bajas > 0 && (
                <rect
                  x={x(k) - col / 2}
                  y={cero + 1}
                  width={col}
                  height={Math.max(0, d.bajas * escala - 1)}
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
        {i !== null && (
          <Tooltip
            x={x(i)}
            ancho={ancho}
            titulo={nombreMes(datos[i].mes)}
            filas={[
              { color: SERIE_ALTAS, etiqueta: 'altas', valor: numero(datos[i].altas) },
              { color: SERIE_BAJAS, etiqueta: 'bajas', valor: numero(datos[i].bajas) },
              {
                color: 'var(--color-ink)',
                etiqueta: 'neto',
                valor: `${datos[i].neto > 0 ? '+' : ''}${datos[i].neto}`,
                linea: true,
              },
            ]}
          />
        )}
      </div>
      <TablaEquivalente
        resumen="Altas y bajas por mes"
        categorias={datos.map((d) => ({ clave: d.mes, eje: '', titulo: nombreMes(d.mes) }))}
        series={[
          { etiqueta: 'Altas', color: SERIE_ALTAS, valores: datos.map((d) => d.altas), formato: numero },
          { etiqueta: 'Bajas', color: SERIE_BAJAS, valores: datos.map((d) => d.bajas), formato: numero },
          { etiqueta: 'Neto', color: '', valores: datos.map((d) => d.neto), formato: numero },
        ]}
      />
    </figure>
  );
}

// ———————————————————————————————————————————— 4. Curva de permanencia

export function Permanencia({ datos }: { datos: ResumenRh['permanencia'] }) {
  const { ref, ancho } = useAncho<HTMLDivElement>();
  const [dia, setDia] = useState<number | null>(null);
  const alto = 240;
  const m = { l: 40, r: 14, t: 14, b: 26 };
  const limite = 365;
  const x = (d: number) => m.l + (d / limite) * (ancho - m.l - m.r);
  const y = (v: number) => m.t + (1 - v) * (alto - m.t - m.b);
  const fin = datos.seguimiento;
  const valorEn = (d: number) => {
    let v = 1;
    for (const p of datos.puntos) if (p.dia <= d) v = p.valor;
    return v;
  };
  // Escalón: horizontal hasta el siguiente evento y luego vertical.
  let ruta = `M${x(0)},${y(1)}`;
  for (const p of datos.puntos.slice(1)) ruta += ` H${x(p.dia)} V${y(p.valor)}`;
  ruta += ` H${x(fin)}`;
  const hitos = datos.hitos.filter((h) => h.valor !== null && h.dia <= fin);
  // Rótulo de un hito solo si queda a 40 px o más del anterior rotulado (con pocos datos se encimaban).
  let ultimo = -Infinity;
  const rotulado = new Set(
    hitos.filter((h) => (x(h.dia) - ultimo >= 40 ? ((ultimo = x(h.dia)), true) : false)).map((h) => h.dia),
  );
  return (
    <figure className="space-y-3">
      <div
        ref={ref}
        className="relative"
        onMouseMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          const d = Math.round(((e.clientX - r.left - m.l) / (r.width - m.l - m.r)) * limite);
          setDia(d >= 0 && d <= fin ? d : null);
        }}
        onMouseLeave={() => setDia(null)}
      >
        <svg
          viewBox={`0 0 ${ancho} ${alto}`}
          width="100%"
          height={alto}
          role="img"
          aria-label={`Curva de permanencia: ${datos.hitos.map((h) => `${h.dia} días ${porcentaje(h.valor)}`).join(', ')}`}
        >
          {[0, 0.25, 0.5, 0.75, 1].map((v) => (
            <g key={v}>
              <line
                x1={m.l}
                x2={ancho - m.r}
                y1={y(v)}
                y2={y(v)}
                className={LINEA_REJILLA}
                strokeWidth={0.75}
              />
              <text x={m.l - 6} y={y(v)} dy="0.32em" textAnchor="end" className={TEXTO_EJE}>
                {v * 100} %
              </text>
            </g>
          ))}
          {[0, 30, 90, 180, 365]
            .filter((d) => d !== 30 || x(30) - x(0) >= 44)
            .map((d) => (
              <text
                key={d}
                x={x(d)}
                y={alto - 8}
                textAnchor={d === 365 ? 'end' : 'middle'}
                className={TEXTO_EJE}
              >
                {d === 0 ? 'Ingreso' : `${d} d`}
              </text>
            ))}
          <path d={ruta} fill="none" stroke={AZUL.fuerte} strokeWidth={2} strokeLinejoin="round" />
          {hitos.map((h) => (
            <g key={h.dia}>
              <circle
                cx={x(h.dia)}
                cy={y(h.valor!)}
                r={4.5}
                fill={AZUL.fuerte}
                stroke="var(--color-surface)"
                strokeWidth={2}
              />
              {rotulado.has(h.dia) && (
                <text
                  x={x(h.dia)}
                  y={y(h.valor!) - 10}
                  textAnchor="middle"
                  className="fill-ink-2 text-[11px] font-semibold"
                >
                  {porcentaje(h.valor, 0)}
                </text>
              )}
            </g>
          ))}
          {dia !== null && (
            <line
              x1={x(dia)}
              x2={x(dia)}
              y1={m.t}
              y2={alto - m.b}
              className="stroke-line-strong"
              strokeWidth={1}
            />
          )}
        </svg>
        {dia !== null && (
          <Tooltip
            x={x(dia)}
            ancho={ancho}
            titulo={`A los ${dia} días`}
            filas={[
              { color: AZUL.fuerte, etiqueta: 'sigue activo', valor: porcentaje(valorEn(dia)), linea: true },
            ]}
          />
        )}
      </div>
      <TablaEquivalente
        resumen="Porcentaje que sigue activo a los N días de entrar"
        categorias={datos.hitos.map((h) => ({ clave: String(h.dia), eje: '', titulo: `${h.dia} días` }))}
        series={[
          {
            etiqueta: 'Sigue activo',
            color: AZUL.fuerte,
            valores: datos.hitos.map((h) => h.valor),
            formato: (v) => porcentaje(v),
          },
        ]}
      />
    </figure>
  );
}

// ———————————————————————————————————————————— 5. Antigüedad de los activos

/** Rótulos cortos del eje cuando la columna mide menos de 96 px (móvil). */
const CORTO: Record<string, string> = {
  '<1m': '<1 m',
  '1-3m': '1–3 m',
  '3-6m': '3–6 m',
  '6-12m': '6–12 m',
  '>12m': '>1 año',
};

export function Antiguedad({ datos }: { datos: ResumenRh['antiguedad'] }) {
  const { ref, ancho } = useAncho<HTMLDivElement>();
  const [i, setI] = useState<number | null>(null);
  const alto = 220;
  const m = { l: 8, r: 8, t: 22, b: 34 };
  const max = Math.max(1, ...datos.tramos.map((t) => t.personas));
  const banda = (ancho - m.l - m.r) / datos.tramos.length;
  const col = Math.min(56, banda * 0.6);
  const x = (k: number) => m.l + banda * k + banda / 2;
  const h = (v: number) => (v / max) * (alto - m.t - m.b);
  return (
    <figure className="space-y-3">
      <div ref={ref} className="relative" onMouseLeave={() => setI(null)}>
        <svg
          viewBox={`0 0 ${ancho} ${alto}`}
          width="100%"
          height={alto}
          role="img"
          aria-label="Activos por tramo de antigüedad"
        >
          <line x1={m.l} x2={ancho - m.r} y1={alto - m.b} y2={alto - m.b} className={LINEA_REJILLA} />
          {datos.tramos.map((t, k) => (
            <g key={t.clave} onMouseEnter={() => setI(k)} opacity={i === null || i === k ? 1 : 0.5}>
              <rect x={m.l + banda * k} y={m.t} width={banda} height={alto - m.t - m.b} fill="transparent" />
              {t.personas > 0 && (
                <rect
                  x={x(k) - col / 2}
                  y={alto - m.b - h(t.personas)}
                  width={col}
                  height={h(t.personas)}
                  rx={4}
                  fill={AZUL.fuerte}
                />
              )}
              <text
                x={x(k)}
                y={alto - m.b - h(t.personas) - 7}
                textAnchor="middle"
                className="fill-ink text-[12px] font-semibold tabular"
              >
                {t.personas}
              </text>
              <text x={x(k)} y={alto - 14} textAnchor="middle" className={TEXTO_EJE}>
                {banda < 96 ? CORTO[t.clave] : t.etiqueta}
              </text>
            </g>
          ))}
        </svg>
        {i !== null && (
          <Tooltip
            x={x(i)}
            ancho={ancho}
            titulo={datos.tramos[i].etiqueta}
            filas={[
              {
                color: AZUL.fuerte,
                etiqueta: `activos (${porcentaje(datos.conFecha ? datos.tramos[i].personas / datos.conFecha : null)})`,
                valor: numero(datos.tramos[i].personas),
              },
            ]}
          />
        )}
      </div>
      <TablaEquivalente
        resumen="Activos por tramo de antigüedad"
        categorias={datos.tramos.map((t) => ({ clave: t.clave, eje: '', titulo: t.etiqueta }))}
        series={[
          {
            etiqueta: 'Activos',
            color: AZUL.fuerte,
            valores: datos.tramos.map((t) => t.personas),
            formato: numero,
          },
        ]}
      />
    </figure>
  );
}
