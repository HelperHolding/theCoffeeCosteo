'use client';
import { useMemo, useState } from 'react';
import { Banknote, CalendarDays, ReceiptText, RefreshCw, ShoppingBag } from 'lucide-react';
import type { RespuestaRango } from '@/lib/sucursales/contratos';
import { etiquetaOrigen, type FiltroOrigen } from '@/lib/sucursales/metricas';
import { Kpi, Tarjeta, Vacio } from '@/components/portal/piezas';
import { Button } from '@/components/ui/button';
import { ConInfo, type InfoTablero } from '@/components/portal/con-info';
import { BarraApilada, PedidosPorHora, Ranking, Tooltip, tickLimpio } from './graficas';
import { COLOR_ORIGEN, Delta, SERIE_BASE, SERIE_HOY, colorPago } from './colores';
import { AvisosLectura, ErrorCarga, Esqueleto } from './estados';
import { diaMes, dinero, fechaCorta, numero, porcentaje, textoConciliacion, variacionTexto } from './formato';
import { useLectura } from './use-lectura';
import { NetoRappi } from './neto-rappi';
import { NOTA_LINEAS } from './en-vivo';
import { useHojasReporte } from '@/components/portal/reporte-excel';
import { filtrosRango, hojasRango } from './ventas-sucursal-excel';

/** «1–7 dic» o «28 nov – 4 dic»; un solo día, «mié 9 dic». */
export function textoPeriodo(desde: string, hasta: string) {
  if (desde === hasta) return fechaCorta(desde);
  return desde.slice(0, 7) === hasta.slice(0, 7)
    ? `${Number(desde.slice(8))}–${diaMes(hasta)}`
    : `${diaMes(desde)} – ${diaMes(hasta)}`;
}

/**
 * Ventas · En vivo en modo Rango: el periodo elegido (hasta 62 días) contra el periodo anterior del mismo largo.
 * El selector de fechas lo pone En vivo; aquí solo se leen y muestran los datos.
 */
