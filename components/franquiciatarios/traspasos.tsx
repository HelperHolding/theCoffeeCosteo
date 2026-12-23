'use client';
import { useState, useTransition } from 'react';
import {
  ArrowLeftRight,
  CircleAlert,
  CircleCheck,
  LoaderCircle,
  PackageCheck,
  Plus,
  Send,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import { cn } from 'cn';
import { Button } from '@/components/ui/button';
import {
  cancelarTraspaso,
  enviarTraspaso,
  recibirTraspaso,
  resolverTraspaso,
  type Resultado,
} from '@/app/(franquiciatarios)/franquiciatarios/acciones';
import {
  cantidadTexto,
  ESTADO_TRASPASO,
  RESULTADO_TRANSITO,
  type EstadoTraspaso,
  type TraspasoVista,
} from '@/lib/franquiciatarios/traspasos';
import type { ResultadoTransito } from '@/lib/franquiciatarios/tipos';
import { Franja } from './colores';
import { hora } from './formato';

const SIN_RED = 'No se guardó: no hay conexión. Lo capturado sigue aquí; reintenta cuando vuelva la red.';
const campo =
  'h-10 w-full rounded-[10px] border border-line-strong bg-surface px-3 text-sm text-ink outline-none focus-visible:ring-[3px] focus-visible:ring-crema/35';
const pesos = (n: number) => n.toLocaleString('es-MX', { style: 'currency', currency: 'MXN' });
// Coma o punto decimal; vacío o con separador de miles («1,000») no se adivina: NaN y el formulario no avanza.
const leer = (x: string) => {
  const s = x.trim();
  if (!s || /^\d{1,3}(,\d{3})+$/.test(s)) return NaN;
  return Number(s.replace(',', '.'));
};
const fecha = (iso: string) =>
  new Intl.DateTimeFormat('es-MX', {
    timeZone: 'America/Mexico_City',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  })
    .format(new Date(iso))
    .replace(/\./g, '');
const cuando = (iso: string) => `${fecha(iso)} a las ${hora(iso)}`;

function useAccion() {
  const [error, setError] = useState<string | null>(null);
  const [pendiente, iniciar] = useTransition();
  const correr = (fn: () => Promise<Resultado>, ok?: () => void) =>
    iniciar(async () => {
      setError(null);
      let r: Resultado;
      try {
        r = await fn();
      } catch {
        r = { error: SIN_RED };
      }
      if ('error' in r) setError(r.error);
      else ok?.();
    });
  return { error, pendiente, correr };
}

function Fallo({ texto }: { texto: string | null }) {
  if (!texto) return null;
  return (
    <p role="alert" className="flex items-center gap-1.5 text-sm font-medium text-bad">
      <CircleAlert size={14} aria-hidden="true" /> {texto}
    </p>
  );
}

const ESTILO_ESTADO: Record<EstadoTraspaso, string> = {
  enviado: 'bg-warn-soft text-warn',
  recibido: 'bg-ok-soft text-ok',
  diferencias: 'bg-bad-soft text-bad',
  cancelado: 'bg-surface-2 text-ink-2',
};

export function EstadoTraspasoInsignia({ estado }: { estado: EstadoTraspaso }) {
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center whitespace-nowrap gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold',
        ESTILO_ESTADO[estado],
      )}
    >
      {ESTADO_TRASPASO[estado]}
    </span>
  );
}

