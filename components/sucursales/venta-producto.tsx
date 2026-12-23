'use client';
import { useEffect, useMemo, useRef } from 'react';
import { cn } from 'cn';
import type { TableroMexico } from '@/lib/sucursales/contratos';
import { etiquetaOrigen, type FiltroOrigen } from '@/lib/sucursales/metricas';
import { ORIGENES_PRODUCTO, vistaProducto, type VentaProductoCiudad } from '@/lib/sucursales/producto-ciudad';
import type { CiudadTablero } from '@/lib/sucursales/alcance';
import { Tarjeta, Vacio } from '@/components/portal/piezas';
import { Delta } from './colores';
import { BarrasOrigen, Cambio, LeyendaOrigen, SemanasApiladas, type Momento } from './graficas-mexico';
import { BuscadorProducto, type OpcionProducto } from './buscador-producto';
import { ErrorCarga, Esqueleto } from './estados';
import { diaMes, dinero, numero, porcentaje } from './formato';
import { NOTA_LINEAS } from './en-vivo';
import { useLectura } from './use-lectura';

const MXN = 'MXN';
export type ProductoElegido = { clave: string; nombre: string };
const TEXTOS_DIA_PRODUCTO = {
  grafica: 'Venta del producto por día y origen',
  parcial: 'día con lectura incompleta',
  contra: 'contra el mismo día de la semana anterior',
};

/** Las fechas del tablero en la consulta de la ruta (las mismas que se ven arriba). */
export function fechasDeTablero(d: Pick<TableroMexico, 'modo' | 'fecha' | 'rango'>): string {
  if (d.modo === 'dia' && d.fecha) return `&dia=${d.fecha}`;
  if (d.modo === 'rango' && d.rango) return `&desde=${d.rango.desde}&hasta=${d.rango.hasta}`;
  return '';
}

const hoyCdmx = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City' }).format(new Date());

/**
 * «Venta por producto» del tablero de ciudad: se busca un producto y se ve cuánto se vendió en cada sucursal en las
 * fechas de arriba y con el filtro de origen, con el cambio contra la misma base que el resto del tablero.
 */
