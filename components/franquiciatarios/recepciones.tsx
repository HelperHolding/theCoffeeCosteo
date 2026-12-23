'use client';
import { useState, useTransition } from 'react';
import { CircleAlert, CircleCheck, LoaderCircle, PackageCheck, Plus, Store, Trash2 } from 'lucide-react';
import { cn } from 'cn';
import { Button } from '@/components/ui/button';
import {
  entradaDirecta,
  recibirCompra,
  type Resultado,
} from '@/app/(franquiciatarios)/franquiciatarios/acciones';
import type { CompraVista } from '@/lib/franquiciatarios/compras';
import type { FacturaVista } from '@/lib/franquiciatarios/facturas';
import { CampoFactura, conFactura, FacturasRecepcion } from './factura';
import type { FranqInsumo } from '@/lib/franquiciatarios/tipos';
import { medidaDe } from '@/lib/franquiciatarios/unidades';
import { Franja } from './colores';
import { CampoPeso, leerPeso, textoPeso } from './peso';
import { hora } from './formato';

const SIN_RED = 'No se guardó: no hay conexión. Lo capturado sigue aquí; reintenta cuando vuelva la red.';
const campo =
  'h-10 w-full rounded-[10px] border border-line-strong bg-surface px-3 text-sm text-ink outline-none focus-visible:ring-[3px] focus-visible:ring-crema/35';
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
      // El aviso (recepción sin factura ligada) lo muestra <AvisoFactura /> arriba: esta tarjeta se va al recibir.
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