/** Un traspaso por recibir: se captura lo que llegó de cada renglón (prellenado con lo enviado). */
export function TraspasoPorRecibir({
  companyId,
  t,
  origen,
}: {
  companyId: number;
  t: TraspasoVista;
  /** Nombre de la sucursal que lo envió. */
  origen: string;
}) {
  const a = useAccion();
  const [abierta, setAbierta] = useState(false);
  const [rec, setRec] = useState(t.renglones.map((l) => String(l.cantidadDestino)));
  const [obs, setObs] = useState('');
  const nums = rec.map(leer);
  const validos = nums.every((n, i) => Number.isFinite(n) && n >= 0 && n <= t.renglones[i].cantidadDestino);
  const dif = t.renglones.some((l, i) => nums[i] !== l.cantidadDestino);
  return (
    <li className="relative overflow-hidden rounded-2xl border border-pedidos/40 bg-surface p-4 pl-5 shadow-card sm:p-5 sm:pl-6">
      <Franja tono="pedidos" />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs text-muted-foreground first-letter:uppercase">
            Enviado el {cuando(t.registradoEn)} por {t.nombre}
          </p>
          <h3 className="flex items-center gap-2 font-display text-lg font-bold">
            <ArrowLeftRight size={17} aria-hidden="true" className="text-pedidos" /> De {origen}
          </h3>
          <p className="text-sm text-ink-2">
            {t.renglones.length} {t.renglones.length === 1 ? 'artículo' : 'artículos'}
            {t.nota ? ` · ${t.nota}` : ''}
          </p>
        </div>
        <EstadoTraspasoInsignia estado={t.estado} />
      </div>
      {!abierta ? (
        <Button size="lg" className="mt-3 w-full sm:w-auto" onClick={() => setAbierta(true)}>
          <PackageCheck aria-hidden="true" /> Confirmar lo que llegó
        </Button>
      ) : (
        <form
          className="mt-3 space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (!validos || (dif && obs.trim().length < 3)) return;
            a.correr(() =>
              recibirTraspaso({
                companyId,
                traspaso: t.id,
                recibido: t.renglones.map((l, i) => ({ linea: l.id, recibido: nums[i] })),
                observacion: dif ? obs : null,
              }),
            );
          }}
        >
          <p className="text-sm text-ink-2">
            Cuenta lo que llegó. Cambia solo lo que llegó distinto; si algo no llegó, escribe 0. Lo que
            confirmes entra a tu inventario.
          </p>
          <ul className="divide-y divide-line rounded-xl border border-line">
            {t.renglones.map((l, i) => (
              <li key={l.id} className="flex flex-wrap items-center gap-3 px-3 py-2">
                <span className="min-w-0 flex-1 text-sm">
                  <span className="block font-medium">{l.nombreDestino}</span>
                  <span className="text-xs text-ink-2">
                    Enviado: {cantidadTexto(l.cantidadDestino, l.unidadDestino)}
                    {l.factor !== 1 ? ` (${cantidadTexto(l.cantidad, l.unidad)} allá)` : ''}
                    {l.altaDestino ? ' · nuevo en tu lista' : ''}
                  </span>
                </span>
                <label className="flex items-center gap-2 text-xs text-ink-2">
                  Llegó
                  <input
                    inputMode="decimal"
                    className={cn(
                      campo,
                      'w-24 text-right tabular',
                      nums[i] !== l.cantidadDestino && 'border-bad',
                    )}
                    value={rec[i]}
                    onChange={(e) => setRec(rec.map((x, k) => (k === i ? e.target.value : x)))}
                    aria-label={`Cantidad que llegó de ${l.nombreDestino}`}
                  />
                </label>
                {nums[i] > l.cantidadDestino && (
                  <span className="w-full text-right text-xs text-bad">
                    No puede llegar más de lo enviado.
                  </span>
                )}
              </li>
            ))}
          </ul>
          {dif && (
            <label className="block text-sm">
              <span className="mb-1 block font-medium">¿Qué pasó con lo que llegó distinto?</span>
              <input
                className={campo}
                value={obs}
                onChange={(e) => setObs(e.target.value)}
                maxLength={1000}
              />
            </label>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="submit"
              size="lg"
              disabled={a.pendiente || !validos || (dif && obs.trim().length < 3)}
            >
              {a.pendiente ? (
                <LoaderCircle className="animate-spin" aria-hidden="true" />
              ) : (
                <CircleCheck aria-hidden="true" />
              )}
              {dif ? 'Recibir con diferencias' : 'Recibir completo'}
            </Button>
            <Button type="button" variant="outline" size="lg" onClick={() => setAbierta(false)}>
              Volver
            </Button>
          </div>
          <Fallo texto={a.error} />
        </form>
      )}
    </li>
  );
}

