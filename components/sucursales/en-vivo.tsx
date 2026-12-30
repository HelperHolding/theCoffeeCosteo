'use client';
import { useEffect, useMemo, useState } from 'react';
import {
  Banknote,
  Clock,
  Info,
  ReceiptText,
  RefreshCw,
  ShoppingBag,
  TrendingDown,
  TrendingUp,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { PedidoVista, RespuestaVivo } from '@/lib/sucursales/contratos';
import { etiquetaOrigen, type FiltroOrigen } from '@/lib/sucursales/metricas';
import { diasEntre, enZona, fechaValida, frescura, sumarDias, type Frescura } from '@/lib/sucursales/tiempo';
import { DIAS_MAXIMOS } from '@/lib/sucursales/periodo';
import { PERIODOS_RAPIDOS, esRapido, type IdRapido } from '@/lib/sucursales/periodo-rapido';
import { claseCampo } from '@/lib/crm/formato';
import { Segmentos } from '@/components/ui/segmentos';
import { Kpi, Tarjeta, Vacio } from '@/components/portal/piezas';
import { Button } from '@/components/ui/button';
import { ConInfo, type InfoTablero } from '@/components/portal/con-info';
import { BarraApilada, CurvaAcumulada, PedidosPorHora, Ranking } from './graficas';
import { COLOR_ORIGEN, Delta, Etiqueta, SERIE_HOY, colorPago } from './colores';
import { DetallePedido } from './detalle-pedido';
import { BotonEtiqueta } from './etiqueta';
import { AvisosLectura, ErrorCarga, Esqueleto } from './estados';
import {
  diaMes,
  dinero,
  fechaCorta,
  fechaLarga,
  hace,
  horaDe,
  numero,
  porcentaje,
  textoConciliacion,
  variacionTexto,
} from './formato';
import { REFRESCO_POS_MS, useLectura } from './use-lectura';
import { useSonidoVentas } from './sonido-ventas';
import { NetoRappi } from './neto-rappi';
import { VentasRango } from './ventas-rango';
import { useHojasReporte } from '@/components/portal/reporte-excel';
import { filtrosVivo, hojasVivo } from './ventas-sucursal-excel';

export const NOTA_LINEAS =
  'Líneas de producto. Unidades = estimación: una línea por unidad; pendiente de confirmar.';

const textoFrescura: Record<Frescura, { texto: string; clase: string }> = {
  actualizado: { texto: 'En vivo', clase: 'bg-ok-soft text-ok' },
  pendiente: { texto: 'Actualización pendiente', clase: 'bg-warn-soft text-warn' },
  retrasado: { texto: 'Datos retrasados', clase: 'bg-bad-soft text-bad' },
  error: { texto: 'Sin conexión con la API', clase: 'bg-bad-soft text-bad' },
};

const tonos = {
  ok: { clase: 'border-ok bg-ok-soft/50', icon: 'text-ok', icono: TrendingUp },
  bajo: { clase: 'border-warn bg-warn-soft/60', icon: 'text-warn', icono: TrendingDown },
  neutro: { clase: 'border-crema bg-crema-soft/50', icon: 'text-crema-strong', icono: Info },
};

/** Reloj que avanza cada 15 s para recalcular "hace N min" y la frescura sin pedir datos. */
function useReloj(ms = 15_000) {
  const [ahora, setAhora] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setAhora(Date.now()), ms);
    return () => window.clearInterval(id);
  }, [ms]);
  return ahora;
}

/** Día elegido en la URL (?dia=AAAA-MM-DD): sobrevive al cambio de origen, que vuelve a montar la pestaña. */
function diaDeUrl(hoy: string, minimo: string | undefined) {
  if (typeof window === 'undefined') return hoy;
  const d = new URLSearchParams(window.location.search).get('dia');
  return d && fechaValida(d) && d < hoy && (minimo === undefined || d >= minimo) ? d : hoy;
}
function guardarDiaEnUrl(dia: string, hoy: string) {
  const params = new URLSearchParams(window.location.search);
  if (dia === hoy) params.delete('dia');
  else params.set('dia', dia);
  const s = params.toString();
  window.history.replaceState(null, '', `${window.location.pathname}${s ? `?${s}` : ''}`);
}

/**
 * Rango elegido en la URL (?rdesde&rhasta; desde/hasta ya son del periodo compartido de Productos y Costeo). Válido:
 * fechas reales, sin futuro, en orden y de hasta 62 días; si no, null (el modo de un día).
 */
