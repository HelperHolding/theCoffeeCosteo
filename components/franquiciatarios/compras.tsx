'use client';
import { useState, useTransition } from 'react';
import { CircleAlert, LoaderCircle, Plus, Send, Store, Trash2, X } from 'lucide-react';
import { cn } from 'cn';
import { Button } from '@/components/ui/button';
import {
  cancelarCompra,
  crearCompra,
  precioCompra,
  type Resultado,
} from '@/app/(franquiciatarios)/franquiciatarios/acciones';
import {
  ESTADO_COMPRA,
  type CompraVista,
  type EstadoCompra,
  type LineaCompraVista,
} from '@/lib/franquiciatarios/compras';
import type { FranqInsumo } from '@/lib/franquiciatarios/tipos';
import { Franja, type Tono } from './colores';
import { hora } from './formato';
import { textoPeso } from './peso';

const SIN_RED = 'No se guardó: no hay conexión. Lo capturado sigue aquí; reintenta cuando vuelva la red.';
const campo =
  'h-10 w-full rounded-[10px] border border-line-strong bg-surface px-3 text-sm text-ink outline-none focus-visible:ring-[3px] focus-visible:ring-crema/35';
const pesos = (n: number) =>
  n.toLocaleString('es-MX', { style: 'currency', currency: 'MXN', minimumFractionDigits: 2 });
const cantidad = (n: number) => n.toLocaleString('es-MX', { maximumFractionDigits: 2 });
const fecha = (iso: string) =>
  new Intl.DateTimeFormat('es-MX', {
    timeZone: 'America/Mexico_City',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  })
    .format(new Date(iso))
    .replace(/\./g, '');
const num = (s: string) => Number(s.replace(/[$,\s]/g, '').replace(',', '.'));

const TONO_ESTADO: Record<EstadoCompra, { tono: Tono; pill: string }> = {
  solicitada: { tono: 'apertura', pill: 'bg-warn-soft text-warn' },
  recibida: { tono: 'durante', pill: 'bg-ok-soft text-ok' },
  'con-diferencias': { tono: 'alerta', pill: 'bg-bad-soft text-bad' },
  cancelada: { tono: 'cierre', pill: 'bg-surface-2 text-ink-2' },
};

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

type Renglon = { insumo: string; descripcion: string; unidad: string; cantidad: string; precio: string };
const vacio = (): Renglon => ({ insumo: '', descripcion: '', unidad: '', cantidad: '', precio: '' });

