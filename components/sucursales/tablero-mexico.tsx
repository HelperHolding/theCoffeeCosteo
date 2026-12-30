'use client';
import { useEffect, useMemo, useState } from 'react';
import { ChevronRight, RefreshCw } from 'lucide-react';
import { cn } from 'cn';
import type { TableroMexico } from '@/lib/sucursales/contratos';
import {
  etiquetaOrigen,
  filtrosOrigen,
  nombreDia,
  variacion,
  type FiltroOrigen,
} from '@/lib/sucursales/metricas';
import type { Origen } from '@/lib/sucursales/normalizar';
import {
  TRAMOS,
  TRAMO_SEGUNDOS,
  filtrar,
  sumaFiltrada,
  type Cifras,
  type PorOrigen,
  type Serie,
} from '@/lib/sucursales/resumen';
import { HISTORIAL_DESDE, RANGO_MAX_DIAS } from '@/lib/sucursales/tablero-fechas';
import { diasEntre, fechaValida, sumarDias } from '@/lib/sucursales/tiempo';
import { Tarjeta, Vacio } from '@/components/portal/piezas';
import { Button } from '@/components/ui/button';
import { Segmentos } from '@/components/ui/segmentos';
import { AZUL, COLOR_ORIGEN, Delta, SERIE_BASE } from './colores';
import { etiquetaSemana } from './graficas-tendencias';
import {
  BarrasOrigen,
  TendenciaDias,
  Cambio,
  Cifra,
  ColumnasHora,
  CurvaHoy,
  LeyendaOrigen,
  ListaEstados,
  MapaMexico,
  MezclaOrigen,
  MOMENTO_HOY,
  ORIGENES,
  SemanasApiladas,
  hhmm,
  type EstadoMapa,
  type FilaMezcla,
  type Momento,
  type SemanaColumna,
} from './graficas-mexico';
import { ErrorCarga, Esqueleto } from './estados';
import { EnlaceSucursal } from './enlace-sucursal';
import { MapaCiudadTablero } from './mapa-ciudad';
import type { CiudadTablero } from '@/lib/sucursales/alcance';
import { abiertaDesde, configDe } from '@/lib/sucursales/config';
import { diaMes, dinero, hace, numero, porcentaje } from './formato';
import { NOTA_LINEAS } from './en-vivo';
import { useLectura } from './use-lectura';
import { useHojasReporte } from '@/components/portal/reporte-excel';
import { filtrosTablero, hojasTablero } from './tablero-mexico-excel';
import { CampoFecha } from './campo-fecha';
import { VentaProducto, type ProductoElegido } from './venta-producto';
import { VentaPorMes } from './venta-por-mes';
import { aniosDisponibles } from '@/lib/sucursales/tablero-meses';

const MXN = 'MXN';
const SEMANAS = [4, 8, 12] as const;
/** Una diferencia menor a ±3 % contra la semana pasada se pinta neutra. */
const UMBRAL = 0.03;
/** Ciudades que se ven sin pedir más (las demás, con «Ver las N ciudades»). */
const CIUDADES_VISIBLES = 8;

/**
 * Estado de cada ciudad configurada, para el mapa. Una ciudad nueva (doc 15, lotes) se agrega aquí. Si falta, el
 * tablero la avisa arriba y bajo el mapa (cuenta en los totales, pero no se pinta). La prueba
 * «cada ciudad configurada tiene estado» falla antes de llegar a producción.
 */
export const ESTADO_DE_CIUDAD: Record<string, string> = {
  Guadalajara: 'JAL',
  'Puerto Vallarta': 'JAL',
  Tepatitlán: 'JAL',
  'San Juan de los Lagos': 'JAL',
  'Ciudad de México': 'CDMX',
  Toluca: 'MEX',
  Metepec: 'MEX',
  'Valle de Bravo': 'MEX',
  Cancún: 'QROO',
  Tulum: 'QROO',
  'Ciudad Juárez': 'CHIH',
  Chihuahua: 'CHIH',
  Mérida: 'YUC',
  Colima: 'COL',
  Manzanillo: 'COL',
  Aguascalientes: 'AGS',
  Zacatecas: 'ZAC',
  'San Luis Potosí': 'SLP',
  Querétaro: 'QRO',
  'San Miguel de Allende': 'GTO',
  León: 'GTO',
  Silao: 'GTO',
  Pachuca: 'HGO',
  Puebla: 'PUE',
  Veracruz: 'VER',
  Córdoba: 'VER',
  Oaxaca: 'OAX',
  'Tuxtla Gutiérrez': 'CHIS',
  Durango: 'DGO',
  Torreón: 'COAH',
  Tijuana: 'BC',
  'Los Cabos': 'BCS',
  Hermosillo: 'SON',
  Monterrey: 'NL',
  Morelia: 'MICH',
  Villahermosa: 'TAB',
  Acapulco: 'GRO',
  Mazatlán: 'SIN',
};

const hh = (h: number) => `${String(h).padStart(2, '0')}:00`;
const pasa = (o: Origen, f: FiltroOrigen) => f === 'todos' || o === f;
const lunesDe = (fecha: string) => sumarDias(fecha, -((new Date(`${fecha}T12:00:00Z`).getUTCDay() + 6) % 7));
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** La gráfica de semanas, por día (rango). */
const TEXTOS_DIA = {
  grafica: 'Venta por día por origen',
  parcial: 'día con lectura incompleta',
  contra: 'contra el mismo día de la semana anterior',
};
const lista = (xs: string[]) =>
  xs.length <= 1 ? (xs[0] ?? '') : `${xs.slice(0, -1).join(', ')} y ${xs[xs.length - 1]}`;

/** Suma de las cifras de varias sucursales con el filtro de origen. */
const sumar = (cs: Cifras[], f: FiltroOrigen) =>
  cs.reduce(
    (t, c) => {
      const x = filtrar(c, f);
      return { pedidos: t.pedidos + x.pedidos, venta: t.venta + x.venta_cent };
    },
    { pedidos: 0, venta: 0 },
  );

/** Qué se ve: hoy en vivo, un día cerrado, un rango que puede llegar a hoy o un año por mes (docs/sucursales/16). */
export type Vista =
  | { modo: 'vivo' }
  | { modo: 'dia'; dia: string }
  | { modo: 'rango'; desde: string; hasta: string }
  | { modo: 'mes'; anio: number };

/** El periodo de abajo con fechas propias (botón «Rango» junto a 4, 8 y 12 semanas). */
export type PeriodoRango = { desde: string; hasta: string };

const hoyCdmx = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City' }).format(new Date());

/**
 * Tablero de México (docs/sucursales/16): la venta de todas las sucursales del usuario, sumada. Lee solo los totales
 * del corte (cada 10 min); el filtro de origen y el modo del mapa se aplican aquí, sin volver a leer. El selector de
 * fechas cambia lo que se lee: hoy en vivo, un día o un rango.
 * Con `ciudad` es el tablero de esa ciudad (docs/sucursales/19): todas sus sucursales, su mapa y el ranking.
 */
