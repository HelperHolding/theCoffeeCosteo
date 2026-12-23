'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { publica } from '@/lib/ruta';
import type { PedidoVista } from '@/lib/sucursales/contratos';
import { POR_PAGINA_ORDENES, type Orden, type RespuestaOrdenes } from '@/lib/sucursales/ordenes';
import {
  anclaDe,
  DIAS_MAXIMOS_ORDENES,
  diasDelRango,
  diasPermitidos,
  diasSimultaneos,
  FORMAS_CONOCIDAS,
  juntarOrdenes,
  sucursalesPermitidas,
  ubicarPagina,
} from '@/lib/sucursales/ordenes-rango';
import { etiquetaOrigen } from '@/lib/sucursales/metricas';
import { diasEntre, enZona, fechaValida, sumarDias } from '@/lib/sucursales/tiempo';
import { cn } from '@/lib/utils';
import { Tarjeta, Vacio } from '@/components/portal/piezas';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { ListaMultiple } from '@/components/bi/selector-multiple';
import { claseCampo } from '@/lib/crm/formato';
import { useHojasReporte } from '@/components/portal/reporte-excel';
import { DetallePedido } from './detalle-pedido';
import { ErrorCarga, Esqueleto } from './estados';
import { diaMes, dinero, fechaCorta, numero } from './formato';
import { useLectura } from './use-lectura';
import { claveDe, urlOrdenes, useOrdenesRango, type ConsultaRango } from './use-ordenes-rango';
import { COLOR_ORIGEN, Etiqueta, colorPago } from './colores';
import { filtrosOrdenes, hojasOrdenes } from './ordenes-excel';

/** Una orden en el formato del detalle de pedido de las sucursales (personalizaciones bajo su producto). */
export const aPedidoVista = (o: Orden): PedidoVista => ({
  id: o.id,
  fecha: o.fecha,
  hora: o.hora,
  ventaCent: o.cobradoCent,
  descuentoCent: o.descuentoCent ?? 0,
  origen: o.origen,
  pago: o.pago,
  metodo: o.metodo,
  numeroPedidoRappi: o.numeroPedidoRappi,
  lineas: o.lineas.reduce<PedidoVista['lineas']>((ls, l) => {
    const linea = {
      codigo: l.codigo,
      nombre: l.nombre,
      importeCent: l.importeCent,
      descuentoPct: l.descuentoPct,
    };
    if (l.tipo === 'producto') ls.push({ ...linea, customs: [] });
    else ls[ls.length - 1]?.customs.push(linea);
    return ls;
  }, []),
});

/** En un pedido de Rappi solo la tienda que lo tomó; en los demás, las de la sucursal (Rappi y Turbo). */
const tiendasDelPedido = (o: Orden) =>
  o.canal && o.idRappi
    ? [{ id: o.idRappi, canal: o.canal === 'Rappi Turbo' ? ('turbo' as const) : ('normal' as const) }]
    : o.tiendasRappi;

const sinMarca = (nombre: string) => nombre.replace(/^The Coffee /, '');

/**
 * Filtro de varias opciones (casillas en un desplegable). Sin elegir ninguna = todas. El ancho es fijo: el desplegable no
 * se mueve de lugar mientras se marcan varias.
 */