export function VentasRango({
  companyId,
  origen,
  desde,
  hasta,
  selector,
}: {
  companyId: number;
  origen: FiltroOrigen;
  desde: string;
  hasta: string;
  selector: React.ReactNode;
}) {
  const { datos, error, cargando, recargar } = useLectura<RespuestaRango>(
    `/api/sucursales/${companyId}/rango?origen=${origen}&desde=${desde}&hasta=${hasta}`,
  );
  const hojas = useMemo(() => (datos ? hojasRango(datos) : null), [datos]);
  const filtros = useMemo(() => (datos ? filtrosRango(datos) : undefined), [datos]);
  useHojasReporte('ventas-rango', hojas, { filtros, orden: 10 });
  const barra = (
    <div className="placa flex flex-wrap items-center justify-between gap-3 px-3 py-2 text-sm">
      <div className="flex flex-wrap items-center gap-3">
        {selector}
        {datos && (
          <span className="text-muted-foreground" aria-live="polite">
            {numero(datos.periodo.dias)} {datos.periodo.dias === 1 ? 'día' : 'días'}
            {datos.periodo.incluyeHoy ? ', hoy hasta ahora' : ''} · contra{' '}
            {textoPeriodo(datos.base.desde, datos.base.hasta)}
          </span>
        )}
      </div>
      <Button
        variant="outline"
        size="sm"
        onClick={recargar}
        disabled={cargando}
        aria-busy={cargando || undefined}
      >
        <RefreshCw aria-hidden="true" className={cargando ? 'motion-safe:animate-spin' : ''} />
        Actualizar
      </Button>
    </div>
  );
  if (!datos)
    return (
      <div className="space-y-6">
        {barra}
        {error ? <ErrorCarga error={error} alReintentar={recargar} /> : <Esqueleto />}
      </div>
    );

  const d = datos;
  const m = d.sucursal.moneda;
  const anterior = textoPeriodo(d.base.desde, d.base.hasta);
  const elPeriodo = textoPeriodo(d.periodo.desde, d.periodo.hasta);
  const errorPeriodo = d.lecturas.periodo.estado === 'error';
  const nota = (v: number | null) =>
    d.comparativo ? (
      <Delta valor={v} sufijo={`vs ${anterior}`} />
    ) : (
      'Comparativo no disponible: lectura incompleta'
    );
  const diasConVenta = d.porDia.filter((x) => x.pedidos > 0).length;
  const promedioDia = diasConVenta ? Math.round(d.kpis.ventaCent / diasConVenta) : null;
  const info = infoRango(d, elPeriodo, anterior);

  return (
    <div className="space-y-6" aria-busy={cargando}>
      {barra}
      {error && <ErrorCarga error={error} alReintentar={recargar} />}
      <AvisosLectura
        lecturas={[
          { nombre: elPeriodo, info: d.lecturas.periodo },
          { nombre: `Periodo anterior (${anterior})`, info: d.lecturas.base },
        ]}
      />
      {errorPeriodo ? null : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <ConInfo info={info.venta}>
              <Kpi
                etiqueta="Venta cobrada"
                valor={dinero(d.kpis.ventaCent, m, false)}
                icono={Banknote}
                nota={nota(d.comparativo?.venta ?? null)}
              />
            </ConInfo>
            <ConInfo info={info.pedidos}>
              <Kpi
                etiqueta="Pedidos"
                valor={numero(d.kpis.pedidos)}
                icono={ShoppingBag}
                nota={nota(d.comparativo?.pedidos ?? null)}
              />
            </ConInfo>
            <ConInfo info={info.ticket}>
              <Kpi
                etiqueta="Ticket promedio"
                valor={d.kpis.ticketCent === null ? '—' : dinero(d.kpis.ticketCent, m, false)}
                icono={ReceiptText}
                nota={
                  d.kpis.ticketCent === null
                    ? 'Sin pedidos en el periodo'
                    : nota(d.comparativo?.ticket ?? null)
                }
              />
            </ConInfo>
            <ConInfo info={info.promedio}>
              <Kpi
                etiqueta="Venta promedio por día"
                valor={promedioDia === null ? '—' : dinero(promedioDia, m, false)}
                icono={CalendarDays}
                nota={`${numero(diasConVenta)} de ${numero(d.periodo.dias)} días con venta`}
              />
            </ConInfo>
          </div>

          <div className="grid gap-6 xl:grid-cols-2">
            <ConInfo info={info.porDia}>
              <Tarjeta
                titulo="Venta por día"
                descripcion={`${elPeriodo} frente a ${anterior}, día con día. Pasa el cursor para ver cada día.`}
              >
                {d.kpis.pedidos === 0 && !d.porDia.some((x) => x.base?.pedidos) ? (
                  <Vacio titulo="Sin pedidos en el periodo" />
                ) : (
                  <VentaPorDia dias={d.porDia} moneda={m} etiquetaBase={anterior} />
                )}
              </Tarjeta>
            </ConInfo>
            <ConInfo info={info.porHora}>
              <Tarjeta
                titulo="Pedidos por hora"
                descripcion={`Pedidos de todo el periodo sumados por hora, frente a ${anterior}.`}
              >
                {d.kpis.pedidos === 0 && !d.porHora.base ? (
                  <Vacio titulo="Sin pedidos en el periodo" />
                ) : (
                  <PedidosPorHora
                    hoy={d.porHora.periodo}
                    base={d.porHora.base}
                    horaCorte={23}
                    etiquetaBase={anterior}
                    etiquetaHoy="Periodo"
                    moneda={m}
                  />
                )}
              </Tarjeta>
            </ConInfo>
          </div>

          <div className="grid gap-6">
            <ConInfo info={info.top}>
              <Tarjeta
                titulo={`Lo más vendido (${elPeriodo})`}
                descripcion="Por importe atribuible: producto + sus personalizaciones."
              >
                {d.productosTop.length === 0 ? (
                  <Vacio titulo="Sin productos vendidos en el periodo" />
                ) : (
                  <>
                    <Ranking
                      moneda={m}
                      filas={d.productosTop.map((p) => ({
                        clave: p.clave,
                        nombre: p.nombre,
                        importeCent: p.importeCent,
                        lineas: p.lineas,
                        participacion: p.participacion,
                      }))}
                    />
                    <p className="mt-4 text-xs text-muted-foreground">* {NOTA_LINEAS}</p>
                  </>
                )}
              </Tarjeta>
            </ConInfo>
            {origen === 'rappi' ? (
              <NetoRappi kpis={d.kpis} moneda={m} periodo={elPeriodo} />
            ) : (
              <ConInfo info={info.pagos}>
                <Tarjeta
                  titulo="Pagos, origen y descuentos"
                  descripcion="Distribución de lo cobrado en el periodo; no es conciliación bancaria."
                >
                  {d.pagos.length === 0 ? (
                    <p className="text-sm text-muted-foreground">Sin pedidos en el periodo.</p>
                  ) : (
                    <div className="grid gap-8 lg:grid-cols-[3fr_2fr]">
                      <div className="space-y-6">
                        <BarraApilada
                          titulo="Formas de pago"
                          moneda={m}
                          segmentos={d.pagos.map((p) => ({
                            clave: p.metodo,
                            etiqueta: p.etiqueta,
                            color: colorPago(p.metodo),
                            ventaCent: p.ventaCent,
                            pedidos: p.pedidos,
                            participacion: p.participacion,
                          }))}
                        />
                        {d.origen === 'todos' && (
                          <BarraApilada
                            titulo="Origen del pedido"
                            moneda={m}
                            segmentos={d.origenes.map((o) => ({
                              clave: o.origen,
                              etiqueta: etiquetaOrigen[o.origen],
                              color: COLOR_ORIGEN[o.origen],
                              ventaCent: o.ventaCent,
                              pedidos: o.pedidos,
                              participacion: o.participacion,
                            }))}
                          />
                        )}
                      </div>
                      <dl className="grid content-start gap-3 sm:grid-cols-3 lg:grid-cols-1">
                        <div className="rounded-xl bg-crema-soft/60 p-4">
                          <dt className="text-xs font-medium text-ink-2">Descuento otorgado</dt>
                          <dd className="mt-1 font-display text-2xl font-black tabular">
                            {dinero(d.kpis.descuentoCent, m)}
                          </dd>
                        </div>
                        <div className="rounded-xl bg-crema-soft/60 p-4">
                          <dt className="text-xs font-medium text-ink-2">% del precio de lista</dt>
                          <dd className="mt-1 font-display text-2xl font-black tabular">
                            {porcentaje(d.kpis.tasaDescuento)}
                          </dd>
                        </div>
                        <div className="rounded-xl bg-crema-soft/60 p-4">
                          <dt className="text-xs font-medium text-ink-2">Pedidos con descuento</dt>
                          <dd className="mt-1 font-display text-2xl font-black tabular">
                            {numero(d.kpis.pedidosConDescuento)}
                          </dd>
                        </div>
                      </dl>
                    </div>
                  )}
                </Tarjeta>
              </ConInfo>
            )}
          </div>

          <p className="placa px-3 py-2 text-xs text-muted-foreground">
            Periodo {fechaCorta(d.periodo.desde)} a {fechaCorta(d.periodo.hasta)}, hora local (
            {d.sucursal.zona}). Conciliación: venta {dinero(d.conciliacion.ventaCent, m)} · suma de productos{' '}
            {dinero(d.conciliacion.productosCent, m)}
            {textoConciliacion(d.conciliacion, m)}.
          </p>
        </>
      )}
    </div>
  );
}