/**
 * Un traspaso enviado o ya recibido. Desde la sucursal que envía, la gerencia cancela (si no se ha recibido) y
 * resuelve lo que quedó en tránsito; los montos solo si quien lee ve costos.
 */
export function TraspasoTarjeta({
  companyId,
  t,
  otra,
  gestor,
}: {
  companyId: number;
  t: TraspasoVista;
  /** Nombre de la otra sucursal (destino si esta envió; origen si recibió). */
  otra: string;
  gestor: boolean;
}) {
  const envio = t.origen === companyId;
  const a = useAccion();
  const [cancelando, setCancelando] = useState(false);
  const [motivo, setMotivo] = useState('');
  return (
    <li
      className={cn(
        'relative overflow-hidden rounded-2xl border border-line bg-surface p-4 pl-5 shadow-card',
        t.estado === 'cancelado' && 'opacity-75',
      )}
    >
      <Franja tono={t.pendientes ? 'alerta' : 'pedidos'} />
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="flex items-center gap-2 font-semibold">
            <ArrowLeftRight size={15} aria-hidden="true" className="text-pedidos" />
            {envio ? `A ${otra}` : `De ${otra}`}
          </h3>
          <p className="text-xs text-muted-foreground first-letter:uppercase">
            Enviado el {cuando(t.registradoEn)} por {t.nombre}
            {t.nota ? ` · ${t.nota}` : ''}
          </p>
          {t.recepcion && (
            <p className="text-xs text-muted-foreground">
              Recibió {t.recepcion.nombre} el {cuando(t.recepcion.registradoEn)}
              {t.recepcion.observacion ? ` · «${t.recepcion.observacion}»` : ''}
            </p>
          )}
          {t.cancelacion && (
            <p className="text-xs text-muted-foreground">
              Canceló {t.cancelacion.nombre} el {cuando(t.cancelacion.registradoEn)} · «{t.cancelacion.motivo}
              »
            </p>
          )}
        </div>
        <div className="flex flex-col items-end gap-1">
          <EstadoTraspasoInsignia estado={t.estado} />
          {t.valor !== null && <span className="text-xs text-ink-2 tabular">{pesos(t.valor)}</span>}
        </div>
      </div>
      <ul className="mt-2 divide-y divide-line text-sm">
        {t.renglones.map((l) => (
          <Renglon key={l.id} companyId={companyId} l={l} envio={envio} gestor={gestor} />
        ))}
      </ul>
      {envio && gestor && t.estado === 'enviado' && (
        <div className="mt-3 space-y-2">
          {!cancelando ? (
            <Button variant="outline" size="sm" onClick={() => setCancelando(true)}>
              <X aria-hidden="true" /> Cancelar traspaso
            </Button>
          ) : (
            <form
              className="flex flex-wrap items-end gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (motivo.trim().length < 3) return;
                a.correr(() => cancelarTraspaso(companyId, t.id, motivo));
              }}
            >
              <label className="min-w-56 flex-1 text-sm">
                <span className="mb-1 block font-medium">¿Por qué se cancela?</span>
                <input
                  className={campo}
                  value={motivo}
                  onChange={(e) => setMotivo(e.target.value)}
                  maxLength={300}
                />
              </label>
              <Button type="submit" variant="destructive" disabled={a.pendiente || motivo.trim().length < 3}>
                {a.pendiente && <LoaderCircle className="animate-spin" aria-hidden="true" />}
                Cancelar y regresar a mi inventario
              </Button>
              <Button type="button" variant="ghost" onClick={() => setCancelando(false)}>
                Volver
              </Button>
            </form>
          )}
          <Fallo texto={a.error} />
        </div>
      )}
    </li>
  );
}