export function VentaProducto({
  ciudad,
  datos,
  origen,
  momento,
  elegido,
  alElegir,
}: {
  ciudad: CiudadTablero;
  datos: TableroMexico;
  origen: FiltroOrigen;
  momento: Momento;
  /** El producto buscado; null = el de más venta de las fechas. Lo guarda el tablero (sobrevive al cambio de fechas). */
  elegido: ProductoElegido | null;
  alElegir: (p: ProductoElegido) => void;
}) {
  const fechas = fechasDeTablero(datos);
  const url = `/api/sucursales/producto-ciudad?ciudad=${ciudad.clave}${fechas}${elegido ? `&clave=${encodeURIComponent(elegido.clave)}` : ''}`;
  const enVivo =
    datos.modo === undefined ||
    datos.modo === 'vivo' ||
    (datos.modo === 'rango' && !!datos.rango && datos.rango.hasta >= hoyCdmx());
  const {
    datos: leido,
    error,
    cargando,
    recargar,
  } = useLectura<VentaProductoCiudad>(url, {
    intervaloMs: enVivo ? 120_000 : undefined,
  });
  // Al cambiar de producto (mismas fechas) se deja ver el anterior, atenuado, mientras llega: la tarjeta no salta.
  const ultimo = useRef<{ fechas: string; d: VentaProductoCiudad } | null>(null);
  if (leido) ultimo.current = { fechas, d: leido };
  const anterior = ultimo.current?.fechas === fechas ? ultimo.current.d : null;
  const d = leido ?? (cargando ? anterior : null);
  // La lista para buscar sigue a la mano aunque falle la lectura del producto elegido: se puede elegir otro.
  const lista = leido ?? anterior;
  // Sin elegir, la ruta abre en el más vendido; se fija para que la recarga cada 2 minutos no lo cambie sola.
  useEffect(() => {
    if (elegido || !leido?.clave) return;
    const p = leido.productos.find((x) => x.clave === leido.clave);
    if (p) alElegir({ clave: p.clave, nombre: p.nombre });
  }, [elegido, leido, alElegir]);
  const v = useMemo(() => (d ? vistaProducto(d, origen) : null), [d, origen]);
  const opciones: OpcionProducto[] = useMemo(
    () =>
      (lista?.productos ?? [])
        .map((p) => ({
          p,
          // Con «Todo» también cuenta la venta sin el dato de origen, como en «Lo más vendido».
          cent: Object.entries(p.por).reduce(
            (a, [o, x]) => a + (origen === 'todos' || origen === o ? (x?.cent ?? 0) : 0),
            0,
          ),
        }))
        // Con un origen, solo lo vendido ahí y de más a menos (el orden de la ruta es con todos los orígenes).
        .filter((x) => origen === 'todos' || x.cent > 0)
        .sort((a, b) => b.cent - a.cent)
        .map(({ p, cent }) => ({
          clave: p.clave,
          nombre: p.nombre,
          codigo: p.codigo,
          detalle: dinero(cent, MXN, false),
        })),
    [lista, origen],
  );
  // Mientras llega el producto recién elegido, el buscador ya dice cuál es (los números atenuados son del anterior).
  const claveBuscador = elegido?.clave ?? d?.clave ?? null;
  const nombreBuscador = elegido?.nombre ?? v?.producto?.nombre ?? null;
  const filtro = origen === 'todos' ? '' : ` en ${etiquetaOrigen[origen]}`;

  return (
    <Tarjeta
      titulo="Venta por producto"
      descripcion={`Busca un producto para ver cuánto se vendió ${momento.cuando}${filtro} en cada sucursal de ${ciudad.nombre}.`}
      acciones={
        lista && lista.productos.length > 0 ? (
          <BuscadorProducto
            opciones={opciones}
            elegido={claveBuscador}
            nombreElegido={nombreBuscador}
            alElegir={(o) => alElegir({ clave: o.clave, nombre: o.nombre })}
          />
        ) : null
      }
    >
      {!d || !v ? (
        error ? (
          <ErrorCarga error={error} alReintentar={recargar} />
        ) : (
          <Esqueleto filas={2} />
        )
      ) : d.productos.length === 0 ? (
        <Vacio titulo={`Sin productos vendidos ${momento.cuando}`}>
          Los productos aparecen cuando el corte guarda la venta de esas fechas.
        </Vacio>
      ) : (
        <div className={cn('space-y-6 transition-opacity', !leido && 'opacity-60')} aria-busy={cargando}>
          <dl className="grid grid-cols-2 gap-y-5 sm:grid-cols-4 sm:divide-x sm:divide-line">
            <Dato
              etiqueta="Venta"
              nota={
                d.comparacion ? (
                  <Delta valor={v.cambio?.venta ?? null} sufijo={sufijo(d, v, momento)} />
                ) : (
                  notaVivo(d)
                )
              }
            >
              {dinero(v.venta, MXN, false)}
            </Dato>
            <Dato
              etiqueta="Unidades*"
              nota={d.comparacion ? <Delta valor={v.cambio?.unidades ?? null} /> : null}
            >
              {numero(v.unidades)}
            </Dato>
            <Dato
              etiqueta="Sucursales con venta"
              nota={v.conVenta < v.total ? sinVentaTexto(v) : 'se vendió en todas'}
            >
              <span className="tabular">
                {numero(v.conVenta)}
                <span className="text-base font-bold text-muted-foreground"> de {numero(v.total)}</span>
              </span>
            </Dato>
            <Dato
              etiqueta="Parte de la venta"
              nota={
                v.lugar
                  ? `${v.lugar.n}.º de ${numero(v.lugar.de)} productos con venta${filtro}`
                  : `sin venta${filtro}`
              }
            >
              {porcentaje(v.participacion, 1)}
            </Dato>
          </dl>

          <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
            <section className="min-w-0 xl:col-span-7" aria-labelledby="producto-sucursal">
              <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <div>
                  <h3 id="producto-sucursal" className="text-sm font-semibold">
                    Por sucursal
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    {d.comparacion
                      ? `De más a menos venta; a la derecha, el cambio contra ${momento.contra}.`
                      : 'De más a menos venta, con las unidades.'}
                  </p>
                </div>
                <LeyendaOrigen solo={ORIGENES_PRODUCTO.filter((o) => origen === 'todos' || o === origen)} />
              </div>
              <BarrasOrigen
                filas={v.porSucursal.map((s) => ({
                  clave: String(s.companyId),
                  nombre: s.nombre,
                  detalle: s.sinDatos ? 'sin datos' : s.incompleta ? 'lectura incompleta' : undefined,
                  por: s.por,
                  valor: (
                    <span>
                      <span className="font-semibold">{dinero(s.venta, MXN, false)}</span>
                      <span className="ml-1.5 text-xs text-muted-foreground">{numero(s.unidades)} u.</span>
                    </span>
                  ),
                  nota: d.comparacion ? <Cambio valor={s.delta} umbral={0.03} /> : undefined,
                }))}
              />
            </section>
            <section className="min-w-0 xl:col-span-5" aria-labelledby="producto-detalle">
              {v.porDia ? (
                <>
                  <h3 id="producto-detalle" className="text-sm font-semibold">
                    Por día
                  </h3>
                  <p className="mb-3 text-xs text-muted-foreground">
                    Apilada por origen, en las {numero(v.porDia.length)} fechas del rango.
                  </p>
                  <SemanasApiladas
                    semanas={v.porDia.map((x) => ({
                      clave: x.fecha,
                      etiqueta: diaMes(x.fecha),
                      por: x.por,
                      parcial: false,
                      delta: null,
                    }))}
                    textos={TEXTOS_DIA_PRODUCTO}
                  />
                </>
              ) : (
                <>
                  <h3 id="producto-detalle" className="text-sm font-semibold">
                    Por origen
                  </h3>
                  <p className="mb-3 text-xs text-muted-foreground">
                    De dónde viene la venta del producto {momento.cuando}.
                  </p>
                  {v.venta > 0 ? (
                    <BarrasOrigen
                      filas={v.porOrigen
                        .filter((o) => o.venta > 0)
                        .sort((a, b) => b.venta - a.venta)
                        .map((o) => ({
                          clave: o.origen,
                          nombre: etiquetaOrigen[o.origen],
                          por: { [o.origen]: o.venta },
                          valor: (
                            <span>
                              <span className="font-semibold">{dinero(o.venta, MXN, false)}</span>
                              <span className="ml-1.5 text-xs text-muted-foreground">
                                {numero(o.unidades)} u.
                              </span>
                            </span>
                          ),
                          nota: porcentaje(v.venta ? o.venta / v.venta : null, 0),
                        }))}
                    />
                  ) : (
                    <Vacio titulo={`Sin venta${filtro} ${momento.cuando}`} />
                  )}
                </>
              )}
            </section>
          </div>
          <p className="text-xs text-muted-foreground">
            * {NOTA_LINEAS} Cada producto incluye sus personalizaciones.
            {d.modo === 'vivo' ? ' Hoy cuenta hasta el último corte (cada 10 minutos).' : ''}
            {v.sinOrigen > 0
              ? ` La venta incluye ${dinero(v.sinOrigen, MXN, false)} de pedidos sin el dato de origen, sin barra propia.`
              : ''}
          </p>
        </div>
      )}
    </Tarjeta>
  );
}

