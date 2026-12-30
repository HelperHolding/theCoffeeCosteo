'use client';
import { useMemo, useState } from 'react';
import { cn } from 'cn';
import type { CiudadTablero } from '@/lib/sucursales/alcance';
import { etiquetaOrigen, type FiltroOrigen } from '@/lib/sucursales/metricas';
import type { Origen } from '@/lib/sucursales/normalizar';
import {
  GRUPOS,
  calcularMeses,
  type CalculoMeses,
  type Grupo,
  type TableroMeses,
} from '@/lib/sucursales/tablero-meses';
import { Tarjeta, Vacio } from '@/components/portal/piezas';
import { useHojasReporte } from '@/components/portal/reporte-excel';
import { Button } from '@/components/ui/button';
import { Segmentos } from '@/components/ui/segmentos';
import { AZUL, COLOR_ORIGEN, Delta } from './colores';
import { ColumnasMes, type Columna } from './columnas-mes';
import { EnlaceSucursal } from './enlace-sucursal';
import { ErrorCarga, Esqueleto } from './estados';
import { diaMes, dinero, horaDe, numero, porcentaje } from './formato';
import {
  Cambio,
  Cifra,
  LeyendaOrigen,
  ORIGENES,
  RAMPA,
  SemanasApiladas,
  compacto,
  cuantiles,
} from './graficas-mexico';
import { useLectura } from './use-lectura';
import { filtrosMeses, hojasMeses } from './venta-por-mes-excel';