function Renglon({
  companyId,
  l,
  envio,
  gestor,
}: {
  companyId: number;
  l: TraspasoVista['renglones'][number];
  envio: boolean;
  gestor: boolean;
}) {
  const a = useAccion();
  const [elegido, setElegido] = useState<ResultadoTransito | null>(null);
  const nombre = envio ? l.nombre : l.nombreDestino;
  const unidad = envio ? l.unidad : l.unidadDestino;
  const enviado = envio ? l.cantidad : l.cantidadDestino;
  // Lo recibido se capturó en la unidad de la que recibe; para la que envía se muestra en la suya.
  const recibido = l.recibido === null ? null : envio ? l.recibido / l.factor : l.recibido;
  const transito = envio ? l.transito / l.factor : l.transito;
  return (
    <li className="py-1.5">
      <div className="flex flex-wrap justify-between gap-x-3">
        <span className="text-ink-2">{nombre}</span>
        <span className={cn('tabular', l.diferencia > 0 && 'font-semibold text-bad')}>
          {recibido === null
            ? cantidadTexto(enviado, unidad)
            : `${recibido.toLocaleString('es-MX', { maximumFractionDigits: 2 })}${
                l.diferencia > 0 ? ` de ${enviado.toLocaleString('es-MX', { maximumFractionDigits: 2 })}` : ''
              } ${unidad}`}
        </span>
      </div>
      {l.resolucion && (
        <p className="text-right text-xs text-ink-2">
          {RESULTADO_TRANSITO[l.resolucion.resultado]} ({cantidadTexto(l.resolucion.cantidad, l.unidad)}) ·{' '}
          {l.resolucion.nombre}
        </p>
      )}
      {l.transito > 0 && (
        <div className="mt-1 flex flex-wrap items-center justify-end gap-2">
          <span className="text-xs font-semibold text-warn">
            En tránsito: {cantidadTexto(transito, unidad)}
          </span>
          {envio && gestor && !elegido && (
            <>
              <Button
                size="sm"
                variant="outline"
                disabled={a.pendiente}
                onClick={() => setElegido('regreso')}
              >
                <Undo2 aria-hidden="true" /> Regresó
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={a.pendiente}
                onClick={() => setElegido('perdida')}
              >
                <Trash2 aria-hidden="true" /> Se perdió
              </Button>
            </>
          )}
        </div>
      )}
      {l.transito > 0 && envio && gestor && elegido && (
        <div
          role="alertdialog"
          aria-label="Confirmar cómo se resuelve la diferencia"
          className="mt-2 rounded-xl border border-line bg-surface-2 p-3 text-sm"
        >
          <p>
            {elegido === 'regreso'
              ? `${cantidadTexto(transito, unidad)} de ${nombre} regresan a tu inventario.`
              : `${cantidadTexto(transito, unidad)} de ${nombre} quedan como perdidos (ya salieron de tu inventario).`}{' '}
            No se puede deshacer.
          </p>
          <div className="mt-2 flex flex-wrap justify-end gap-2">
            <Button size="sm" variant="ghost" disabled={a.pendiente} onClick={() => setElegido(null)}>
              No, volver
            </Button>
            <Button
              size="sm"
              disabled={a.pendiente}
              onClick={() =>
                a.correr(
                  () => resolverTraspaso(companyId, l.id, elegido),
                  () => setElegido(null),
                )
              }
            >
              {elegido === 'regreso' ? 'Sí, regresó' : 'Sí, se perdió'}
            </Button>
          </div>
        </div>
      )}
      <Fallo texto={a.error} />
    </li>
  );
}

export interface ArticuloTraspaso {
  id: number;
  nombre: string;
  unidad: string;
  /** Existencia esperada hoy (Existencias); null si no se puede calcular. */
  esperado: number | null;
}

