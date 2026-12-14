'use client';
import { useMemo, useState, useTransition } from 'react';
import { CircleAlert, CircleCheck, LoaderCircle, PackageCheck, Truck } from 'lucide-react';
import { cn } from 'cn';
import { Button } from '@/components/ui/button';
import { recibirPedido, type Resultado } from '@/app/(franquiciatarios)/franquiciatarios/acciones';
import type { PedidoFranq } from '@/lib/franquiciatarios/pedidos';
import type { FacturaVista } from '@/lib/franquiciatarios/facturas';
import { CampoFactura, conFactura, FacturasRecepcion } from './factura';
import { previaEntradas, type DestinoSku, type Pesable } from '@/lib/franquiciatarios/existencias';
import { CampoPeso, leerPeso } from './peso';
import { Franja } from './colores';
import { hora } from './formato';

const SIN_RED = 'No se guardó: no hay conexión. Lo capturado sigue aquí; reintenta cuando vuelva la red.';
const pesos = (n: number) =>
  n.toLocaleString('es-MX', { style: 'currency', currency: 'MXN', minimumFractionDigits: 2 });
const fecha = (iso: string | null) =>
  iso
    ? new Intl.DateTimeFormat('es-MX', {
        timeZone: 'America/Mexico_City',
        weekday: 'short',
        day: 'numeric',
        month: 'short',
      })
        .format(new Date(iso))
        .replace(/\./g, '')
    : 'Sin fecha';
const cantidad = (n: number) => n.toLocaleString('es-MX', { maximumFractionDigits: 2 });
/** Lo que entra al inventario: con los mismos 3 decimales con los que se guarda. */
const entra = (n: number) => n.toLocaleString('es-MX', { maximumFractionDigits: 3 });

/**
 * Pedidos de la sucursal a la Comercializadora y su recepción. Los montos solo llegan si el servidor los mandó
 * (administrador); los demás ven productos, cantidades y estado.
 */
