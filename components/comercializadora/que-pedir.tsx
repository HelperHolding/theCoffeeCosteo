'use client';
import { useMemo, useState } from 'react';
import { AlertTriangle, CalendarDays, Package, Truck, Wallet } from 'lucide-react';
import { Kpi, Pill, Vacio } from '@/components/portal/piezas';
import { claseCampo } from '@/lib/crm/formato';
import { numero, pesos } from '@/lib/comercializadora/formato';
import { fechaCorta } from '@/lib/comercializadora/fechas';
import {
  aLaVista,
  DIAS_QUE_PEDIR,
  filasQuePedir,
  kpisQuePedir,
  ordenQuePedir,
  proveedoresQuePedir,
  renglonSinProveedor,
  textoSinProveedor,
  urgentesSinProveedor,
  type DatosQuePedir,
  type FilaQuePedir,
  type OcPorCerrar,
} from '@/lib/comercializadora/quepedir';
import { esDeMarca, marcasPorSku, TODAS, type OpcionMarca } from '@/lib/comercializadora/marca';
import { AvisosCierre, type AvisoFranja } from './avisos-cierre';
import { FiltroMarca, useMarca } from './filtro-marca';
import { DescargarCsv } from './descargar-csv';
import { FilaPlegable } from './fila-plegable';

const HORIZONTES = [7, 15, 30];
const POR_PAGINA = 25;