function Dato({
  etiqueta,
  nota,
  children,
}: {
  etiqueta: string;
  nota?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="min-w-0 px-0 sm:px-4 sm:first:pl-0">
      <dt className="truncate text-xs font-medium text-ink-2">{etiqueta}</dt>
      <dd className="mt-1 truncate font-display text-[1.5rem] font-black leading-tight tracking-[-0.02em]">
        {children}
      </dd>
      {nota && <dd className="mt-1 text-xs text-muted-foreground">{nota}</dd>}
    </div>
  );
}

const sinVentaTexto = (v: NonNullable<ReturnType<typeof vistaProducto>>) => {
  const sin = v.porSucursal.filter((s) => s.venta === 0).map((s) => s.nombre);
  return sin.length <= 2 ? `sin venta: ${sin.join(' y ')}` : `${numero(sin.length)} sin venta`;
};

/** Sufijo del cambio: contra qué y con cuántas sucursales comparables. */
function sufijo(d: VentaProductoCiudad, v: NonNullable<ReturnType<typeof vistaProducto>>, m: Momento) {
  const c = v.cambio?.comparables ?? 0;
  const parciales =
    c && c < d.sucursales.length ? `, ${numero(c)} de ${numero(d.sucursales.length)} sucursales` : '';
  return `vs ${m.contra}${parciales}`;
}

function notaVivo(d: VentaProductoCiudad) {
  return d.modo === 'vivo'
    ? 'sin cambio: la venta por producto no se guarda por hora'
    : 'sin días cerrados para comparar';
}
