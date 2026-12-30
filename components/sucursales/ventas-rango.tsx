'use client';
import { useMemo, useState } from 'react';
import { Banknote, CalendarDays, ReceiptText, RefreshCw, ShoppingBag } from 'lucide-react';
import type { RespuestaRango } from '@/lib/sucursales/contratos';
import { etiquetaOrigen, type FiltroOrigen } from '@/lib/sucursales/metricas';
import type { IdRapido } from '@/lib/sucursales/periodo-rapido';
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

/** «1–7 dic» o «28 nov – 4 dic»; un solo día, «mié 9 dic». `conAnio`: «1 ene – 29 dic 2025». */
export function textoPeriodo(desde: string, hasta: string, conAnio = false) {
  const anio = conAnio ? ` ${hasta.slice(0, 4)}` : '';
  if (desde === hasta) return `${fechaCorta(desde)}${anio}`;
  return desde.slice(0, 7) === hasta.slice(0, 7)
    ? `${Number(desde.slice(8))}–${diaMes(hasta)}${anio}`
    : `${diaMes(desde)} – ${diaMes(hasta)}${anio}`;
}

/** Por qué un periodo de calendario no tiene comparación. */
function textoSinBase(s: NonNullable<NonNullable<RespuestaRango['rapido']>['sinBase']>) {
  if (s.motivo === 'primer-dia') return 'Mañana habrá días cerrados para comparar';
  const f = `${diaMes(s.fecha)} ${s.fecha.slice(0, 4)}`;
  return s.motivo === 'apertura'
    ? `Sin comparación: la sucursal abrió el ${f}`
    : `Sin comparación: hay ventas guardadas desde el ${f}`;
}

const nombreMes = (mes: string, largo = false) =>
  new Intl.DateTimeFormat('es-MX', {
    month: largo ? 'long' : 'short',
    ...(largo ? { year: 'numeric' } : {}),
    timeZone: 'UTC',
  }).format(new Date(`${mes}-15T12:00:00Z`));

/**
 * Ventas · En vivo de varios días: un rango elegido (hasta 62 días) contra el periodo anterior del mismo largo, o un
 * periodo de calendario (Esta semana, Este mes, Mes anterior, Este año) contra los mismos días del anterior. El selector
 * lo pone En vivo; aquí solo se leen y muestran los datos.
 */
