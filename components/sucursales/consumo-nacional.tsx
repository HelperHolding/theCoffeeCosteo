'use client';
import { publica } from '@/lib/ruta';
import { Fragment, useCallback, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { hojasConsumo } from '@/lib/sucursales/consumo-excel';
import type { ConsumoNacional, DesgloseConsumo } from '@/lib/sucursales/contratos';
import {
  armarDesglose,
  vistaConsumo,
  type FilaInsumo,
  type VistaConsumo,
} from '@/lib/sucursales/consumo-nacional';
import { etiquetaOrigen, filtrosOrigen, type FiltroOrigen } from '@/lib/sucursales/metricas';
import { CONSUMO_RANGO_MAX_DIAS } from '@/lib/sucursales/consumo-nacional';
import { diasEntre, enZona, fechaValida, sumarDias } from '@/lib/sucursales/tiempo';
import { Button } from '@/components/ui/button';
import { CampoFecha } from './campo-fecha';
import { useDesgloseConsumo } from './desglose-consumo';
import { Tarjeta, Vacio } from '@/components/portal/piezas';
import { Segmentos } from '@/components/ui/segmentos';
import { cn } from '@/lib/utils';
import { ErrorCarga, Esqueleto } from './estados';
import { useLectura } from './use-lectura';
import { useHojasReporte } from '@/components/portal/reporte-excel';
import { conCiudad, useCiudadTablero } from './ciudad-tablero';
import { MapaConsumoCiudad } from './mapa-ciudad';

const MESES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
];
export const nombreMes = (mes: string) => `${MESES[Number(mes.slice(5, 7)) - 1]} ${mes.slice(0, 4)}`;
/** El mes del calendario anterior a un AAAA-MM-01 (con huecos en los calculados, no es el siguiente de la lista). */
const mesAnteriorDe = (mes: string) => {
  const a = Number(mes.slice(0, 4));
  const m = Number(mes.slice(5, 7));
  return m === 1 ? `${a - 1}-12-01` : `${a}-${String(m - 1).padStart(2, '0')}-01`;
};
const MESES_CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const diaMes = (f: string) => `${Number(f.slice(8, 10))} ${MESES_CORTOS[Number(f.slice(5, 7)) - 1]}`;
/** «1 – 15 dic 2026», «16 nov – 15 dic 2026» o «3 dic 2026». */
export const textoRango = (d: string, h: string) =>
  d === h
    ? `${diaMes(d)} ${d.slice(0, 4)}`
    : d.slice(0, 7) === h.slice(0, 7)
      ? `${Number(d.slice(8, 10))} – ${diaMes(h)} ${h.slice(0, 4)}`
      : d.slice(0, 4) === h.slice(0, 4)
        ? `${diaMes(d)} – ${diaMes(h)} ${h.slice(0, 4)}`
        : `${diaMes(d)} ${d.slice(0, 4)} – ${diaMes(h)} ${h.slice(0, 4)}`;
const hoyCdmx = () => enZona(new Date(), 'America/Mexico_City').fecha;
/** Primer día con consumo por día guardado (reposición del historial, migración 128): antes no hay nada que sumar. */
export const CONSUMO_DIA_DESDE = '2026-10-01';
type Periodo = { tipo: 'mes' } | { tipo: 'rango'; desde: string; hasta: string };
const num = new Intl.NumberFormat('es-MX', { maximumFractionDigits: 1 });
const pct = (x: number) => `${Math.round(x * 100)} %`;
const cambioTexto = (c: number | null) => (c === null ? '—' : `${c > 0 ? '+' : ''}${Math.round(c * 100)} %`);
/** Cantidad con su unidad; con más de 10,000 g o ml añade el equivalente en kg o L. */
const cantidadTexto = (x: number, unidad: string) => {
  const base = `${num.format(x)} ${unidad}`;
  if (x > 10000 && unidad === 'gr') return `${base} (${num.format(x / 1000)} kg)`;
  if (x > 10000 && unidad === 'ml') return `${base} (${num.format(x / 1000)} L)`;
  return base;
};

/**
 * Consumo nacional por mes (docs/sucursales/17): lee lo que guardó el script; el filtro de origen se aplica aquí.
 * En un tablero de ciudad también por rango de fechas: suma el consumo por día que guarda el corte (migración 128).
 */