export function TableroMexicoVista({ ciudad }: { ciudad?: CiudadTablero } = {}) {
  const [semanas, setSemanas] = useState<(typeof SEMANAS)[number]>(8);
  // El periodo de abajo con fechas propias («Rango»); null son las últimas 4, 8 o 12 semanas.
  const [periodoRango, setPeriodoRango] = useState<PeriodoRango | null>(null);
  const [origen, setOrigen] = useState<FiltroOrigen>('todos');
  const [modoMapa, setModoMapa] = useState<'venta' | 'cambio'>('venta');
  const [vista, setVista] = useState<Vista>({ modo: 'vivo' });
  // El producto de «Venta por producto» (tablero de ciudad): vive aquí para no perderse al cambiar de fechas.
  const [producto, setProducto] = useState<ProductoElegido | null>(null);
  // La última respuesta traía días en curso: se vuelve a leer aunque en el centro ya sean de ayer (otra zona no cierra).
  const [rangoAbierto, setRangoAbierto] = useState(false);
  const fechas =
    vista.modo === 'dia'
      ? `&dia=${vista.dia}`
      : vista.modo === 'rango'
        ? `&desde=${vista.desde}&hasta=${vista.hasta}`
        : '';
  const { datos, error, cargando, recargar } = useLectura<TableroMexico>(
    // «Por mes» tiene su propia lectura (VentaPorMes).
    vista.modo === 'mes'
      ? null
      : `/api/sucursales/tablero?semanas=${semanas}${fechas}${periodoRango ? `&pdesde=${periodoRango.desde}&phasta=${periodoRango.hasta}` : ''}${ciudad ? `&ciudad=${ciudad.clave}` : ''}`,
    // Un día o un rango cerrados no cambian: solo se vuelve a leer hoy, o un rango que llega a hoy.
    {
      intervaloMs:
        vista.modo === 'vivo' || (vista.modo === 'rango' && (vista.hasta >= hoyCdmx() || rangoAbierto))
          ? 120_000
          : undefined,
    },
  );
  useEffect(() => setRangoAbierto(!!datos?.rango?.enCurso), [datos]);
  // Los botones del periodo viven dentro del cuerpo: si la lectura con fechas propias falla, sin esto no hay salida.
  useEffect(() => {
    if (error?.status === 400 && periodoRango) setPeriodoRango(null);
  }, [error, periodoRango]);
  const v = useMemo(() => (datos ? calcular(datos, origen) : null), [datos, origen]);
  // El Excel de la vista: lo que se ve con sus filtros y cada sucursal de cada ciudad.
  const hojas = useMemo(() => (datos && v ? hojasTablero(datos, v, origen) : null), [datos, v, origen]);
  const filtros = useMemo(() => (datos && v ? filtrosTablero(datos, v, origen) : undefined), [datos, v, origen]);
  useHojasReporte('tablero-ventas', hojas, { filtros, orden: 10 });
  // Las fechas de arriba mandan también en el periodo de abajo: un día o un rango lo ponen con esas fechas (hasta ayer,
  // que es lo que guarda el historial); «Hoy» vuelve a las últimas semanas. Después se puede cambiar abajo por separado.
  const cambiarVista = (nueva: Vista) => {
    setVista(nueva);
    setPeriodoRango(periodoDeVista(nueva, sumarDias(hoyCdmx(), -1)));
  };

  const edad = datos?.hoy.ultimoCorte
    ? Math.max(0, (Date.parse(datos.generadoEn) - Date.parse(datos.hoy.ultimoCorte)) / 1000)
    : null;
  const estadoCorte =
    edad === null ? 'sin' : edad > 30 * 60 ? 'retrasado' : edad > 15 * 60 ? 'pendiente' : 'al-dia';
  return (
    <div className="tablero-mx space-y-7" aria-busy={cargando}>
      <div className="placa flex flex-wrap items-center justify-between gap-3 px-3 py-2 text-sm">
        <div className="flex flex-wrap items-center gap-3">
          <SelectorFechas vista={vista} alCambiar={cambiarVista} />
          {vista.modo === 'vivo' && datos && (
            <span className="flex items-center gap-2" title="Se actualiza cada 10 minutos.">
              <span
                className={cn(
                  'inline-flex items-center gap-2 rounded-full px-2.5 py-1 text-xs font-semibold',
                  estadoCorte === 'al-dia' && 'bg-ok-soft text-ok',
                  estadoCorte === 'pendiente' && 'bg-warn-soft text-warn',
                  (estadoCorte === 'retrasado' || estadoCorte === 'sin') && 'bg-bad-soft text-bad',
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn('size-1.5 rounded-full bg-current', estadoCorte === 'al-dia' && 'mx-vivo')}
                />
                {
                  {
                    sin: 'Sin corte todavía',
                    retrasado: 'Corte retrasado',
                    pendiente: 'Corte pendiente',
                    'al-dia': 'Al día',
                  }[estadoCorte]
                }
              </span>
              <span className="text-muted-foreground" aria-live="polite">
                {edad === null
                  ? 'El primer corte aparece en los siguientes 10 minutos.'
                  : `Último corte ${hace(edad)}.`}
              </span>
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Segmentos
            etiqueta="Origen"
            opciones={filtrosOrigen.map((o) => ({
              id: o,
              texto: o === 'todos' ? 'Todo' : o === 'app' ? 'App' : etiquetaOrigen[o],
              color: o === 'todos' ? undefined : COLOR_ORIGEN[o],
            }))}
            activa={origen}
            alCambiar={(o) => setOrigen(o as FiltroOrigen)}
          />
          {vista.modo === 'vivo' && (
            <Button variant="outline" size="sm" onClick={recargar} aria-busy={cargando || undefined}>
              <RefreshCw aria-hidden="true" className={cargando ? 'motion-safe:animate-spin' : ''} />
              Actualizar
            </Button>
          )}
        </div>
      </div>
      {vista.modo === 'mes' ? (
        <VentaPorMes anio={vista.anio} origen={origen} ciudad={ciudad} />
      ) : !datos || !v ? (
        error ? (
          <ErrorCarga error={error} alReintentar={recargar} />
        ) : (
          <Esqueleto filas={3} />
        )
      ) : (
        <Cuerpo
          ciudad={ciudad}
          datos={datos}
          v={v}
          origen={origen}
          semanas={semanas}
          alSemanas={(n) => {
            setPeriodoRango(null);
            setSemanas(n);
          }}
          periodoRango={periodoRango}
          alPeriodoRango={setPeriodoRango}
          modoMapa={modoMapa}
          alModoMapa={setModoMapa}
          producto={producto}
          alProducto={setProducto}
        />
      )}
    </div>
  );
}

/** El periodo de abajo que corresponde a las fechas de arriba; null son las últimas semanas. */
export function periodoDeVista(v: Vista, ayer: string): PeriodoRango | null {
  if (v.modo === 'dia') return v.dia <= ayer ? { desde: v.dia, hasta: v.dia } : null;
  if (v.modo === 'rango' && v.desde <= ayer)
    return { desde: v.desde, hasta: v.hasta < ayer ? v.hasta : ayer };
  return null;
}

/**
 * Hoy en vivo, un día, un rango o el año por mes: botones y campos de fecha. Un día va del historial a ayer (hoy es «Hoy»); un rango
 * puede llegar a hoy, con hasta 120 días.
 */
function SelectorFechas({ vista, alCambiar }: { vista: Vista; alCambiar: (v: Vista) => void }) {
  const hoy = hoyCdmx();
  const ayer = sumarDias(hoy, -1);
  const [dia, setDia] = useState(vista.modo === 'dia' ? vista.dia : ayer);
  const [desde, setDesde] = useState(vista.modo === 'rango' ? vista.desde : sumarDias(ayer, -6));
  const [hasta, setHasta] = useState(vista.modo === 'rango' ? vista.hasta : ayer);
  const fuera = (f: string, ultimo = ayer) => !fechaValida(f) || f < HISTORIAL_DESDE || f > ultimo;
  const problemaRango = (d: string, h: string) =>
    fuera(d, hoy) || fuera(h, hoy)
      ? `Elige fechas del ${diaMes(HISTORIAL_DESDE)} a hoy.`
      : d > h
        ? 'La fecha de inicio va antes de la final.'
        : diasEntre(d, h) + 1 > RANGO_MAX_DIAS
          ? `El rango puede tener hasta ${RANGO_MAX_DIAS} días.`
          : null;
  const problema =
    vista.modo === 'dia' && fuera(dia)
      ? `Elige un día del ${diaMes(HISTORIAL_DESDE)} a ayer.`
      : vista.modo === 'rango'
        ? problemaRango(desde, hasta)
        : null;
  const alDia = (x: string) => {
    setDia(x);
    if (!fuera(x)) alCambiar({ modo: 'dia', dia: x });
  };
  const alRango = (d: string, h: string) => {
    setDesde(d);
    setHasta(h);
    if (!problemaRango(d, h)) alCambiar({ modo: 'rango', desde: d, hasta: h });
  };
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Segmentos
        etiqueta="Qué ver"
        opciones={[
          { id: 'vivo', texto: 'Hoy' },
          { id: 'dia', texto: 'Un día' },
          { id: 'rango', texto: 'Rango' },
          { id: 'mes', texto: 'Por mes' },
        ]}
        activa={vista.modo}
        alCambiar={(m) =>
          m === 'dia'
            ? alDia(dia)
            : m === 'rango'
              ? alRango(desde, hasta)
              : alCambiar(m === 'mes' ? { modo: 'mes', anio: Number(hoy.slice(0, 4)) } : { modo: 'vivo' })
        }
      />
      {vista.modo === 'mes' && (
        <Segmentos
          etiqueta="Año"
          opciones={aniosDisponibles(hoy).map((a) => ({ id: String(a), texto: String(a) }))}
          activa={String(vista.anio)}
          alCambiar={(a) => alCambiar({ modo: 'mes', anio: Number(a) })}
        />
      )}
      {vista.modo === 'dia' && (
        <CampoFecha etiqueta="Día" valor={dia} min={HISTORIAL_DESDE} max={ayer} alCambiar={alDia} />
      )}
      {vista.modo === 'rango' && (
        <>
          <CampoFecha
            etiqueta="Del"
            valor={desde}
            min={HISTORIAL_DESDE}
            max={hasta || hoy}
            alCambiar={(x) => alRango(x, hasta)}
          />
          <CampoFecha
            etiqueta="al"
            valor={hasta}
            min={desde || HISTORIAL_DESDE}
            max={hoy}
            alCambiar={(x) => alRango(desde, x)}
          />
        </>
      )}
      {problema && (
        <span role="alert" className="text-xs font-medium text-bad">
          {problema}
        </span>
      )}
    </div>
  );
}

/** Fechas propias del periodo de abajo: días cerrados del historial a ayer, hasta 120 días (el límite de la RPC). */
function SelectorPeriodo({
  rango,
  alCambiar,
}: {
  rango: PeriodoRango;
  alCambiar: (r: PeriodoRango) => void;
}) {
  const ayer = sumarDias(hoyCdmx(), -1);
  const [desde, setDesde] = useState(rango.desde);
  const [hasta, setHasta] = useState(rango.hasta);
  const fuera = (f: string) => !fechaValida(f) || f < HISTORIAL_DESDE || f > ayer;
  const problema = (d: string, h: string) =>
    fuera(d) || fuera(h)
      ? `Elige fechas del ${diaMes(HISTORIAL_DESDE)} a ayer.`
      : d > h
        ? 'La fecha de inicio va antes de la final.'
        : diasEntre(d, h) + 1 > RANGO_MAX_DIAS
          ? `El periodo puede tener hasta ${RANGO_MAX_DIAS} días.`
          : null;
  // Se aplica con «Ver» (o Enter): cada lectura nueva vuelve a armar la sección, y a medio escribir perdería el campo.
  const aviso = problema(desde, hasta);
  const cambio = desde !== rango.desde || hasta !== rango.hasta;
  const aplicar = () => {
    if (!aviso && cambio) alCambiar({ desde, hasta });
  };
  return (
    <form
      className="contents"
      onSubmit={(e) => {
        e.preventDefault();
        aplicar();
      }}
    >
      <CampoFecha etiqueta="Del" valor={desde} min={HISTORIAL_DESDE} max={hasta || ayer} alCambiar={setDesde} />
      <CampoFecha etiqueta="al" valor={hasta} min={desde || HISTORIAL_DESDE} max={ayer} alCambiar={setHasta} />
      <Button type="submit" variant="outline" size="sm" disabled={!!aviso || !cambio}>
        Ver
      </Button>
      {aviso && (
        <span role="alert" className="text-xs font-medium text-bad">
          {aviso}
        </span>
      )}
    </form>
  );
}

function Cuerpo({
  ciudad,
  datos,
  v,
  origen,
  semanas,
  alSemanas,
  periodoRango,
  alPeriodoRango,
  modoMapa,
  alModoMapa,
  producto,
  alProducto,
}: {
  ciudad?: CiudadTablero;
  datos: TableroMexico;
  v: Calculo;
  origen: FiltroOrigen;
  semanas: (typeof SEMANAS)[number];
  alSemanas: (n: (typeof SEMANAS)[number]) => void;
  periodoRango: PeriodoRango | null;
  alPeriodoRango: (r: PeriodoRango) => void;
  modoMapa: 'venta' | 'cambio';
  alModoMapa: (m: 'venta' | 'cambio') => void;
  producto: ProductoElegido | null;
  alProducto: (p: ProductoElegido) => void;
}) {
  const c = v.comparable;
  const origenes = ORIGENES.filter((o) => pasa(o, origen));
  const m = v.momento;
  return (
    <>
      {v.avisos.length > 0 && (
        <ul className="placa space-y-1 px-3 py-2 text-xs text-muted-foreground">
          {v.avisos.map((a) => (
            <li key={a}>{a}</li>
          ))}
        </ul>
      )}

      {/* 1. El día (o el rango): la cifra, cuatro números clave y la curva por origen (o la venta por día). */}
      <section
        data-entra
        style={{ '--i': 0 } as React.CSSProperties}
        className="rounded-2xl border border-line bg-surface shadow-card"
        aria-labelledby="mx-hoy"
      >
        <div className="grid gap-x-8 gap-y-5 p-5 sm:p-6 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,2fr)] lg:items-center">
          <div className="min-w-0">
            <h2 id="mx-hoy" className="text-sm font-medium text-ink-2">
              {v.titulo}
              {origen === 'todos' ? '' : `, ${etiquetaOrigen[origen]}`}
            </h2>
            <p className="mt-1.5 font-display text-[2.5rem] font-black leading-none tracking-[-0.03em]">
              <Cifra valor={v.hoy.venta} formato={(x) => dinero(Math.round(x), MXN, false)} />
            </p>
            <p className="mt-3">
              {c ? (
                <Delta valor={c.venta} sufijo={c.sufijo} />
              ) : (
                <span className="text-xs text-muted-foreground">
                  {v.modo === 'vivo' ? 'Sin base comparable todavía' : 'Sin base para comparar'}
                </span>
              )}
            </p>
          </div>
          <dl className="grid grid-cols-2 gap-y-5 sm:grid-cols-4 sm:divide-x sm:divide-line">
            <Numero etiqueta="Pedidos" nota={c ? <Delta valor={c.pedidos} /> : null}>
              <Cifra valor={v.hoy.pedidos} formato={(x) => numero(Math.round(x))} />
            </Numero>
            <Numero etiqueta="Ticket promedio" nota={c ? <Delta valor={c.ticket} /> : null}>
              {v.hoy.pedidos ? (
                <Cifra
                  valor={v.hoy.venta / v.hoy.pedidos}
                  formato={(x) => dinero(Math.round(x), MXN, false)}
                />
              ) : (
                '—'
              )}
            </Numero>
            <Numero
              etiqueta={v.modo === 'vivo' ? 'Con venta hoy' : 'Con venta'}
              nota={
                v.sinCorte ? (
                  `${v.sinCorte} ${v.modo === 'vivo' ? 'sin corte' : 'sin datos'}`
                ) : v.sinVenta.length ? (
                  <span
                    title={`Sin venta${v.modo === 'vivo' ? ' todavía' : ''}: ${lista(v.sinVenta)}`}
                    className="line-clamp-2"
                  >
                    Sin venta: {lista(v.sinVenta)}
                  </span>
                ) : v.modo === 'vivo' ? (
                  'todas vendiendo'
                ) : (
                  'todas vendieron'
                )
              }
            >
              <span className="tabular">
                {numero(v.conVenta)}
                <span className="text-base font-bold text-muted-foreground"> de {numero(v.total)}</span>
              </span>
            </Numero>
            {v.modo === 'vivo' ? (
              <Numero
                etiqueta={v.ultimaHora ? `Última hora, ${v.ultimaHora.etiqueta}` : 'Última hora'}
                nota={v.ultimaHora ? <Delta valor={v.ultimaHora.delta} /> : null}
              >
                {v.ultimaHora ? dinero(v.ultimaHora.venta, MXN, false) : '—'}
              </Numero>
            ) : v.rango ? (
              <Numero
                etiqueta="Promedio por día"
                nota={
                  v.rango.diasPromedio < v.rango.dias
                    ? `venta de ${numero(v.rango.diasPromedio)} ${v.rango.diasPromedio === 1 ? 'día cerrado' : 'días cerrados'}`
                    : `venta de ${numero(v.rango.dias)} ${v.rango.dias === 1 ? 'día' : 'días'}`
                }
              >
                <Cifra valor={v.rango.porDia} formato={(x) => dinero(Math.round(x), MXN, false)} />
              </Numero>
            ) : (
              <Numero
                etiqueta={v.pico ? `Hora pico, ${hh(v.pico.hora)} a ${hh(v.pico.hora + 1)}` : 'Hora pico'}
                nota={v.pico ? `pedidos, ${dinero(v.pico.venta, MXN, false)}` : null}
              >
                {v.pico ? numero(v.pico.pedidos) : '—'}
              </Numero>
            )}
          </dl>
        </div>
        <div className="border-t border-line px-5 pb-4 pt-4 sm:px-6">
          {v.rango ? (
            <>
              <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <div>
                  <h3 className="text-sm font-semibold">Venta por día</h3>
                  <p className="text-xs text-muted-foreground">
                    Apilada por origen; abajo, el cambio contra el mismo día de la semana anterior.
                    {v.rango.conAperturas
                      ? ' El cambio no cuenta las sucursales que aún no abrían ese día.'
                      : ''}
                    {v.rango.notaEnCurso ? ` ${v.rango.notaEnCurso}` : ''}
                  </p>
                </div>
                <LeyendaOrigen solo={origenes} />
              </div>
              <SemanasApiladas
                semanas={v.rango.columnas}
                rappiDesde={v.rango.rappi}
                rappiTexto={v.rango.rappi ? `Rappi desde el ${diaMes(v.rango.rappi)}` : undefined}
                textos={TEXTOS_DIA}
              />
            </>
          ) : (
            <>
              <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <h3 className="text-sm font-semibold">Venta acumulada en el día</h3>
                <LeyendaOrigen
                  solo={origenes}
                  extra={
                    v.hayBase ? [{ color: SERIE_BASE, etiqueta: `${v.dia}, día completo`, linea: true }] : []
                  }
                />
              </div>
              <CurvaHoy
                hoy={v.ventaTramo}
                base={v.baseVentaTramo}
                hastaTramo={v.hastaTramo}
                etiquetaBase={v.dia}
                paso={v.paso}
                cerrado={v.modo !== 'vivo'}
                corto={m.corto}
              />
              {v.paso > 1 && (
                <p className="mt-2 text-xs text-muted-foreground">
                  Por hora: de los días de hace más de una semana solo se guardan las horas.
                </p>
              )}
            </>
          )}
        </div>
      </section>

      {/* 2. Dónde: el mapa de la ciudad con cada sucursal o el mapa por estado, con su lista del mismo color. */}
      {ciudad ? (
        <MapaCiudadTablero ciudad={ciudad} filas={v.ciudades.flatMap((g) => g.sucursales)} momento={m} />
      ) : (
        <>
      <div data-entra style={{ '--i': 1 } as React.CSSProperties} className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <Tarjeta
          className="xl:col-span-8"
          titulo={`México ${m.cuando}, por estado`}
          descripcion={`${v.estados.filter((e) => e.sucursales).length} estados con ${v.sinTienda.length ? 'tienda en Rappi' : 'sucursales'}. Pasa el cursor o el foco por un estado para ver su detalle; el Valle de México va ampliado.`}
          acciones={
            <Segmentos
              etiqueta="Color del mapa"
              opciones={[
                { id: 'venta', texto: 'Venta' },
                { id: 'cambio', texto: 'Cambio' },
              ]}
              activa={modoMapa}
              alCambiar={(x) => alModoMapa(x as 'venta' | 'cambio')}
            />
          }
        >
          <MapaMexico estados={v.estados} modo={modoMapa} momento={m} />
          {v.sinEstado.length > 0 && (
            <p className="mt-3 text-xs text-muted-foreground">
              Sin estado asignado: {v.sinEstado.join(', ')}.
            </p>
          )}
        </Tarjeta>
        <Tarjeta
          className="xl:col-span-4"
          titulo="Por estado"
          descripcion={
            modoMapa === 'venta'
              ? `De más a menos venta ${m.cuando}, con el color del mapa.`
              : `Cambio contra ${m.contra}, con el color del mapa.`
          }
        >
          {/* relative: los textos solo para lectores de pantalla quedan dentro del recorte (no alargan la página). */}
          <div className="relative -mr-2 max-h-[32rem] overflow-auto pr-2">
            <ListaEstados estados={v.estados} modo={modoMapa} />
          </div>
        </Tarjeta>
      </div>

        </>
      )}

      {/* 3. Cuándo y de dónde: ritmo por hora (o lo más vendido del rango) y mezcla por origen. */}
      <div data-entra style={{ '--i': 2 } as React.CSSProperties} className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {v.rango ? (
          <Tarjeta
            className="xl:col-span-7"
            titulo="Lo más vendido"
            descripcion={`Por importe, ${m.cuando}: producto con sus personalizaciones, y en cuántas sucursales se vendió.`}
          >
            {v.rango.productos.length === 0 ? (
              <Vacio titulo="Sin productos en el rango" />
            ) : (
              <>
                <BarrasOrigen filas={v.rango.productos} />
                <p className="mt-4 text-xs text-muted-foreground">* {NOTA_LINEAS}</p>
              </>
            )}
          </Tarjeta>
        ) : (
          <Tarjeta
            className="xl:col-span-7"
            titulo="Pedidos por hora"
            descripcion={
              v.pico
                ? `Hora pico: ${hh(v.pico.hora)} a ${hh(v.pico.hora + 1)}, con ${numero(v.pico.pedidos)} pedidos. En gris, ${v.dia}${v.modo === 'vivo' ? ' hasta el mismo corte' : ''}.`
                : `${capital(m.cuando)} por origen; en gris, ${v.dia}${v.modo === 'vivo' ? ' hasta el mismo corte' : ''}.`
            }
          >
            <div className="space-y-3">
              <LeyendaOrigen
                solo={origenes}
                extra={v.hayBase ? [{ color: '#e4dfd5', etiqueta: v.dia }] : []}
              />
              <ColumnasHora
                hoy={v.pedidosHora}
                base={v.basePedidosHora}
                baseHasta={v.baseHastaPedidosHora}
                horaEnCurso={v.horaEnCurso}
                ultimaHora={v.ultimaHoraConDatos}
                etiquetaBase={v.dia}
                corto={m.corto}
              />
            </div>
          </Tarjeta>
        )}
        <Tarjeta
          className="xl:col-span-5"
          titulo="De dónde viene la venta"
          descripcion={`${capital(m.cuando)}, por origen. El cambio es contra ${m.contra}.`}
        >
          <MezclaOrigen filas={v.mezcla} momento={m} />
        </Tarjeta>
      </div>

      {/* 3b. Tablero de ciudad: un producto buscado, en cada sucursal (migración 129). */}
      {ciudad && (
        <div data-entra style={{ '--i': 3 } as React.CSSProperties}>
          <VentaProducto
            ciudad={ciudad}
            datos={datos}
            origen={origen}
            momento={m}
            elegido={producto}
            alElegir={alProducto}
          />
        </div>
      )}

      {/* 4. Cada sucursal: las 5 que más venden y cada ciudad con todas las suyas. */}
      <div data-entra style={{ '--i': ciudad ? 4 : 3 } as React.CSSProperties}>
        <Tarjeta
          titulo={v.modo === 'vivo' ? 'Cómo va cada sucursal hoy' : `Cómo le fue a cada sucursal ${m.cuando}`}
          descripcion={
            ciudad
              ? `Las 5 que más ${v.modo === 'vivo' ? 'venden' : 'vendieron'} y, abajo, todas. El cambio es contra ${m.contra}.`
              : `Las 5 que más ${v.modo === 'vivo' ? 'venden' : 'vendieron'} y, abajo, cada ciudad: ábrela para ver todas sus sucursales. El cambio es contra ${m.contra}.`
          }
        >
          <div className="space-y-7">
            {v.top.length === 0 ? (
              <Vacio titulo={v.modo === 'vivo' ? 'Sin ventas hoy todavía' : `Sin ventas ${m.cuando}`} />
            ) : (
              <Podio
                enCiudad={!!ciudad}
                filas={v.top}
                titulo={
                  v.modo === 'vivo' ? 'Las 5 que más venden hoy' : `Las 5 que más vendieron ${m.cuando}`
                }
              />
            )}
            {ciudad ? (
              <section aria-labelledby="mx-todas">
                <h3 id="mx-todas" className="mb-2 text-sm font-semibold">
                  Las {v.ciudades.reduce((a, g) => a + g.sucursales.length, 0)} sucursales de {ciudad.nombre}
                </h3>
                <TablaCiudad filas={v.ciudades.flatMap((g) => g.sucursales)} momento={m} />
              </section>
            ) : (
              <Ciudades grupos={v.ciudades} momento={m} />
            )}
            {v.sinTienda.length > 0 && (
              <p className="text-xs text-muted-foreground">
                Sin tienda en Rappi (no cuentan en este filtro):{' '}
                {lista(v.sinTienda.map((s) => `${s.nombre} (${s.ciudad})`))}.
              </p>
            )}
          </div>
        </Tarjeta>
      </div>

      {/* 5. El periodo: semanas completas o un rango con fechas propias. */}
      <section
        data-entra
        style={{ '--i': ciudad ? 5 : 4 } as React.CSSProperties}
        aria-labelledby="mx-periodo"
        className="space-y-5"
      >
        <div className="placa flex flex-wrap items-center justify-between gap-3 px-3 py-2">
          <h2 id="mx-periodo" className="font-display text-lg font-bold">
            {periodoRango
              ? `Del ${diaMes(datos.periodo.desde)} al ${diaMes(datos.periodo.hasta)}`
              : `Últimas ${semanas} semanas`}
            <span className="ml-2 text-xs font-normal text-muted-foreground">
              {periodoRango
                ? `${numero(diasEntre(datos.periodo.desde, datos.periodo.hasta) + 1)} días, por semana de lunes a domingo`
                : `${etiquetaSemana(datos.periodo.desde, datos.periodo.hasta)}, de lunes a domingo`}
            </span>
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            {periodoRango && (
              <SelectorPeriodo
                key={`${periodoRango.desde}|${periodoRango.hasta}`}
                rango={periodoRango}
                alCambiar={alPeriodoRango}
              />
            )}
            <Segmentos
              etiqueta="Semanas"
              opciones={[
                ...SEMANAS.map((n) => ({ id: String(n), texto: `${n} sem.` })),
                { id: 'rango', texto: 'Rango' },
              ]}
              activa={periodoRango ? 'rango' : String(semanas)}
              alCambiar={(n) =>
                n === 'rango'
                  ? !periodoRango &&
                    alPeriodoRango({ desde: datos.periodo.desde, hasta: datos.periodo.hasta })
                  : alSemanas(Number(n) as (typeof SEMANAS)[number])
              }
            />
          </div>
        </div>
        {datos.periodo.diasLeidos === 0 ? (
          <Tarjeta>
            <Vacio titulo="Todavía no hay semanas guardadas">
              Las semanas aparecen cuando el corte guarda su historial.
            </Vacio>
          </Tarjeta>
        ) : (
          <>
            <dl className="grid grid-cols-2 gap-y-5 rounded-2xl border border-line bg-surface p-5 shadow-card sm:grid-cols-4 sm:divide-x sm:divide-line">
              <Numero
                etiqueta="Venta del periodo"
                grande
                nota={`${dinero(v.periodo.porSemana, MXN, false)} por semana en promedio`}
              >
                <Cifra valor={v.periodo.venta} formato={(x) => dinero(Math.round(x), MXN, false)} />
              </Numero>
              <Numero
                etiqueta="Pedidos"
                grande
                nota={v.periodo.porDia ? `${numero(Math.round(v.periodo.porDia))} por día en promedio` : null}
              >
                <Cifra valor={v.periodo.pedidos} formato={(x) => numero(Math.round(x))} />
              </Numero>
              <Numero
                etiqueta="Ticket promedio"
                grande
                nota={<Delta valor={v.periodo.ticketVsAnterior} sufijo="última semana vs la anterior" />}
              >
                {v.periodo.pedidos
                  ? dinero(Math.round(v.periodo.venta / v.periodo.pedidos), MXN, false)
                  : '—'}
              </Numero>
              <Numero
                etiqueta="Última semana"
                grande
                nota={<Delta valor={v.periodo.ultimaVsAnterior} sufijo="vs la anterior" />}
              >
                {v.periodo.ultima === null ? '—' : dinero(v.periodo.ultima, MXN, false)}
              </Numero>
            </dl>
            <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
              <Tarjeta
                className="xl:col-span-7"
                titulo="Venta por semana"
                descripcion={`Apilada por origen, con el cambio contra la semana anterior. Una semana sin todos sus días guardados va rayada.${v.periodo.orillas ? ' Las semanas de las orillas solo cuentan los días del rango y no llevan cambio.' : ''}${v.periodo.conAperturas ? ' El cambio no cuenta las sucursales que aún no abrían la semana anterior.' : ''}${v.rappi ? ` Rappi se lee del portal desde el ${diaMes(v.rappi.desde)}: las semanas anteriores no lo incluyen.` : ''}`}
              >
                <div className="space-y-3">
                  <LeyendaOrigen solo={origenes} />
                  <SemanasApiladas
                    semanas={v.semanas}
                    rappiDesde={v.rappi?.semana ?? null}
                    rappiTexto={v.rappi ? `Rappi desde el ${diaMes(v.rappi.desde)}` : undefined}
                  />
                </div>
              </Tarjeta>
              <Tarjeta
                className="xl:col-span-5"
                titulo="Venta por día"
                descripcion="Cada línea es un día de la semana, semana por semana y en la misma escala; la punteada es su promedio."
              >
                <TendenciaDias
                  dias={v.calendario}
                  desde={v.periodo.lunes}
                  semanas={v.periodo.columnas}
                  dentro={v.periodo.orillas ? { desde: datos.periodo.desde, hasta: datos.periodo.hasta } : undefined}
                />
              </Tarjeta>
            </div>
            <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
              <Tarjeta
                className="xl:col-span-5"
                titulo="Lo más vendido"
                descripcion="Por importe: producto con sus personalizaciones, y en cuántas sucursales se vendió."
              >
                {v.productos.length === 0 ? (
                  <Vacio titulo="Sin productos en el periodo" />
                ) : (
                  <>
                    <BarrasOrigen filas={v.productos} />
                    <p className="mt-4 text-xs text-muted-foreground">* {NOTA_LINEAS}</p>
                  </>
                )}
              </Tarjeta>
              <Tarjeta
                className="xl:col-span-7"
                titulo="Sucursales en el periodo"
                descripcion="Ordenadas por venta, con su tendencia semana a semana y el cambio de la última semana contra la anterior. Toca una para abrir su tablero."
                cuerpo={false}
              >
                <TablaSucursales filas={v.tabla} />
              </Tarjeta>
            </div>
          </>
        )}
      </section>
    </>
  );
}

/** Control segmentado con un punto de color opcional (los orígenes llevan su color). */
function Numero({
  etiqueta,
  nota,
  grande,
  children,
}: {
  etiqueta: string;
  nota?: React.ReactNode;
  grande?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="min-w-0 px-0 sm:px-4 sm:first:pl-0">
      <dt className="truncate text-xs font-medium text-ink-2">{etiqueta}</dt>
      <dd
        className={cn(
          'mt-1 truncate font-display font-black leading-tight tracking-[-0.02em]',
          grande ? 'text-[1.75rem]' : 'text-[1.5rem]',
        )}
      >
        {children}
      </dd>
      {nota && <dd className="mt-1 text-xs text-muted-foreground">{nota}</dd>}
    </div>
  );
}

type Calculo = ReturnType<typeof calcular>;

/** Las 5 sucursales que más venden: rango, nombre, barra por origen a la misma escala, venta y cambio. */
function Podio({
  filas,
  titulo,
  enCiudad = false,
}: {
  filas: Calculo['top'];
  titulo: string;
  /** Tablero de ciudad: en lugar de la ciudad (la misma en todas), la colonia de la sucursal. */
  enCiudad?: boolean;
}) {
  const max = Math.max(1, ...filas.map((f) => f.venta));
  return (
    <section aria-labelledby="mx-top">
      <h3 id="mx-top" className="mb-2 text-sm font-semibold">
        {titulo}
      </h3>
      <ol className="divide-y divide-line">
        {filas.map((s, i) => (
          <li
            key={s.companyId}
            className="grid grid-cols-[2.25rem_minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 py-3 sm:grid-cols-[2.5rem_minmax(0,14rem)_minmax(0,1fr)_7.5rem_5rem]"
          >
            <span
              className={cn(
                'font-display text-[1.75rem] font-black leading-none tabular',
                i === 0 ? 'text-crema-strong' : 'text-ink',
              )}
            >
              {i + 1}
            </span>
            <span className="min-w-0">
              <EnlaceSucursal
                companyId={s.companyId}
                className="block truncate font-semibold hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
              >
                {s.nombre}
              </EnlaceSucursal>
              <span className="block truncate text-xs text-muted-foreground tabular">
                {enCiudad ? (configDe(s.companyId)?.ubicacion ?? s.ciudad) : s.ciudad} · {numero(s.pedidos)}{' '}
                pedidos · ticket{' '}
                {s.pedidos ? dinero(Math.round(s.venta / s.pedidos), MXN, false) : '—'}
              </span>
            </span>
            <span
              aria-hidden="true"
              className="col-span-3 col-start-1 row-start-2 block h-3 overflow-hidden rounded-full bg-surface-2 sm:col-span-1 sm:col-start-auto sm:row-start-auto"
            >
              <span
                className="mx-barra flex h-full gap-[2px] overflow-hidden rounded-full"
                style={{ width: `${(s.venta / max) * 100}%`, '--i': i } as React.CSSProperties}
              >
                {ORIGENES.map((o) =>
                  (s.por[o] ?? 0) > 0 ? (
                    <span key={o} style={{ flexGrow: s.por[o], backgroundColor: COLOR_ORIGEN[o] }} />
                  ) : null,
                )}
              </span>
            </span>
            <span className="text-right">
              <span className="block font-display text-lg font-black tabular sm:text-xl">
                {dinero(s.venta, MXN, false)}
              </span>
              <span className="mt-0.5 block sm:hidden">
                <Cambio valor={s.delta} umbral={UMBRAL} />
              </span>
            </span>
            <span className="hidden text-right sm:block">
              <Cambio valor={s.delta} umbral={UMBRAL} />
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** Cada ciudad en una fila que se abre para mostrar todas sus sucursales. */
function Ciudades({ grupos, momento }: { grupos: Calculo['ciudades']; momento: Momento }) {
  const [abiertas, setAbiertas] = useState<Set<string>>(new Set());
  const [todas, setTodas] = useState(false);
  const visibles = todas ? grupos : grupos.slice(0, CIUDADES_VISIBLES);
  const max = Math.max(1, ...grupos.map((g) => g.venta));
  const alternar = (c: string) =>
    setAbiertas((s) => {
      const n = new Set(s);
      if (n.has(c)) n.delete(c);
      else n.add(c);
      return n;
    });
  return (
    <section aria-labelledby="mx-ciudades">
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
        <h3 id="mx-ciudades" className="text-sm font-semibold">
          Por ciudad
          <span className="ml-2 text-xs font-normal text-muted-foreground">{grupos.length} ciudades</span>
        </h3>
        <button
          type="button"
          onClick={() =>
            setAbiertas((s) =>
              s.size === visibles.length ? new Set() : new Set(visibles.map((g) => g.ciudad)),
            )
          }
          className="text-xs font-semibold text-ink-2 underline-offset-2 hover:underline"
        >
          {abiertas.size === visibles.length ? 'Cerrar todas' : 'Abrir todas'}
        </button>
      </div>
      <ul className="overflow-hidden rounded-xl border border-line bg-surface/60">
        {visibles.map((g) => {
          const abierta = abiertas.has(g.ciudad);
          const panel = `mx-ciudad-${g.ciudad.replace(/\W+/g, '-')}`;
          return (
            <li key={g.ciudad} className="border-b border-line last:border-b-0">
              <button
                type="button"
                aria-expanded={abierta}
                aria-controls={panel}
                onClick={() => alternar(g.ciudad)}
                className="grid w-full grid-cols-[1rem_minmax(0,1fr)_auto] items-center gap-x-3 px-3 py-2.5 text-left text-sm transition-colors duration-150 hover:bg-surface-2/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ink sm:grid-cols-[1rem_minmax(0,13rem)_minmax(0,1fr)_7rem_5rem]"
              >
                <ChevronRight
                  size={16}
                  aria-hidden="true"
                  className={cn(
                    'text-muted-foreground transition-transform duration-200',
                    abierta && 'rotate-90',
                  )}
                />
                <span className="min-w-0">
                  <span className="block truncate font-semibold">{g.ciudad}</span>
                  <span className="block text-xs text-muted-foreground">
                    {g.sucursales.length} {g.sucursales.length === 1 ? 'sucursal' : 'sucursales'}
                    {g.conVenta < g.sucursales.length ? `, ${g.conVenta} con venta` : ''}
                  </span>
                </span>
                <span
                  aria-hidden="true"
                  className="hidden h-2 overflow-hidden rounded-full bg-surface-2 sm:block"
                >
                  <span
                    className="mx-barra flex h-full gap-[2px] overflow-hidden rounded-full"
                    style={{ width: `${(g.venta / max) * 100}%` }}
                  >
                    {ORIGENES.map((o) =>
                      (g.por[o] ?? 0) > 0 ? (
                        <span key={o} style={{ flexGrow: g.por[o], backgroundColor: COLOR_ORIGEN[o] }} />
                      ) : null,
                    )}
                  </span>
                </span>
                <span className="text-right">
                  <span className="block font-semibold tabular">{dinero(g.venta, MXN, false)}</span>
                  <span className="mt-0.5 block sm:hidden">
                    <Cambio valor={g.delta} umbral={UMBRAL} />
                  </span>
                </span>
                <span className="hidden text-right sm:block">
                  <Cambio valor={g.delta} umbral={UMBRAL} />
                </span>
              </button>
              <div
                id={panel}
                role="region"
                aria-label={`Sucursales de ${g.ciudad}`}
                className="mx-panel grid"
                data-abierto={abierta || undefined}
              >
                <div className="min-h-0 overflow-hidden">
                  {abierta && <TablaCiudad filas={g.sucursales} momento={momento} />}
                </div>
              </div>
            </li>
          );
        })}
      </ul>
      {grupos.length > CIUDADES_VISIBLES && (
        <Button variant="outline" size="sm" className="mt-3" onClick={() => setTodas((t) => !t)}>
          {todas ? 'Ver menos ciudades' : `Ver las ${grupos.length} ciudades`}
        </Button>
      )}
    </section>
  );
}

function TablaCiudad({
  filas,
  momento,
}: {
  filas: Calculo['ciudades'][number]['sucursales'];
  momento: Momento;
}) {
  const max = Math.max(1, ...filas.map((f) => f.venta));
  return (
    <div className="relative overflow-x-auto bg-surface-2/40 px-3 pb-3 pt-1">
      <table className="w-full min-w-[34rem] text-sm">
        <thead>
          <tr className="text-xs text-muted-foreground">
            <th className="py-2 text-left font-medium">Sucursal</th>
            <th className="w-[38%] py-2 text-left font-medium">Venta</th>
            <th className="py-2 text-right font-medium">Pedidos</th>
            <th className="py-2 text-right font-medium">Ticket</th>
            <th className="py-2 text-right font-medium">{momento.columna}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {filas.map((s) => (
            <tr key={s.companyId}>
              <td className="py-2 pr-3">
                <EnlaceSucursal companyId={s.companyId} className="font-medium hover:underline">
                  {s.nombre}
                </EnlaceSucursal>
                {(s.sinCorte || !s.completa) && (
                  <span className="ml-2 text-xs text-muted-foreground">
                    {s.sinCorte
                      ? momento.cuando === 'hoy'
                        ? 'sin corte de hoy'
                        : 'sin datos'
                      : 'lectura parcial'}
                  </span>
                )}
              </td>
              <td className="py-2 pr-3">
                <span className="flex items-center gap-2">
                  <span className="w-[5.5rem] shrink-0 text-right font-semibold tabular">
                    {s.sinCorte ? '—' : dinero(s.venta, MXN, false)}
                  </span>
                  <span
                    aria-hidden="true"
                    className="block h-2 flex-1 overflow-hidden rounded-full bg-surface"
                  >
                    <span
                      className="flex h-full gap-[2px] overflow-hidden rounded-full"
                      style={{ width: `${(s.venta / max) * 100}%` }}
                    >
                      {ORIGENES.map((o) =>
                        (s.por[o] ?? 0) > 0 ? (
                          <span key={o} style={{ flexGrow: s.por[o], backgroundColor: COLOR_ORIGEN[o] }} />
                        ) : null,
                      )}
                    </span>
                  </span>
                </span>
              </td>
              <td className="py-2 text-right tabular">{numero(s.pedidos)}</td>
              <td className="py-2 text-right tabular">
                {s.pedidos ? dinero(Math.round(s.venta / s.pedidos), MXN, false) : '—'}
              </td>
              <td className="py-2 text-right">
                <Cambio valor={s.delta} umbral={UMBRAL} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Tendencia semanal de una sucursal (venta por semana del periodo, misma escala dentro de la fila). */
function Tendencia({ serie, etiqueta }: { serie: number[]; etiqueta: string }) {
  const w = 80;
  const h = 24;
  const max = Math.max(1, ...serie);
  const pts = serie.map((v, i) => [
    2 + (i / Math.max(1, serie.length - 1)) * (w - 4),
    h - 3 - (v / max) * (h - 6),
  ]);
  const ultimo = pts[pts.length - 1];
  return (
    <svg width={w} height={h} role="img" aria-label={etiqueta} className="inline-block align-middle">
      <polyline
        points={pts.map((p) => p.map((n) => n.toFixed(1)).join(',')).join(' ')}
        fill="none"
        stroke={AZUL.fuerte}
        strokeWidth={1.5}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      {ultimo && <circle cx={ultimo[0]} cy={ultimo[1]} r={2.5} fill={AZUL.fuerte} />}
    </svg>
  );
}

function TablaSucursales({ filas }: { filas: Calculo['tabla'] }) {
  const max = Math.max(1, ...filas.map((f) => f.venta));
  return (
    // relative: sin él, los textos solo para lectores de pantalla («sube», «baja») escapan del recorte y alargan la
    // página miles de píxeles (quedaba solo el muro al final).
    <div className="relative max-h-[34rem] overflow-auto">
      <table className="tabla w-full min-w-[34rem] text-sm">
        <thead className="sticky top-0 z-[1]">
          <tr>
            <th className="text-left">Sucursal</th>
            <th className="w-[28%] text-left">Venta</th>
            <th className="text-right">Ticket</th>
            <th className="text-center">Semanas</th>
            <th className="text-right">Últ. semana</th>
          </tr>
        </thead>
        <tbody>
          {filas.map((f) => (
            <tr key={f.companyId}>
              <td>
                <EnlaceSucursal companyId={f.companyId} className="font-medium hover:underline">
                  {f.nombre}
                </EnlaceSucursal>
                <span className="block text-xs text-muted-foreground">
                  {f.ciudad} · {porcentaje(f.parte, 1)} del total
                </span>
              </td>
              <td>
                <span className="flex items-center gap-2">
                  <span className="w-24 shrink-0 text-right tabular font-semibold">
                    {dinero(f.venta, MXN, false)}
                  </span>
                  <span
                    aria-hidden="true"
                    className="flex h-2 flex-1 overflow-hidden rounded-full bg-surface-2"
                  >
                    <span
                      className="mx-barra flex h-full gap-[2px] overflow-hidden rounded-full"
                      style={{ width: `${(f.venta / max) * 100}%` }}
                    >
                      {ORIGENES.map((o) =>
                        (f.por[o] ?? 0) > 0 ? (
                          <span key={o} style={{ flexGrow: f.por[o], backgroundColor: COLOR_ORIGEN[o] }} />
                        ) : null,
                      )}
                    </span>
                  </span>
                </span>
              </td>
              <td className="text-right tabular">
                {f.pedidos ? dinero(Math.round(f.venta / f.pedidos), MXN, false) : '—'}
              </td>
              <td className="text-center">
                <Tendencia
                  serie={f.serie}
                  etiqueta={`Venta por semana de ${f.nombre}: ${f.serie.map((x) => dinero(x, MXN, false)).join(', ')}`}
                />
              </td>
              <td className="text-right">
                <Cambio valor={f.delta} umbral={UMBRAL} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const porOrigen = (c: Cifras, f: FiltroOrigen) =>
  Object.fromEntries(ORIGENES.filter((o) => pasa(o, f)).map((o) => [o, c[o]?.venta_cent ?? 0])) as Partial<
    Record<Origen, number>
  >;

/** Series por tramo (pedidos o venta) por origen; los orígenes fuera del filtro, en cero. */
function porTramo(tramos: PorOrigen<Serie>, f: FiltroOrigen, i: 0 | 1) {
  return Object.fromEntries(
    ORIGENES.map((o) => [o, pasa(o, f) && tramos[o] ? tramos[o]![i] : Array<number>(TRAMOS).fill(0)]),
  ) as Record<Origen, number[]>;
}
const sumaOrigenes = (r: Record<Origen, number[]>, n: number) =>
  Array.from({ length: n }, (_, j) => ORIGENES.reduce((a, o) => a + (r[o][j] ?? 0), 0));
const aHoras = (s: number[]) =>
  Array.from({ length: 24 }, (_, h) => s.slice(h * 6, h * 6 + 6).reduce((a, b) => a + b, 0));

/** Todo lo que se pinta, con el filtro de origen aplicado. Exportada para las pruebas. */
/** Las 10 que más venden por importe, con el filtro de origen (periodo o rango). */
function masVendidos(lista: TableroMexico['periodo']['productos'], f: FiltroOrigen) {
  const prods = lista
    .map((p) => {
      const por = Object.fromEntries(
        (Object.entries(p.por) as [Origen, [number, number]][])
          .filter(([o]) => pasa(o, f))
          .map(([o, x]) => [o, x[1]]),
      ) as Partial<Record<Origen, number>>;
      const lineas = (Object.entries(p.por) as [Origen, [number, number]][])
        .filter(([o]) => pasa(o, f))
        .reduce((acc, [, x]) => acc + x[0], 0);
      const importe = Object.values(por).reduce((acc, x) => acc + (x ?? 0), 0);
      return { p, por, lineas, importe };
    })
    .filter((x) => x.importe > 0)
    .sort((x, y) => y.importe - x.importe);
  const totalProd = prods.reduce((acc, x) => acc + x.importe, 0);
  return prods.slice(0, 10).map((x) => ({
    clave: x.p.clave,
    nombre: x.p.nombre,
    detalle: `${x.p.sucursales} suc.`,
    por: x.por,
    valor: (
      <>
        <span className="font-semibold">{dinero(x.importe, MXN, false)}</span>
        <span className="ml-2 text-xs text-muted-foreground">
          {porcentaje(totalProd ? x.importe / totalProd : null, 0)}
        </span>
      </>
    ),
    nota: `${numero(x.lineas)} lín.*`,
  }));
}

export function calcular(d: TableroMexico, f: FiltroOrigen) {
  // Con el filtro Rappi solo cuentan las sucursales con tienda en el portal. Las demás van aparte, como «sin tienda
  // en Rappi», nunca como venta cero. Sin el campo `rappi` (respuestas viejas), cuentan todas.
  const sinTienda = f === 'rappi' ? d.hoy.sucursales.filter((s) => s.rappi === false) : [];
  const ss = f === 'rappi' ? d.hoy.sucursales.filter((s) => s.rappi !== false) : d.hoy.sucursales;
  const conCorte = ss.filter((s) => !s.sinCorte);
  const hoy = sumar(
    conCorte.map((s) => s.hoy),
    f,
  );
  const comparables = conCorte.filter((s) => s.comparable);
  const hoyC = sumar(
    comparables.map((s) => s.comparable!.hoy),
    f,
  );
  const baseC = sumar(
    comparables.map((s) => s.comparable!.base),
    f,
  );
  // Qué se ve: hoy en vivo, un día cerrado (contra el mismo día de la semana anterior, completo) o un rango (contra
  // los mismos días justo antes).
  const modo = d.modo ?? 'vivo';
  const r = modo === 'rango' ? (d.rango ?? null) : null;
  const fecha =
    modo === 'dia' && d.fecha
      ? d.fecha
      : new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City' }).format(new Date(d.generadoEn));
  const diaBase = sumarDias(fecha, -7);
  const dia = r
    ? etiquetaSemana(r.previoDesde, r.previoHasta)
    : `el ${nombreDia(diaBase)} ${diaMes(diaBase)}`;
  const diasRango = r ? diasEntre(r.desde, r.hasta) + 1 : 0;
  // Con días en curso (el rango llega a hoy), el cambio compara solo los cerrados (`cerrados`).
  const enCurso = r?.enCurso ?? null;
  const cerrados = r ? (r.cerrados ?? diasRango) : 0;
  const sinCurso = diasRango - cerrados;
  const nBase = enCurso ? cerrados : diasRango;
  const contraBase = r
    ? nBase === 1
      ? `el día anterior (${nombreDia(r.previoDesde)} ${diaMes(r.previoDesde)})`
      : `los ${numero(nBase)} días anteriores (${dia})`
    : '';
  // Normalmente el día en curso es hoy; pasada la medianoche del centro, otra zona puede seguir en el día anterior.
  const sinEnCurso = !enCurso
    ? ''
    : sinCurso > 1
      ? 'sin los días que aún no cierran'
      : enCurso === fecha
        ? 'sin hoy, que va en curso'
        : `sin el ${diaMes(enCurso)}, que aún no cierra en todas las zonas`;
  const momento: Momento =
    modo === 'vivo'
      ? { ...MOMENTO_HOY, contra: `${dia} a la misma hora` }
      : r
        ? {
            cuando: `del ${diaMes(r.desde)} al ${diaMes(r.hasta)}`,
            corto: `${diaMes(r.desde)} a ${diaMes(r.hasta)}`,
            contra: enCurso ? `${contraBase}, ${sinEnCurso}` : contraBase,
            columna: 'vs días antes',
          }
        : {
            cuando: `el ${nombreDia(fecha)} ${diaMes(fecha)}`,
            corto: `${nombreDia(fecha).slice(0, 3)} ${diaMes(fecha)}`,
            contra: dia,
            columna: 'vs sem. pasada',
          };
  const titulo =
    modo === 'vivo'
      ? 'Venta de hoy'
      : r
        ? r.desde === r.hasta && r.hasta === fecha
          ? 'Venta de hoy'
          : `Venta del ${diaMes(r.desde)} ${r.hasta === fecha ? 'a hoy' : `al ${diaMes(r.hasta)}`}`
        : `Venta del ${nombreDia(fecha)} ${diaMes(fecha)}`;
  const k = d.hoy.curva.hastaTramo;
  // Las sucursales en otra zona comparan a la misma hora LOCAL (una hora antes o después que el centro).
  const otraZona = new Set(comparables.map((s) => s.comparadoA)).size > 1;
  const parciales =
    comparables.length < conCorte.length ? `, ${comparables.length} de ${conCorte.length} sucursales` : '';
  const comparable =
    comparables.length && baseC.venta > 0
      ? {
          venta: variacion(hoyC.venta, baseC.venta),
          pedidos: variacion(hoyC.pedidos, baseC.pedidos),
          ticket:
            hoyC.pedidos && baseC.pedidos
              ? variacion(hoyC.venta / hoyC.pedidos, baseC.venta / baseC.pedidos)
              : null,
          sufijo:
            modo === 'vivo'
              ? `vs ${dia} a las ${hhmm(k * TRAMO_SEGUNDOS)}${otraZona ? ' (hora local)' : ''}${parciales}`
              : r
                ? `vs ${momento.contra}${parciales}`
                : `vs ${dia}, día completo${parciales}`,
        }
      : null;

  // Curva y ritmo, por tramo de 10 min y hora local (armarHoy ya cortó hoy y la semana pasada en el mismo tramo).
  const { curva } = d.hoy;
  const hayBase = Object.keys(curva.base).length > 0;
  const ventaTramo = porTramo(curva.hoy, f, 1);
  const baseVentaTramo = hayBase ? sumaOrigenes(porTramo(curva.base, f, 1), TRAMOS) : null;
  const pedidosHora = Object.fromEntries(
    ORIGENES.map((o) => [o, aHoras(porTramo(curva.hoy, f, 0)[o])]),
  ) as Record<Origen, number[]>;
  const basePedidosHora = hayBase ? aHoras(sumaOrigenes(porTramo(curva.base, f, 0), TRAMOS)) : null;
  const baseHastaPedidosHora = hayBase ? aHoras(sumaOrigenes(porTramo(curva.baseHasta, f, 0), TRAMOS)) : null;
  const horaEnCurso = k % 6 ? Math.floor(k / 6) : null;
  const ultimaHoraConDatos = Math.max(0, Math.ceil(k / 6) - 1);
  const totalHora = (h: number) => ORIGENES.reduce((a, o) => a + pedidosHora[o][h], 0);
  const ventaEnHora = (s: Record<Origen, number[]>, h: number) =>
    ORIGENES.reduce((a, o) => a + s[o].slice(h * 6, h * 6 + 6).reduce((x, y) => x + y, 0), 0);
  const pico = Array.from({ length: 24 }, (_, h) => h)
    .filter((h) => h <= ultimaHoraConDatos && h !== horaEnCurso && totalHora(h) > 0)
    .reduce<{ hora: number; pedidos: number; venta: number } | null>(
      (m, h) =>
        m === null || totalHora(h) > m.pedidos
          ? { hora: h, pedidos: totalHora(h), venta: ventaEnHora(ventaTramo, h) }
          : m,
      null,
    );
  // Última hora completa (todas las sucursales del corte de referencia) contra la misma hora de la semana pasada.
  // Solo en vivo: en un día cerrado la última hora es la de las 23:00.
  const hu = Math.floor(k / 6) - 1;
  // Para el cambio, sin la venta de las que la semana pasada aún no abrían.
  const ventaSinBase = curva.sinBase ? ventaEnHora(porTramo(curva.sinBase, f, 1), hu) : 0;
  const ultimaHora =
    modo === 'vivo' && hu >= 0
      ? {
          etiqueta: `${hh(hu)} a ${hh(hu + 1)}`,
          venta: ventaEnHora(ventaTramo, hu),
          delta: hayBase
            ? variacion(ventaEnHora(ventaTramo, hu) - ventaSinBase, ventaEnHora(porTramo(curva.baseHasta, f, 1), hu) || null)
            : null,
        }
      : null;

  const celdas = ss.map((s) => {
    const t = filtrar(s.hoy, f);
    const delta = s.comparable
      ? variacion(filtrar(s.comparable.hoy, f).venta_cent, filtrar(s.comparable.base, f).venta_cent || null)
      : null;
    return { ...s, venta: t.venta_cent, pedidos: t.pedidos, delta, por: porOrigen(s.hoy, f) };
  });
  const sinVenta = celdas.filter((s) => !s.sinCorte && s.venta === 0).map((s) => s.nombre);

  // Mapa por estado.
  const estados = new Map<string, EstadoMapa & { hoyC: number; baseC: number }>();
  const sinEstado = new Set<string>();
  for (const s of celdas) {
    const clave = ESTADO_DE_CIUDAD[s.ciudad];
    if (!clave) {
      sinEstado.add(s.ciudad);
      continue;
    }
    const e = estados.get(clave) ?? {
      clave,
      sucursales: 0,
      venta: 0,
      delta: null,
      nombres: [],
      hoyC: 0,
      baseC: 0,
    };
    e.sucursales++;
    e.venta += s.venta;
    e.nombres.push(s.nombre);
    if (s.comparable) {
      e.hoyC += filtrar(s.comparable.hoy, f).venta_cent;
      e.baseC += filtrar(s.comparable.base, f).venta_cent;
    }
    estados.set(clave, e);
  }
  // Las sin tienda en Rappi se marcan en su estado (rayado si ninguna tiene), sin sumar venta ni sucursales.
  for (const s of sinTienda) {
    const clave = ESTADO_DE_CIUDAD[s.ciudad];
    if (!clave) {
      sinEstado.add(s.ciudad);
      continue;
    }
    const e = estados.get(clave) ?? {
      clave,
      sucursales: 0,
      venta: 0,
      delta: null,
      nombres: [],
      hoyC: 0,
      baseC: 0,
    };
    e.sinCanal = (e.sinCanal ?? 0) + 1;
    (e.nombresSinCanal ??= []).push(s.nombre);
    estados.set(clave, e);
  }
  for (const e of estados.values()) e.delta = e.baseC ? variacion(e.hoyC, e.baseC) : null;

  const top = [...celdas]
    .filter((s) => s.venta > 0)
    .sort((a, b) => b.venta - a.venta || a.nombre.localeCompare(b.nombre))
    .slice(0, 5);

  const mezcla: FilaMezcla[] = ORIGENES.filter((o) => pasa(o, f)).map((o) => {
    const h = comparables.reduce((a, s) => a + (s.comparable!.hoy[o]?.venta_cent ?? 0), 0);
    const b = comparables.reduce((a, s) => a + (s.comparable!.base[o]?.venta_cent ?? 0), 0);
    return {
      origen: o,
      venta: conCorte.reduce((a, s) => a + (s.hoy[o]?.venta_cent ?? 0), 0),
      pedidos: conCorte.reduce((a, s) => a + (s.hoy[o]?.pedidos ?? 0), 0),
      delta: b ? variacion(h, b) : null,
    };
  });

  // Ciudades, de más a menos venta, con todas sus sucursales.
  const ciudades = [...new Set(ss.map((s) => s.ciudad))]
    .map((ciudad) => {
      const de = celdas.filter((s) => s.ciudad === ciudad);
      const comp = de.filter((s) => s.comparable);
      const h = sumar(
        comp.map((s) => s.comparable!.hoy),
        f,
      ).venta;
      const b = sumar(
        comp.map((s) => s.comparable!.base),
        f,
      ).venta;
      const por: Partial<Record<Origen, number>> = {};
      for (const s of de) for (const o of ORIGENES) if (s.por[o]) por[o] = (por[o] ?? 0) + s.por[o]!;
      return {
        ciudad,
        venta: de.reduce((a, s) => a + s.venta, 0),
        pedidos: de.reduce((a, s) => a + s.pedidos, 0),
        delta: b ? variacion(h, b) : null,
        conVenta: de.filter((s) => s.venta > 0).length,
        por,
        sucursales: [...de].sort((x, y) => y.venta - x.venta || x.nombre.localeCompare(y.nombre)),
      };
    })
    .sort((a, b) => b.venta - a.venta || a.ciudad.localeCompare(b.ciudad));

  // Periodo: semanas completas o, con fechas propias, un rango que puede cortar las semanas de las orillas. Una
  // semana de orilla solo cuenta sus días dentro del rango: se rotula con su primer día, no se raya (no le faltan días
  // guardados) y no lleva cambio (tiene menos días que la de junto).
  const pDesde = d.periodo.desde;
  const pHasta = d.periodo.hasta;
  const diasPeriodo = diasEntre(pDesde, pHasta) + 1;
  const lunesPeriodo = lunesDe(pDesde);
  const orillas = lunesPeriodo !== pDesde || diasPeriodo % 7 !== 0;
  const enRango = (lunes: string) => {
    const ini = lunes < pDesde ? pDesde : lunes;
    const fin = sumarDias(lunes, 6) > pHasta ? pHasta : sumarDias(lunes, 6);
    return { ini, n: diasEntre(ini, fin) + 1 };
  };
  // El cambio entre dos semanas solo suma las sucursales que ya habían abierto al empezar la primera: una apertura no
  // es crecimiento. La venta de la semana sigue siendo la de todas.
  const abiertasEn = (lunes: string) =>
    d.periodo.sucursales.filter((s) => abiertaDesde(configDe(s.companyId), lunes));
  const comparar = (semana: string, base: string) => {
    const mismas = abiertasEn(base);
    const suma = (lunes: string) =>
      sumar(
        mismas.map((s) => s.porSemana[lunes] ?? {}),
        f,
      );
    return { actual: suma(semana), previa: suma(base) };
  };
  const conAperturas = d.periodo.semanas.length > 1 && abiertasEn(d.periodo.semanas[0].semana).length < d.periodo.sucursales.length;
  const semanas: SemanaColumna[] = d.periodo.semanas.map((w, i, xs) => {
    const previa = xs[i - 1];
    const { ini, n } = enRango(w.semana);
    const c = previa && w.dias >= 7 && previa.dias >= 7 ? comparar(w.semana, previa.semana) : null;
    return {
      clave: w.semana,
      etiqueta: diaMes(ini).replace('.', ''),
      por: porOrigen(w.cifras, f),
      parcial: w.dias < n,
      delta: c ? variacion(c.actual.venta, c.previa.venta || null) : null,
    };
  });
  const completas = d.periodo.semanas.filter((w) => w.dias >= 7);
  const ultimaW = completas.at(-1);
  const anteriorW = completas.at(-2);
  const u = ultimaW ? filtrar(ultimaW.cifras, f) : null;
  const uc = ultimaW && anteriorW ? comparar(ultimaW.semana, anteriorW.semana) : null;
  const tp = d.periodo.semanas.reduce(
    (acc, w) => {
      const x = filtrar(w.cifras, f);
      return { venta: acc.venta + x.venta_cent, pedidos: acc.pedidos + x.pedidos };
    },
    { venta: 0, pedidos: 0 },
  );
  const diasConDatos = d.periodo.dias.filter((x) => sumaFiltrada(x.pedidos, f) > 0).length;
  const primeraRappi = d.periodo.dias.find((x) => (x.venta.rappi ?? 0) > 0)?.fecha ?? null;
  const rappi =
    (f === 'todos' || f === 'rappi') && primeraRappi && primeraRappi > d.periodo.desde
      ? { desde: primeraRappi, semana: lunesDe(primeraRappi) }
      : null;
  const calendario = d.periodo.dias.map((x) => ({
    fecha: x.fecha,
    venta: sumaFiltrada(x.venta, f),
    pedidos: sumaFiltrada(x.pedidos, f),
  }));

  const productos = masVendidos(d.periodo.productos, f);

  // Rango: la venta de cada día (todos los días, también los que no tienen renglón) con el cambio contra el mismo
  // día de la semana anterior (del rango o del periodo de antes), lo más vendido y el promedio por día.
  const rango = r
    ? (() => {
        const ventaDe = new Map(
          [...r.diasPrevio, ...r.dias].map((x) => [x.fecha, sumaFiltrada(x.venta, f)] as const),
        );
        const deFecha = new Map(r.dias.map((x) => [x.fecha, x]));
        // Las que aún no abrían el mismo día de la semana anterior no entran en el cambio de ese día.
        const sinBase = (r.sinBase ?? []).map((g) => ({
          hasta: g.hasta,
          venta: new Map(g.dias.map((x) => [x.fecha, sumaFiltrada(x.venta, f)] as const)),
        }));
        const fuera = (fx: string, de: string) =>
          sinBase.reduce((acc, g) => acc + (fx <= g.hasta ? (g.venta.get(de) ?? 0) : 0), 0);
        const columnas: SemanaColumna[] = Array.from({ length: diasRango }, (_, i) => {
          const fx = sumarDias(r.desde, i);
          const x = deFecha.get(fx);
          const venta = x ? sumaFiltrada(x.venta, f) : 0;
          const hace7 = sumarDias(fx, -7);
          const antes = (ventaDe.get(hace7) ?? 0) - fuera(fx, hace7);
          // Un día en curso va a medias: sin cambio contra uno completo.
          const vaEnCurso = !!enCurso && fx >= enCurso;
          return {
            clave: fx,
            etiqueta: vaEnCurso && fx === fecha ? 'hoy' : diaMes(fx).replace('.', ''),
            por: Object.fromEntries(
              ORIGENES.filter((o) => pasa(o, f)).map((o) => [o, x?.venta[o] ?? 0]),
            ) as Partial<Record<Origen, number>>,
            parcial: false,
            delta: antes > 0 && !vaEnCurso ? variacion(venta - fuera(fx, fx), antes) : null,
          };
        });
        const primera = r.dias.find((x) => (x.venta.rappi ?? 0) > 0)?.fecha ?? null;
        // El promedio, de los días cerrados (un día a medias lo bajaría); si el rango es solo hoy, ese día.
        const diasPromedio = enCurso && cerrados ? cerrados : diasRango;
        const ventaPromedio =
          enCurso && cerrados
            ? r.dias.filter((x) => x.fecha < enCurso).reduce((a, x) => a + sumaFiltrada(x.venta, f), 0)
            : hoy.venta;
        return {
          dias: diasRango,
          diasPromedio,
          enCurso,
          notaEnCurso: !enCurso
            ? null
            : enCurso === fecha && sinCurso === 1
              ? 'Hoy va en curso: se actualiza cada 10 minutos y no lleva cambio.'
              : `Desde el ${diaMes(enCurso)} va en curso (aún no cierra en todas las zonas): se actualiza cada 10 minutos y no lleva cambio.`,
          porDia: ventaPromedio / diasPromedio,
          conAperturas: sinBase.some((g) => g.venta.size > 0),
          columnas,
          rappi: (f === 'todos' || f === 'rappi') && primera && primera > r.desde ? primera : null,
          productos: masVendidos(r.productos, f),
        };
      })()
    : null;

  // La tendencia de cada sucursal, con las semanas completas (una orilla corta bajaría la línea), si hay al menos 2.
  const llenas = d.periodo.semanas.filter((w) => enRango(w.semana).n === 7).map((w) => w.semana);
  const claves = llenas.length >= 2 ? llenas : d.periodo.semanas.map((w) => w.semana);
  const fueraDelCanal = new Set(sinTienda.map((s) => s.companyId));
  const filasPeriodo = d.periodo.sucursales
    .filter((s) => !fueraDelCanal.has(s.companyId))
    .map((s) => {
      const tt = filtrar(s.cifras, f);
      const serie = claves.map((c) => (s.porSemana[c] ? filtrar(s.porSemana[c], f).venta_cent : 0));
      const us =
        ultimaW && s.porSemana[ultimaW.semana] ? filtrar(s.porSemana[ultimaW.semana], f).venta_cent : null;
      const as =
        anteriorW && s.porSemana[anteriorW.semana] && abiertaDesde(configDe(s.companyId), anteriorW.semana)
          ? filtrar(s.porSemana[anteriorW.semana], f).venta_cent
          : null;
      return {
        companyId: s.companyId,
        nombre: s.nombre,
        ciudad: s.ciudad,
        venta: tt.venta_cent,
        pedidos: tt.pedidos,
        por: porOrigen(s.cifras, f),
        serie,
        delta: us !== null && as ? variacion(us, as) : null,
      };
    });
  const totalPeriodo = filasPeriodo.reduce((acc, s) => acc + s.venta, 0);
  const tabla = filasPeriodo
    .map((s) => ({ ...s, parte: totalPeriodo ? s.venta / totalPeriodo : null }))
    .sort((x, y) => y.venta - x.venta);

  const sinCorte = ss.length - conCorte.length;
  const incompletas = conCorte.filter((s) => !s.completa).length;
  const ese = modo === 'vivo' ? 'hoy' : 'ese día';
  // Un día o rango con Rappi contra una base sin Rappi del portal (antes de que se leyera): «Todo» sube de más.
  const rappiDe = (lado: 'hoy' | 'base') =>
    comparables.reduce((acc, s) => acc + (s.comparable![lado].rappi?.venta_cent ?? 0), 0);
  const avisos = [
    r
      ? r.incompletos
        ? `${r.incompletos} ${r.incompletos === 1 ? 'día de sucursal' : 'días de sucursal'} del rango con lectura incompleta: la venta puede ir por debajo.`
        : ''
      : incompletas === 1
        ? `1 sucursal con alguna lectura incompleta ${ese}: su venta puede ir por debajo.`
        : incompletas
          ? `${incompletas} sucursales con alguna lectura incompleta ${ese}: su venta puede ir por debajo.`
          : '',
    f === 'todos' && modo !== 'vivo' && rappiDe('hoy') > 0 && rappiDe('base') === 0
      ? `${capital(r ? contraBase : momento.contra)} no ${r && nBase !== 1 ? 'tienen' : 'tiene'} venta de Rappi del portal (empezó a leerse después): el cambio de «Todo» va de más.`
      : '',
    d.periodo.incompletos
      ? `${d.periodo.incompletos} ${d.periodo.incompletos === 1 ? 'día de sucursal' : 'días de sucursal'} del periodo con lectura incompleta.`
      : '',
    sinTienda.length
      ? `${sinTienda.length === 1 ? '1 sucursal no tiene tienda en el portal de Rappi y no cuenta' : `${sinTienda.length} sucursales no tienen tienda en el portal de Rappi y no cuentan`} en este filtro: ${lista(sinTienda.map((s) => s.nombre))}.`
      : '',
    // Una ciudad sin estado cuenta en los totales pero no se pinta en el mapa: que no pase sin aviso.
    sinEstado.size
      ? `${lista([...sinEstado])} no ${sinEstado.size === 1 ? 'tiene' : 'tienen'} estado en el mapa: su venta cuenta en los totales, pero no se pinta.`
      : '',
  ].filter(Boolean);

  return {
    modo,
    sinTienda: sinTienda.map((s) => ({ companyId: s.companyId, nombre: s.nombre, ciudad: s.ciudad })),
    momento,
    titulo,
    paso: d.hoy.curva.paso ?? 1,
    rango,
    total: ss.length,
    sinCorte,
    conVenta: celdas.filter((s) => s.venta > 0).length,
    sinVenta,
    hoy,
    comparable,
    dia,
    hastaTramo: k,
    hayBase,
    ventaTramo,
    baseVentaTramo,
    pedidosHora,
    basePedidosHora,
    baseHastaPedidosHora,
    horaEnCurso,
    ultimaHoraConDatos,
    pico,
    ultimaHora,
    estados: [...estados.values()],
    sinEstado: [...sinEstado],
    top,
    mezcla,
    ciudades,
    semanas,
    rappi,
    calendario,
    periodo: {
      venta: tp.venta,
      pedidos: tp.pedidos,
      porSemana: orillas
        ? tp.venta / (diasPeriodo / 7)
        : d.periodo.semanas.length
          ? tp.venta / d.periodo.semanas.length
          : 0,
      orillas,
      lunes: lunesPeriodo,
      columnas: Math.floor(diasEntre(lunesPeriodo, pHasta) / 7) + 1,
      porDia: diasConDatos ? tp.pedidos / diasConDatos : 0,
      ultima: u?.venta_cent ?? null,
      conAperturas,
      ultimaVsAnterior: uc ? variacion(uc.actual.venta, uc.previa.venta || null) : null,
      ticketVsAnterior:
        uc?.actual.pedidos && uc.previa.pedidos
          ? variacion(uc.actual.venta / uc.actual.pedidos, uc.previa.venta / uc.previa.pedidos)
          : null,
    },
    productos,
    tabla,
    avisos,
  };
}