export function VentasRango({
  companyId,
  origen,
  consulta,
  selector,
}: {
  companyId: number;
  origen: FiltroOrigen;
  consulta: { desde: string; hasta: string } | { rapido: IdRapido };
  selector: React.ReactNode;
}) {
  const { datos, error, cargando, recargar } = useLectura<RespuestaRango>(
    'rapido' in consulta
      ? `/api/sucursales/${companyId}/periodo?origen=${origen}&p=${consulta.rapido}`
      : `/api/sucursales/${companyId}/rango?origen=${origen}&desde=${consulta.desde}&hasta=${consulta.hasta}`,
  );
  const hojas = useMemo(() => (datos ? hojasRango(datos) : null), [datos]);
  const filtros = useMemo(() => (datos ? filtrosRango(datos) : undefined), [datos]);
  useHojasReporte('ventas-rango', hojas, { filtros, orden: 10 });
  const barra = (
    <div className="placa flex flex-wrap items-center justify-between gap-3 px-3 py-2 text-sm">
      <div className="flex min-w-0 flex-wrap items-center gap-3">
        {selector}
        {datos && (
          <span className="text-muted-foreground" aria-live="polite">
            {datos.rapido && `${textoPeriodo(datos.periodo.desde, datos.periodo.hasta)} · `}
            {numero(datos.periodo.dias)} {datos.periodo.dias === 1 ? 'día' : 'días'}
            {datos.periodo.incluyeHoy ? ', hoy hasta ahora' : ''}
            {!datos.rapido?.sinBase &&
              ` · contra ${textoPeriodo(datos.base.desde, datos.base.hasta, datos.rapido?.id === 'anio')}`}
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
  const rapido = d.rapido;
  const anterior = textoPeriodo(d.base.desde, d.base.hasta, rapido?.id === 'anio');
  const elPeriodo = textoPeriodo(d.periodo.desde, d.periodo.hasta);
  const errorPeriodo = d.lecturas.periodo.estado === 'error';
  const nota = (v: number | null) =>
    rapido?.sinBase ? (
      textoSinBase(rapido.sinBase)
    ) : d.comparativo ? (
      <Delta valor={v} sufijo={`vs ${anterior}`} />
    ) : (
      'Comparativo no disponible: lectura incompleta'
    );
  const diasConVenta = d.porDia.filter((x) => x.pedidos > 0).length;
  const porMes = rapido?.porMes ?? null;
  const mesConBase = porMes?.some((x) => x.base) ?? false;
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
                titulo={porMes ? 'Venta por mes' : 'Venta por día'}
                descripcion={
                  porMes
                    ? `${elPeriodo}, mes por mes${mesConBase ? ', frente a los mismos días cerrados del año anterior' : ''}. Pasa el cursor para ver cada mes.`
                    : `${elPeriodo}${rapido?.sinBase ? '' : ` frente a ${anterior}`}, día con día. Pasa el cursor para ver cada día.`
                }
              >
                {d.kpis.pedidos === 0 && !d.porDia.some((x) => x.base?.pedidos) ? (
                  <Vacio titulo="Sin pedidos en el periodo" />
                ) : (
                  <VentaPorTramo
                    filas={
                      porMes
                        ? porMes.map((x) => ({
                            clave: x.mes,
                            eje: nombreMes(x.mes).replace('.', ''),
                            titulo: `${nombreMes(x.mes, true)}${x.sinLeer ? ` (${x.sinLeer} ${x.sinLeer === 1 ? 'día' : 'días'} sin lectura)` : ''}`,
                            pedidos: x.pedidos,
                            ventaCent: x.ventaCent,
                            base: x.base && {
                              titulo: textoPeriodo(x.base.desde, x.base.hasta, true),
                              pedidos: x.base.pedidos,
                              ventaCent: x.base.ventaCent,
                            },
                          }))
                        : d.porDia.map((x) => ({
                            clave: x.fecha,
                            eje: diaMes(x.fecha).replace('.', ''),
                            titulo: fechaCorta(x.fecha),
                            pedidos: x.pedidos,
                            ventaCent: x.ventaCent,
                            sinLectura: x.incompleto === 'sin-lectura',
                            base: x.base && { ...x.base, titulo: fechaCorta(x.base.fecha) },
                          }))
                    }
                    unidad={porMes ? 'mes' : 'día'}
                    moneda={m}
                    etiquetaBase={porMes ? 'Año anterior' : anterior}
                  />
                )}
              </Tarjeta>
            </ConInfo>
            <ConInfo info={info.porHora}>
              <Tarjeta
                titulo="Pedidos por hora"
                descripcion={`Pedidos de todo el periodo sumados por hora${rapido?.sinBase ? '' : `, frente a ${anterior}`}.`}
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
              // El Rappi de Zoho no trae descuentos: con él no hay venta completa que mostrar.
              !rapido?.rappiZohoHasta && (
                <NetoRappi kpis={d.kpis} moneda={m} periodo={elPeriodo} sinDetalle={!!rapido} />
              )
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
                        {rapido?.rappiZohoHasta ? (
                          <div className="rounded-xl bg-crema-soft/60 p-4">
                            <dt className="text-xs font-medium text-ink-2">Descuento otorgado</dt>
                            <dd className="mt-1 text-sm text-ink-2">
                              Sin dato: el Rappi de Zoho no trae descuentos. Con el filtro Mostrador o App sí
                              se ven.
                            </dd>
                          </div>
                        ) : (
                          <>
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
                          </>
                        )}
                        {!rapido && (
                          <div className="rounded-xl bg-crema-soft/60 p-4">
                            <dt className="text-xs font-medium text-ink-2">Pedidos con descuento</dt>
                            <dd className="mt-1 font-display text-2xl font-black tabular">
                              {numero(d.kpis.pedidosConDescuento)}
                            </dd>
                          </div>
                        )}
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
            {rapido
              ? d.conciliacion.soloRedondeo
                ? ' ✓'
                : ` · diferencia ${dinero(d.conciliacion.diferenciaCent, m)}`
              : textoConciliacion(d.conciliacion, m)}
            .
            {rapido &&
              ` Días cerrados: guardados por el portal${d.periodo.incluyeHoy ? '; hoy: API The Coffee' : ''}.`}
            {rapido?.rappiZohoHasta &&
              ` Rappi hasta el ${diaMes(rapido.rappiZohoHasta)} ${rapido.rappiZohoHasta.slice(0, 4)}: Zoho Analytics, sin desglose de descuentos.`}
          </p>
        </>
      )}
    </div>
  );
}