export function QuePedir({
  datos,
  hoy,
  edadHoras,
  avisos,
  marcas = [],
  marca: marcaInicial = TODAS,
}: {
  datos: DatosQuePedir;
  hoy: string;
  edadHoras: number;
  avisos: AvisoFranja[];
  /** Opciones del filtro de marca (opcionesMarca) y la marca con que abre la página. */
  marcas?: OpcionMarca[];
  marca?: string;
}) {
  const [marca, setMarca] = useMarca(marcaInicial);
  const [dias, setDias] = useState(DIAS_QUE_PEDIR);
  const [vista, setVista] = useState<'sku' | 'proveedor'>('sku');
  const [q, setQ] = useState('');
  const [prov, setProv] = useState('');
  const [soloPedir, setSoloPedir] = useState(true);
  const [ver, setVer] = useState(POR_PAGINA);

  const todas = useMemo(() => filasQuePedir(datos, dias, hoy), [datos, dias, hoy]);
  const marcaDe = useMemo(() => marcasPorSku(datos.catalogo), [datos.catalogo]);
  const nombres = useMemo(
    () => new Map(datos.catalogo.map((c) => [c.sku, c.nombre ?? ''])),
    [datos.catalogo],
  );
  // La marca va antes que todo: KPIs, proveedores y grupos solo cuentan los artículos de la marca elegida.
  const filas = useMemo(() => todas.filter((f) => esDeMarca(marcaDe[f.sku], marca)), [todas, marcaDe, marca]);
  const proveedores = useMemo(
    () =>
      [...new Map(filas.map((f) => [f.vendor, f.vendorNombre])).entries()].sort((a, b) =>
        a[1].localeCompare(b[1], 'es'),
      ),
    [filas],
  );
  const texto = q.trim().toLowerCase();
  // Como el sitio viejo: KPIs y grupos salen de lo filtrado por proveedor y búsqueda; "solo lo que hay que pedir"
  // solo oculta filas (y proveedores sin nada que pedir), no cambia los totales del proveedor. Lo que no se pide porque
  // ya viene en camino sigue a la vista con su estado, después de lo que hay que pedir (pedido del usuario 2026-12-07).
  const base = filas
    .filter((f) => !prov || f.vendor === prov)
    .filter((f) => !texto || f.sku.toLowerCase().includes(texto) || f.nombre.toLowerCase().includes(texto));
  const k = kpisQuePedir(base, dias);
  const visibles = base.filter((f) => !soloPedir || aLaVista(f)).sort(ordenQuePedir);
  const grupos = proveedoresQuePedir(base)
    .filter((p) => !soloPedir || aLaVista(p))
    .sort(ordenQuePedir);

  return (
    <div className="space-y-5">
      {edadHoras > 36 ? (
        <p
          role="status"
          className="placa flex items-center gap-2 border-warn/40 bg-warn-soft px-4 py-3 text-sm"
        >
          <AlertTriangle size={16} aria-hidden="true" className="text-warn" /> La simulación se calculó hace
          más de 36 horas: las cantidades pueden no estar al día.
        </p>
      ) : null}
      <AvisosCierre avisos={avisos} hoy={hoy} />
      <UrgentesSinProveedor filas={urgentesSinProveedor(filas, dias)} dias={dias} />
      <OrdenesPorCerrar
        ordenes={(datos.porCerrar ?? []).filter((o) => esDeMarca(marcaDe[o.sku], marca))}
        nombres={nombres}
      />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi etiqueta="Artículos a pedir" valor={k.articulos} icono={Package} />
        <Kpi etiqueta="Monto a comprar (sin IVA)" valor={pesos(k.monto)} icono={Wallet} />
        <Kpi etiqueta="Proveedores con pedido" valor={k.proveedores} icono={Truck} />
        <Kpi
          etiqueta={`Con menos de ${dias} días`}
          valor={k.cortos}
          icono={CalendarDays}
          tono={k.cortos ? 'bajo' : 'neutro'}
        />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label="Horizonte" className="flex gap-1">
          {HORIZONTES.map((h) => (
            <button
              key={h}
              type="button"
              aria-pressed={dias === h}
              onClick={() => setDias(h)}
              className={`h-10 rounded-[10px] px-3 text-sm font-semibold ${dias === h ? 'bg-ink text-white' : 'border border-line-strong bg-surface'}`}
            >
              {h} días
            </button>
          ))}
        </div>
        <div role="group" aria-label="Vista" className="flex gap-1">
          {(['sku', 'proveedor'] as const).map((v) => (
            <button
              key={v}
              type="button"
              aria-pressed={vista === v}
              onClick={() => setVista(v)}
              className={`h-10 rounded-[10px] px-3 text-sm font-semibold ${vista === v ? 'bg-ink text-white' : 'border border-line-strong bg-surface'}`}
            >
              {v === 'sku' ? 'Por SKU' : 'Por proveedor'}
            </button>
          ))}
        </div>
        <input
          type="search"
          aria-label="Buscar artículo"
          placeholder="Buscar SKU o nombre"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          className={`${claseCampo} max-w-xs`}
        />
        <FiltroMarca
          opciones={marcas}
          valor={marca}
          onCambio={(m) => {
            setMarca(m);
            setProv('');
            setVer(POR_PAGINA);
          }}
        />
        <select
          aria-label="Proveedor"
          value={prov}
          onChange={(e) => setProv(e.target.value)}
          className={`${claseCampo} max-w-xs`}
        >
          <option value="">Todos los proveedores</option>
          {proveedores.map(([id, nombre]) => (
            <option key={id} value={id}>
              {nombre}
            </option>
          ))}
        </select>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={soloPedir} onChange={(e) => setSoloPedir(e.target.checked)} /> Solo
          lo que hay que pedir
        </label>
        <DescargarCsv
          nombre={`que-pedir-${hoy}.csv`}
          filas={visibles as unknown as Record<string, unknown>[]}
          columnas={[
            ['sku', 'SKU'],
            ['nombre', 'Artículo'],
            ['vendorNombre', 'Proveedor'],
            ['inventario', 'Inventario (disponible para la venta)'],
            ['fisico', 'Fisico (informativo)'],
            ['camino', 'En camino'],
            ['dias', 'Días de inventario'],
            ['leadTime', 'Lead time (días)'],
            ['estado', 'Estado'],
            ['cant', 'Cantidad'],
            ['monto', 'Monto'],
          ]}
        />
      </div>

      {visibles.length === 0 ? (
        <Vacio titulo={soloPedir ? 'Nada que pedir en este horizonte' : 'Sin artículos con estos filtros'}>
          {soloPedir ? 'Quita "Solo lo que hay que pedir" para ver todo el inventario.' : null}
        </Vacio>
      ) : vista === 'sku' ? (
        <div className="placa overflow-x-auto">
          <table className="tabla">
            <thead>
              <tr>
                <th>SKU</th>
                <th>Proveedor</th>
                <th className="text-right">Inventario</th>
                <th className="text-right" title="Físico de Zoho. No se usa en ningún cálculo.">
                  Físico (Informativo)
                </th>
                <th className="text-right">En camino</th>
                <th className="text-right">Días de inventario</th>
                <th
                  className="text-right"
                  title="Lead time teórico del artículo: el de Zoho; si no, el de la tabla de lead times; si no, el de Configuración."
                >
                  Lead time
                </th>
                <th>¿Pedir?</th>
                <th className="text-right">Cantidad</th>
                <th className="text-right">Monto</th>
              </tr>
            </thead>
            <tbody>
              {visibles.slice(0, ver).map((f) => (
                <tr key={f.sku}>
                  <td>
                    <div className="font-medium">{f.nombre}</div>
                    <div className="text-xs text-muted-foreground">{f.sku}</div>
                  </td>
                  <td>{f.vendorNombre}</td>
                  <td className="text-right tabular-nums">
                    {numero(f.inventario)}
                    <NegativoZoho f={f} />
                  </td>
                  <td className="text-right tabular-nums text-muted-foreground">
                    {f.fisico == null ? '—' : numero(f.fisico)}
                  </td>
                  <td className="text-right tabular-nums">
                    {numero(f.camino)}
                    <LlegadaCorta f={f} />
                  </td>
                  <td className="text-right tabular-nums">
                    {f.dias == null ? 'Sin venta' : numero(f.dias)}
                    <KitsAperturas f={f} />
                  </td>
                  <td className="text-right tabular-nums">{diasLt(f.leadTime, f.leadTime)}</td>
                  <td className="space-x-1">
                    <EstadoFila f={f} />
                    {f.adelanto ? <Pill estado="neutro">Adelanto por cierre</Pill> : null}
                    {f.tarde ? <Pill estado="pierde">Cierre: ya no llega</Pill> : null}
                    {f.adMin ? <Pill estado="neutro">Adelantado por mínimo</Pill> : null}
                    {f.bajo ? <Pill estado="pierde">No llega al mínimo</Pill> : null}
                    {f.nota ? <span className="text-xs text-muted-foreground">{f.nota}</span> : null}
                  </td>
                  <td className="text-right tabular-nums">{f.pedir ? numero(f.cant) : '—'}</td>
                  <td className="text-right tabular-nums">{f.pedir ? pesos(f.monto) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="placa overflow-x-auto">
          <table className="tabla">
            <thead>
              <tr>
                <th>Proveedor</th>
                <th className="text-right">Artículos a pedir</th>
                <th className="text-right">Disponible (MXN)</th>
                <th className="text-right">Días (promedio / más corto)</th>
                <th
                  className="text-right"
                  title="Lead time de los artículos del proveedor (más corto–más largo)."
                >
                  Lead time
                </th>
                <th className="text-right">Monto</th>
              </tr>
            </thead>
            <tbody>
              {grupos.slice(0, ver).map((p) => (
                // La llave lleva el filtro: al elegir un proveedor, su renglón se vuelve a montar ya abierto.
                <FilaPlegable
                  key={`${p.vendor}|${prov}`}
                  etiqueta={p.nombre}
                  abiertoInicial={prov === p.vendor}
                  claseTitulo="font-medium"
                  titulo={
                    <>
                      {p.nombre} {p.bajo ? <Pill estado="pierde">No llega al mínimo</Pill> : null}
                    </>
                  }
                  celdas={
                    <>
                      <td className="text-right tabular-nums">
                        {p.aPedir} de {p.skus.length}
                        {p.enCamino ? (
                          <div className="text-xs text-muted-foreground">{numero(p.enCamino)} en camino</div>
                        ) : null}
                      </td>
                      <td className="text-right tabular-nums">{pesos(p.valor)}</td>
                      <td className="text-right tabular-nums">
                        {numero(p.dias)} / {numero(p.diasMin)}
                      </td>
                      <td className="text-right tabular-nums">{diasLt(p.ltMin, p.ltMax)}</td>
                      <td className="text-right tabular-nums">{pesos(p.monto)}</td>
                    </>
                  }
                  detalle={
                    <LineasProveedor nombre={p.nombre} filas={p.skus.filter(aLaVista).sort(ordenQuePedir)} />
                  }
                />
              ))}
            </tbody>
          </table>
        </div>
      )}
      {(vista === 'sku' ? visibles.length : grupos.length) > ver ? (
        <button
          type="button"
          onClick={() => setVer(ver + POR_PAGINA)}
          className="h-10 rounded-[10px] border border-line-strong bg-surface px-4 text-sm font-semibold"
        >
          Ver más
        </button>
      ) : null}
    </div>
  );
}

/** Aviso (pedido del usuario 2026-12-28): lo urgente que no trae compra porque no tiene proveedor en Zoho. También va en el correo. */
function UrgentesSinProveedor({ filas, dias }: { filas: FilaQuePedir[]; dias: number }) {
  if (!filas.length) return null;
  const { titulo, detalle } = textoSinProveedor(filas.length, dias);
  return (
    <div
      role="status"
      aria-label="Urgentes sin proveedor en Zoho"
      className="placa flex items-start gap-2 border-warn/40 bg-warn-soft px-4 py-3 text-sm"
    >
      <AlertTriangle size={16} aria-hidden="true" className="mt-0.5 shrink-0 text-warn" />
      <div>
        <p>
          <span className="font-semibold">{titulo}</span>
          {detalle}
        </p>
        <ul className="mt-1 list-disc pl-5">
          {filas.map((f) => (
            <li key={f.sku}>{renglonSinProveedor(f)}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/** Líneas que hay que pedirle a un proveedor, dentro de su renglón de "Por proveedor". */
function LineasProveedor({ nombre, filas }: { nombre: string; filas: FilaQuePedir[] }) {
  return (
    <tr>
      <td colSpan={6} className="bg-surface-2 p-0">
        {filas.length === 0 ? (
          <p className="px-4 py-3 text-sm text-muted-foreground">Nada que pedirle en este horizonte.</p>
        ) : (
          <table className="tabla" aria-label={`Artículos a pedir a ${nombre}`}>
            <thead>
              <tr>
                <th>Artículo</th>
                <th className="text-right">Inventario</th>
                <th className="text-right" title="Físico de Zoho. No se usa en ningún cálculo.">
                  Físico (Informativo)
                </th>
                <th className="text-right">En camino</th>
                <th className="text-right">Días de inventario</th>
                <th>Estado</th>
                <th className="text-right">Cantidad</th>
                <th className="text-right">Monto</th>
              </tr>
            </thead>
            <tbody>
              {filas.map((f) => (
                <tr key={f.sku}>
                  <td className="pl-8">
                    <div className="font-medium">{f.nombre}</div>
                    <div className="text-xs text-muted-foreground">{f.sku}</div>
                  </td>
                  <td className="text-right tabular-nums">
                    {numero(f.inventario)}
                    <NegativoZoho f={f} />
                  </td>
                  <td className="text-right tabular-nums text-muted-foreground">
                    {f.fisico == null ? '—' : numero(f.fisico)}
                  </td>
                  <td className="text-right tabular-nums">
                    {numero(f.camino)}
                    <LlegadaCorta f={f} />
                  </td>
                  <td className="text-right tabular-nums">
                    {f.dias == null ? 'Sin venta' : numero(f.dias)}
                    <KitsAperturas f={f} />
                  </td>
                  <td>
                    <EstadoFila f={f} />
                  </td>
                  <td className="text-right tabular-nums">{f.pedir ? numero(f.cant) : '—'}</td>
                  <td className="text-right tabular-nums">{f.pedir ? pesos(f.monto) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </td>
    </tr>
  );
}

/**
 * Debajo de "Días de inventario": piezas que el mínimo aparta para kits de aperturas próximas. Los días solo miran la
 * venta, así que sin esta nota un artículo con muchos días que hay que pedir parece un error (2026-12-03).
 */
function KitsAperturas({ f }: { f: FilaQuePedir }) {
  if (!(f.kitsAperturas > 0)) return null;
  return (
    <div
      className="text-xs text-muted-foreground"
      title="Piezas para kits de aperturas próximas que ya cuenta el mínimo; los días de inventario solo miran la venta."
    >
      + {numero(f.kitsAperturas)} p/ aperturas
    </div>
  );
}

/** Lead time en días: "3 días", un rango "3–7 días" si los artículos difieren, o "—" si no se conoce. */
function diasLt(min: number | null, max: number | null): string {
  if (min == null || max == null) return '—';
  return min === max ? `${numero(min)} días` : `${numero(min)}–${numero(max)} días`;
}

/**
 * Estado del artículo: "Pedir", "En camino" (no se pide porque ya viene una OC: cuántas piezas y cuándo llegan) o "No".
 * Pedido del usuario 2026-12-07: lo en camino no desaparece de Qué pedir y se distingue de lo que sí hay que pedir.
 */
function EstadoFila({ f }: { f: FilaQuePedir }) {
  if (f.estado === 'pedir') return <Pill estado="bajo">Pedir</Pill>;
  if (f.estado === 'ok') return <Pill estado="ok">No</Pill>;
  const llegada = f.llegada
    ? ` · ${f.llegada.atrasada ? 'atrasada desde' : 'llega'} ${fechaCorta(f.llegada.fecha)}${f.llegada.estimada ? ' (estimada)' : ''}`
    : '';
  return (
    <span className="inline-flex flex-col items-start gap-0.5 align-top">
      <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-line-strong bg-surface-2 px-2.5 py-1 text-xs font-semibold text-ink-2">
        <Truck size={13} aria-hidden="true" />
        En camino
      </span>
      <span
        className={`whitespace-nowrap text-xs ${f.llegada?.atrasada ? 'font-medium text-destructive' : 'text-muted-foreground'}`}
      >
        {numero(f.camino)} en camino{llegada}
      </span>
    </span>
  );
}

/**
 * Aviso aparte (pedido del usuario 2026-12-07): OCs facturadas por completo en Zoho que nunca se cerraron y siguen con
 * recepción pendiente. No cuentan como en camino (sus piezas ya están en el contable), pero hay que cerrarlas en Zoho
 * para que dejen de verse como pendientes en Inventario.
 */
function OrdenesPorCerrar({ ordenes, nombres }: { ordenes: OcPorCerrar[]; nombres: Map<string, string> }) {
  if (!ordenes.length) return null;
  const folios = new Set(ordenes.map((o) => o.po_number)).size;
  const titulo = `${folios} ${folios === 1 ? 'orden facturada sigue abierta' : 'órdenes facturadas siguen abiertas'} en Zoho`;
  return (
    <div role="status" aria-label="Órdenes por cerrar en Zoho" className="placa px-4 py-3 text-sm">
      <p className="flex items-center gap-2">
        <AlertTriangle size={16} aria-hidden="true" className="text-warn" />
        <span>
          <span className="font-semibold">{titulo}</span> con recepción sin registrar. Ya están en el
          inventario, así que no cuentan como en camino: hay que cerrarlas en Zoho.
        </span>
      </p>
      <details className="mt-2">
        <summary className="cursor-pointer text-muted-foreground">Ver órdenes</summary>
        <table className="tabla mt-2">
          <thead>
            <tr>
              <th>OC</th>
              <th>Fecha</th>
              <th>Artículo</th>
              <th className="text-right">Sin registrar</th>
            </tr>
          </thead>
          <tbody>
            {ordenes.map((o) => (
              <tr key={`${o.po_number}|${o.sku}`}>
                <td>{o.po_number}</td>
                <td>{o.fecha_oc ? fechaCorta(o.fecha_oc) : '—'}</td>
                <td>
                  <div>{nombres.get(o.sku) || o.sku}</div>
                  <div className="text-xs text-muted-foreground">{o.sku}</div>
                </td>
                <td className="text-right tabular-nums">{numero(o.pendiente)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}

/** Debajo de "En camino": cuándo llega lo más próximo (pedido del usuario 2026-11-25). */
/** Debajo de "Inventario": el disponible de Zoho salió negativo, se tomó como 0 y hay que revisarlo (plan de Victor). */
function NegativoZoho({ f }: { f: FilaQuePedir }) {
  if (f.negativo == null) return null;
  return (
    <div
      className="text-xs text-bad"
      title="El disponible para la venta de Zoho es negativo: se toma como 0 para pedir. Revisa el artículo en Zoho."
    >
      Zoho {numero(f.negativo)} · revisar
    </div>
  );
}

function LlegadaCorta({ f }: { f: FilaQuePedir }) {
  if (!f.llegada || !(f.camino > 0)) return null;
  const { fecha, estimada, atrasada } = f.llegada;
  return (
    <div className={`text-xs ${atrasada ? 'font-medium text-destructive' : 'text-muted-foreground'}`}>
      {atrasada ? `atrasada desde ${fechaCorta(fecha)}` : `llega ${fechaCorta(fecha)}`}
      {estimada ? ' (estimada)' : ''}
    </div>
  );
}