function rangoDeUrl(hoy: string): { desde: string; hasta: string } | null {
  if (typeof window === 'undefined') return null;
  const q = new URLSearchParams(window.location.search);
  const d = q.get('rdesde');
  const h = q.get('rhasta');
  if (!d || !h || !fechaValida(d) || !fechaValida(h) || d > h || h > hoy) return null;
  return diasEntre(d, h) < DIAS_MAXIMOS ? { desde: d, hasta: h } : null;
}
function guardarRangoEnUrl(r: { desde: string; hasta: string } | null) {
  const params = new URLSearchParams(window.location.search);
  params.delete('rdesde');
  params.delete('rhasta');
  if (r) {
    params.set('rdesde', r.desde);
    params.set('rhasta', r.hasta);
  }
  const s = params.toString();
  window.history.replaceState(null, '', `${window.location.pathname}${s ? `?${s}` : ''}`);
}

/** Esta semana, Este mes, Mes anterior o Este año en la URL (?tramo=mes): el enlace abre siempre el periodo al día. */
function rapidoDeUrl(): IdRapido | null {
  if (typeof window === 'undefined') return null;
  const t = new URLSearchParams(window.location.search).get('tramo');
  return esRapido(t) ? t : null;
}
function guardarRapidoEnUrl(id: IdRapido | null) {
  const params = new URLSearchParams(window.location.search);
  if (id) params.set('tramo', id);
  else params.delete('tramo');
  const s = params.toString();
  window.history.replaceState(null, '', `${window.location.pathname}${s ? `?${s}` : ''}`);
}

/**
 * Campo de fecha que no aplica fechas a medio escribir: al teclear el año, el navegador reporta 0002-…, 0020-… y
 * 0202-… antes de 2025-…; solo una fecha completa de 19xx o 20xx llega a `alElegir`. Lo tecleado se queda en el campo
 * mientras tanto y, al salir, vuelve al valor aplicado.
 */
function CampoFecha({
  etiqueta,
  valor,
  min,
  max,
  alElegir,
}: {
  etiqueta: string;
  valor: string;
  min?: string;
  max: string;
  alElegir: (v: string) => void;
}) {
  const [borrador, setBorrador] = useState({ de: valor, texto: valor });
  // Si el valor aplicado cambia por fuera (recorte a 62 días, otro modo), el campo muestra el nuevo.
  const texto = borrador.de === valor ? borrador.texto : valor;
  return (
    <label className="text-sm">
      <span className="sr-only">{etiqueta}</span>
      <input
        type="date"
        value={texto}
        min={min}
        max={max}
        onChange={(e) => {
          const v = e.target.value;
          setBorrador({ de: valor, texto: v });
          if (/^(19|20)\d{2}-\d{2}-\d{2}$/.test(v) && fechaValida(v)) alElegir(v);
        }}
        onBlur={() => setBorrador({ de: valor, texto: valor })}
        className={`${claseCampo} w-40`}
      />
    </label>
  );
}