export function ConsumoNacionalVista() {
  const ciudad = useCiudadTablero();
  const [mes, setMes] = useState<string | null>(null);
  const [periodo, setPeriodo] = useState<Periodo>({ tipo: 'mes' });
  const [origen, setOrigen] = useState<FiltroOrigen>('todos');
  const [abierto, setAbierto] = useState<string | null>(null);
  const rango = ciudad && periodo.tipo === 'rango' ? periodo : null;
  const { datos, error, recargar } = useLectura<ConsumoNacional>(
    rango
      ? conCiudad(`/api/sucursales/consumo-nacional/rango?desde=${rango.desde}&hasta=${rango.hasta}`, ciudad)
      : conCiudad(`/api/sucursales/consumo-nacional${mes ? `?mes=${mes.slice(0, 7)}` : ''}`, ciudad),
  );
  // Al cambiar de mes o de fechas useLectura vacía los datos: la barra se sigue pintando con el último resultado bueno
  // para no perder el foco ni mover el diseño; solo el cuerpo muestra el esqueleto. Los meses salen del último por mes.
  const ultimo = useRef<ConsumoNacional | null>(null);
  const ultimoMes = useRef<ConsumoNacional | null>(null);
  if (datos) ultimo.current = datos;
  if (datos && !datos.rango) ultimoMes.current = datos;
  const base = datos ?? ultimo.current;
  const meses = ultimoMes.current;
  const v = useMemo(() => (datos ? vistaConsumo(datos, origen) : null), [datos, origen]);
  if (!base) return error ? <ErrorCarga error={error} alReintentar={recargar} /> : <Esqueleto filas={3} />;
  if (!rango && meses && !meses.mes && !ciudad)
    return (
      <Tarjeta>
        <Vacio titulo="Aún no hay meses calculados">
          El consumo de un mes se calcula al cerrarlo con el script consumo-mes (docs/sucursales/17).
        </Vacio>
      </Tarjeta>
    );
  const mesActivo = mes ?? meses?.mes ?? null;
  const cambiarPeriodo = (tipo: string) => {
    if (tipo === periodo.tipo) return;
    const hoy = hoyCdmx();
    setPeriodo(
      tipo === 'rango' ? { tipo: 'rango', desde: `${hoy.slice(0, 8)}01`, hasta: hoy } : { tipo: 'mes' },
    );
    setAbierto(null);
  };
  return (
    <div className="tablero-mx space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          {ciudad && (
            <Segmentos
              etiqueta="Periodo"
              opciones={[
                { id: 'mes', texto: 'Por mes' },
                { id: 'rango', texto: 'Rango de fechas' },
              ]}
              activa={periodo.tipo}
              alCambiar={cambiarPeriodo}
            />
          )}
          {rango ? (
            <SelectorRango
              rango={rango}
              alCambiar={(r) => {
                setPeriodo({ tipo: 'rango', ...r });
                setAbierto(null);
              }}
            />
          ) : (
            meses &&
            mesActivo && (
              <Segmentos
                etiqueta="Mes"
                opciones={meses.meses.map((m) => ({ id: m, texto: nombreMes(m) }))}
                activa={mesActivo}
                alCambiar={(m) => {
                  if (m === mesActivo) return;
                  setMes(m);
                  setAbierto(null);
                }}
              />
            )
          )}
        </div>
        <Segmentos
          etiqueta="Origen"
          opciones={filtrosOrigen.map((o) => ({ id: o, texto: etiquetaOrigen[o] }))}
          activa={origen}
          alCambiar={(o) => setOrigen(o as FiltroOrigen)}
        />
      </div>
      <div aria-busy={!datos && !error} className="space-y-6">
        {!datos || !v ? (
          error ? (
            <ErrorCarga error={error} alReintentar={recargar} />
          ) : (
            <Esqueleto filas={3} />
          )
        ) : !datos.rango && !datos.mes ? (
          <Tarjeta>
            <Vacio titulo="Aún no hay meses calculados">
              El consumo de un mes se calcula al cerrarlo. Usa «Rango de fechas» para ver los días de este
              mes.
            </Vacio>
          </Tarjeta>
        ) : (
          <CuerpoConsumo datos={datos} v={v} origen={origen} abierto={abierto} setAbierto={setAbierto} />
        )}
      </div>
    </div>
  );
}

/**
 * Del / al con las mismas cajas del Tablero de México; se aplica con «Ver» (o Enter): a medio escribir una fecha, cada
 * lectura nueva volvería a armar la sección. Hasta hoy (el de hoy va hasta el último corte, cada 10 min).
 */