const MXN = 'MXN';
const MESES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
const MESES_LARGOS = [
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
const DIAS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
export const mesCorto = (mes: string) => MESES[Number(mes.slice(5, 7)) - 1];
export const mesLargo = (mes: string) => MESES_LARGOS[Number(mes.slice(5, 7)) - 1];
const pesos = (cent: number) => dinero(Math.round(cent), MXN, false);
const miles = (n: number) =>
  new Intl.NumberFormat('es-MX', { notation: 'compact', maximumFractionDigits: 1 }).format(n);

/** Color de cada grupo de producto (validate_palette.js en claro y oscuro); no repite los de origen. */
export const COLOR_GRUPO: Record<Grupo, string> = {
  Bebida: '#2a78d6',
  Comida: '#c98500',
  Combo: '#d55181',
  Merch: '#008300',
  Otros: '#a39e94',
};
export const NOMBRE_GRUPO: Record<Grupo, string> = {
  Bebida: 'Bebidas',
  Comida: 'Comida',
  Combo: 'Combos',
  Merch: 'Merch',
  Otros: 'Sin clasificar',
};
const TEXTOS_MES = {
  grafica: 'Venta por mes por origen',
  parcial: 'mes en curso',
  contra: 'contra el mes anterior',
};

type VistaMes = 'venta' | 'tickets' | 'categorias' | 'semana' | 'meta' | 'sucursales';
const VISTAS: { id: VistaMes; texto: string }[] = [
  { id: 'venta', texto: 'Venta' },
  { id: 'tickets', texto: 'Tickets' },
  { id: 'categorias', texto: 'Categorías' },
  { id: 'semana', texto: 'Día de la semana' },
  { id: 'meta', texto: 'Contra la meta' },
  { id: 'sucursales', texto: 'Sucursales' },
];

/**
 * «Por mes» del Tablero de México y de los de ciudad (docs/sucursales/16): el año completo mes por mes, con botones que
 * llevan directo a cada vista de Zoho Analytics. El filtro de origen es el del tablero y no vuelve a leer.
 */
export function VentaPorMes({
  anio,
  origen,
  ciudad,
}: {
  anio: number | null;
  origen: FiltroOrigen;
  ciudad?: CiudadTablero;
}) {
  const { datos, error, recargar } = useLectura<TableroMeses>(
    `/api/sucursales/tablero-meses?${new URLSearchParams({
      ...(anio ? { anio: String(anio) } : {}),
      ...(ciudad ? { ciudad: ciudad.clave } : {}),
    })}`,
    // El mes en curso crece con cada corte.
    { intervaloMs: 300_000 },
  );
  const [vista, setVista] = useState<VistaMes>('venta');
  const v = useMemo(() => (datos ? calcularMeses(datos, origen) : null), [datos, origen]);
  const hojas = useMemo(() => (v ? hojasMeses(v) : null), [v]);
  const filtros = useMemo(() => (datos ? filtrosMeses(datos, origen) : undefined), [datos, origen]);
  useHojasReporte('tablero-meses', hojas, { filtros, orden: 10 });
  if (!datos || !v)
    return error ? <ErrorCarga error={error} alReintentar={recargar} /> : <Esqueleto filas={3} />;
  if (!v.total.pedidos)
    return (
      <Tarjeta>
        <Vacio titulo={`Sin venta en ${datos.anio}`}>Elige otro año u otro origen.</Vacio>
      </Tarjeta>
    );
  return (
    <>
      {(error || v.atrasado) && (
        <p role="status" className="rounded-xl bg-warn-soft px-3 py-2 text-xs font-medium text-warn">
          {error
            ? `No se pudo actualizar: estas cifras son de las ${horaDe(Date.parse(datos.generadoEn), 'America/Mexico_City')}.`
            : 'Los meses cerrados no se han actualizado desde ayer; el mes en curso sí está al día.'}
        </p>
      )}
      <Cuerpo
        datos={datos}
        v={v}
        origen={origen}
        // La meta se quita al pasar a un año sin metas: se regresa a la venta.
        vista={vista === 'meta' && !v.conMeta ? 'venta' : vista}
        alVista={setVista}
      />
    </>
  );
}

function Cuerpo({
  datos,
  v,
  origen,
  vista,
  alVista,
}: {
  datos: TableroMeses;
  v: CalculoMeses;
  origen: FiltroOrigen;
  vista: VistaMes;
  alVista: (x: VistaMes) => void;
}) {
  const primero = v.meses[0];
  const ultimo = v.meses.at(-1)!;
  const abierto = ultimo.abierto ? ultimo : null;
  // El último cambio que se puede leer: el del mes en curso (a los mismos días) o el del último mes del año.
  const periodo = abierto
    ? `${mesLargo(primero.mes)} al ${diaMes(datos.hoy)}`
    : `${mesLargo(primero.mes)} a ${mesLargo(ultimo.mes).toLowerCase()}`;
  return (
    <>
      <section
        data-entra
        style={{ '--i': 0 } as React.CSSProperties}
        className="rounded-2xl border border-line bg-surface shadow-card"
        aria-labelledby="mx-mes"
      >
        <div className="grid gap-x-8 gap-y-5 p-5 sm:p-6 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,2fr)] lg:items-center">
          <div className="min-w-0">
            <h2 id="mx-mes" className="text-sm font-medium text-ink-2">
              Venta de {datos.anio}
              {origen === 'todos' ? '' : `, ${etiquetaOrigen[origen]}`}
            </h2>
            <p className="mt-1.5 font-display text-[2.5rem] font-black leading-none tracking-[-0.03em]">
              <Cifra valor={v.total.venta} formato={pesos} />
            </p>
            <p className="mt-3 text-xs text-muted-foreground">{periodo}</p>
          </div>
          <dl className="grid grid-cols-2 gap-y-5 sm:grid-cols-4 sm:divide-x sm:divide-line">
            <Dato
              etiqueta={abierto ? `${mesLargo(ultimo.mes)}, en curso` : mesLargo(ultimo.mes)}
              nota={
                ultimo.cambio ? (
                  <Delta
                    valor={ultimo.cambio.venta}
                    sufijo={abierto ? 'vs mismos días del mes anterior' : 'vs mes anterior'}
                  />
                ) : null
              }
            >
              {compacto(ultimo.venta)}
            </Dato>
            <Dato etiqueta="Pedidos" nota="en el año">
              <Cifra valor={v.total.pedidos} formato={(x) => numero(Math.round(x))} />
            </Dato>
            <Dato etiqueta="Ticket promedio" nota="en el año">
              <Cifra valor={v.total.venta / v.total.pedidos} formato={pesos} />
            </Dato>
            <Dato
              etiqueta="Promedio por mes"
              nota={v.mejor ? `Mejor mes: ${mesLargo(v.mejor.mes).toLowerCase()}` : null}
            >
              {v.promedio === null ? '—' : compacto(v.promedio)}
            </Dato>
          </dl>
        </div>
        <div className="border-t border-line px-5 pb-5 pt-4 sm:px-6">
          <div className="mb-4 max-w-full overflow-x-auto">
            <Segmentos
              etiqueta="Vista por mes"
              opciones={VISTAS.filter((x) => x.id !== 'meta' || v.conMeta)}
              activa={vista}
              alCambiar={(x) => alVista(x as VistaMes)}
            />
          </div>
          <Grafica datos={datos} v={v} origen={origen} vista={vista} />
          {v.rappiZoho && vista !== 'meta' && (
            <p className="mt-3 text-xs text-muted-foreground">
              Rappi viene de Zoho Analytics hasta septiembre de 2026 y de su portal desde octubre.
            </p>
          )}
        </div>
      </section>
      <MesAMes v={v} origen={origen} />
    </>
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
      <dt className="truncate text-xs font-medium text-ink-2" title={etiqueta}>
        {etiqueta}
      </dt>
      <dd className="mt-1 truncate font-display text-[1.5rem] font-black leading-tight tracking-[-0.02em]">
        {children}
      </dd>
      {nota && <dd className="mt-1 text-xs text-muted-foreground">{nota}</dd>}
    </div>
  );
}

function Titulo({
  titulo,
  children,
  leyenda,
}: {
  titulo: string;
  children: React.ReactNode;
  leyenda?: React.ReactNode;
}) {
  return (
    <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
      <div>
        <h3 className="text-sm font-semibold">{titulo}</h3>
        <p className="text-xs text-muted-foreground">{children}</p>
      </div>
      {leyenda}
    </div>
  );
}

const NOTA_CAMBIO =
  'El cambio no cuenta las sucursales que aún no abrían o que apenas empezaban con el origen elegido.';

function Grafica({
  datos,
  v,
  origen,
  vista,
}: {
  datos: TableroMeses;
  v: CalculoMeses;
  origen: FiltroOrigen;
  vista: VistaMes;
}) {
  const origenes = ORIGENES.filter((o) => origen === 'todos' || o === origen);
  const enCurso = v.meses.some((m) => m.abierto);
  const notaCurso = enCurso
    ? ' El mes en curso compara sus días cerrados con los mismos días del mes anterior.'
    : '';
  if (vista === 'venta')
    return (
      <>
        <Titulo titulo="Venta por mes" leyenda={<LeyendaOrigen solo={origenes} />}>
          Apilada por origen; abajo, el cambio contra el mes anterior. {NOTA_CAMBIO}
          {notaCurso}
        </Titulo>
        <SemanasApiladas
          semanas={v.meses.map((m) => ({
            clave: m.mes,
            etiqueta: mesCorto(m.mes),
            por: m.por,
            parcial: false,
            delta: m.cambio?.venta ?? null,
          }))}
          textos={TEXTOS_MES}
        />
      </>
    );
  if (vista === 'tickets')
    return (
      <div className="grid gap-6 xl:grid-cols-2">
        <div className="min-w-0">
          <Titulo titulo="Tickets por mes" leyenda={<LeyendaOrigen solo={origenes} />}>
            Pedidos cobrados; abajo, el cambio contra el mes anterior.
          </Titulo>
          <ColumnasMes
            titulo="Tickets por mes"
            formato={(x) => numero(Math.round(x))}
            corto={miles}
            columnas={v.meses.map((m) => ({
              clave: m.mes,
              etiqueta: mesCorto(m.mes),
              partes: origenes.map((o) => ({
                color: COLOR_ORIGEN[o],
                etiqueta: etiquetaOrigen[o],
                valor: m.pedidosPor[o] ?? 0,
              })),
              delta: m.cambio?.pedidos ?? null,
            }))}
          />
        </div>
        <div className="min-w-0">
          <Titulo titulo="Ticket promedio por mes">
            Venta entre pedidos; abajo, el cambio contra el mes anterior.
          </Titulo>
          <ColumnasMes
            titulo="Ticket promedio por mes"
            formato={pesos}
            corto={pesos}
            columnas={v.meses.map((m) => ({
              clave: m.mes,
              etiqueta: mesCorto(m.mes),
              partes: [{ color: AZUL.fuerte, etiqueta: 'ticket promedio', valor: m.ticket ?? 0 }],
              delta: m.cambio?.ticket ?? null,
            }))}
          />
        </div>
      </div>
    );
  if (vista === 'categorias') {
    const conVenta = GRUPOS.filter((g) => v.gruposTotal.some((x) => x.grupo === g && x.venta > 0));
    const total = v.gruposTotal.reduce((a, g) => a + g.venta, 0);
    return (
      <>
        <Titulo titulo="Categorías por mes">
          Venta de cada grupo de producto, con la clasificación de Zoho Analytics.
        </Titulo>
        <ul className="mb-2 flex flex-wrap gap-x-5 gap-y-1 text-xs">
          {conVenta.map((g) => {
            const venta = v.gruposTotal.find((x) => x.grupo === g)!.venta;
            return (
              <li key={g} className="flex items-center gap-1.5 text-ink-2">
                <span
                  aria-hidden="true"
                  className="size-2.5 rounded-[3px]"
                  style={{ backgroundColor: COLOR_GRUPO[g] }}
                />
                {NOMBRE_GRUPO[g]}
                <span className="font-semibold tabular text-ink">
                  {porcentaje(total ? venta / total : null)}
                </span>
              </li>
            );
          })}
        </ul>
        <ColumnasMes
          titulo="Venta por categoría y mes"
          formato={pesos}
          corto={compacto}
          columnas={v.meses.map((m) => {
            const suma = GRUPOS.reduce((a, g) => a + (m.grupos[g] ?? 0), 0);
            return {
              clave: m.mes,
              etiqueta: mesCorto(m.mes),
              partes: conVenta.map((g) => ({
                color: COLOR_GRUPO[g],
                etiqueta: `${NOMBRE_GRUPO[g]}, ${porcentaje(suma ? (m.grupos[g] ?? 0) / suma : null)}`,
                valor: m.grupos[g] ?? 0,
              })),
            };
          })}
        />
      </>
    );
  }
  if (vista === 'semana')
    return (
      <>
        <Titulo titulo="Venta por día de la semana">
          Promedio de cada día en {datos.anio}, sin contar el día en curso; abajo, su parte de la semana.
        </Titulo>
        <ColumnasMes
          titulo="Venta promedio por día de la semana"
          formato={pesos}
          corto={compacto}
          columnas={(() => {
            const prom = v.semana.map((s) => (s.dias ? s.venta / s.dias : 0));
            const suma = prom.reduce((a, b) => a + b, 0);
            return v.semana.map<Columna>((s, i) => ({
              clave: String(s.dia),
              etiqueta: DIAS[s.dia],
              partes: [{ color: AZUL.fuerte, etiqueta: 'promedio por día', valor: prom[i] }],
              nota: suma ? porcentaje(prom[i] / suma) : null,
              extra: [
                {
                  etiqueta: 'pedidos en promedio',
                  valor: numero(s.dias ? Math.round(s.pedidos / s.dias) : 0),
                },
                { etiqueta: 'ticket promedio', valor: s.pedidos ? pesos(s.venta / s.pedidos) : '—' },
              ],
            }));
          })()}
        />
      </>
    );
  if (vista === 'meta') {
    if (origen !== 'todos')
      return (
        <Vacio titulo="La meta es de toda la venta">
          Elige «Todo» en el filtro de origen para compararla.
        </Vacio>
      );
    const actual = v.meses.find((m) => m.abierto)?.meta;
    return (
      <>
        <Titulo titulo="Venta contra la meta">
          Venta de las sucursales con meta; la raya es la meta del mes y abajo va el avance.
          {actual?.alCorte
            ? ` Hasta el ${diaMes(datos.corte)}, el mes en curso va al ${porcentaje(actual.alCorte)} de lo esperado a esa fecha.`
            : ''}
        </Titulo>
        <ColumnasMes
          titulo="Venta contra la meta por mes"
          formato={pesos}
          corto={compacto}
          columnas={v.meses
            .filter((m) => m.meta)
            .map((m) => ({
              clave: m.mes,
              etiqueta: mesCorto(m.mes),
              partes: [{ color: AZUL.fuerte, etiqueta: 'venta', valor: m.meta!.comparada }],
              marca: m.meta!.venta,
              nota: porcentaje(m.meta!.avance),
              extra: [{ etiqueta: 'de la meta', valor: porcentaje(m.meta!.avance) }],
            }))}
        />
      </>
    );
  }
  return <SucursalesPorMes v={v} />;
}

const VISIBLES = 15;
const TINTA_RAMPA = ['#184f95', '#184f95', '#0f2f5c', '#ffffff', '#ffffff'];

/** Venta de cada sucursal por mes, de la que más vendió a la que menos; el azul más fuerte es más venta. */
function SucursalesPorMes({ v }: { v: CalculoMeses }) {
  const [todas, setTodas] = useState(false);
  const cortes = useMemo(
    () =>
      cuantiles(
        v.sucursales.flatMap((s) => s.porMes.filter((x): x is number => x !== null)),
        RAMPA.length,
      ),
    [v],
  );
  const paso = (x: number) => cortes.filter((c) => x > c).length;
  const filas = todas ? v.sucursales : v.sucursales.slice(0, VISIBLES);
  return (
    <>
      <Titulo titulo="Venta por sucursal y mes">
        De la que más vendió a la que menos; mientras más oscuro el azul, más venta. «—» es un mes sin venta.
      </Titulo>
      <div className="relative max-w-full overflow-x-auto">
        <table className="w-full min-w-max border-separate border-spacing-0.5 text-xs">
          <thead>
            <tr className="text-left text-muted-foreground">
              <th scope="col" className="sticky left-0 z-10 bg-surface py-1 pr-3 font-medium">
                Sucursal
              </th>
              {v.meses.map((m) => (
                <th key={m.mes} scope="col" className="px-2 py-1 text-right font-medium">
                  {mesCorto(m.mes)}
                </th>
              ))}
              <th scope="col" className="px-2 py-1 text-right font-medium">
                Total
              </th>
            </tr>
          </thead>
          <tbody>
            {filas.map((s) => (
              <tr key={s.companyId}>
                <th
                  scope="row"
                  className="sticky left-0 z-10 max-w-44 truncate bg-surface py-1 pr-3 text-left font-medium"
                >
                  <EnlaceSucursal companyId={s.companyId}>{s.nombre}</EnlaceSucursal>
                </th>
                {s.porMes.map((x, i) => (
                  <td
                    key={v.meses[i].mes}
                    title={x === null ? undefined : pesos(x)}
                    className={cn(
                      'rounded px-2 py-1 text-right tabular',
                      x === null && 'text-muted-foreground',
                    )}
                    style={
                      x === null
                        ? undefined
                        : { backgroundColor: RAMPA[paso(x)], color: TINTA_RAMPA[paso(x)] }
                    }
                  >
                    {x === null ? '—' : compacto(x)}
                  </td>
                ))}
                <td className="px-2 py-1 text-right font-semibold tabular">{pesos(s.total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {v.sucursales.length > VISIBLES && (
        <Button
          variant="outline"
          size="sm"
          className="mt-3"
          aria-expanded={todas}
          onClick={() => setTodas(!todas)}
        >
          {todas ? `Ver las primeras ${VISIBLES}` : `Ver las ${v.sucursales.length} sucursales`}
        </Button>
      )}
    </>
  );
}

/** La tabla de los meses: lo mismo que las gráficas, en números. */
function MesAMes({ v, origen }: { v: CalculoMeses; origen: FiltroOrigen }) {
  const origenes: Origen[] = origen === 'todos' ? ORIGENES : [];
  const conAnio = v.meses.some((m) => m.cambioAnio);
  const conMeta = v.meses.some((m) => m.meta);
  return (
    <div data-entra style={{ '--i': 1 } as React.CSSProperties}>
      <Tarjeta
        titulo="Mes a mes"
        descripcion={`${NOTA_CAMBIO} El mes en curso compara solo sus días cerrados.`}
      >
        <div className="relative max-w-full overflow-x-auto">
          <table className="w-full min-w-max text-sm">
            <thead>
              <tr className="border-b border-line text-left text-xs text-muted-foreground">
                <th scope="col" className="py-2 pr-3 font-medium">
                  Mes
                </th>
                <th scope="col" className="px-3 py-2 text-right font-medium">
                  Venta
                </th>
                {origenes.map((o) => (
                  <th key={o} scope="col" className="px-3 py-2 text-right font-medium">
                    <span
                      aria-hidden="true"
                      className="mr-1.5 inline-block size-2 rounded-full"
                      style={{ backgroundColor: COLOR_ORIGEN[o] }}
                    />
                    {o === 'app' ? 'App' : etiquetaOrigen[o]}
                  </th>
                ))}
                <th scope="col" className="px-3 py-2 text-right font-medium">
                  vs mes anterior
                </th>
                {conAnio && (
                  <th scope="col" className="px-3 py-2 text-right font-medium">
                    vs año pasado
                  </th>
                )}
                <th scope="col" className="px-3 py-2 text-right font-medium">
                  Pedidos
                </th>
                <th scope="col" className="px-3 py-2 text-right font-medium">
                  Ticket
                </th>
                {conMeta && (
                  <th scope="col" className="px-3 py-2 text-right font-medium">
                    Meta
                  </th>
                )}
                <th scope="col" className="py-2 pl-3 text-right font-medium">
                  Sucursales
                </th>
              </tr>
            </thead>
            <tbody>
              {[...v.meses].reverse().map((m) => (
                <tr key={m.mes} className="border-b border-line last:border-0">
                  <th scope="row" className="whitespace-nowrap py-2 pr-3 text-left font-medium">
                    {mesLargo(m.mes)}
                    {m.abierto && (
                      <span className="ml-1.5 text-xs font-normal text-muted-foreground">en curso</span>
                    )}
                  </th>
                  <td className="px-3 py-2 text-right font-semibold tabular">{pesos(m.venta)}</td>
                  {origenes.map((o) => (
                    <td key={o} className="px-3 py-2 text-right tabular text-ink-2">
                      {pesos(m.por[o] ?? 0)}
                    </td>
                  ))}
                  <td className="px-3 py-2 text-right">
                    <Cambio valor={m.cambio?.venta ?? null} />
                  </td>
                  {conAnio && (
                    <td className="px-3 py-2 text-right">
                      <Cambio valor={m.cambioAnio?.venta ?? null} />
                    </td>
                  )}
                  <td className="px-3 py-2 text-right tabular">{numero(m.pedidos)}</td>
                  <td className="px-3 py-2 text-right tabular">
                    {m.ticket === null ? '—' : pesos(m.ticket)}
                  </td>
                  {conMeta && (
                    <td className="px-3 py-2 text-right tabular">
                      {m.meta ? porcentaje(m.meta.avance) : '—'}
                    </td>
                  )}
                  <td className="py-2 pl-3 text-right tabular">{numero(m.sucursales)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Tarjeta>
    </div>
  );
}