/** Nueva compra a un proveedor de la sucursal: renglones con cantidad y precio. Al guardarla queda por recibir. */
export function NuevaCompra({
  companyId,
  proveedores,
  insumos,
}: {
  companyId: number;
  proveedores: { id: number; nombre: string }[];
  insumos: FranqInsumo[];
}) {
  const a = useAccion();
  const [abierta, setAbierta] = useState(false);
  const [proveedor, setProveedor] = useState('');
  const [fechaEsperada, setFechaEsperada] = useState('');
  const [nota, setNota] = useState('');
  const [filas, setFilas] = useState<Renglon[]>([vacio()]);
  const activos = insumos.filter((i) => i.activo).sort((x, y) => x.orden - y.orden);
  const lista = new Map(activos.map((i) => [String(i.id), i]));
  const total = filas.reduce((s, f) => s + (num(f.cantidad) || 0) * (num(f.precio) || 0), 0);
  const listo =
    !!proveedor &&
    filas.every(
      (f) =>
        num(f.cantidad) > 0 &&
        f.precio.trim() !== '' &&
        num(f.precio) >= 0 &&
        (f.insumo ? true : f.descripcion.trim().length >= 2 && f.unidad.trim().length >= 1),
    );
  if (!proveedores.length)
    return (
      <p className="rounded-2xl border border-line bg-surface p-5 text-sm text-ink-2 shadow-card">
        Para comprar, primero da de alta a tus proveedores en «Proveedores».
      </p>
    );
  if (!abierta)
    return (
      <Button size="lg" onClick={() => setAbierta(true)}>
        <Plus aria-hidden="true" /> Nueva compra a proveedor
      </Button>
    );
  return (
    <form
      className="space-y-4 rounded-2xl border border-durante/40 bg-linear-to-t from-durante/10 to-surface p-4 shadow-card sm:p-5"
      onSubmit={(e) => {
        e.preventDefault();
        if (!listo) return;
        a.correr(
          () =>
            crearCompra({
              companyId,
              proveedor: Number(proveedor),
              fechaEsperada: fechaEsperada || null,
              nota,
              lineas: filas.map((f) => ({
                insumo: f.insumo ? Number(f.insumo) : null,
                descripcion: f.insumo ? null : f.descripcion,
                unidad: f.insumo ? null : f.unidad,
                cantidad: num(f.cantidad),
                precio: num(f.precio),
              })),
            }),
          () => {
            setFilas([vacio()]);
            setNota('');
            setFechaEsperada('');
            setAbierta(false);
          },
        );
      }}
    >
      <div className="flex items-start justify-between gap-2">
        <h2 className="text-lg">Nueva compra a proveedor</h2>
        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-label="Cerrar"
          onClick={() => setAbierta(false)}
        >
          <X aria-hidden="true" />
        </Button>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm">
          <span className="mb-1 block font-medium">Proveedor</span>
          <select className={campo} value={proveedor} onChange={(e) => setProveedor(e.target.value)}>
            <option value="">Elige…</option>
            {proveedores.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nombre}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm">
          <span className="mb-1 block font-medium">Llega el (opcional)</span>
          <input
            type="date"
            className={campo}
            value={fechaEsperada}
            onChange={(e) => setFechaEsperada(e.target.value)}
          />
        </label>
      </div>
      <ul className="space-y-2">
        {filas.map((f, i) => {
          const ins = lista.get(f.insumo);
          const cambia = (c: Partial<Renglon>) =>
            setFilas(filas.map((x, k) => (k === i ? { ...x, ...c } : x)));
          return (
            <li
              key={i}
              className="grid gap-2 rounded-xl border border-line bg-surface p-3 sm:grid-cols-[2fr_1fr_1fr_auto]"
            >
              <div className="space-y-2">
                <select
                  aria-label="Qué se compra"
                  className={campo}
                  value={f.insumo}
                  onChange={(e) => cambia({ insumo: e.target.value })}
                >
                  <option value="">Otro (escribir)</option>
                  {activos.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.nombre}
                    </option>
                  ))}
                </select>
                {!f.insumo && (
                  <div className="grid grid-cols-[2fr_1fr] gap-2">
                    <input
                      aria-label="Descripción"
                      placeholder="Qué es"
                      className={campo}
                      value={f.descripcion}
                      onChange={(e) => cambia({ descripcion: e.target.value })}
                    />
                    <input
                      aria-label="Unidad"
                      placeholder="Unidad"
                      className={campo}
                      value={f.unidad}
                      onChange={(e) => cambia({ unidad: e.target.value })}
                    />
                  </div>
                )}
              </div>
              <label className="text-xs text-ink-2">
                Cantidad{ins ? ` (${ins.unidad})` : ''}
                <input
                  inputMode="decimal"
                  className={cn(campo, 'text-right tabular')}
                  value={f.cantidad}
                  onChange={(e) => cambia({ cantidad: e.target.value })}
                />
              </label>
              <label className="text-xs text-ink-2">
                Precio unitario
                <input
                  inputMode="decimal"
                  placeholder="$0"
                  className={cn(campo, 'text-right tabular')}
                  value={f.precio}
                  onChange={(e) => cambia({ precio: e.target.value })}
                />
              </label>
              <div className="flex items-end">
                {filas.length > 1 && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    aria-label="Quitar renglón"
                    onClick={() => setFilas(filas.filter((_, k) => k !== i))}
                  >
                    <Trash2 aria-hidden="true" />
                  </Button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button type="button" variant="outline" size="sm" onClick={() => setFilas([...filas, vacio()])}>
          <Plus aria-hidden="true" /> Agregar renglón
        </Button>
        <p className="text-sm">
          Total <span className="font-display text-lg font-black tabular">{pesos(total)}</span>
        </p>
      </div>
      <label className="block text-sm">
        <span className="mb-1 block font-medium">Nota para quien recibe (opcional)</span>
        <input className={campo} value={nota} onChange={(e) => setNota(e.target.value)} maxLength={500} />
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" size="lg" disabled={!listo || a.pendiente}>
          {a.pendiente ? (
            <LoaderCircle className="animate-spin" aria-hidden="true" />
          ) : (
            <Send aria-hidden="true" />
          )}
          Guardar compra
        </Button>
        <p className="text-xs text-ink-2">Queda «por recibir» en Recepciones.</p>
        <Fallo texto={a.error} />
      </div>
    </form>
  );
}

/** Una compra a proveedor para la gerencia: estado, totales, recepción, cancelar y completar precios. */
export function CompraGestor({ companyId, compra }: { companyId: number; compra: CompraVista }) {
  const e = TONO_ESTADO[compra.estado];
  const a = useAccion();
  const [cancelando, setCancelando] = useState(false);
  const [motivo, setMotivo] = useState('');
  const r = compra.recepcion;
  return (
    <li className="relative overflow-hidden rounded-2xl border border-line bg-surface p-4 pl-5 shadow-card sm:p-5 sm:pl-6">
      <Franja tono={e.tono} />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs text-muted-foreground first-letter:uppercase">
            {compra.sinSolicitud ? 'Llegó sin solicitud' : 'Solicitada'} el {fecha(compra.registradoEn)} ·{' '}
            {compra.nombre}
          </p>
          <h3 className="flex items-center gap-2 font-display text-lg font-bold">
            <Store size={17} aria-hidden="true" /> {compra.proveedor}
          </h3>
          <p className="text-sm text-ink-2">
            {compra.lineas.length} {compra.lineas.length === 1 ? 'renglón' : 'renglones'} ·{' '}
            <span className="font-semibold text-ink">
              {pesos(r ? (compra.totalRecibido ?? 0) : (compra.totalPedido ?? 0))}
            </span>
            {r && compra.totalRecibido !== compra.totalPedido
              ? ` de ${pesos(compra.totalPedido ?? 0)} pedidos`
              : ''}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className={cn('rounded-full px-2.5 py-1 text-xs font-semibold', e.pill)}>
            {ESTADO_COMPRA[compra.estado]}
          </span>
          {!!compra.sinPrecio && (
            <span className="rounded-full bg-warn-soft px-2.5 py-1 text-xs font-semibold text-warn">
              {compra.sinPrecio} sin precio
            </span>
          )}
        </div>
      </div>
      {r && (
        <p className="mt-2 text-xs text-muted-foreground">
          Recibió {r.nombre} el {fecha(r.registradoEn)} a las {hora(r.registradoEn)}
          {r.observacion && !compra.sinSolicitud ? ` · «${r.observacion}»` : ''}
        </p>
      )}
      {compra.cancelacion && (
        <p className="mt-2 text-xs text-muted-foreground">
          Cancelada por {compra.cancelacion.nombre}: «{compra.cancelacion.motivo}»
        </p>
      )}
      <details className="mt-3" open={!!compra.sinPrecio}>
        <summary className="cursor-pointer text-sm font-semibold text-ink-2 hover:text-ink">
          Ver renglones
        </summary>
        <table className="mt-2 w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-muted-foreground">
              <th className="py-1.5 font-medium">Producto</th>
              <th className="py-1.5 pl-3 text-right font-medium">Pedido</th>
              {r && <th className="py-1.5 pl-3 text-right font-medium">Llegó</th>}
              <th className="py-1.5 pl-3 text-right font-medium">Precio</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {compra.lineas.map((l) => (
              <Renglon key={l.id} companyId={companyId} l={l} recibida={!!r} />
            ))}
          </tbody>
        </table>
      </details>
      {compra.estado === 'solicitada' &&
        (cancelando ? (
          <form
            className="mt-3 flex flex-wrap items-center gap-2"
            onSubmit={(ev) => {
              ev.preventDefault();
              a.correr(() => cancelarCompra(companyId, compra.id, motivo));
            }}
          >
            <input
              aria-label="Motivo de la cancelación"
              placeholder="Motivo de la cancelación"
              className={cn(campo, 'h-9 min-w-0 flex-1')}
              value={motivo}
              onChange={(ev) => setMotivo(ev.target.value)}
            />
            <Button
              type="submit"
              size="sm"
              variant="destructive"
              disabled={a.pendiente || motivo.trim().length < 3}
            >
              Cancelar compra
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={() => setCancelando(false)}>
              No
            </Button>
          </form>
        ) : (
          <Button className="mt-3" size="sm" variant="outline" onClick={() => setCancelando(true)}>
            Cancelar compra
          </Button>
        ))}
      <div className="mt-2">
        <Fallo texto={a.error} />
      </div>
    </li>
  );
}

function Renglon({ companyId, l, recibida }: { companyId: number; l: LineaCompraVista; recibida: boolean }) {
  const a = useAccion();
  const [precio, setPrecio] = useState(l.precio === null || l.precio === undefined ? '' : String(l.precio));
  const n = num(precio);
  const cambio = precio.trim() !== '' && Number.isFinite(n) && n >= 0 && n !== l.precio;
  return (
    <tr>
      <td className="py-2 pr-3">
        {l.descripcion}
        <span className="block text-xs text-muted-foreground">{l.unidad}</span>
      </td>
      <td className="py-2 pl-3 text-right tabular">{cantidad(l.cantidad)}</td>
      {recibida && (
        <td
          className={cn(
            'py-2 pl-3 text-right tabular',
            l.recibido !== l.cantidad && 'font-semibold text-bad',
          )}
        >
          {cantidad(l.recibido ?? 0)}
          {textoPeso(l.pesado, l.recibido, l.unidad) && (
            <span className="block text-xs font-normal text-warn first-letter:uppercase">
              {textoPeso(l.pesado, l.recibido, l.unidad)}
            </span>
          )}
        </td>
      )}
      <td className="py-2 pl-3 text-right">
        <form
          className="inline-flex items-center gap-1"
          onSubmit={(e) => {
            e.preventDefault();
            if (cambio) a.correr(() => precioCompra(companyId, l.id, n));
          }}
        >
          <input
            aria-label={`Precio de ${l.descripcion}`}
            inputMode="decimal"
            placeholder="Sin precio"
            className={cn(campo, 'h-8 w-24 text-right tabular', l.precio === null && 'border-warn')}
            value={precio}
            onChange={(e) => setPrecio(e.target.value)}
          />
          {cambio && (
            <Button type="submit" size="sm" disabled={a.pendiente}>
              Guardar
            </Button>
          )}
        </form>
        {a.error && <Fallo texto={a.error} />}
      </td>
    </tr>
  );
}