function SelectorRango({
  rango,
  alCambiar,
}: {
  rango: { desde: string; hasta: string };
  alCambiar: (r: { desde: string; hasta: string }) => void;
}) {
  const hoy = hoyCdmx();
  const [desde, setDesde] = useState(rango.desde);
  const [hasta, setHasta] = useState(rango.hasta);
  const fuera = (f: string) => !fechaValida(f) || f < CONSUMO_DIA_DESDE || f > hoy;
  const aviso =
    fuera(desde) || fuera(hasta)
      ? `Elige fechas del ${textoRango(CONSUMO_DIA_DESDE, CONSUMO_DIA_DESDE)} a hoy.`
      : desde > hasta
        ? 'La fecha de inicio va antes de la final.'
        : diasEntre(desde, hasta) + 1 > CONSUMO_RANGO_MAX_DIAS
          ? `El periodo puede tener hasta ${CONSUMO_RANGO_MAX_DIAS} días.`
          : null;
  const cambio = desde !== rango.desde || hasta !== rango.hasta;
  return (
    <form
      className="flex flex-wrap items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (!aviso && cambio) alCambiar({ desde, hasta });
      }}
    >
      <CampoFecha
        etiqueta="Del"
        valor={desde}
        min={CONSUMO_DIA_DESDE}
        max={hasta || hoy}
        alCambiar={setDesde}
      />
      <CampoFecha
        etiqueta="al"
        valor={hasta}
        min={desde || CONSUMO_DIA_DESDE}
        max={hoy}
        alCambiar={setHasta}
      />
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