export function PedidosFranq({
  companyId,
  pedidos,
  conMontos,
  recibir = true,
  cifras = true,
  vacio = 'No hay pedidos en los últimos 120 días.',
  pesables = {},
  conversiones = null,
  facturas,
}: {
  companyId: number;
  pedidos: PedidoFranq[];
  /** Facturas por id de recepción; si llega, cada pedido recibido muestra la suya (o «Sin factura» y subirla). */
  facturas?: Record<number, FacturaVista[]>;
  conMontos: boolean;
  /** SKUs que se pesan o se miden al recibir (van a un solo insumo en kg, gramos, litros o ml). */
  pesables?: Record<string, Pesable>;
  /** A qué artículo de la lista entra cada SKU y cuánto da (null = no se pudo leer: se recibe sin vista previa). */
  conversiones?: Record<string, DestinoSku[]> | null;
  /** false: solo registro (Compras); la recepción se captura en Recepciones. */
  recibir?: boolean;
  cifras?: boolean;
  vacio?: string;
}) {
  const porRecibir = pedidos.filter((p) => p.recibible).length;
  const conDif = pedidos.filter((p) => p.recepcion && !p.recepcion.completo).length;
  const enCamino = pedidos.filter((p) => p.estado === 'enviado').length;
  return (
    <div className="space-y-5">
      {cifras && (
        <dl className="grid grid-cols-3 gap-3">
          <Cifra titulo="Por recibir" valor={porRecibir} tono={porRecibir ? 'text-warn' : undefined} />
          <Cifra titulo="En camino" valor={enCamino} />
          <Cifra titulo="Con diferencias" valor={conDif} tono={conDif ? 'text-bad' : undefined} />
        </dl>
      )}
      {pedidos.length === 0 ? (
        <p className="rounded-2xl border border-line bg-surface p-6 text-sm text-ink-2 shadow-card">
          {vacio}
        </p>
      ) : (
        <ul className="space-y-3">
          {pedidos.map((p) => (
            <Pedido
              key={p.id}
              companyId={companyId}
              pedido={p}
              conMontos={conMontos}
              recibir={recibir}
              pesables={pesables}
              conversiones={conversiones}
              facturas={facturas}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

function Cifra({ titulo, valor, tono }: { titulo: string; valor: number; tono?: string }) {
  return (
    <div className="rounded-2xl border border-pedidos/40 bg-linear-to-t from-pedidos/20 to-surface px-4 py-3 shadow-card">
      <dt className="text-xs text-ink-2">{titulo}</dt>
      <dd className={cn('font-display text-2xl font-black tabular', tono)}>{valor}</dd>
    </div>
  );
}

function Pedido({
  companyId,
  pedido,
  conMontos,
  recibir,
  pesables,
  conversiones,
  facturas,
}: {
  companyId: number;
  pedido: PedidoFranq;
  conMontos: boolean;
  recibir: boolean;
  pesables: Record<string, Pesable>;
  conversiones: Record<string, DestinoSku[]> | null;
  facturas?: Record<number, FacturaVista[]>;
}) {
  const [abierto, setAbierto] = useState(pedido.recibible && recibir);
  const [recibiendo, setRecibiendo] = useState(false);
  const r = pedido.recepcion;
  const cancelado = pedido.estado.startsWith('cancela');
  return (
    <li className="relative overflow-hidden rounded-2xl border border-line bg-surface p-4 pl-5 shadow-card sm:p-5 sm:pl-6">
      <Franja tono="pedidos" />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs text-muted-foreground first-letter:uppercase">{fecha(pedido.fecha)}</p>
          <h3 className="font-display text-lg font-bold">{pedido.folio}</h3>
          <p className="text-sm text-ink-2">
            {pedido.lineas.length} {pedido.lineas.length === 1 ? 'producto' : 'productos'} ·{' '}
            {cantidad(pedido.piezas)} piezas
            {conMontos && pedido.total !== undefined && (
              <span className="font-semibold text-ink"> · {pesos(pedido.total)}</span>
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={cn(
              'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold',
              cancelado ? 'bg-surface-2 text-muted-foreground' : 'bg-pedidos-soft text-ink',
            )}
          >
            <Truck size={13} aria-hidden="true" /> {pedido.estadoTexto}
          </span>
          {r ? (
            <span
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold',
                r.completo ? 'bg-ok-soft text-ok' : 'bg-bad-soft text-bad',
              )}
            >
              {r.completo ? (
                <CircleCheck size={13} aria-hidden="true" />
              ) : (
                <CircleAlert size={13} aria-hidden="true" />
              )}
              {r.completo ? 'Recibido completo' : `${r.diferencias.length} con diferencia`}
            </span>
          ) : (
            (pedido.recibible && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-warn-soft px-2.5 py-1 text-xs font-semibold text-warn">
                <PackageCheck size={13} aria-hidden="true" /> Por recibir
              </span>
            )) ||
            (pedido.cerradoSinRecepcion && (
              <span
                title="Pasaron más de 14 días: ya no se registra su recepción en el portal."
                className="inline-flex items-center gap-1.5 rounded-full bg-surface-2 px-2.5 py-1 text-xs font-semibold text-ink-2"
              >
                Cerrado sin recepción
              </span>
            ))
          )}
        </div>
      </div>

      {r && (
        <p className="mt-2 text-xs text-muted-foreground">
          Recibió {r.nombre} el {fecha(r.registrado_en)} a las {hora(r.registrado_en)}
          {r.observacion && <span className="text-ink-2"> · «{r.observacion}»</span>}
        </p>
      )}
      {r && facturas && (
        <FacturasRecepcion companyId={companyId} tipo="pedido" id={r.id} facturas={facturas[r.id] ?? []} />
      )}

      <details className="mt-3" open={abierto} onToggle={(e) => setAbierto(e.currentTarget.open)}>
        <summary className="cursor-pointer text-sm font-semibold text-ink-2 hover:text-ink">
          Ver productos
        </summary>
        {recibiendo ? (
          <Recepcion
            companyId={companyId}
            pedido={pedido}
            pesables={pesables}
            conversiones={conversiones}
            alTerminar={() => setRecibiendo(false)}
          />
        ) : (
          <table className="mt-2 w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-muted-foreground">
                <th className="py-1.5 font-medium">Producto</th>
                <th className="py-1.5 pl-3 text-right font-medium">Pedido</th>
                {r && !r.completo && <th className="py-1.5 pl-3 text-right font-medium">Recibido</th>}
                {conMontos && <th className="py-1.5 pl-3 text-right font-medium">Precio</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {pedido.lineas.map((l, i) => {
                const dif = r?.diferencias.find((d) => d.nombre === l.nombre && (d.sku ?? null) === l.sku);
                return (
                  <tr key={`${l.sku ?? l.nombre}-${i}`}>
                    <td className="py-2 pr-3">
                      {l.nombre}
                      {l.variante && <span className="text-muted-foreground"> · {l.variante}</span>}
                    </td>
                    <td className="py-2 pl-3 text-right tabular">{cantidad(l.cantidad)}</td>
                    {r && !r.completo && (
                      <td className={cn('py-2 pl-3 text-right tabular', dif && 'font-semibold text-bad')}>
                        {cantidad(dif ? dif.recibido : l.cantidad)}
                      </td>
                    )}
                    {conMontos && <td className="py-2 pl-3 text-right tabular">{pesos(l.precio ?? 0)}</td>}
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </details>
      {recibir && pedido.recibible && !recibiendo && (
        <Button
          size="lg"
          className="mt-3 w-full sm:w-auto"
          onClick={() => {
            setAbierto(true);
            setRecibiendo(true);
          }}
        >
          <PackageCheck aria-hidden="true" /> Registrar recepción
        </Button>
      )}
    </li>
  );
}

/**
 * Captura de lo recibido: cada renglón trae lo pedido; solo se cambia lo que llegó distinto. Cada renglón dice cuánto
 * entra al inventario en la unidad del artículo (piezas, litros, kg) y, antes de guardar, se confirma ese resumen.
 */
function Recepcion({
  companyId,
  pedido,
  pesables,
  conversiones,
  alTerminar,
}: {
  companyId: number;
  pedido: PedidoFranq;
  pesables: Record<string, Pesable>;
  conversiones: Record<string, DestinoSku[]> | null;
  alTerminar: () => void;
}) {
  const [revisando, setRevisando] = useState(false);
  const [recibidos, setRecibidos] = useState(pedido.lineas.map((l) => String(l.cantidad)));
  const [pesos, setPesos] = useState(pedido.lineas.map(() => ''));
  const [obs, setObs] = useState('');
  const [archivos, setArchivos] = useState<File[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pendiente, iniciar] = useTransition();
  const numeros = recibidos.map((x) => (x.trim() === '' ? NaN : Number(x)));
  // Peso real (migración 113): solo en renglones que se pesan y que llegaron; vacío = entra lo del pedido.
  const porLinea = pedido.lineas.map((l) => (l.sku ? (pesables[l.sku] ?? null) : null));
  const pesados = pesos.map((p, i) =>
    porLinea[i] && numeros[i] > 0 ? leerPeso(p, numeros[i] * porLinea[i]!.porUnidad) : null,
  );
  const invalidos =
    numeros.some((x) => !Number.isFinite(x) || x < 0) || pesados.some((p) => p !== null && Number.isNaN(p));
  const previa = conversiones
    ? previaEntradas(
        pedido.lineas.map((l, i) => ({ sku: l.sku, recibido: numeros[i], pesado: pesados[i] })),
        conversiones,
      )
    : null;
  const sinSeguir = conversiones
    ? pedido.lineas.filter((l, i) => numeros[i] > 0 && !(l.sku && conversiones[l.sku]?.length))
    : [];
  const diferencias = useMemo(
    () => pedido.lineas.filter((l, i) => Number.isFinite(numeros[i]) && numeros[i] !== l.cantidad).length,
    [numeros, pedido.lineas],
  );
  const guardar = () =>
    iniciar(async () => {
      setError(null);
      let res: Resultado;
      try {
        res =
          typeof navigator !== 'undefined' && navigator.onLine === false
            ? { error: SIN_RED }
            : await conFactura(companyId, archivos, (facturas) =>
                recibirPedido({
                  companyId,
                  pedido: pedido.id,
                  recibidos: numeros,
                  pesados,
                  observacion: obs,
                  facturas,
                }),
              );
      } catch {
        res = { error: SIN_RED };
      }
      if ('error' in res) setError(res.error);
      else alTerminar();
    });

  return (
    <div className="mt-3 space-y-3">
      <p className="text-sm text-ink-2">
        Cuenta lo que llegó. Si algo no coincide, cambia la cantidad recibida.
        {porLinea.some(Boolean) &&
          ' Lo que se vende por peso, pésalo: lo que marque la báscula entra al inventario.'}
      </p>
      <ul className="divide-y divide-line rounded-xl border border-line">
        {pedido.lineas.map((l, i) => {
          const distinto = Number.isFinite(numeros[i]) && numeros[i] !== l.cantidad;
          return (
            <li key={`${l.sku ?? l.nombre}-${i}`} className="flex flex-wrap items-center gap-3 px-3 py-2">
              <span className="min-w-0 flex-1 text-sm">
                {l.nombre}
                {l.variante && <span className="text-muted-foreground"> · {l.variante}</span>}
                <span className="block text-xs text-muted-foreground">Pedido: {cantidad(l.cantidad)}</span>
                {conversiones && (
                  <EntraLinea
                    destinos={l.sku ? (conversiones[l.sku] ?? []) : []}
                    recibido={numeros[i]}
                    pesado={pesados[i]}
                  />
                )}
              </span>
              <label className="sr-only" htmlFor={`rec-${pedido.id}-${i}`}>
                Recibido de {l.nombre}
              </label>
              <input
                id={`rec-${pedido.id}-${i}`}
                inputMode="decimal"
                value={recibidos[i]}
                onChange={(e) => {
                  setRevisando(false);
                  setRecibidos((v) => v.map((x, j) => (j === i ? e.target.value : x)));
                }}
                className={cn(
                  'h-11 w-20 rounded-xl border bg-surface px-2 text-right text-[15px] tabular outline-none focus-visible:ring-[3px] focus-visible:ring-crema/35',
                  distinto ? 'border-bad text-bad' : 'border-line-strong text-ink',
                )}
              />
              {porLinea[i] && numeros[i] > 0 && (
                <div className="w-full sm:w-auto sm:basis-full sm:pl-0">
                  <CampoPeso
                    id={`peso-${pedido.id}-${i}`}
                    unidad={porLinea[i]!.unidad}
                    medida={porLinea[i]!.medida}
                    valor={pesos[i]}
                    sugerido={Math.round(numeros[i] * porLinea[i]!.porUnidad * 1000) / 1000}
                    alCambiar={(v) => {
                      setRevisando(false);
                      setPesos((x) => x.map((y, j) => (j === i ? v : y)));
                    }}
                    nombre={l.nombre}
                  />
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {diferencias > 0 && (
        <label className="block">
          <span className="text-sm font-medium text-ink">
            Qué pasó ({diferencias} {diferencias === 1 ? 'producto distinto' : 'productos distintos'};
            obligatorio)
          </span>
          <textarea
            value={obs}
            onChange={(e) => setObs(e.target.value)}
            rows={2}
            maxLength={1000}
            placeholder="Qué faltó o sobró y a quién se avisó"
            className="mt-1.5 w-full rounded-xl border border-line-strong bg-surface px-3 py-2.5 text-[15px] text-ink outline-none placeholder:text-muted-foreground focus-visible:ring-[3px] focus-visible:ring-crema/35"
          />
        </label>
      )}
      {revisando && previa && (
        <div
          role="region"
          aria-label="Lo que entra al inventario"
          className="rounded-xl border border-line-strong bg-surface-2 p-3"
        >
          <p className="text-sm font-semibold text-ink">Revisa: esto entra al inventario</p>
          {previa.length ? (
            <ul className="mt-2 space-y-1 text-sm">
              {previa.map((e) => (
                <li key={e.insumo} className="flex justify-between gap-3">
                  <span className="min-w-0">{e.nombre}</span>
                  <span className="shrink-0 font-semibold tabular text-ink">
                    {entra(e.cantidad)} {e.unidad}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-1 text-sm text-ink-2">Nada de este pedido se sigue en el inventario.</p>
          )}
          {sinSeguir.length > 0 && (
            <p className="mt-2 text-xs text-muted-foreground">
              No entran al inventario (no están en la lista de la sucursal):{' '}
              {sinSeguir.map((l) => l.nombre).join(', ')}.
            </p>
          )}
        </div>
      )}
      <CampoFactura archivos={archivos} alCambiar={setArchivos} deshabilitado={pendiente} />
      <div className="flex flex-wrap gap-2">
        {previa && !revisando ? (
          <Button
            size="lg"
            variant={diferencias ? 'destructive' : 'default'}
            disabled={
              pendiente || invalidos || !archivos.length || (diferencias > 0 && obs.trim().length < 3)
            }
            onClick={() => setRevisando(true)}
          >
            {diferencias ? 'Revisar recepción con diferencias' : 'Revisar: llegó completo'}
          </Button>
        ) : (
          <Button
            size="lg"
            variant={diferencias ? 'destructive' : 'default'}
            disabled={
              pendiente || invalidos || !archivos.length || (diferencias > 0 && obs.trim().length < 3)
            }
            onClick={guardar}
          >
            {pendiente && <LoaderCircle className="animate-spin" aria-hidden="true" />}
            {previa
              ? 'Sí, meter al inventario'
              : diferencias
                ? 'Guardar recepción con diferencias'
                : 'Confirmar: llegó completo'}
          </Button>
        )}
        <Button
          size="lg"
          variant="ghost"
          disabled={pendiente}
          onClick={revisando ? () => setRevisando(false) : alTerminar}
        >
          {revisando ? 'Cambiar cantidades' : 'Cancelar'}
        </Button>
      </div>
      {error && (
        <p role="alert" className="flex items-start gap-2 text-sm font-medium text-bad">
          <CircleAlert size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
          {error}
        </p>
      )}
    </div>
  );
}

/** Lo que entra al inventario por un renglón, en la unidad del artículo de la lista. */
function EntraLinea({
  destinos,
  recibido,
  pesado,
}: {
  destinos: DestinoSku[];
  recibido: number;
  pesado: number | null;
}) {
  if (!(recibido > 0)) return null;
  if (!destinos.length)
    return <span className="block text-xs text-muted-foreground">No se sigue en el inventario</span>;
  const usarPeso =
    destinos.length === 1 && typeof pesado === 'number' && Number.isFinite(pesado) && pesado > 0;
  return (
    <span className="block text-xs font-medium text-ink-2">
      Entra:{' '}
      {destinos
        .map((d) => `${entra(usarPeso ? pesado! : recibido * d.porUnidad)} ${d.unidad} de ${d.nombre}`)
        .join(' · ')}
    </span>
  );
}