function FiltroMultiple({
  etiqueta,
  opciones,
  elegidos,
  alCambiar,
  todas,
  plural,
  buscar,
  ancho,
}: {
  etiqueta: string;
  opciones: { valor: string; nombre: string }[];
  elegidos: string[];
  alCambiar: (elegidos: string[]) => void;
  todas: string;
  plural: string;
  buscar?: boolean;
  ancho: string;
}) {
  const nombres = Object.fromEntries(opciones.map((o) => [o.valor, o.nombre]));
  const valores = [...opciones.map((o) => o.valor), ...elegidos.filter((v) => !(v in nombres))];
  const resumen =
    elegidos.length === 0
      ? todas
      : elegidos.length === 1
        ? (nombres[elegidos[0]] ?? elegidos[0])
        : `${elegidos.length} ${plural}`;
  return (
    // Misma estructura que los demás campos (label; el margen de arriba es el de `label > input` en globals.css):
    // las etiquetas quedan a la misma altura.
    <label className="text-sm">
      <span className="mb-1 block font-medium text-ink-2">{etiqueta}</span>
      <Popover>
        <PopoverTrigger
          aria-label={`${etiqueta}: ${resumen}`}
          className={cn(claseCampo, ancho, 'mt-[0.35rem] flex items-center justify-between gap-2 text-left')}
        >
          <span className="truncate">{resumen}</span>
          <ChevronDown size={16} aria-hidden="true" className="shrink-0 text-muted-foreground" />
        </PopoverTrigger>
        <PopoverContent align="start" className="w-72 p-2">
          <ListaMultiple
            etiqueta={etiqueta}
            valores={valores}
            elegidos={elegidos}
            nombres={nombres}
            buscar={buscar}
            alCambiar={alCambiar}
          />
          {elegidos.length > 0 && (
            <button
              type="button"
              onClick={() => alCambiar([])}
              className="mt-2 w-full rounded-md border-t border-line px-2 pt-2 pb-1 text-left text-sm font-medium text-ink-2 hover:text-ink"
            >
              Quitar filtro ({todas.toLowerCase()})
            </button>
          )}
        </PopoverContent>
      </Popover>
    </label>
  );
}

/** Espera a que se deje de elegir antes de leer: marcar cinco sucursales es una lectura, no cinco. */
const ESPERA_MS = 600;
const textoAvisos = (avisos: { fecha: string; sucursales: string[] }[], conDia: boolean) =>
  avisos
    .map((a) => `${conDia ? `${diaMes(a.fecha)}, ` : ''}${a.sucursales.map(sinMarca).join(', ')}`)
    .join('; ');
const TODO_EL_DIA = { de: '00:00', a: '23:59' };
const hoyMexico = () => enZona(new Date(), 'America/Mexico_City').fecha;
/** «mar 22 dic» o «14 dic a 20 dic». */
const textoDias = (inicio: string, fin: string) =>
  inicio === fin ? fechaCorta(inicio) : `${diaMes(inicio)} a ${diaMes(fin)}`;

/**
 * Tablero de México · Órdenes: los pedidos del POS de un día o un rango y un horario con el formato de «Pedidos» de una
 * sucursal, la sucursal en cada renglón y las columnas del Excel de Finanzas. El Excel lleva TODAS las órdenes filtradas
 * (no solo la página) con cada producto y personalización.
 *
 * Los filtros no dependen de lo que haya cargado: las sucursales llegan de la página y ninguna lectura los borra.
 */