export function EnVivo({
  companyId,
  origen,
  base: api = '/api/sucursales',
  zona = 'America/Mexico_City',
  diasAtras,
}: {
  companyId: number;
  origen: FiltroOrigen;
  /** Prefijo de la API (Franquiciatarios usa la suya, sin neto ni costos). */
  base?: string;
  /** Zona de la sucursal: decide qué día es «hoy» en el selector de día. */
  zona?: string;
  /** Solo hoy y los N−1 días anteriores (Franquiciatarios: 7). Sin valor, cualquier día pasado. */
  diasAtras?: number;
}) {
  const hoyFecha = enZona(new Date(), zona).fecha;
  const ayer = sumarDias(hoyFecha, -1);
  const minimo = diasAtras ? sumarDias(hoyFecha, -(diasAtras - 1)) : undefined;
  const [dia, setDia] = useState(() => diaDeUrl(hoyFecha, minimo));
  // «Otro día» abre el calendario aunque el día elegido sea hoy o ayer.
  const [otroDia, setOtroDia] = useState(false);
  // Rango de fechas: solo Sucursales (Franquiciatarios limita a 7 días y usa su propia API, sin ruta de rango).
  const conRango = api === '/api/sucursales' && diasAtras === undefined;
  const [rapido, setRapido] = useState(() => (conRango ? rapidoDeUrl() : null));
  const [rango, setRango] = useState(() => (conRango && !rapido ? rangoDeUrl(hoyFecha) : null));
  const elegirRapido = (id: IdRapido | null) => {
    setRapido(id);
    guardarRapidoEnUrl(id);
  };
  /** Rango o periodo de calendario: los pinta VentasRango, no la vista de un día. */
  const deVariosDias = !!rango || !!rapido;
  const elegirRango = (r: { desde: string; hasta: string } | null) => {
    if (r) {
      if (!fechaValida(r.desde) || !fechaValida(r.hasta)) return;
      const [a, b0] = r.desde <= r.hasta ? [r.desde, r.hasta] : [r.hasta, r.desde];
      const b = b0 > hoyFecha ? hoyFecha : b0;
      // Más de 62 días: se recorta desde la fecha final, como el selector de periodo.
      r = { desde: diasEntre(a, b) >= DIAS_MAXIMOS ? sumarDias(b, -(DIAS_MAXIMOS - 1)) : a, hasta: b };
    }
    setRango(r);
    guardarRangoEnUrl(r);
  };
  const esHoy = dia >= hoyFecha;
  const elegirDia = (d: string) => {
    if (!fechaValida(d) || d > hoyFecha || (minimo !== undefined && d < minimo)) return;
    setDia(d);
    guardarDiaEnUrl(d, hoyFecha);
  };
  const { datos, error, cargando, recibidoEn, recargar } = useLectura<RespuestaVivo>(
    deVariosDias ? null : `${api}/${companyId}/vivo?origen=${origen}${esHoy ? '' : `&fecha=${dia}`}`,
    // Un día cerrado no cambia: sin refresco periódico.
    { intervaloMs: esHoy ? REFRESCO_POS_MS : undefined },
  );
  // Excel de la vista: el día con todas sus horas, productos, pagos y los últimos pedidos con su detalle.
  const hojas = useMemo(() => (!deVariosDias && datos ? hojasVivo(datos) : null), [deVariosDias, datos]);
  const filtros = useMemo(
    () => (!deVariosDias && datos ? filtrosVivo(datos) : undefined),
    [deVariosDias, datos],
  );
  useHojasReporte('ventas-vivo', hojas, { filtros, orden: 10 });
  const ahora = useReloj();
  const [pedido, setPedido] = useState<PedidoVista | null>(null);
  // TEMPORAL: "cuac" por cada pedido nuevo (solo sucursales con sonidoVenta, lecturas completas y en vivo).
  const completa = datos?.lecturas.hoy.estado === 'completa' && !datos.corte.cerrado;
  const sonido = useSonidoVentas(
    datos?.sucursal.sonidoVenta ?? null,
    completa ? datos!.corte.fecha : null,
    completa ? datos!.kpis.pedidos : null,
  );

  const segmento =
    rapido ??
    (rango
      ? 'rango'
      : otroDia || (dia !== hoyFecha && dia !== ayer)
        ? 'fecha'
        : dia === hoyFecha
          ? 'hoy'
          : 'ayer');
  // En celular los botones no caben y se deslizan: el elegido se centra para que siempre se vea.
  const hayDatos = !!datos;
  useEffect(() => {
    const boton = document.querySelector<HTMLElement>(`[data-selector-dia] [data-id="${segmento}"]`);
    const lista = boton?.parentElement;
    if (boton && lista) lista.scrollLeft = boton.offsetLeft - (lista.clientWidth - boton.offsetWidth) / 2;
  }, [segmento, hayDatos]);
  const selectorDia = (
    <div data-selector-dia="" className="flex min-w-0 max-w-full flex-wrap items-center gap-2">
      <Segmentos
        etiqueta={conRango ? 'Periodo' : 'Día'}
        opciones={[
          { id: 'hoy', texto: 'Hoy' },
          { id: 'ayer', texto: 'Ayer' },
          ...(conRango ? PERIODOS_RAPIDOS : []),
          { id: 'fecha', texto: 'Otro día' },
          ...(conRango ? [{ id: 'rango', texto: 'Rango' }] : []),
        ]}
        activa={segmento}
        alCambiar={(id) => {
          // Entrar o salir de un periodo de varios días cambia el árbol (VentasRango tiene su propia barra) y el selector se vuelve a
          // montar: si el foco estaba en él, se devuelve a la opción elegida para no perder el lugar con el teclado.
          if (
            (id === 'rango' || esRapido(id)) !== deVariosDias &&
            document.activeElement?.closest('[data-selector-dia]')
          )
            requestAnimationFrame(() =>
              document.querySelector<HTMLButtonElement>(`[data-selector-dia] [data-id="${id}"]`)?.focus(),
            );
          if (esRapido(id)) {
            if (rango) elegirRango(null);
            elegirRapido(id);
            return;
          }
          if (rapido) elegirRapido(null);
          if (id === 'rango') {
            // Por omisión, los últimos 7 días (hoy incluido).
            if (!rango) elegirRango({ desde: sumarDias(hoyFecha, -6), hasta: hoyFecha });
            return;
          }
          if (rango) elegirRango(null);
          setOtroDia(id === 'fecha');
          if (id !== 'fecha') elegirDia(id === 'hoy' ? hoyFecha : ayer);
          else if (dia === hoyFecha) elegirDia(ayer);
        }}
      />
      {segmento === 'fecha' && (
        <CampoFecha etiqueta="Día a consultar" valor={dia} min={minimo} max={hoyFecha} alElegir={elegirDia} />
      )}
      {rango && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <CampoFecha
            etiqueta="Desde"
            valor={rango.desde}
            max={hoyFecha}
            alElegir={(v) => elegirRango({ desde: v, hasta: rango.hasta })}
          />
          <span aria-hidden="true" className="text-muted-foreground">
            a
          </span>
          <CampoFecha
            etiqueta="Hasta"
            valor={rango.hasta}
            max={hoyFecha}
            alElegir={(v) => elegirRango({ desde: rango.desde, hasta: v })}
          />
          <span className="text-xs text-muted-foreground">Hasta {DIAS_MAXIMOS} días</span>
        </div>
      )}
    </div>
  );

  if (rango || rapido)
    return (
      <VentasRango
        companyId={companyId}
        origen={origen}
        consulta={rapido ? { rapido } : rango!}
        selector={selectorDia}
      />
    );

  if (!datos)
    return (
      <div className="space-y-6">
        <div className="placa px-3 py-2">{selectorDia}</div>
        {error ? <ErrorCarga error={error} alReintentar={recargar} /> : <Esqueleto />}
      </div>
    );

  const d = datos;
  const cerrado = d.corte.cerrado;
  /** «hoy» en vivo; en un día cerrado, su fecha corta («jue 3 dic»). */
  const elDia = cerrado ? fechaCorta(d.corte.fecha) : 'hoy';
  const sinPedidos = cerrado ? 'Sin pedidos ese día' : 'Sin pedidos hoy todavía';
  const m = d.sucursal.moneda;
  // Reloj del servidor: compensa diferencias con el reloj del navegador.
  const desfase = recibidoEn === null ? 0 : d.corte.generadoEn - recibidoEn;
  const ahoraServidor = ahora + desfase;
  const errorHoy = d.lecturas.hoy.estado === 'error';
  const f = frescura(errorHoy ? null : d.lecturas.hoy.leidoEn, ahoraServidor, errorHoy || error !== null);
  const edadSeg = Math.max(0, Math.round((ahoraServidor - d.lecturas.hoy.leidoEn) / 1000));
  const base = `${d.base.dia} ${diaMes(d.base.fecha)}`;
  const comparable = d.comparativo !== null;
  const horaCorte = Math.floor(d.corte.segundo / 3600);
  const notaComparativo = (v: number | null) =>
    comparable ? (
      <Delta
        valor={v}
        sufijo={cerrado ? `vs ${base}, día completo` : `vs ${base} a las ${d.corte.hora.slice(0, 5)}`}
      />
    ) : (
      'Comparativo no disponible: lectura incompleta'
    );
  const ultimoSeg = d.ultimoPedido
    ? d.ultimoPedido.haceSeg + Math.max(0, Math.round((ahoraServidor - d.corte.generadoEn) / 1000))
    : null;
  const info = infoVivo(d, base, elDia);

  return (
    <div className="space-y-6" aria-busy={cargando}>
      <div className="placa flex flex-wrap items-center justify-between gap-3 px-3 py-2 text-sm">
        <div className="flex min-w-0 flex-wrap items-center gap-3">
          {selectorDia}
          {cerrado ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-crema-soft px-2.5 py-1 text-xs font-semibold text-crema-strong">
              <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
              Día cerrado
            </span>
          ) : (
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${textoFrescura[f].clase}`}
            >
              <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
              {textoFrescura[f].texto}
            </span>
          )}
          <span className="text-muted-foreground" aria-live="polite">
            {cerrado
              ? errorHoy
                ? `No hay lectura buena del ${fechaLarga(d.corte.fecha)}`
                : `${fechaLarga(d.corte.fecha)} completo (00:00 – 23:59)`
              : errorHoy
                ? 'No hay lectura buena de hoy'
                : `Última lectura buena ${horaDe(d.lecturas.hoy.leidoEn, d.sucursal.zona)} (${hace(edadSeg)}) · corte ${d.corte.hora}`}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {sonido.disponible && !cerrado && origen !== 'rappi' && (
            <Button
              variant="outline"
              size="sm"
              onClick={sonido.alternar}
              aria-pressed={sonido.activo}
              title="Suena un “cuac” por cada pedido nuevo mientras esta página esté abierta"
              className={sonido.activo ? 'border-ok bg-ok-soft text-ok hover:bg-ok-soft' : undefined}
            >
              {sonido.activo ? <Volume2 aria-hidden="true" /> : <VolumeX aria-hidden="true" />}
              Sonido de ventas {sonido.activo ? 'activado' : 'apagado'}
            </Button>
          )}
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
      </div>

      {error && <ErrorCarga error={error} alReintentar={recargar} />}
      <AvisosLectura
        lecturas={[
          { nombre: cerrado ? fechaCorta(d.corte.fecha) : 'Hoy', info: d.lecturas.hoy },
          { nombre: `Base (${base})`, info: d.lecturas.base },
        ]}
      />
      {d.posterioresAlCorte > 0 && (
        <p className="placa px-3 py-2 text-xs text-muted-foreground">
          {d.posterioresAlCorte} pedido(s) con hora posterior al corte no se cuentan todavía (reloj del punto
          de venta adelantado); entrarán en la siguiente actualización.
        </p>
      )}

      <div
        className={`space-y-6 transition-opacity ${!cerrado && (f === 'error' || f === 'retrasado') ? 'opacity-70' : ''}`}
      >
        {errorHoy ? null : (
          <>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <ConInfo info={info.venta}>
                <Kpi
                  etiqueta={cerrado ? 'Venta cobrada' : 'Venta cobrada hoy'}
                  valor={dinero(d.kpis.ventaCent, m, false)}
                  icono={Banknote}
                  nota={notaComparativo(d.comparativo?.venta ?? null)}
                />
              </ConInfo>
              <ConInfo info={info.pedidos}>
                <Kpi
                  etiqueta="Pedidos"
                  valor={numero(d.kpis.pedidos)}
                  icono={ShoppingBag}
                  nota={notaComparativo(d.comparativo?.pedidos ?? null)}
                />
              </ConInfo>
              <ConInfo info={info.ticket}>
                <Kpi
                  etiqueta="Ticket promedio"
                  valor={d.kpis.ticketCent === null ? '—' : dinero(d.kpis.ticketCent, m, false)}
                  icono={ReceiptText}
                  nota={
                    d.kpis.ticketCent === null
                      ? cerrado
                        ? 'Sin pedidos ese día'
                        : 'Sin pedidos todavía'
                      : notaComparativo(d.comparativo?.ticket ?? null)
                  }
                />
              </ConInfo>
              <ConInfo info={info.ultimo}>
                <Kpi
                  etiqueta={cerrado ? 'Último pedido del día' : 'Último pedido'}
                  valor={d.ultimoPedido ? d.ultimoPedido.hora.slice(0, 5) : '—'}
                  icono={Clock}
                  nota={
                    cerrado ? (
                      d.ultimoPedido ? (
                        `Cierre de ${elDia}`
                      ) : (
                        sinPedidos
                      )
                    ) : d.ultimoPedido && ultimoSeg !== null ? (
                      <span className="flex flex-wrap items-center gap-1.5">
                        <span>{hace(ultimoSeg)}</span>
                        <Etiqueta color={SERIE_HOY}>{d.ritmo.ultimos15} en 15 min</Etiqueta>
                        <Etiqueta color={SERIE_HOY}>{d.ritmo.ultimos60} en 1 h</Etiqueta>
                      </span>
                    ) : (
                      sinPedidos
                    )
                  }
                />
              </ConInfo>
            </div>

            <div className="grid gap-6 xl:grid-cols-2">
              <ConInfo info={info.acumulada}>
                <Tarjeta
                  titulo="Venta acumulada"
                  descripcion={`${cerrado ? `${elDia}, día completo,` : `Hoy hasta las ${d.corte.hora.slice(0, 5)}`} frente a ${base}. Pasa el cursor para ver cada hora.`}
                >
                  {d.kpis.pedidos === 0 && !d.curva.base ? (
                    <Vacio titulo={sinPedidos}>
                      {cerrado ? null : 'La curva aparece con el primer pedido.'}
                    </Vacio>
                  ) : (
                    <CurvaAcumulada
                      hoy={d.curva.hoy}
                      base={d.curva.base}
                      horaCorte={horaCorte}
                      horaTexto={d.corte.hora.slice(0, 5)}
                      etiquetaBase={base}
                      moneda={m}
                    />
                  )}
                </Tarjeta>
              </ConInfo>
              <ConInfo info={info.porHora}>
                <Tarjeta
                  titulo="Pedidos por hora"
                  descripcion={`Ritmo de ${elDia} frente a ${base}, hora por hora.`}
                >
                  {d.kpis.pedidos === 0 && !d.porHora.base ? (
                    <Vacio titulo={sinPedidos} />
                  ) : (
                    <PedidosPorHora
                      hoy={d.porHora.hoy}
                      base={d.porHora.base}
                      horaCorte={horaCorte}
                      etiquetaBase={base}
                      moneda={m}
                    />
                  )}
                </Tarjeta>
              </ConInfo>
            </div>

            {d.insights.length > 0 && (
              <Tarjeta
                titulo="Lo que dicen los números"
                descripcion="Frases calculadas con las mismas cifras; no atribuyen causas."
              >
                <ul className="grid gap-3 md:grid-cols-2">
                  {d.insights.map((i) => {
                    const t = tonos[i.tono];
                    return (
                      <li key={i.id} className={`flex gap-3 rounded-xl border-l-4 p-3 text-sm ${t.clase}`}>
                        <t.icono size={17} aria-hidden="true" className={`mt-0.5 shrink-0 ${t.icon}`} />
                        <span>{i.texto}</span>
                      </li>
                    );
                  })}
                </ul>
              </Tarjeta>
            )}

            <div className="grid gap-6 xl:grid-cols-2">
              <ConInfo info={info.top}>
                <Tarjeta
                  titulo={cerrado ? `Lo más vendido el ${elDia}` : 'Lo más vendido hoy'}
                  descripcion="Por importe atribuible: producto + sus personalizaciones."
                >
                  {d.productosTop.length === 0 ? (
                    <Vacio
                      titulo={
                        cerrado ? 'Sin productos vendidos ese día' : 'Sin productos vendidos hoy todavía'
                      }
                    />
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

              <ConInfo info={info.ultimos}>
                <Tarjeta
                  titulo={cerrado ? 'Últimos pedidos del día' : 'Últimos pedidos'}
                  descripcion="Toca un pedido para ver sus productos."
                  cuerpo={false}
                >
                  {d.ultimosPedidos.length === 0 ? (
                    <Vacio titulo={sinPedidos} />
                  ) : (
                    <ul className="divide-y divide-line">
                      {d.ultimosPedidos.map((p) => (
                        <li key={p.id} className="flex items-center gap-2 pr-4 hover:bg-surface-2/70">
                          <button
                            type="button"
                            onClick={() => setPedido(p)}
                            className="flex min-w-0 flex-1 items-center gap-3 py-2.5 pl-5 text-left text-sm focus-visible:outline-2 focus-visible:outline-ink"
                          >
                            <span className="tabular w-12 shrink-0 font-semibold">{p.hora.slice(0, 5)}</span>
                            <span className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
                              <Etiqueta color={colorPago(p.metodo)}>{p.pago}</Etiqueta>
                              {p.origen !== 'mostrador' && p.origen !== 'rappi' && (
                                <Etiqueta color={COLOR_ORIGEN[p.origen]}>{etiquetaOrigen[p.origen]}</Etiqueta>
                              )}
                              <span className="text-xs text-muted-foreground">
                                {p.lineas.length} {p.lineas.length === 1 ? 'producto' : 'productos'}
                              </span>
                            </span>
                            <span className="tabular font-semibold">{dinero(p.ventaCent, m)}</span>
                          </button>
                          <BotonEtiqueta pedido={p} />
                        </li>
                      ))}
                    </ul>
                  )}
                </Tarjeta>
              </ConInfo>
            </div>

            {origen === 'rappi' ? (
              <NetoRappi kpis={d.kpis} moneda={m} />
            ) : (
              <ConInfo info={info.pagos}>
                <Tarjeta
                  titulo={
                    cerrado ? `Pagos, origen y descuentos del ${elDia}` : 'Pagos, origen y descuentos de hoy'
                  }
                  descripcion="Distribución de lo cobrado; no es conciliación bancaria."
                >
                  {d.pagos.length === 0 ? (
                    <p className="text-sm text-muted-foreground">{sinPedidos}.</p>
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

            <p className="placa px-3 py-2 text-xs text-muted-foreground">
              Corte común para KPIs, gráficas y frases: {d.corte.hora} hora local ({d.sucursal.zona}).
              Conciliación: venta {dinero(d.conciliacion.ventaCent, m)} · suma de productos{' '}
              {dinero(d.conciliacion.productosCent, m)}
              {textoConciliacion(d.conciliacion, m)}.
            </p>
          </>
        )}
      </div>
      <DetallePedido pedido={pedido} moneda={m} alCerrar={() => setPedido(null)} />
    </div>
  );
}

/** Textos de los pop-ups de "En vivo": qué mide cada tarjeta, sus cifras de contexto y cómo se calcula. */
function infoVivo(d: RespuestaVivo, base: string, elDia = 'hoy'): Record<string, InfoTablero> {
  const Dia = elDia.charAt(0).toUpperCase() + elDia.slice(1);
  const m = d.sucursal.moneda;
  const corte = d.corte.hora.slice(0, 5);
  const b = d.kpisBase;
  const cerrado = d.corte.cerrado;
  const aqui = cerrado ? `${Dia}, día completo` : `Hoy a las ${corte}`;
  const aLaHora = cerrado ? `${base}, día completo` : `${base} a las ${corte}`;
  const fuente = `API The Coffee, hora local ${d.sucursal.zona}. ${cerrado ? 'Día completo' : `Corte de las ${corte}`}; el filtro de origen aplica.`;
  const hh = (h: number) => `${String(h).padStart(2, '0')}:00`;
  const pico = (xs: { pedidos: number }[] | null) =>
    (xs ?? []).reduce<{ hora: number; pedidos: number } | null>(
      (a, h, hora) => (h.pedidos > (a?.pedidos ?? 0) ? { hora, pedidos: h.pedidos } : a),
      null,
    );
  const picoHoy = pico(d.porHora.hoy);
  const picoBase = pico(d.porHora.base);
  const pagoTop = [...d.pagos].sort((x, y) => y.ventaCent - x.ventaCent)[0];
  const top = d.productosTop[0];
  return {
    venta: {
      titulo: d.corte.cerrado ? 'Venta cobrada' : 'Venta cobrada hoy',
      mide: `Lo que la sucursal cobró ${elDia}, ya con descuentos aplicados.`,
      cifras: [
        { etiqueta: aqui, valor: dinero(d.kpis.ventaCent, m) },
        { etiqueta: aLaHora, valor: b ? dinero(b.ventaCent, m) : 'Sin lectura' },
        { etiqueta: 'Diferencia', valor: d.comparativo ? variacionTexto(d.comparativo.venta) : '—' },
        { etiqueta: 'Descuento otorgado', valor: dinero(d.kpis.descuentoCent, m) },
      ],
      calculo: `Suma del importe cobrado de cada pedido desde las 00:00, comparada con el mismo día de la semana pasada hasta la misma hora. ${fuente}`,
    },
    pedidos: {
      titulo: 'Pedidos',
      mide: `Cuántos pedidos se cobraron ${elDia}. Cada pedido cuenta una vez, lleve los productos que lleve.`,
      cifras: [
        { etiqueta: aqui, valor: numero(d.kpis.pedidos) },
        { etiqueta: aLaHora, valor: b ? numero(b.pedidos) : 'Sin lectura' },
        { etiqueta: 'Diferencia', valor: d.comparativo ? variacionTexto(d.comparativo.pedidos) : '—' },
        { etiqueta: 'Con descuento', valor: numero(d.kpis.pedidosConDescuento) },
      ],
      calculo: fuente,
    },
    ticket: {
      titulo: 'Ticket promedio',
      mide: 'Lo que deja en promedio cada pedido. Sube cuando se agregan más productos o tamaños grandes.',
      cifras: [
        { etiqueta: Dia, valor: d.kpis.ticketCent === null ? '—' : dinero(d.kpis.ticketCent, m) },
        { etiqueta: aLaHora, valor: b?.ticketCent ? dinero(b.ticketCent, m) : 'Sin lectura' },
        {
          etiqueta: 'Productos por pedido',
          valor: d.kpis.pedidos ? (d.kpis.lineas / d.kpis.pedidos).toFixed(1) : '—',
        },
      ],
      calculo: `Venta cobrada ÷ pedidos. Productos por pedido es una estimación (una línea por unidad). ${fuente}`,
    },
    ultimo: {
      titulo: 'Último pedido',
      mide: 'Cuándo entró el último pedido y cuántos han llegado en los últimos minutos.',
      cifras: [
        { etiqueta: 'Último pedido', valor: d.ultimoPedido ? d.ultimoPedido.hora.slice(0, 5) : '—' },
        { etiqueta: 'Últimos 15 minutos', valor: numero(d.ritmo.ultimos15) },
        { etiqueta: 'Última hora', valor: numero(d.ritmo.ultimos60) },
      ],
      calculo: `Hora registrada por el punto de venta. Un hueco largo en horas de venta puede ser una caja sin conexión. ${fuente}`,
    },
    acumulada: {
      titulo: 'Venta acumulada',
      mide: `Cómo se va juntando la venta del día, hora por hora, frente al ${base}.`,
      cifras: [
        { etiqueta: aqui, valor: dinero(d.kpis.ventaCent, m) },
        { etiqueta: aLaHora, valor: b ? dinero(b.ventaCent, m) : 'Sin lectura' },
        {
          etiqueta: `${base}, día completo`,
          valor: d.curva.base?.length ? dinero(d.curva.base[d.curva.base.length - 1], m) : 'Sin lectura',
        },
      ],
      calculo:
        'Cada punto es la venta sumada al cierre de esa hora; la de hoy llega hasta el corte. La curva de la semana pasada sigue hasta el cierre para ver cuánto falta.',
    },
    porHora: {
      titulo: 'Pedidos por hora',
      mide: `En qué horas entran más pedidos ${elDia} y cómo se compara con la semana pasada.`,
      cifras: [
        {
          etiqueta: `Hora con más pedidos (${elDia})`,
          valor: picoHoy ? `${hh(picoHoy.hora)} · ${picoHoy.pedidos}` : '—',
        },
        {
          etiqueta: `Hora pico del ${base}`,
          valor: picoBase ? `${hh(picoBase.hora)} · ${picoBase.pedidos}` : 'Sin lectura',
        },
      ],
      calculo: 'Pedidos agrupados por la hora en que se cobraron. Sirve para planear turnos y producción.',
    },
    top: {
      titulo: `Lo más vendido (${elDia})`,
      mide: `Los productos que más dinero dejaron ${elDia}, contando sus personalizaciones.`,
      cifras: top
        ? [
            { etiqueta: 'Primer lugar', valor: top.nombre },
            { etiqueta: 'Importe', valor: dinero(top.importeCent, m) },
            { etiqueta: 'Parte de la venta', valor: porcentaje(top.participacion) },
          ]
        : [],
      calculo: `Importe atribuible a cada producto: su precio más sus extras. ${NOTA_LINEAS}`,
    },
    ultimos: {
      titulo: 'Últimos pedidos',
      mide: 'Los pedidos más recientes con su forma de pago. Toca uno para ver qué llevaba.',
      cifras: [
        { etiqueta: 'Mostrados', valor: numero(d.ultimosPedidos.length) },
        { etiqueta: `Pedidos (${elDia})`, valor: numero(d.kpis.pedidos) },
      ],
      calculo: fuente,
    },
    pagos: {
      titulo: 'Pagos, origen y descuentos',
      mide: `Cómo se repartió lo cobrado ${elDia} entre formas de pago y orígenes, y cuánto se descontó.`,
      cifras: [
        {
          etiqueta: 'Forma de pago principal',
          valor: pagoTop ? `${pagoTop.etiqueta} · ${porcentaje(pagoTop.participacion)}` : '—',
        },
        { etiqueta: 'Descuento sobre precio de lista', valor: porcentaje(d.kpis.tasaDescuento) },
        { etiqueta: 'Pedidos con descuento', valor: numero(d.kpis.pedidosConDescuento) },
      ],
      calculo: 'Es la distribución de lo cobrado en el punto de venta; no es conciliación bancaria.',
    },
  };
}