function CuerpoConsumo({
  datos,
  v,
  origen,
  abierto,
  setAbierto,
}: {
  datos: ConsumoNacional;
  v: VistaConsumo;
  origen: FiltroOrigen;
  abierto: string | null;
  setAbierto: (id: string | null) => void;
}) {
  const ciudad = useCiudadTablero();
  const r = datos.rango;
  const n = r ? diasEntre(r.desde, r.hasta) + 1 : 0;
  // Textos del periodo: un mes calculado o un rango de fechas (con su anterior de la misma duración).
  const periodo = r ? textoRango(r.desde, r.hasta) : nombreMes(datos.mes!);
  const anterior = r
    ? textoRango(sumarDias(r.desde, -n), sumarDias(r.desde, -1))
    : nombreMes(mesAnteriorDe(datos.mes!));
  const todas = v.categorias.flatMap((c) => c.filas);
  const comparable = datos.sucursalesAnterior > 0;
  const sinCalcular = datos.sucursalesEsperadas - v.sucursales;
  const notasSucursales = [
    sinCalcular > 0 ? `${sinCalcular} sin ${r ? 'consumo guardado' : 'calcular'}` : null,
    v.incompletas ? `${v.incompletas} con ${r ? 'días faltantes' : 'el mes incompleto'}` : null,
  ].filter(Boolean);
  const antesDelHistorial = r && (!r.primerDia || r.desde < r.primerDia);
  const suben = todas.filter((f) => f.cambio !== null && f.cambio > 0.03).length;
  const bajan = todas.filter((f) => f.cambio !== null && f.cambio < -0.03).length;
  return (
    <>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Numero titulo="Ingredientes con consumo" valor={num.format(v.ingredientes)} />
        <Numero
          titulo="Sucursales"
          valor={`${num.format(v.sucursales)} de ${num.format(Math.max(datos.sucursalesEsperadas, v.sucursales))}`}
          nota={notasSucursales.length ? notasSucursales.join(' · ') : undefined}
        />
        <Numero
          titulo="Cobertura"
          valor={v.cobertura === null ? '—' : pct(v.cobertura)}
          nota="líneas con receta"
        />
        <Numero
          titulo={`Vs ${anterior}`}
          valor={comparable ? `▲ ${suben} · ▼ ${bajan}` : '—'}
          nota={comparable ? 'ingredientes que suben o bajan más de 3 %' : undefined}
        />
      </div>

      {r && r.hasta >= hoyCdmx() && (
        <p className="text-xs text-muted-foreground">Hoy cuenta hasta el último corte (cada 10 minutos).</p>
      )}
      {antesDelHistorial && (
        <p role="status" className="rounded-xl bg-warn-soft px-3 py-2 text-sm text-warn">
          {r.primerDia
            ? `El consumo por día se guarda desde el ${textoRango(r.primerDia, r.primerDia)}: los días anteriores no suman.`
            : 'Todavía no hay consumo por día guardado.'}
        </p>
      )}
      {v.incompletas > 0 && !antesDelHistorial && (
        <p role="status" className="rounded-xl bg-warn-soft px-3 py-2 text-sm text-warn">
          {v.incompletas === 1
            ? `1 sucursal tiene días ${r ? 'faltantes o ' : ''}sin leer completos`
            : `${v.incompletas} sucursales tienen días ${r ? 'faltantes o ' : ''}sin leer completos`}{' '}
          en {periodo}: su consumo puede ser menor al real.
        </p>
      )}
      {comparable && datos.sucursalesAnterior < v.sucursales && (
        <p role="status" className="rounded-xl bg-warn-soft px-3 py-2 text-sm text-warn">
          {datos.sucursalesAnterior} de {v.sucursales} sucursales tienen{' '}
          {r ? 'todos los días de ambos periodos' : 'el mes anterior calculado'}: el cambio se calcula solo
          con esas.
        </p>
      )}

      {v.ingredientes === 0 && (
        <Tarjeta>
          <Vacio titulo="Sin consumo en estas fechas">
            Ninguna sucursal tiene consumo guardado en {periodo}. Prueba con otras fechas.
          </Vacio>
        </Tarjeta>
      )}

      {ciudad && <MapaConsumoCiudad ciudad={ciudad} datos={datos} filas={todas} origen={origen} />}

      <HojasConsumo datos={datos} origen={origen} filas={todas} />

      {v.categorias.map((c) => (
        <Tarjeta key={c.categoria}>
          <h3 className="font-display text-base font-bold">{c.categoria}</h3>
          <table className="mt-3 w-full table-fixed text-sm">
            <colgroup>
              <col />
              <col className="w-32 sm:w-40" />
              <col className="hidden w-40 sm:table-column" />
              <col className="w-20 sm:w-28" />
            </colgroup>
            <thead>
              <tr className="text-left text-xs text-muted-foreground">
                <th className="py-1">Ingrediente</th>
                <th className="py-1 text-right">Consumo</th>
                <th className="hidden py-1 text-right sm:table-cell">Presentaciones</th>
                <th className="py-1 text-right">{r ? 'Vs periodo anterior' : 'Vs mes anterior'}</th>
              </tr>
            </thead>
            <tbody>
              {c.filas.map((f) => (
                <Fragment key={f.insumoId}>
                  <FilaTabla
                    fila={f}
                    abierta={abierto === f.insumoId}
                    alAbrir={() => setAbierto(abierto === f.insumoId ? null : f.insumoId)}
                  />
                  {abierto === f.insumoId && (
                    <tr>
                      <td colSpan={4}>
                        <Desglose datos={datos} fila={f} origen={origen} />
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </Tarjeta>
      ))}

      {v.sinReceta.length > 0 && (
        <Tarjeta>
          <h3 className="font-display text-base font-bold">Vendidos sin receta (no cuentan en el consumo)</h3>
          <ul className="mt-2 divide-y text-sm">
            {v.sinReceta.map((s) => (
              <li key={s.nombre} className="flex justify-between py-1.5">
                <span>
                  {s.nombre}
                  {s.sinCodigo ? ' · sin código' : ''}
                </span>
                <span className="text-muted-foreground">
                  {num.format(s.unidades)} u · {s.sucursales} suc.
                </span>
              </li>
            ))}
          </ul>
        </Tarjeta>
      )}
    </>
  );
}

const presentacionTexto = (f: FilaInsumo) =>
  f.presentaciones === null
    ? '—'
    : `${num.format(f.presentaciones)} × ${num.format(f.presentacion!)} ${f.unidad}`;

function Numero({ titulo, valor, nota }: { titulo: string; valor: string; nota?: string }) {
  return (
    <div className="placa px-4 py-3">
      <p className="text-xs text-muted-foreground">{titulo}</p>
      <p className="font-display text-2xl font-bold">{valor}</p>
      {nota && <p className="text-xs text-muted-foreground">{nota}</p>}
    </div>
  );
}

function FilaTabla({
  fila: f,
  abierta,
  alAbrir,
}: {
  fila: FilaInsumo;
  abierta: boolean;
  alAbrir: () => void;
}) {
  const Icono = abierta ? ChevronDown : ChevronRight;
  return (
    <tr className="border-t">
      <td className="py-1.5">
        <button
          type="button"
          aria-expanded={abierta}
          onClick={alAbrir}
          className="flex items-center gap-1 text-left font-medium"
        >
          <Icono size={14} aria-hidden="true" />
          {f.insumo}
        </button>
      </td>
      <td className="py-1.5 text-right tabular-nums">
        {cantidadTexto(f.cantidad, f.unidad)}
        <span className="block text-xs text-muted-foreground sm:hidden">{presentacionTexto(f)}</span>
      </td>
      <td className="hidden py-1.5 text-right tabular-nums sm:table-cell">{presentacionTexto(f)}</td>
      <td
        className={cn(
          'py-1.5 text-right tabular-nums',
          f.cambio !== null && f.cambio > 0.03 && 'text-ok',
          f.cambio !== null && f.cambio < -0.03 && 'text-bad',
        )}
      >
        {cambioTexto(f.cambio)}
      </td>
    </tr>
  );
}

function Desglose({
  datos,
  fila,
  origen,
}: {
  datos: ConsumoNacional;
  fila: FilaInsumo;
  origen: FiltroOrigen;
}) {
  const ciudad = useCiudadTablero();
  const { filas, error, recargar } = useDesgloseConsumo(datos, fila.insumoId, ciudad);
  if (!filas) return error ? <ErrorCarga error={error} alReintentar={recargar} /> : <Esqueleto filas={1} />;
  const r = armarDesglose(filas, fila.insumoId, origen, datos.sucursales);
  return (
    <section aria-label={`Desglose de ${fila.insumo}`} className="grid gap-4 bg-muted/40 p-3 sm:grid-cols-2">
      <div className={ciudad ? 'hidden' : undefined}>
        <h4 className="text-xs font-semibold text-muted-foreground">Por ciudad</h4>
        <ul className="mt-1 space-y-1 text-sm">
          {r.ciudades.map((c) => (
            <li key={c.ciudad} className="flex justify-between gap-2">
              <span>{c.ciudad}</span>
              <span className="tabular-nums">
                {num.format(c.cantidad)} {fila.unidad} · {pct(c.parte)}
              </span>
            </li>
          ))}
        </ul>
      </div>
      <div>
        <h4 className="text-xs font-semibold text-muted-foreground">Por sucursal</h4>
        <ul className="mt-1 max-h-64 space-y-1 overflow-y-auto text-sm">
          {r.sucursales.map((s) => (
            <li key={s.companyId} className="flex justify-between gap-2">
              <span>{s.nombre}</span>
              <span className="tabular-nums">
                {num.format(s.cantidad)} {fila.unidad} · {pct(s.parte)}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/**
 * El Excel de la vista (botón de arriba): el consumo del mes con el filtro de origen y, al descargar, el desglose por
 * sucursal (se lee completo en ese momento).
 */
function HojasConsumo({
  datos,
  origen,
  filas,
}: {
  datos: ConsumoNacional;
  origen: FiltroOrigen;
  filas: FilaInsumo[];
}) {
  const ciudad = useCiudadTablero();
  const clave = filas.map((f) => `${f.insumoId}:${f.cantidad}`).join('|');
  // `filas` se arma en cada render: la clave dice si de verdad cambió.
  const fijas = useMemo(() => filas, [clave]);
  const hojas = useMemo(
    () => [{ nombre: 'Consumo', filas: hojasConsumo({ datos, origen, filas: fijas, desglose: [] }).resumen }],
    [datos, origen, fijas],
  );
  const extra = useCallback(async () => {
    // Con rango el desglose ya viene en la respuesta; por mes se lee completo al descargar.
    let d: DesgloseConsumo;
    if (datos.desglose) d = { mes: datos.rango!.desde, filas: datos.desglose };
    else {
      const r = await fetch(
        publica(conCiudad(`/api/sucursales/consumo-nacional/desglose?mes=${datos.mes!.slice(0, 7)}`, ciudad)),
      );
      if (!r.ok) throw new Error(String(r.status));
      d = (await r.json()) as DesgloseConsumo;
    }
    return [
      {
        nombre: 'Consumo por sucursal',
        filas: hojasConsumo({ datos, origen, filas: fijas, desglose: d.filas }).porSucursal,
      },
    ];
  }, [datos, origen, fijas, ciudad]);
  const filtros = useMemo(
    () =>
      [
        datos.rango
          ? ['Periodo', textoRango(datos.rango.desde, datos.rango.hasta)]
          : ['Mes', nombreMes(datos.mes!)],
        ['Origen', origen === 'todos' ? 'Todo' : etiquetaOrigen[origen]],
      ] as [string, string][],
    [datos.mes, datos.rango, origen],
  );
  useHojasReporte('consumo-nacional', hojas, { filtros, extra, orden: 10 });
  return null;
}