/** Una compra a proveedor por recibir: se captura lo que llegó de cada renglón (prellenado con lo pedido). */
export function CompraPorRecibir({ companyId, compra }: { companyId: number; compra: CompraVista }) {
  const a = useAccion();
  const [abierta, setAbierta] = useState(false);
  const [rec, setRec] = useState(compra.lineas.map((l) => String(l.cantidad)));
  const [obs, setObs] = useState('');
  const [pesos, setPesos] = useState(compra.lineas.map(() => ''));
  const [archivos, setArchivos] = useState<File[]>([]);
  const nums = rec.map((x) => Number(x.replace(',', '.')));
  // Lo que se pesa: renglones de la lista en kg, gramos, litros o ml. Vacío = no se pesó (entra lo recibido).
  const medidas = compra.lineas.map((l) => (l.insumoId !== null ? medidaDe(l.unidad) : null));
  const pesados = pesos.map((p, i) => (medidas[i] && nums[i] > 0 ? leerPeso(p, nums[i]) : null));
  const validos =
    nums.every((n) => Number.isFinite(n) && n >= 0) && pesados.every((p) => p === null || !Number.isNaN(p));
  const dif = compra.lineas.some((l, i) => nums[i] !== l.cantidad);
  return (
    <li className="relative overflow-hidden rounded-2xl border border-durante/40 bg-surface p-4 pl-5 shadow-card sm:p-5 sm:pl-6">
      <Franja tono="durante" />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs text-muted-foreground first-letter:uppercase">
            Solicitada el {fecha(compra.registradoEn)}
            {compra.fechaEsperada
              ? ` · llega ${compra.fechaEsperada.split('-').reverse().slice(0, 2).join('/')}`
              : ''}
          </p>
          <h3 className="flex items-center gap-2 font-display text-lg font-bold">
            <Store size={17} aria-hidden="true" className="text-durante" /> {compra.proveedor}
          </h3>
          <p className="text-sm text-ink-2">
            {compra.lineas.length} {compra.lineas.length === 1 ? 'renglón' : 'renglones'}
            {compra.nota ? ` · ${compra.nota}` : ''}
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-warn-soft px-2.5 py-1 text-xs font-semibold text-warn">
          <PackageCheck size={13} aria-hidden="true" /> Por recibir
        </span>
      </div>
      {!abierta ? (
        <Button size="lg" className="mt-3 w-full sm:w-auto" onClick={() => setAbierta(true)}>
          <PackageCheck aria-hidden="true" /> Registrar recepción
        </Button>
      ) : (
        <form
          className="mt-3 space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (!validos || !archivos.length || (dif && obs.trim().length < 3)) return;
            a.correr(() =>
              conFactura(companyId, archivos, (facturas) =>
                recibirCompra({
                  companyId,
                  compra: compra.id,
                  recibido: compra.lineas.map((l, i) => ({
                    linea: l.id,
                    recibido: nums[i],
                    pesado: pesados[i],
                  })),
                  observacion: dif ? obs : null,
                  facturas,
                }),
              ),
            );
          }}
        >
          <p className="text-sm text-ink-2">
            Cambia solo lo que llegó distinto. Si algo no llegó, escribe 0.
            {medidas.some(Boolean) &&
              ' Lo que se vende por peso, pésalo: lo que marque la báscula es lo que entra al inventario.'}
          </p>
          <ul className="divide-y divide-line rounded-xl border border-line">
            {compra.lineas.map((l, i) => (
              <li key={l.id} className="flex flex-wrap items-center gap-3 px-3 py-2">
                <span className="min-w-0 flex-1 text-sm">
                  <span className="block font-medium">{l.descripcion}</span>
                  <span className="text-xs text-ink-2">
                    Pedido: {cantidad(l.cantidad)} {l.unidad}
                    {l.insumoId === null ? ' · no se cuenta en inventario' : ''}
                  </span>
                </span>
                <label className="flex items-center gap-2 text-xs text-ink-2">
                  Llegó
                  <input
                    inputMode="decimal"
                    className={cn(campo, 'w-24 text-right tabular', nums[i] !== l.cantidad && 'border-bad')}
                    value={rec[i]}
                    onChange={(e) => setRec(rec.map((x, k) => (k === i ? e.target.value : x)))}
                    aria-label={`Cantidad recibida de ${l.descripcion}`}
                  />
                </label>
                {medidas[i] && nums[i] > 0 && (
                  <CampoPeso
                    id={`peso-${compra.id}-${l.id}`}
                    unidad={l.unidad}
                    medida={medidas[i]!}
                    valor={pesos[i]}
                    sugerido={Number.isFinite(nums[i]) ? nums[i] : null}
                    alCambiar={(v) => setPesos(pesos.map((x, k) => (k === i ? v : x)))}
                    nombre={l.descripcion}
                  />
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
          <CampoFactura archivos={archivos} alCambiar={setArchivos} deshabilitado={a.pendiente} />
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="submit"
              size="lg"
              disabled={a.pendiente || !validos || !archivos.length || (dif && obs.trim().length < 3)}
            >
              {a.pendiente ? (
                <LoaderCircle className="animate-spin" aria-hidden="true" />
              ) : (
                <CircleCheck aria-hidden="true" />
              )}
              {dif ? 'Recibir con diferencias' : 'Recibir completo'}
            </Button>
            <Button type="button" variant="outline" size="lg" onClick={() => setAbierta(false)}>
              Cancelar
            </Button>
          </div>
          <Fallo texto={a.error} />
        </form>
      )}
    </li>
  );
}

/** Compra ya recibida (sin precios): quién recibió, cuándo y qué llegó distinto. */
export function CompraRecibida({
  compra,
  companyId,
  facturas,
}: {
  compra: CompraVista;
  companyId?: number;
  /** Facturas de esta compra; si llega (con companyId), se muestran o se ofrece subirla. */
  facturas?: FacturaVista[];
}) {
  const r = compra.recepcion!;
  return (
    <li className="relative overflow-hidden rounded-2xl border border-line bg-surface p-4 pl-5 shadow-card">
      <Franja tono={compra.sinSolicitud ? 'apertura' : 'durante'} />
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="font-semibold">{compra.proveedor}</h3>
          <p className="text-xs text-muted-foreground">
            Recibió {r.nombre} el {fecha(r.registradoEn)} a las {hora(r.registradoEn)}
            {r.observacion && !compra.sinSolicitud ? ` · «${r.observacion}»` : ''}
          </p>
          {companyId !== undefined && facturas && (
            <FacturasRecepcion companyId={companyId} tipo="compra" id={compra.id} facturas={facturas} />
          )}
        </div>
        <span
          className={cn(
            'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold',
            compra.sinSolicitud
              ? 'bg-apertura-soft text-ink'
              : r.completo
                ? 'bg-ok-soft text-ok'
                : 'bg-bad-soft text-bad',
          )}
        >
          {compra.sinSolicitud ? 'Sin solicitud' : r.completo ? 'Completa' : 'Con diferencias'}
        </span>
      </div>
      <ul className="mt-2 space-y-0.5 text-sm">
        {compra.lineas.map((l) => {
          const peso = textoPeso(l.pesado, l.recibido, l.unidad);
          return (
            <li key={l.id} className="flex flex-wrap justify-between gap-x-3">
              <span className="text-ink-2">{l.descripcion}</span>
              <span className={cn('tabular', l.recibido !== l.cantidad && 'font-semibold text-bad')}>
                {cantidad(l.recibido ?? 0)}
                {l.recibido !== l.cantidad ? ` de ${cantidad(l.cantidad)}` : ''} {l.unidad}
              </span>
              {peso && (
                <span className="w-full text-right text-xs text-warn first-letter:uppercase">{peso}</span>
              )}
            </li>
          );
        })}
      </ul>
    </li>
  );
}

type Renglon = {
  insumo: string;
  descripcion: string;
  unidad: string;
  cantidad: string;
  precio: string;
  pesado: string;
};
const vacio = (): Renglon => ({
  insumo: '',
  descripcion: '',
  unidad: '',
  cantidad: '',
  precio: '',
  pesado: '',
});

/** Llegó algo sin solicitud (pan, hielo…): proveedor, qué llegó y cuánto. La gerencia puede poner precio. */
export function SinSolicitud({
  companyId,
  proveedores,
  insumos,
  gestor,
}: {
  companyId: number;
  proveedores: { id: number; nombre: string }[];
  insumos: FranqInsumo[];
  gestor: boolean;
}) {
  const a = useAccion();
  const [proveedor, setProveedor] = useState('');
  const [nota, setNota] = useState('');
  const [filas, setFilas] = useState<Renglon[]>([vacio()]);
  const [archivos, setArchivos] = useState<File[]>([]);
  const [hecho, setHecho] = useState(false);
  const activos = insumos.filter((i) => i.activo).sort((x, y) => x.orden - y.orden);
  const lista = new Map(activos.map((i) => [String(i.id), i]));
  const medidaFila = (f: Renglon) => {
    const ins = lista.get(f.insumo);
    return ins ? medidaDe(ins.unidad) : null;
  };
  const pesoFila = (f: Renglon) =>
    medidaFila(f) ? leerPeso(f.pesado, Number(f.cantidad.replace(',', '.')) || null) : null;
  const listo =
    !!proveedor &&
    archivos.length > 0 &&
    filas.every(
      (f) =>
        Number(f.cantidad.replace(',', '.')) > 0 &&
        !Number.isNaN(pesoFila(f)) &&
        (f.insumo ? true : f.descripcion.trim().length >= 2 && f.unidad.trim().length >= 1),
    );
  if (!proveedores.length)
    return (
      <p className="rounded-2xl border border-line bg-surface p-5 text-sm text-ink-2 shadow-card">
        Aún no hay proveedores dados de alta.{' '}
        {gestor ? 'Agrégalos en «Proveedores».' : 'Pide a la gerencia que los dé de alta.'}
      </p>
    );
  return (
    <form
      className="space-y-4 rounded-2xl border border-apertura/40 bg-linear-to-t from-apertura/10 to-surface p-4 shadow-card sm:p-5"
      onSubmit={(e) => {
        e.preventDefault();
        if (!listo) return;
        a.correr(
          () =>
            conFactura(companyId, archivos, (facturas) =>
              entradaDirecta({
                companyId,
                proveedor: Number(proveedor),
                nota,
                lineas: filas.map((f) => ({
                  insumo: f.insumo ? Number(f.insumo) : null,
                  descripcion: f.insumo ? null : f.descripcion,
                  unidad: f.insumo ? null : f.unidad,
                  cantidad: Number(f.cantidad.replace(',', '.')),
                  precio: gestor && f.precio.trim() ? Number(f.precio.replace(',', '.')) : null,
                  pesado: pesoFila(f),
                })),
                facturas,
              }),
            ),
          () => {
            setFilas([vacio()]);
            setNota('');
            setArchivos([]);
            setHecho(true);
          },
        );
      }}
    >
      <div>
        <h2 className="text-lg">Llegó sin solicitud</h2>
        <p className="text-sm text-ink-2">
          Pan, hielo o algo que trajo un proveedor sin compra previa. Entra al inventario al registrarlo; lo
          que se vende por peso, pésalo y escribe lo que marque la báscula.
          {gestor ? ' Si tienes el ticket, pon el precio unitario.' : ' La gerencia completa el precio.'}
        </p>
      </div>
      <label className="block text-sm">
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
                  aria-label="Qué llegó"
                  className={campo}
                  value={f.insumo}
                  onChange={(e) => cambia({ insumo: e.target.value, pesado: '' })}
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
              {ins && medidaFila(f) && (
                <div className="sm:col-span-4">
                  <CampoPeso
                    id={`peso-directa-${i}`}
                    unidad={ins.unidad}
                    medida={medidaFila(f)!}
                    valor={f.pesado}
                    sugerido={
                      Number(f.cantidad.replace(',', '.')) > 0 ? Number(f.cantidad.replace(',', '.')) : null
                    }
                    alCambiar={(v) => cambia({ pesado: v })}
                    nombre={ins.nombre}
                  />
                </div>
              )}
              {gestor ? (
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
              ) : (
                <span />
              )}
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
      <Button type="button" variant="outline" size="sm" onClick={() => setFilas([...filas, vacio()])}>
        <Plus aria-hidden="true" /> Agregar renglón
      </Button>
      <label className="block text-sm">
        <span className="mb-1 block font-medium">Nota (opcional)</span>
        <input className={campo} value={nota} onChange={(e) => setNota(e.target.value)} maxLength={500} />
      </label>
      <CampoFactura archivos={archivos} alCambiar={setArchivos} deshabilitado={a.pendiente} />
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" size="lg" disabled={!listo || a.pendiente}>
          {a.pendiente ? (
            <LoaderCircle className="animate-spin" aria-hidden="true" />
          ) : (
            <PackageCheck aria-hidden="true" />
          )}
          Registrar lo que llegó
        </Button>
        {hecho && !a.error && (
          <span className="text-sm font-medium text-ok">Registrado y en inventario.</span>
        )}
        <Fallo texto={a.error} />
      </div>
    </form>
  );
}
