'use client';
import { useCallback, useMemo, useState } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { publica } from '@/lib/ruta';
import type { PedidoVista } from '@/lib/sucursales/contratos';
import type { Orden, RespuestaOrdenes } from '@/lib/sucursales/ordenes';
import { etiquetaOrigen } from '@/lib/sucursales/metricas';
import { enZona, fechaValida, sumarDias } from '@/lib/sucursales/tiempo';
import { Tarjeta, Vacio } from '@/components/portal/piezas';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { ListaMultiple } from '@/components/bi/selector-multiple';
import { claseCampo } from '@/lib/crm/formato';
import { useHojasReporte } from '@/components/portal/reporte-excel';
import { DetallePedido } from './detalle-pedido';
import { ErrorCarga, Esqueleto } from './estados';
import { dinero, fechaCorta, numero } from './formato';
import { useLectura } from './use-lectura';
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

const sinMarca = (nombre: string) => nombre.replace(/^The Coffee /, '');

/**
 * Filtro de varias opciones (casillas en un desplegable). Sin elegir ninguna = todas. Las elegidas que ya no salen en el
 * día o el horario se conservan en la lista para poder quitarlas.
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
          className={`${claseCampo} ${ancho} mt-[0.35rem] flex items-center justify-between gap-2 text-left`}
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

/**
 * Tablero de México · Órdenes: los pedidos del POS de un día y un horario con el formato de «Pedidos» de una sucursal,
 * la sucursal en cada renglón y las columnas del Excel de Finanzas. El Excel lleva TODAS las órdenes filtradas (no solo
 * la página) con cada producto y personalización.
 */