type Fila = { insumo: string; cantidad: string };
const filaVacia = (): Fila => ({ insumo: '', cantidad: '' });
const llave = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, (c) =>
        (Number(c) ^ (Math.floor(Math.random() * 256) & (15 >> (Number(c) / 4)))).toString(16),
      );

/** Nuevo traspaso (gerencia): a qué sucursal, qué artículos y cuánto. Sale del inventario al enviar. */
export function NuevoTraspaso({
  companyId,
  destinos,
  articulos,
}: {
  companyId: number;
  destinos: { id: number; nombre: string }[];
  articulos: ArticuloTraspaso[];
}) {
  const a = useAccion();
  const [destino, setDestino] = useState('');
  const [filas, setFilas] = useState<Fila[]>([filaVacia()]);
  const [nota, setNota] = useState('');
  const [confirmaExceso, setConfirmaExceso] = useState(false);
  const [idem, setIdem] = useState(llave);
  const [enviado, setEnviado] = useState<string | null>(null);
  const porId = new Map(articulos.map((x) => [String(x.id), x]));
  const usadas = new Set(filas.map((f) => f.insumo).filter(Boolean));
  const completas = filas.filter((f) => f.insumo && f.cantidad.trim());
  const validas =
    completas.length > 0 &&
    filas.every((f) => (!f.insumo && !f.cantidad.trim()) || (f.insumo && leer(f.cantidad) > 0));
  const excesos = completas.filter((f) => {
    const e = porId.get(f.insumo)?.esperado;
    return e !== null && e !== undefined && leer(f.cantidad) > e;
  });
  const listo = !!destino && validas && (excesos.length === 0 || confirmaExceso);
  // Una llave por contenido: un reintento sin cambios reusa la llave (no se duplica); cualquier cambio pide otra, para
  // que el servidor no devuelva el traspaso anterior en lugar de enviar lo nuevo.
  const editado = () => {
    setIdem(llave());
    setEnviado(null);
  };
  const cambiar = (i: number, x: Partial<Fila>) => {
    setFilas(filas.map((f, k) => (k === i ? { ...f, ...x } : f)));
    setConfirmaExceso(false);
    editado();
  };

  if (!articulos.length)
    return (
      <p className="aviso">
        La sucursal aún no tiene lista de artículos de inventario. La gerencia la arma en «Inventario».
      </p>
    );

  return (
    <form
      className="space-y-4 rounded-3xl border border-line bg-surface p-4 shadow-card sm:p-6"
      onSubmit={(e) => {
        e.preventDefault();
        if (!listo) return;
        const nombre = destinos.find((d) => String(d.id) === destino)?.nombre ?? 'la otra sucursal';
        a.correr(
          () =>
            enviarTraspaso({
              companyId,
              destino: Number(destino),
              lineas: completas.map((f) => ({ insumo: Number(f.insumo), cantidad: leer(f.cantidad) })),
              nota,
              idempotencia: idem,
            }),
          () => {
            setEnviado(
              `Traspaso enviado a ${nombre}. Ya salió de tu inventario; ${nombre} lo confirma al recibirlo.`,
            );
            setFilas([filaVacia()]);
            setNota('');
            setConfirmaExceso(false);
            setIdem(llave());
          },
        );
      }}
    >
      {enviado && (
        <p
          role="status"
          className="flex items-center gap-1.5 rounded-xl bg-ok-soft px-3 py-2 text-sm font-medium text-ok"
        >
          <CircleCheck size={15} aria-hidden="true" /> {enviado}
        </p>
      )}
      <label className="block text-sm">
        <span className="mb-1 block font-medium">¿A qué sucursal?</span>
        <select
          className={campo}
          value={destino}
          onChange={(e) => {
            setDestino(e.target.value);
            editado();
          }}
        >
          <option value="">Elige la sucursal que recibe</option>
          {destinos.map((d) => (
            <option key={d.id} value={d.id}>
              {d.nombre}
            </option>
          ))}
        </select>
      </label>

      <fieldset className="space-y-2">
        <legend className="mb-1 text-sm font-medium">¿Qué le envías?</legend>
        {filas.map((f, i) => {
          const art = porId.get(f.insumo);
          const exceso =
            art?.esperado !== null && art?.esperado !== undefined && leer(f.cantidad) > art.esperado;
          return (
            <div
              key={i}
              className="grid items-start gap-2 rounded-xl border border-line p-3 sm:grid-cols-[1fr_9rem_auto]"
            >
              <label className="text-xs text-ink-2">
                Artículo
                <select
                  className={cn(campo, 'mt-1')}
                  value={f.insumo}
                  onChange={(e) => cambiar(i, { insumo: e.target.value })}
                >
                  <option value="">Elige un artículo</option>
                  {articulos
                    .filter((x) => x.id === Number(f.insumo) || !usadas.has(String(x.id)))
                    .map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.nombre} ({x.unidad})
                      </option>
                    ))}
                </select>
                {art && (
                  <span className="mt-1 block">
                    {art.esperado === null
                      ? 'Sin existencia esperada (falta conteo de apertura).'
                      : `Esperado hoy: ${cantidadTexto(art.esperado, art.unidad)}`}
                  </span>
                )}
              </label>
              <label className="text-xs text-ink-2">
                Cantidad
                <input
                  inputMode="decimal"
                  className={cn(campo, 'mt-1 text-right tabular', exceso && 'border-warn')}
                  value={f.cantidad}
                  onChange={(e) => cambiar(i, { cantidad: e.target.value })}
                  aria-label={`Cantidad a enviar${art ? ` de ${art.nombre}` : ''}`}
                />
                {art && <span className="mt-1 block">en {art.unidad}</span>}
              </label>
              <div className="flex items-end self-center sm:pt-5">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label="Quitar artículo"
                  disabled={filas.length === 1}
                  onClick={() => {
                    setFilas(filas.filter((_, k) => k !== i));
                    editado();
                  }}
                >
                  <Trash2 aria-hidden="true" />
                </Button>
              </div>
            </div>
          );
        })}
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={filas.length >= 100}
          onClick={() => setFilas([...filas, filaVacia()])}
        >
          <Plus aria-hidden="true" /> Agregar artículo
        </Button>
      </fieldset>

      <label className="block text-sm">
        <span className="mb-1 block font-medium">Nota (opcional)</span>
        <input
          className={campo}
          value={nota}
          onChange={(e) => {
            setNota(e.target.value);
            editado();
          }}
          maxLength={500}
          placeholder="Ej. lo lleva el chofer en la tarde"
        />
      </label>

      {excesos.length > 0 && (
        <label className="flex items-start gap-2 rounded-xl bg-warn-soft px-3 py-2 text-sm text-warn">
          <input
            type="checkbox"
            className="mt-0.5 size-4"
            checked={confirmaExceso}
            onChange={(e) => setConfirmaExceso(e.target.checked)}
          />
          <span>
            Envías más de lo que se espera tener de{' '}
            {excesos.map((f) => porId.get(f.insumo)?.nombre).join(', ')}. Confirmo que sí lo tengo (el conteo
            siguiente lo ajusta).
          </span>
        </label>
      )}
      <p className="text-xs text-ink-2">
        Al enviar, sale de tu inventario. Si la otra sucursal no tiene el artículo en su lista, se le da de
        alta con el mismo nombre y unidad.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" size="lg" disabled={a.pendiente || !listo}>
          {a.pendiente ? (
            <LoaderCircle className="animate-spin" aria-hidden="true" />
          ) : (
            <Send aria-hidden="true" />
          )}
          Enviar traspaso
        </Button>
      </div>
      <Fallo texto={a.error} />
    </form>
  );
}