/** Columnas por día: el periodo (azul) junto al día en la misma posición del periodo anterior (gris). */
function VentaPorDia({
  dias,
  moneda,
  etiquetaBase,
}: {
  dias: RespuestaRango['porDia'];
  moneda: string;
  etiquetaBase: string;
}) {
  const [activo, setActivo] = useState<number | null>(null);
  const hayBase = dias.some((x) => x.base !== null);
  const ticks = tickLimpio(Math.max(1, ...dias.map((x) => Math.max(x.ventaCent, x.base?.ventaCent ?? 0))));
  const max = ticks[2];
  const W = 720;
  const H = 230;
  const M = { izq: 68, der: 8, arr: 12, aba: 28 };
  const slot = (W - M.izq - M.der) / dias.length;
  const ancho = Math.max(2, Math.min(16, (slot - 4) / (hayBase ? 2 : 1)));
  const y = (v: number) => H - M.aba - (v / max) * (H - M.arr - M.aba);
  const centro = (i: number) => M.izq + (i + 0.5) * slot;
  // Rótulos del eje: unos 10 como máximo.
  const cada = Math.ceil(dias.length / 10);
  const columna = (cx: number, v: number) => {
    const top = y(v);
    const bottom = y(0);
    if (bottom - top < 0.5) return '';
    const r = Math.min(3, (bottom - top) / 2, ancho / 2);
    const l = cx - ancho / 2;
    const rr = l + ancho;
    return `M${l},${bottom} L${l},${top + r} Q${l},${top} ${l + r},${top} L${rr - r},${top} Q${rr},${top} ${rr},${top + r} L${rr},${bottom} Z`;
  };
  const mover = (i: number) => setActivo(Math.max(0, Math.min(dias.length - 1, i)));
  return (
    <figure className="space-y-3">
      <div className="relative">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          role="img"
          tabIndex={0}
          aria-label={`Venta por día frente a ${etiquetaBase}. Usa las flechas para recorrer los días; la tabla tiene las cifras.`}
          className="h-auto w-full touch-pan-y rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
          onPointerMove={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            mover(Math.floor((((e.clientX - r.left) / r.width) * W - M.izq) / slot));
          }}
          onPointerLeave={() => setActivo(null)}
          onBlur={() => setActivo(null)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowRight') mover((activo ?? -1) + 1);
            else if (e.key === 'ArrowLeft') mover((activo ?? dias.length) - 1);
            else if (e.key === 'Escape') setActivo(null);
            else return;
            e.preventDefault();
          }}
        >
          {ticks.map((t) => (
            <g key={t}>
              <line
                x1={M.izq}
                x2={W - M.der}
                y1={y(t)}
                y2={y(t)}
                stroke="var(--color-line)"
                strokeWidth={1}
              />
              <text x={M.izq - 8} y={y(t) + 4} textAnchor="end" className="fill-muted-foreground text-[11px]">
                {dinero(t, moneda, false)}
              </text>
            </g>
          ))}
          {dias.map((x, i) => (
            <g key={x.fecha}>
              {activo === i && (
                <rect
                  x={centro(i) - slot / 2}
                  y={M.arr}
                  width={slot}
                  height={H - M.arr - M.aba}
                  fill="var(--color-surface-2)"
                  rx={4}
                />
              )}
              {x.base && (
                <path d={columna(centro(i) - ancho / 2 - 0.5, x.base.ventaCent)} fill={SERIE_BASE} />
              )}
              <path
                d={columna(hayBase ? centro(i) + ancho / 2 + 0.5 : centro(i), x.ventaCent)}
                fill={SERIE_HOY}
              />
              {i % cada === 0 && (
                <text
                  x={centro(i)}
                  y={H - 8}
                  textAnchor="middle"
                  className="fill-muted-foreground text-[11px]"
                >
                  {diaMes(x.fecha).replace('.', '')}
                </text>
              )}
            </g>
          ))}
        </svg>
        {activo !== null && (
          <Tooltip
            x={centro(activo)}
            ancho={W}
            titulo={fechaCorta(dias[activo].fecha)}
            filas={[
              {
                color: SERIE_HOY,
                etiqueta: `${numero(dias[activo].pedidos)} ped.`,
                valor: dinero(dias[activo].ventaCent, moneda, false),
              },
              ...(dias[activo].base
                ? [
                    {
                      color: SERIE_BASE,
                      etiqueta: `${fechaCorta(dias[activo].base!.fecha)} · ${numero(dias[activo].base!.pedidos)} ped.`,
                      valor: dinero(dias[activo].base!.ventaCent, moneda, false),
                    },
                  ]
                : []),
            ]}
          />
        )}
      </div>
      <figcaption className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted-foreground">
        <span className="flex items-center gap-2">
          <span aria-hidden="true" className="size-2.5 rounded-sm" style={{ backgroundColor: SERIE_HOY }} />{' '}
          Periodo
        </span>
        {hayBase && (
          <span className="flex items-center gap-2">
            <span
              aria-hidden="true"
              className="size-2.5 rounded-sm"
              style={{ backgroundColor: SERIE_BASE }}
            />
            {etiquetaBase}
          </span>
        )}
      </figcaption>
      <details className="text-sm">
        <summary className="cursor-pointer font-semibold text-ink-2">Ver como tabla</summary>
        <div className="mt-2 overflow-x-auto">
          <table className="tabla w-full">
            <caption className="sr-only">Venta y pedidos por día</caption>
            <thead>
              <tr>
                <th scope="col">Día</th>
                <th scope="col" className="numero">
                  Pedidos
                </th>
                <th scope="col" className="numero">
                  Venta
                </th>
                {hayBase && (
                  <>
                    <th scope="col">Día anterior</th>
                    <th scope="col" className="numero">
                      Venta anterior
                    </th>
                  </>
                )}
              </tr>
            </thead>
            <tbody>
              {dias.map((x) => (
                <tr key={x.fecha}>
                  <td>{fechaCorta(x.fecha)}</td>
                  <td className="numero">{numero(x.pedidos)}</td>
                  <td className="numero">{dinero(x.ventaCent, moneda)}</td>
                  {hayBase && (
                    <>
                      <td>{x.base ? fechaCorta(x.base.fecha) : '—'}</td>
                      <td className="numero">{x.base ? dinero(x.base.ventaCent, moneda) : '—'}</td>
                    </>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}

/** Textos de los pop-ups del modo Rango. */
function infoRango(d: RespuestaRango, elPeriodo: string, anterior: string): Record<string, InfoTablero> {
  const m = d.sucursal.moneda;
  const b = d.kpisBase;
  const fuente = `API The Coffee, hora local ${d.sucursal.zona}. Días completos${d.periodo.incluyeHoy ? '; hoy hasta ahora' : ''}; el filtro de origen aplica.`;
  const mejor = [...d.porDia].sort((x, y) => y.ventaCent - x.ventaCent)[0];
  const top = d.productosTop[0];
  const pagoTop = [...d.pagos].sort((x, y) => y.ventaCent - x.ventaCent)[0];
  return {
    venta: {
      titulo: 'Venta cobrada',
      mide: `Lo que la sucursal cobró del ${elPeriodo}, ya con descuentos aplicados.`,
      cifras: [
        { etiqueta: elPeriodo, valor: dinero(d.kpis.ventaCent, m) },
        { etiqueta: anterior, valor: b ? dinero(b.ventaCent, m) : 'Sin lectura' },
        { etiqueta: 'Diferencia', valor: d.comparativo ? variacionTexto(d.comparativo.venta) : '—' },
        { etiqueta: 'Descuento otorgado', valor: dinero(d.kpis.descuentoCent, m) },
      ],
      calculo: `Suma del importe cobrado de cada pedido del periodo, comparada con los mismos días justo antes (${anterior}). ${fuente}`,
    },
    pedidos: {
      titulo: 'Pedidos',
      mide: 'Cuántos pedidos se cobraron en el periodo. Cada pedido cuenta una vez.',
      cifras: [
        { etiqueta: elPeriodo, valor: numero(d.kpis.pedidos) },
        { etiqueta: anterior, valor: b ? numero(b.pedidos) : 'Sin lectura' },
        { etiqueta: 'Diferencia', valor: d.comparativo ? variacionTexto(d.comparativo.pedidos) : '—' },
      ],
      calculo: fuente,
    },
    ticket: {
      titulo: 'Ticket promedio',
      mide: 'Lo que deja en promedio cada pedido del periodo.',
      cifras: [
        { etiqueta: elPeriodo, valor: d.kpis.ticketCent === null ? '—' : dinero(d.kpis.ticketCent, m) },
        { etiqueta: anterior, valor: b?.ticketCent ? dinero(b.ticketCent, m) : 'Sin lectura' },
      ],
      calculo: `Venta cobrada ÷ pedidos. ${fuente}`,
    },
    promedio: {
      titulo: 'Venta promedio por día',
      mide: 'Venta del periodo repartida entre los días que tuvieron venta (un día cerrado no baja el promedio).',
      cifras: [
        {
          etiqueta: 'Mejor día',
          valor: mejor?.pedidos ? `${fechaCorta(mejor.fecha)} · ${dinero(mejor.ventaCent, m)}` : '—',
        },
      ],
      calculo: `Venta cobrada ÷ días con al menos un pedido. ${fuente}`,
    },
    porDia: {
      titulo: 'Venta por día',
      mide: `Cómo se repartió la venta del ${elPeriodo}, día por día, junto al día en la misma posición del ${anterior}.`,
      cifras: [],
      calculo: `Cada columna es la venta cobrada del día. ${fuente}`,
    },
    porHora: {
      titulo: 'Pedidos por hora',
      mide: 'En qué horas entran más pedidos, sumando todos los días del periodo.',
      cifras: [],
      calculo: 'Pedidos agrupados por la hora en que se cobraron. Sirve para planear turnos y producción.',
    },
    top: {
      titulo: 'Lo más vendido',
      mide: 'Los 10 productos que más dinero dejaron en el periodo, contando sus personalizaciones.',
      cifras: top
        ? [
            { etiqueta: 'Primer lugar', valor: top.nombre },
            { etiqueta: 'Importe', valor: dinero(top.importeCent, m) },
          ]
        : [],
      calculo: `Importe atribuible a cada producto: su precio más sus extras. ${NOTA_LINEAS}`,
    },
    pagos: {
      titulo: 'Pagos, origen y descuentos',
      mide: 'Cómo se repartió lo cobrado del periodo entre formas de pago y orígenes, y cuánto se descontó.',
      cifras: [
        {
          etiqueta: 'Forma de pago principal',
          valor: pagoTop ? `${pagoTop.etiqueta} · ${porcentaje(pagoTop.participacion)}` : '—',
        },
        { etiqueta: 'Pedidos con descuento', valor: numero(d.kpis.pedidosConDescuento) },
      ],
      calculo: 'Es la distribución de lo cobrado en el punto de venta; no es conciliación bancaria.',
    },
  };
}