export function OrdenesNacionalVista() {
  const hoy = enZona(new Date(), 'America/Mexico_City').fecha;
  const [fecha, setFecha] = useState(hoy);
  const [desde, setDesde] = useState('00:00');
  const [hasta, setHasta] = useState('23:59');
  const [sucursales, setSucursales] = useState<string[]>([]);
  const [formas, setFormas] = useState<string[]>([]);
  const [pagina, setPagina] = useState(1);
  const [abierta, setAbierta] = useState<Orden | null>(null);
  const valido = fechaValida(fecha) && fecha <= hoy && !!desde && !!hasta && desde <= hasta;
  const consulta = useMemo(() => {
    const q = new URLSearchParams({ fecha, desde, hasta });
    if (sucursales.length) q.set('sucursal', sucursales.join(','));
    if (formas.length) q.set('forma', formas.join(','));
    return q.toString();
  }, [fecha, desde, hasta, sucursales, formas]);
  const { datos, error, cargando, recargar } = useLectura<RespuestaOrdenes>(
    valido ? `/api/sucursales/ordenes?${consulta}&pagina=${pagina}` : null,
  );

  // Excel: todas las órdenes con estos filtros, leídas al descargar en tandas de 1,000 (la pantalla trae una página).
  const extra = useCallback(async () => {
    const tanda = async (pagina: number, hasta = '') => {
      const r = await fetch(publica(`/api/sucursales/ordenes?${consulta}&todo=1&pagina=${pagina}${hasta}`));
      if (!r.ok) throw new Error(String(r.status));
      return (await r.json()) as RespuestaOrdenes;
    };
    const primera = await tanda(1);
    // Las demás tandas, hasta la orden más nueva de la primera: una orden que entre mientras tanto no las recorre.
    const hasta =
      (primera.hastaId === null ? '' : `&hastaId=${primera.hastaId}`) +
      (primera.hastaRappi === null ? '' : `&hastaRappi=${primera.hastaRappi}`);
    const resto = await Promise.all(
      Array.from({ length: primera.paginas - 1 }, (_, i) => tanda(i + 2, hasta)),
    );
    const vistas = new Set<string>();
    const ordenes = [primera, ...resto].flatMap((t) => t.ordenes);
    return hojasOrdenes(
      ordenes.filter((o) => !vistas.has(`${o.fuente}${o.id}`) && !!vistas.add(`${o.fuente}${o.id}`)),
    );
  }, [consulta]);
  const nombresSucursales = useMemo(
    () =>
      sucursales.map((id) =>
        sinMarca(datos?.sucursales.find((s) => String(s.companyId) === id)?.nombre ?? id),
      ),
    [datos, sucursales],
  );
  const filtros = useMemo(() => {
    if (!datos) return undefined;
    const f = filtrosOrdenes(datos.fecha, datos.desde, datos.hasta, datos.total);
    if (nombresSucursales.length)
      f.splice(2, 1, [
        nombresSucursales.length > 1 ? 'Sucursales' : 'Sucursal',
        nombresSucursales.join(', '),
      ]);
    if (formas.length) f.push([formas.length > 1 ? 'Formas de pago' : 'Forma de pago', formas.join(', ')]);
    return f;
  }, [datos, nombresSucursales, formas]);
  const hojas = useMemo(() => (datos ? [] : null), [datos]);
  useHojasReporte('ordenes', hojas, { filtros, extra, orden: 10 });

  const cambiar = (fn: () => void) => {
    fn();
    setPagina(1);
  };
  const r = datos?.resumen;

  return (
    <div className="space-y-6" aria-busy={cargando}>
      {/* Campos en bloque (input y botones): sin el espacio de renglón de un input en línea, las etiquetas quedan parejas. */}
      <div className="placa flex flex-wrap items-end gap-3 p-3">
        <label className="text-sm">
          <span className="mb-1 block font-medium text-ink-2">Día</span>
          <input
            type="date"
            value={fecha}
            max={hoy}
            onChange={(e) => cambiar(() => setFecha(e.target.value))}
            className={`${claseCampo} block w-44`}
          />
        </label>
        <label className="text-sm">
          <span className="mb-1 block font-medium text-ink-2">Desde</span>
          <input
            type="time"
            value={desde}
            onChange={(e) => cambiar(() => setDesde(e.target.value))}
            className={`${claseCampo} block w-32`}
          />
        </label>
        <label className="text-sm">
          <span className="mb-1 block font-medium text-ink-2">Hasta</span>
          <input
            type="time"
            value={hasta}
            onChange={(e) => cambiar(() => setHasta(e.target.value))}
            className={`${claseCampo} block w-32`}
          />
        </label>
        <FiltroMultiple
          etiqueta="Sucursal"
          opciones={(datos?.sucursales ?? []).map((x) => ({
            valor: String(x.companyId),
            nombre: sinMarca(x.nombre),
          }))}
          elegidos={sucursales}
          alCambiar={(v) => cambiar(() => setSucursales(v))}
          todas={`Todas${datos ? ` (${datos.sucursales.length})` : ''}`}
          plural="sucursales"
          buscar
          ancho="w-60"
        />
        <FiltroMultiple
          etiqueta="Forma de pago"
          opciones={(datos?.formas ?? []).map((f) => ({ valor: f, nombre: f }))}
          elegidos={formas}
          alCambiar={(v) => cambiar(() => setFormas(v))}
          todas="Todas"
          plural="formas de pago"
          ancho="w-52"
        />
        <Button
          variant="outline"
          onClick={() => cambiar(() => (setFecha(hoy), setDesde('00:00'), setHasta('23:59')))}
        >
          Hoy
        </Button>
        <Button
          variant="outline"
          onClick={() => cambiar(() => (setFecha(sumarDias(hoy, -1)), setDesde('00:00'), setHasta('23:59')))}
        >
          Ayer
        </Button>
      </div>

      {!valido ? (
        <p role="alert" className="rounded-2xl border border-warn/30 bg-warn-soft p-4 text-sm">
          Elige un día sin fechas futuras y una hora inicial antes de la final.
        </p>
      ) : !datos ? (
        error ? (
          <ErrorCarga error={error} alReintentar={recargar} />
        ) : (
          <Esqueleto filas={1} />
        )
      ) : (
        <>
          {error && <ErrorCarga error={error} alReintentar={recargar} />}
          {(datos.lectura.conError.length > 0 || datos.lectura.incompletas.length > 0) && (
            <p role="status" className="rounded-2xl border border-warn/30 bg-warn-soft p-4 text-sm">
              {datos.lectura.conError.length > 0 &&
                `Sin datos de la API: ${datos.lectura.conError.map(sinMarca).join(', ')}. `}
              {datos.lectura.incompletas.length > 0 &&
                `Lectura incompleta: ${datos.lectura.incompletas.map(sinMarca).join(', ')}. `}
              Vuelve a intentar en unos segundos.
            </p>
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
          <Tarjeta
            titulo="Órdenes"
            descripcion={`${numero(datos.total)} órdenes de ${nombresSucursales.length === 1 ? nombresSucursales[0] : `${nombresSucursales.length || datos.sucursales.length} sucursales`}${formas.length ? ` (${formas.join(', ')})` : ''} el ${fechaCorta(datos.fecha)}, de ${datos.desde} a ${datos.hasta} (hora del POS de cada sucursal, como el Excel de Finanzas). Rappi y Rappi Turbo vienen del portal de Rappi, sin cancelados. Toca una para ver sus productos. El POS no manda el consumo (aquí o para llevar), la propina ni el nombre del voucher.`}
            cuerpo={false}
          >
            {datos.ordenes.length === 0 ? (
              <Vacio titulo="Sin órdenes con estos filtros" />
            ) : (
              <>
                {/* relative: los textos sr-only (posición absoluta) no se salen de la tabla y estiran la página en celular. */}
                <div className="relative overflow-x-auto">
                  <table className="tabla w-full">
                    <thead>
                      <tr>
                        <th scope="col">Hora</th>
                        <th scope="col">Sucursal</th>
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
                      {datos.ordenes.map((o) => (
                        <tr key={o.id}>
                          <td className="tabular whitespace-nowrap">{o.hora.slice(0, 5)}</td>
                          <td className="whitespace-nowrap">{sinMarca(o.sucursal)}</td>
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
                </div>
                <nav
                  aria-label="Paginación"
                  className="flex items-center justify-between gap-3 px-5 py-4 text-sm text-muted-foreground"
                >
                  <span>
                    {(datos.pagina - 1) * datos.porPagina + 1}–
                    {Math.min(datos.pagina * datos.porPagina, datos.total)} de {numero(datos.total)}
                  </span>
                  <span className="flex gap-2">
                    <button
                      type="button"
                      disabled={datos.pagina <= 1}
                      onClick={() => setPagina(datos.pagina - 1)}
                      className="inline-flex h-9 items-center gap-1 rounded-lg border border-line-strong bg-surface px-3 disabled:opacity-50"
                    >
                      <ChevronLeft size={15} aria-hidden="true" /> Anterior
                    </button>
                    <button
                      type="button"
                      disabled={datos.pagina >= datos.paginas}
                      onClick={() => setPagina(datos.pagina + 1)}
                      className="inline-flex h-9 items-center gap-1 rounded-lg border border-line-strong bg-surface px-3 disabled:opacity-50"
                    >
                      Siguiente <ChevronRight size={15} aria-hidden="true" />
                    </button>
                  </span>
                </nav>
              </>
            )}
          </Tarjeta>
        </>
      )}
      <DetallePedido
        pedido={abierta ? aPedidoVista(abierta) : null}
        moneda="MXN"
        alCerrar={() => setAbierta(null)}
        sucursal={abierta ? sinMarca(abierta.sucursal) : undefined}
        conEtiqueta={false}
      />
    </div>
  );
}