interface FilaTramo {
  clave: string;
  /** Rótulo del eje y del recuadro. */
  eje: string;
  titulo: string;
  pedidos: number;
  ventaCent: number;
  /** No se pudo leer: va sin columna y dice «Sin lectura», no $0. */
  sinLectura?: boolean;
  base: { titulo: string; pedidos: number; ventaCent: number } | null;
}

/** Columnas por día o por mes: el periodo (azul) junto a su par del periodo anterior (gris). */
function VentaPorTramo({
  filas: dias,
  unidad,
  moneda,
  etiquetaBase,
}: {
  filas: FilaTramo[];
  unidad: 'día' | 'mes';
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
  // Rótulos del eje: unos 10 como máximo (los 12 meses caben).
  const cada = Math.ceil(dias.length / (unidad === 'mes' ? 12 : 10));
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
          aria-label={`Venta por ${unidad}${hayBase ? ` frente a ${etiquetaBase}` : ''}. Usa las flechas para recorrer ${unidad === 'mes' ? 'los meses' : 'los días'}; la tabla tiene las cifras.`}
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
            <g key={x.clave}>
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
                  {x.eje}
                </text>
              )}
            </g>
          ))}
        </svg>
        {activo !== null && (
          <Tooltip
            x={centro(activo)}
            ancho={W}
            titulo={dias[activo].titulo}
            filas={[
              {
                color: SERIE_HOY,
                etiqueta: dias[activo].sinLectura ? 'Sin lectura' : `${numero(dias[activo].pedidos)} ped.`,
                valor: dias[activo].sinLectura ? '—' : dinero(dias[activo].ventaCent, moneda, false),
              },
              ...(dias[activo].base
                ? [
                    {
                      color: SERIE_BASE,
                      etiqueta: `${dias[activo].base!.titulo} · ${numero(dias[activo].base!.pedidos)} ped.`,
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
            <caption className="sr-only">Venta y pedidos por {unidad}</caption>
            <thead>
              <tr>
                <th scope="col">{unidad === 'mes' ? 'Mes' : 'Día'}</th>
                <th scope="col" className="numero">
                  Pedidos
                </th>
                <th scope="col" className="numero">
                  Venta
                </th>
                {hayBase && (
                  <>
                    <th scope="col">{unidad === 'mes' ? 'Año anterior' : 'Día anterior'}</th>
                    <th scope="col" className="numero">
                      Venta anterior
                    </th>
                  </>
                )}
              </tr>
            </thead>
            <tbody>
              {dias.map((x) => (
                <tr key={x.clave}>
                  <td>{x.titulo}</td>
                  <td className="numero">{x.sinLectura ? '—' : numero(x.pedidos)}</td>
                  <td className="numero">{x.sinLectura ? 'Sin lectura' : dinero(x.ventaCent, moneda)}</td>
                  {hayBase && (
                    <>
                      <td>{x.base ? x.base.titulo : '—'}</td>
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
  const r = d.rapido;
  const sinBase = r?.sinBase ? textoSinBase(r.sinBase) : null;
  const fuente = r
    ? `Días cerrados: lo que el portal guardó de la API The Coffee y de Rappi${d.periodo.incluyeHoy ? '; hoy, leído de la API hasta ahora' : ''}. Hora local ${d.sucursal.zona}; el filtro de origen aplica.`
    : `API The Coffee, hora local ${d.sucursal.zona}. Días completos${d.periodo.incluyeHoy ? '; hoy hasta ahora' : ''}; el filtro de origen aplica.`;
  const contra = !r
    ? `comparada con los mismos días justo antes (${anterior})`
    : sinBase
      ? 'sin comparación en este periodo'
      : r.id === 'anio'
        ? `comparada con los mismos días cerrados del año anterior (${anterior}); hoy no entra en el cambio`
        : r.id === 'mes-anterior'
          ? `comparada con el mes completo previo (${anterior})`
          : r.comparable && r.comparable.hasta < d.periodo.hasta
            ? `el cambio compara ${textoPeriodo(r.comparable.desde, r.comparable.hasta)} con ${anterior}, porque el mes anterior fue más corto`
            : `comparada con los mismos días ${r.id === 'semana' ? 'de la semana' : 'del mes'} anterior (${anterior}), hasta la misma hora`;
  // Sin periodo anterior no falta ninguna lectura: la ficha da el motivo, como la tarjeta.
  const comparacion = (valor: string | null, cambio?: number | null) =>
    sinBase
      ? [{ etiqueta: 'Comparación', valor: sinBase.replace('Sin comparación: ', '') }]
      : [
          { etiqueta: anterior, valor: valor ?? 'Sin lectura' },
          ...(cambio === undefined
            ? []
            : [{ etiqueta: 'Diferencia', valor: d.comparativo ? variacionTexto(cambio) : '—' }]),
        ];
  const mejor = [...d.porDia].sort((x, y) => y.ventaCent - x.ventaCent)[0];
  const top = d.productosTop[0];
  const pagoTop = [...d.pagos].sort((x, y) => y.ventaCent - x.ventaCent)[0];
  return {
    venta: {
      titulo: 'Venta cobrada',
      mide: `Lo que la sucursal cobró del ${elPeriodo}, ya con descuentos aplicados.`,
      cifras: [
        { etiqueta: elPeriodo, valor: dinero(d.kpis.ventaCent, m) },
        ...comparacion(b && dinero(b.ventaCent, m), d.comparativo?.venta ?? null),
        ...(r?.rappiZohoHasta
          ? []
          : [{ etiqueta: 'Descuento otorgado', valor: dinero(d.kpis.descuentoCent, m) }]),
      ],
      calculo: `Suma del importe cobrado de cada pedido del periodo, ${contra}. ${fuente}`,
    },
    pedidos: {
      titulo: 'Pedidos',
      mide: 'Cuántos pedidos se cobraron en el periodo. Cada pedido cuenta una vez.',
      cifras: [
        { etiqueta: elPeriodo, valor: numero(d.kpis.pedidos) },
        ...comparacion(b && numero(b.pedidos), d.comparativo?.pedidos ?? null),
      ],
      calculo: r ? `Cuenta de pedidos del periodo, ${contra}. ${fuente}` : fuente,
    },
    ticket: {
      titulo: 'Ticket promedio',
      mide: 'Lo que deja en promedio cada pedido del periodo.',
      cifras: [
        { etiqueta: elPeriodo, valor: d.kpis.ticketCent === null ? '—' : dinero(d.kpis.ticketCent, m) },
        ...comparacion(b?.ticketCent ? dinero(b.ticketCent, m) : null),
      ],
      calculo: `Venta cobrada ÷ pedidos${r ? `, ${contra}` : ''}. ${fuente}`,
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
    porDia: r?.porMes
      ? {
          titulo: 'Venta por mes',
          mide: 'Cómo va la venta del año, mes por mes, junto al mismo mes del año anterior cuando está guardado.',
          cifras: [],
          calculo: `Cada columna es la venta cobrada del mes; la del mes en curso llega hasta ahora y su par del año anterior, hasta ayer. ${fuente}`,
        }
      : {
          titulo: 'Venta por día',
          mide: `Cómo se repartió la venta del ${elPeriodo}, día por día${sinBase ? '' : `, junto al día en la misma posición del ${anterior}`}.`,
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
        ...(r ? [] : [{ etiqueta: 'Pedidos con descuento', valor: numero(d.kpis.pedidosConDescuento) }]),
      ],
      calculo: 'Es la distribución de lo cobrado en el punto de venta; no es conciliación bancaria.',
    },
  };
}
