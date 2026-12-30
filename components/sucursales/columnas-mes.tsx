'use client';
import { useState } from 'react';
import { escala, margenDerecho, useAncho } from './graficas-mexico';
import { Tooltip } from './graficas';

const REJILLA = 'var(--color-line)';

export interface ParteColumna {
  color: string;
  etiqueta: string;
  valor: number;
}
export interface Columna {
  clave: string;
  etiqueta: string;
  /** De abajo hacia arriba. */
  partes: ParteColumna[];
  /** Raya de referencia (la meta). */
  marca?: number | null;
  /** Texto bajo la etiqueta: un cambio (▲▼) o un porcentaje. */
  delta?: number | null;
  nota?: string | null;
  /** Renglones extra del detalle. */
  extra?: { etiqueta: string; valor: string }[];
}

/**
 * Columnas por mes o por día de la semana, sencillas o apiladas, con el valor arriba y el detalle al pasar el cursor o el
 * foco. Hermana de SemanasApiladas (misma escala, rejilla y etiquetas) para lo que no es venta por origen.
 */
export function ColumnasMes({
  columnas,
  titulo,
  formato,
  corto,
  nombreMarca = 'meta',
}: {
  columnas: Columna[];
  /** Nombre de la gráfica para lectores de pantalla. */
  titulo: string;
  formato: (v: number) => string;
  /** Formato del eje y de la etiqueta de cada columna. */
  corto: (v: number) => string;
  nombreMarca?: string;
}) {
  const [ref, W] = useAncho<HTMLDivElement>();
  const [activa, setActiva] = useState<number | null>(null);
  const H = 272;
  // La etiqueta de la última columna va centrada en ella: con columnas angostas necesita margen a la derecha.
  const M = { izq: 50, der: margenDerecho(W - 50, columnas.length), arr: 26, aba: 44 };
  const total = (c: Columna) => c.partes.reduce((a, p) => a + p.valor, 0);
  const { tope, marcas } = escala(Math.max(0, ...columnas.flatMap((c) => [total(c), c.marca ?? 0])));
  const banda = Math.max(1, W - M.izq - M.der) / Math.max(1, columnas.length);
  const x = (i: number) => M.izq + i * banda;
  const y = (v: number) => H - M.aba - (v / tope) * (H - M.arr - M.aba);
  const cada = Math.max(1, Math.ceil(50 / banda));
  const visible = (i: number) => (columnas.length - 1 - i) % cada === 0;
  const c = activa === null ? null : columnas[activa];
  return (
    <div ref={ref} className="relative" style={{ height: H }}>
      {W > 0 && (
        <svg width={W} height={H} role="group" aria-label={titulo} className="block">
          {marcas.map((v) => (
            <g key={v}>
              <line
                x1={M.izq}
                x2={W - M.der}
                y1={y(v)}
                y2={y(v)}
                stroke={REJILLA}
                strokeDasharray={v ? '2 4' : undefined}
              />
              <text
                x={M.izq - 6}
                y={y(v) + 4}
                textAnchor="end"
                className="fill-muted-foreground text-[11px] tabular"
              >
                {corto(v)}
              </text>
            </g>
          ))}
          {columnas.map((col, i) => {
            const cx = x(i) + banda / 2;
            const w = Math.min(56, Math.max(6, banda * 0.62));
            const t = total(col);
            const arriba = Math.min(y(t), col.marca ? y(col.marca) : Infinity);
            let acumulado = 0;
            const delta = col.nota ? null : (col.delta ?? null);
            return (
              <g
                key={col.clave}
                tabIndex={0}
                role="img"
                aria-label={[
                  `${col.etiqueta}: ${formato(t)}`,
                  ...(col.partes.length > 1
                    ? col.partes.map((p) => `${p.etiqueta} ${formato(p.valor)}`)
                    : []),
                  ...(col.marca ? [`${nombreMarca} ${formato(col.marca)}`] : []),
                  ...(col.extra ?? []).map((e) => `${e.valor} ${e.etiqueta}`),
                ].join(', ')}
                onPointerEnter={() => setActiva(i)}
                onPointerLeave={() => setActiva(null)}
                onFocus={() => setActiva(i)}
                onBlur={() => setActiva(null)}
                className="outline-none"
              >
                <rect
                  x={x(i)}
                  y={M.arr}
                  width={banda}
                  height={H - M.arr - M.aba}
                  fill={activa === i ? 'var(--color-surface-2)' : 'transparent'}
                  rx={6}
                />
                {col.partes.map((p) => {
                  if (p.valor <= 0) return null;
                  const y0 = y(acumulado);
                  const primero = acumulado === 0;
                  acumulado += p.valor;
                  const y1 = y(acumulado);
                  return (
                    <rect
                      key={p.etiqueta}
                      className="mx-columna"
                      style={{ '--i': i } as React.CSSProperties}
                      x={cx - w / 2}
                      y={y1}
                      width={w}
                      height={Math.max(0, y0 - y1 - (primero ? 0 : 2))}
                      fill={p.color}
                    />
                  );
                })}
                {col.marca ? (
                  <line
                    x1={cx - w / 2 - 5}
                    x2={cx + w / 2 + 5}
                    y1={y(col.marca)}
                    y2={y(col.marca)}
                    stroke="var(--color-ink)"
                    strokeWidth={2}
                  />
                ) : null}
                {visible(i) && (
                  <>
                    <text
                      x={cx}
                      y={arriba - 6}
                      textAnchor="middle"
                      className="fill-ink text-[11px] font-semibold tabular"
                    >
                      {corto(t)}
                    </text>
                    <text
                      x={cx}
                      y={H - M.aba + 16}
                      textAnchor="middle"
                      className="fill-muted-foreground text-[11px]"
                    >
                      {col.etiqueta}
                    </text>
                    {(col.nota || delta !== null) && (
                      <text
                        x={cx}
                        y={H - M.aba + 32}
                        textAnchor="middle"
                        className="fill-ink-2 text-[11px] font-semibold tabular"
                      >
                        {delta === null ? (
                          col.nota
                        ) : (
                          <>
                            <tspan className={delta >= 0 ? 'fill-ok' : 'fill-bad'}>
                              {delta >= 0 ? '▲' : '▼'}
                            </tspan>
                            <tspan> {Math.abs(delta * 100).toFixed(1)} %</tspan>
                          </>
                        )}
                      </text>
                    )}
                  </>
                )}
              </g>
            );
          })}
        </svg>
      )}
      {c && activa !== null && W > 0 && (
        <Tooltip
          x={x(activa) + banda / 2}
          ancho={W}
          titulo={c.etiqueta}
          filas={[
            ...c.partes.map((p) => ({ color: p.color, etiqueta: p.etiqueta, valor: formato(p.valor) })),
            ...(c.partes.length > 1
              ? [{ color: 'var(--color-ink-2)', etiqueta: 'total', valor: formato(total(c)) }]
              : []),
            ...(c.marca
              ? [{ color: 'var(--color-ink)', etiqueta: nombreMarca, valor: formato(c.marca) }]
              : []),
            ...(c.extra ?? []).map((e) => ({ color: 'transparent', ...e })),
          ]}
        />
      )}
    </div>
  );
}