export function OrdenesNacionalVista({
  sucursales: disponibles,
}: {
  sucursales: { companyId: number; nombre: string }[];
}) {
  const hoy = hoyMexico();
  const [inicio, setInicio] = useState(hoy);
  const [fin, setFin] = useState(hoy);
  const [desde, setDesde] = useState(TODO_EL_DIA.de);
  const [hasta, setHasta] = useState(TODO_EL_DIA.a);
  const [sucursales, setSucursales] = useState<string[]>([]);
  const [formas, setFormas] = useState<string[]>([]);
  const [paginaElegida, setPagina] = useState(1);
  const [abierta, setAbierta] = useState<Orden | null>(null);
  const [avanceExcel, setAvanceExcel] = useState<{ dia: number; de: number } | null>(null);
  const [formasVistas, setFormasVistas] = useState<string[]>([]);

  const cuantas = sucursales.length || disponibles.length;
  const fechas = fechaValida(inicio) && fechaValida(fin);
  const dias = fechas ? diasEntre(inicio, fin) + 1 : 0;
  const problema = !fechas
    ? 'Elige la fecha inicial y la final.'
    : dias < 1
      ? 'La fecha final es anterior a la inicial.'
      : fin > hoy
        ? 'Elige fechas que no sean futuras.'
        : !desde || !hasta || desde > hasta
          ? 'Elige una hora inicial antes de la final.'
          : dias > DIAS_MAXIMOS_ORDENES
            ? `El rango puede ser de hasta ${DIAS_MAXIMOS_ORDENES} días.`
            : dias > diasPermitidos(cuantas)
              ? `Con ${numero(cuantas)} sucursales el rango puede ser de hasta ${diasPermitidos(cuantas)} días. Para ver estos ${dias} días, elige hasta ${sucursalesPermitidas(dias)} sucursales.`
              : null;

  const pedida = useMemo<ConsultaRango | null>(() => {
    if (problema) return null;
    const q = new URLSearchParams({ desde, hasta });
    if (sucursales.length) q.set('sucursal', sucursales.join(','));
    if (formas.length) q.set('forma', formas.join(','));
    // En un rango solo se leen las elegidas. En un día se leen todas, como siempre (quedan en caché para otro filtro).
    if (sucursales.length && dias > 1) q.set('solo', '1');
    return {
      dias: diasDelRango(inicio, fin),
      filtros: q.toString(),
      simultaneos: diasSimultaneos(cuantas),
    };
  }, [problema, inicio, fin, desde, hasta, sucursales, formas, dias, cuantas]);
  const [consulta, setConsulta] = useState(pedida);
  const esperando = claveDe(pedida) !== claveDe(consulta);
  useEffect(() => {
    if (!esperando) return;
    const t = window.setTimeout(() => setConsulta(pedida), ESPERA_MS);
    return () => window.clearTimeout(t);
  }, [esperando, pedida]);

  const { listos, leidos, fallas, fatal, cargando, releer } = useOrdenesRango(consulta);
  const datos = useMemo(() => (listos.length ? juntarOrdenes(listos) : null), [listos]);
  const diasPedidos = consulta?.dias ?? [];
  const primero = diasPedidos[diasPedidos.length - 1] ?? inicio;
  const ultimo = diasPedidos[0] ?? fin;
  const conFalla = diasPedidos.filter((f) => fallas[f]);
  const conAviso = datos
    ? diasPedidos.filter((f) => [...datos.conError, ...datos.incompletas].some((x) => x.fecha === f))
    : [];

  const pagina = Math.min(paginaElegida, datos?.paginas ?? 1);
  // La primera página de cada día ya llegó con sus totales; las demás se piden al llegar a ellas.
  const lugar = useMemo(() => ubicarPagina(listos, pagina), [listos, pagina]);
  const dia = lugar && listos.find((d) => d.fecha === lugar.fecha)!;
  const otra = useLectura<RespuestaOrdenes>(
    consulta && lugar && dia && lugar.pagina > 1
      ? urlOrdenes(lugar.fecha, consulta.filtros, lugar.pagina) + anclaDe(dia)
      : null,
  );
  // Otra página se lee aparte: si ya no salen las mismas órdenes, faltan sucursales en esa lectura o algo cambió.
  const paginaDistinta = !!dia && !!otra.datos && otra.datos.total !== dia.total;
  const renglones = !lugar ? [] : lugar.pagina > 1 ? (otra.datos?.ordenes ?? null) : dia!.ordenes;

  // Excel: todas las órdenes con estos filtros, día por día y en tandas de 1,000 (la pantalla trae una página).
  const extra = useCallback(
    async (agregar: (f: [string, string]) => void) => {
      if (!consulta) return [];
      const tanda = async (fecha: string, pagina: number, hasta = '') => {
        const r = await fetch(publica(`${urlOrdenes(fecha, consulta.filtros, pagina)}&todo=1${hasta}`));
        if (!r.ok) throw new Error(String(r.status));
        return (await r.json()) as RespuestaOrdenes;
      };
      const tandas: RespuestaOrdenes[] = [];
      try {
        for (const [i, fecha] of consulta.dias.entries()) {
          setAvanceExcel({ dia: i + 1, de: consulta.dias.length });
          const primera = await tanda(fecha, 1);
          // Las demás tandas, hasta la orden más nueva de la primera: una orden que entre mientras tanto no las recorre.
          const hasta = anclaDe(primera);
          tandas.push(
            primera,
            ...(await Promise.all(
              Array.from({ length: primera.paginas - 1 }, (_, k) => tanda(fecha, k + 2, hasta)),
            )),
          );
        }
      } finally {
        setAvanceExcel(null);
      }
      const vistas = new Set<string>();
      const ordenes = tandas
        .flatMap((t) => t.ordenes)
        .filter((o) => !vistas.has(`${o.fuente}${o.id}`) && !!vistas.add(`${o.fuente}${o.id}`));
      agregar(['Órdenes', String(ordenes.length)]);
      return hojasOrdenes(ordenes, tandas);
    },
    [consulta],
  );
  const nombres = useMemo(
    () => new Map(disponibles.map((s) => [String(s.companyId), sinMarca(s.nombre)])),
    [disponibles],
  );
  // Los textos y el Excel dicen los filtros de lo que se leyó, no los que se están eligiendo.
  const leida = useMemo(() => {
    const q = new URLSearchParams(consulta?.filtros);
    const lista = (k: string) => (q.get(k) ?? '').split(',').filter(Boolean);
    return {
      desde: q.get('desde') ?? '',
      hasta: q.get('hasta') ?? '',
      sucursales: lista('sucursal').map((id) => nombres.get(id) ?? id),
      formas: lista('forma'),
    };
  }, [consulta, nombres]);
  const filtros = useMemo(() => {
    const f = filtrosOrdenes(primero, ultimo, leida.desde, leida.hasta);
    if (leida.sucursales.length)
      f.splice(2, 1, [leida.sucursales.length > 1 ? 'Sucursales' : 'Sucursal', leida.sucursales.join(', ')]);
    if (leida.formas.length)
      f.push([leida.formas.length > 1 ? 'Formas de pago' : 'Forma de pago', leida.formas.join(', ')]);
    return f;
  }, [primero, ultimo, leida]);
  // Solo con el rango completo: un Excel al que le falta un día se vería igual que uno bueno.
  const completo = !esperando && !cargando && !fatal && !!datos && !conFalla.length;
  const hojas = useMemo(() => (completo ? [] : null), [completo]);
  useHojasReporte('ordenes', hojas, { filtros, extra, orden: 10 });

  const cambiar = (fn: () => void) => {
    fn();
    setPagina(1);
  };
  // Los atajos solo mueven las fechas: el horario, las sucursales y las formas de pago se quedan. El día se calcula al
  // tocarlos: con la pantalla abierta desde ayer, «Hoy» es hoy.
  const irA = (a: number, b: number) =>
    cambiar(() => {
      const h = hoyMexico();
      setInicio(sumarDias(h, a));
      setFin(sumarDias(h, b));
    });
  const atajos: [string, number, number][] = [
    ['Hoy', 0, 0],
    ['Ayer', -1, -1],
    ['Últimos 7 días', -6, 0],
  ];
  const conFiltros =
    inicio !== hoy ||
    fin !== hoy ||
    desde !== TODO_EL_DIA.de ||
    hasta !== TODO_EL_DIA.a ||
    sucursales.length > 0 ||
    formas.length > 0;
  const limpiar = () => {
    irA(0, 0);
    setDesde(TODO_EL_DIA.de);
    setHasta(TODO_EL_DIA.a);
    setSucursales([]);
    setFormas([]);
  };
  // Una forma que solo salió en una lectura se queda en la lista mientras llega la siguiente.
  useEffect(() => {
    const nuevas = datos?.formas ?? [];
    setFormasVistas((v) => (nuevas.every((f) => v.includes(f)) ? v : [...new Set([...v, ...nuevas])]));
  }, [datos]);
  const opcionesForma = [...new Set([...FORMAS_CONOCIDAS, ...formasVistas, ...formas])].sort();
  const opcionesSucursal = useMemo(
    () =>
      [...nombres]
        .map(([valor, nombre]) => ({ valor, nombre }))
        .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')),
    [nombres],
  );
  const r = datos?.resumen;
  const varios = diasPedidos.length > 1;

  return (
    <div className="space-y-6">
      {/* Campos en bloque (input y botones): sin el espacio de renglón de un input en línea, las etiquetas quedan parejas. */}
      <div className="placa flex flex-wrap items-end gap-3 p-3">
        <label className="text-sm">
          <span className="mb-1 block font-medium text-ink-2">Desde</span>
          <input
            type="date"
            value={inicio}
            max={hoy}
            onChange={(e) => cambiar(() => setInicio(e.target.value))}
            className={cn(claseCampo, 'block w-40')}
          />
        </label>
        <label className="text-sm">
          <span className="mb-1 block font-medium text-ink-2">Hasta</span>
          <input
            type="date"
            value={fin}
            max={hoy}
            onChange={(e) => cambiar(() => setFin(e.target.value))}
            className={cn(claseCampo, 'block w-40')}
          />
        </label>
        <label className="text-sm">
          <span className="mb-1 block font-medium text-ink-2">Hora inicial</span>
          <input
            type="time"
            value={desde}
            onChange={(e) => cambiar(() => setDesde(e.target.value))}
            className={cn(claseCampo, 'block w-32')}
          />
        </label>
        <label className="text-sm">
          <span className="mb-1 block font-medium text-ink-2">Hora final</span>
          <input
            type="time"
            value={hasta}
            onChange={(e) => cambiar(() => setHasta(e.target.value))}
            className={cn(claseCampo, 'block w-32')}
          />
        </label>
        <FiltroMultiple
          etiqueta="Sucursal"
          opciones={opcionesSucursal}
          elegidos={sucursales}
          alCambiar={(v) => cambiar(() => setSucursales(v))}
          todas={`Todas (${disponibles.length})`}
          plural="sucursales"
          buscar
          ancho="w-60"
        />
        <FiltroMultiple
          etiqueta="Forma de pago"
          opciones={opcionesForma.map((f) => ({ valor: f, nombre: f }))}
          elegidos={formas}
          alCambiar={(v) => cambiar(() => setFormas(v))}
          todas="Todas"
          plural="formas de pago"
          ancho="w-52"
        />
        {atajos.map(([texto, a, b]) => (
          <Button
            key={texto}
            variant="outline"
            aria-pressed={inicio === sumarDias(hoy, a) && fin === sumarDias(hoy, b)}
            onClick={() => irA(a, b)}
          >
            {texto}
          </Button>
        ))}
        {conFiltros && (
          <Button variant="ghost" onClick={limpiar}>
            Limpiar filtros
          </Button>
        )}
        {dias > 1 && (desde !== TODO_EL_DIA.de || hasta !== TODO_EL_DIA.a) && (
          <p className="w-full text-xs text-muted-foreground">El horario se aplica a cada día del rango.</p>
        )}
      </div>

      {avanceExcel && avanceExcel.de > 1 && (
        <p role="status" className="placa px-4 py-3 text-sm">
          Armando el Excel: día {avanceExcel.dia} de {avanceExcel.de}.
        </p>
      )}
      {problema ? (
        <p role="alert" className="rounded-2xl border border-warn/30 bg-warn-soft p-4 text-sm">
          {problema}
        </p>
      ) : fatal && !esperando ? (
        <ErrorCarga error={fatal} alReintentar={() => releer()} />
      ) : (
        <div className={cn('space-y-6', esperando && 'opacity-50')}>
          {varios && cargando && !esperando && (
            <div className="placa px-4 py-3 text-sm">
              <p role="status">
                Leyendo las órdenes: {leidos} de {diasPedidos.length} días.
                {datos && ' Los totales suben conforme llega cada día.'}
              </p>
              <progress
                aria-label="Días leídos"
                value={leidos}
                max={diasPedidos.length}
                className="mt-2 block h-1.5 w-full"
              />
            </div>
          )}
          {conFalla.length > 0 && !cargando && (
            <div role="alert" className="rounded-2xl border border-warn/30 bg-warn-soft p-4 text-sm">
              {[...new Set(conFalla.map((f) => fallas[f]))].map((causa) => {
                const suyos = conFalla.filter((f) => fallas[f] === causa);
                return (
                  <p key={causa}>
                    No se {suyos.length === 1 ? 'pudo leer el día' : 'pudieron leer los días'}{' '}
                    {suyos.map(diaMes).join(', ')}: {causa}
                  </p>
                );
              })}
              {datos && (
                <p className="mt-1">
                  Los totales son sin {conFalla.length === 1 ? 'ese día' : 'esos días'} y el Excel se habilita
                  cuando estén todos.
                </p>
              )}
              <Button variant="outline" className="mt-3" onClick={() => releer(conFalla)}>
                Volver a leer
              </Button>
            </div>
          )}
          {!datos ? (
            (cargando || esperando) && <Esqueleto filas={1} />
          ) : (
            <div className="space-y-6" aria-busy={cargando || esperando}>
              {conAviso.length > 0 && (
                <div role="status" className="rounded-2xl border border-warn/30 bg-warn-soft p-4 text-sm">
                  {datos.conError.length > 0 && (
                    <p>Sin datos de la API: {textoAvisos(datos.conError, varios)}.</p>
                  )}
                  {datos.incompletas.length > 0 && (
                    <p>Lectura incompleta: {textoAvisos(datos.incompletas, varios)}.</p>
                  )}
                  {!cargando && (
                    <Button variant="outline" className="mt-3" onClick={() => releer(conAviso)}>
                      Volver a leer
                    </Button>
                  )}
                </div>
              )}
              <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
                {(
                  [
                    ['Órdenes', numero(r!.ordenes)],
                    ['Total de lista', dinero(r!.listaCent)],
                    ['Descuento', dinero(r!.descuentoCent)],
                    ['Cobrado', dinero(r!.cobradoCent)],
                    ['Por cobrar', dinero(r!.porCobrarCent)],
                  ] as const
                ).map(([k, v]) => (
                  <div key={k} className="placa p-4">
                    <dt className="text-sm text-muted-foreground">{k}</dt>
                    <dd className="mt-1 font-display text-xl font-bold tabular">{v}</dd>
                  </div>
                ))}
              </dl>
              {r!.sinLista > 0 && (
                <p className="text-xs text-muted-foreground">
                  {numero(r!.sinLista)} {r!.sinLista === 1 ? 'orden no tiene' : 'órdenes no tienen'} precio de
                  lista conocido: no {r!.sinLista === 1 ? 'suma' : 'suman'} en Total de lista ni en Descuento.
                  {varios &&
                    leida.sucursales.length > 0 &&
                    ' En un rango con sucursales elegidas, el precio se busca solo en ellas.'}
                </p>
              )}
              <Tarjeta
                titulo="Órdenes"
                descripcion={`${numero(datos.total)} órdenes de ${leida.sucursales.length === 1 ? leida.sucursales[0] : `${numero(leida.sucursales.length || datos.sucursales)} sucursales`}${leida.formas.length ? ` (${leida.formas.join(', ')})` : ''}, ${textoDias(primero, ultimo)}, de ${leida.desde} a ${leida.hasta}${varios ? ' cada día' : ''} (hora del POS de cada sucursal, como el Excel de Finanzas). Rappi y Rappi Turbo vienen del portal de Rappi, sin cancelados. Toca una para ver sus productos. El POS no manda el consumo (aquí o para llevar), la propina ni el nombre del voucher.`}
                cuerpo={false}
              >
                {!lugar ? (
                  <Vacio
                    titulo={cargando ? 'Sin órdenes en los días leídos' : 'Sin órdenes con estos filtros'}
                  />
                ) : renglones === null && otra.error ? (
                  <div className="px-5 pb-5">
                    <ErrorCarga error={otra.error} alReintentar={otra.recargar} />
                  </div>
                ) : (
                  <>
                    {paginaDistinta && (
                      <div role="status" className="mx-5 mb-4 rounded-2xl bg-warn-soft p-4 text-sm">
                        <p>
                          Esta página ya no coincide con los totales de arriba: cambiaron órdenes del día o
                          faltó alguna sucursal al leerla.
                        </p>
                        <Button variant="outline" className="mt-3" onClick={() => releer([lugar.fecha])}>
                          Volver a leer el día
                        </Button>
                      </div>
                    )}
                    {/* relative: los textos sr-only (posición absoluta) no se salen de la tabla y estiran la página en celular. */}
                    <div className="relative overflow-x-auto">
                      <table className="tabla w-full">
                        <thead>
                          <tr>
                            {varios && <th scope="col">Día</th>}
                            <th scope="col">Hora</th>
                            <th scope="col">Sucursal</th>
                            <th scope="col">ID de Rappi</th>
                            <th scope="col" className="numero">
                              Total de lista
                            </th>
                            <th scope="col" className="numero">
                              Descuento
                            </th>
                            <th scope="col" className="numero">
                              Cobrado
                            </th>
                            <th scope="col" className="numero">
                              Voucher
                            </th>
                            <th scope="col">Forma de pago</th>
                            <th scope="col">Origen</th>
                            <th scope="col" className="numero">
                              Productos
                            </th>
                            <th scope="col">
                              <span className="sr-only">Detalle</span>
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {(renglones ?? []).map((o) => (
                            <tr key={`${o.fuente}${o.id}`}>
                              {varios && <td className="tabular whitespace-nowrap">{fechaCorta(o.fecha)}</td>}
                              <td className="tabular whitespace-nowrap">{o.hora.slice(0, 5)}</td>
                              <td className="whitespace-nowrap">{sinMarca(o.sucursal)}</td>
                              <td className="font-mono text-sm tabular">{o.idRappi ?? '—'}</td>
                              <td className="numero">{o.listaCent === null ? '—' : dinero(o.listaCent)}</td>
                              <td className="numero">{o.descuentoCent ? dinero(o.descuentoCent) : '—'}</td>
                              <td className="numero">{dinero(o.cobradoCent)}</td>
                              <td className="numero">{o.voucherCent ? dinero(o.voucherCent) : '—'}</td>
                              <td>
                                <Etiqueta color={colorPago(o.metodo)}>{o.formaPago}</Etiqueta>
                              </td>
                              <td>
                                <Etiqueta color={COLOR_ORIGEN[o.origen]}>
                                  {o.canal ?? etiquetaOrigen[o.origen]}
                                </Etiqueta>
                              </td>
                              <td className="numero">{numero(o.productos)}</td>
                              <td>
                                <button
                                  type="button"
                                  onClick={() => setAbierta(o)}
                                  className="text-sm font-semibold underline"
                                >
                                  Ver<span className="sr-only"> orden {o.id}</span>
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                      {renglones === null && (
                        <p className="px-5 py-10 text-sm text-muted-foreground">Cargando la página…</p>
                      )}
                    </div>
                    <nav
                      aria-label="Paginación"
                      className="flex items-center justify-between gap-3 px-5 py-4 text-sm text-muted-foreground"
                    >
                      <span>
                        {numero(lugar.antes + 1)}–
                        {numero(lugar.antes + (renglones?.length ?? POR_PAGINA_ORDENES))} de{' '}
                        {numero(datos.total)}
                      </span>
                      <span className="flex gap-2">
                        <button
                          type="button"
                          disabled={pagina <= 1}
                          onClick={() => setPagina(pagina - 1)}
                          className="inline-flex h-9 items-center gap-1 rounded-lg border border-line-strong bg-surface px-3 disabled:opacity-50"
                        >
                          <ChevronLeft size={15} aria-hidden="true" /> Anterior
                        </button>
                        <button
                          type="button"
                          disabled={pagina >= datos.paginas}
                          onClick={() => setPagina(pagina + 1)}
                          className="inline-flex h-9 items-center gap-1 rounded-lg border border-line-strong bg-surface px-3 disabled:opacity-50"
                        >
                          Siguiente <ChevronRight size={15} aria-hidden="true" />
                        </button>
                      </span>
                    </nav>
                  </>
                )}
              </Tarjeta>
            </div>
          )}
        </div>
      )}
      <DetallePedido
        pedido={abierta ? aPedidoVista(abierta) : null}
        moneda="MXN"
        alCerrar={() => setAbierta(null)}
        sucursal={abierta ? sinMarca(abierta.sucursal) : undefined}
        tienda={abierta?.storeId}
        tiendasRappi={abierta ? tiendasDelPedido(abierta) : undefined}
        conEtiqueta={false}
      />
    </div>
  );
}
