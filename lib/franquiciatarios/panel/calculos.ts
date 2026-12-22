/**
 * Cálculos puros de la vista del franquiciatario (panel, rendimiento, qué revisar y comparativa). Todo entra ya leído
 * (lib/franquiciatarios/panel/servidor.ts) y sale listo para pintar. Las cifras siguen las mismas reglas del portal:
 * - Venta y pedidos: Σ orígenes de sucursales_resumen_dia (POS + Rappi neto del portal), como el Tablero.
 * - Hoy contra la semana pasada: armarHoy del Tablero (mismo tramo de 10 min).
 * - Rappi: sumar() de Nivel de servicio (tasas = razón de sumas; reclamos sobre cocina_pedidos).
 * - Margen: margenCent ÷ ventaSinIvaCent del costeo mensual con precios de la sucursal.
 * - Meta: bi_metas (mes) y bi_metas_diarias (reparto por día de la semana), igual que el P&L de Franquiciatarios.
 */
import { sumarDias } from '../../sucursales/tiempo';
import { metaDelMes } from '../pyl';
import { filtrar, type Cifras, type SucursalTablero } from '../../sucursales/resumen';
import { sumar as sumarServicio, type FilaDiaRpc } from '../../sucursales/servicio';
import type { Origen } from '../../sucursales/normalizar';
import { abiertaDesde, configDe } from '../../sucursales/config';
import {
  PERIODOS,
  UMBRALES,
  type ClavePeriodo,
  type Comparativa,
  type FilaRanking,
  type FilaRendimiento,
  type Hallazgo,
  type Insignia,
  type Panel,
  type Periodo,
  type Ranking,
  type Rendimiento,
  type DiaSerie,
  type OperacionTarjeta,
  type SeccionHoy,
  type SucursalBase,
  type TarjetaPanel,
} from './tipos';

export interface DiaVenta {
  company_id: number;
  fecha: string;
  origenes: Cifras;
}
export interface MetaDiaria {
  company_id: number;
  fecha: string;
  venta_cent: number;
}
export interface MetaMes {
  company_id: number;
  mes: string;
  venta_cent: number;
}
export interface CosteoMes {
  company_id: number;
  mes: string;
  completa: boolean;
  margen: number | null;
}
export type RappiDia = FilaDiaRpc & { company_id: number };
export interface MenuSucursal {
  company_id: number;
  /** Productos activos del menú que no se pueden pedir (clave = nombre normalizado). */
  apagados: { clave: string; nombre: string }[];
}
export interface OperacionSucursal {
  company_id: number;
  /** Último día con checklist o conteo (null = nunca). */
  ultimoRegistro: string | null;
  /** Por día de operación cerrado con checklist: avance (0–1) de tareas hechas contra las que tocaban. */
  checklist: { dia: string; avance: number }[];
  /** Días con conteo registrado. */
  conteos: string[];
  /** Día en curso: «No» vigentes + incidencias, avance (0–1) y fases; null si aún no empieza. */
  hoy: { avisos: number; avance: number; secciones?: SeccionHoy[] } | null;
  /** Traspasos (migración 133): renglones enviados con diferencia sin resolver y traspasos por recibir de hace más de un día. */
  traspasos?: { transito: number; sinRecibir: number };
}

export interface EntradaVista {
  /** Fecha local de hoy (la del corte de venta). */
  hoy: string;
  /** Día de operación en curso (cambia a las 4:00): checklist y conteos se cuentan por él. Sin él, = hoy. */
  diaOperacion?: string;
  sucursales: SucursalBase[];
  tablero: SucursalTablero[];
  dias: DiaVenta[];
  metas: MetaMes[];
  metasDiarias: MetaDiaria[];
  costeo: CosteoMes[];
  rappi: RappiDia[];
  /** Sucursales con tienda de Rappi activa. */
  conRappi: number[];
  menu: MenuSucursal[];
  operacion: OperacionSucursal[];
}

// ─── Fechas y periodos ───────────────────────────────────────────────────────────────────────────────────────────

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const primeroDe = (fecha: string) => `${fecha.slice(0, 7)}-01`;
const finDeMes = (fecha: string) => {
  const [a, m] = fecha.split('-').map(Number);
  return new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10);
};
const mesAnterior = (fecha: string) => primeroDe(sumarDias(primeroDe(fecha), -1));
const diasEntre = (desde: string, hasta: string) =>
  Math.round((Date.parse(`${hasta}T00:00:00Z`) - Date.parse(`${desde}T00:00:00Z`)) / 86_400_000) + 1;

export function etiquetaRango(desde: string, hasta: string): string {
  const [, m1, d1] = desde.split('-').map(Number);
  const [, m2, d2] = hasta.split('-').map(Number);
  return m1 === m2 ? `${d1}–${d2} ${MESES[m2 - 1]}` : `${d1} ${MESES[m1 - 1]} – ${d2} ${MESES[m2 - 1]}`;
}

/**
 * Periodo de días cerrados (hasta ayer). «mes» = del 1 a ayer; el día 1 cae solo en el mes anterior completo. El
 * anterior es la misma cantidad de días justo antes; en «mes», los mismos días del mes anterior (recortado a su fin).
 */
export function periodoDe(clave: ClavePeriodo, hoy: string): Periodo {
  const hasta = sumarDias(hoy, -1);
  let desde: string;
  let anteriorDesde: string;
  let anteriorHasta: string;
  if (clave === 'mes') {
    desde = primeroDe(hasta);
    anteriorDesde = mesAnterior(desde);
    const tope = finDeMes(anteriorDesde);
    const fin = sumarDias(anteriorDesde, diasEntre(desde, hasta) - 1);
    anteriorHasta = fin < tope ? fin : tope;
  } else {
    const n = clave === '7d' ? 7 : 30;
    desde = sumarDias(hoy, -n);
    anteriorHasta = sumarDias(desde, -1);
    anteriorDesde = sumarDias(desde, -n);
  }
  return { clave, desde, hasta, anteriorDesde, anteriorHasta, etiqueta: etiquetaRango(desde, hasta) };
}

export const periodoValido = (x: string | undefined | null): ClavePeriodo =>
  x && x in PERIODOS ? (x as ClavePeriodo) : 'mes';

/** Primer día que hay que leer de ventas para cualquier periodo, la tendencia de 14 días y el mes en curso. */
export function leerDesde(hoy: string, periodo: Periodo): string {
  return [periodo.anteriorDesde, sumarDias(hoy, -14), primeroDe(hoy)].sort()[0];
}

// ─── Reglas ──────────────────────────────────────────────────────────────────────────────────────────────────────

/** Usa la plataforma = registró checklist o conteo en los últimos UMBRALES.diasPlataforma días (contando hoy). */
export function usaPlataforma(ultimoRegistro: string | null, hoy: string): boolean {
  return ultimoRegistro !== null && ultimoRegistro >= sumarDias(hoy, -(UMBRALES.diasPlataforma - 1));
}

const div = (a: number, b: number) => (b > 0 ? a / b : null);
const pct = (x: number, decimales = 0) =>
  `${(x * 100).toLocaleString('es-MX', { minimumFractionDigits: decimales, maximumFractionDigits: decimales })} %`;
export const pesos = (cent: number) =>
  (cent / 100).toLocaleString('es-MX', { style: 'currency', currency: 'MXN', maximumFractionDigits: 0 });

interface Indices {
  venta: Map<number, Map<string, { venta: number; pedidos: number; origenes: Cifras }>>;
  metaDia: Map<number, Map<string, number>>;
  metaMes: Map<string, number>;
  rappi: Map<number, RappiDia[]>;
  oper: Map<number, OperacionSucursal>;
  /** Apagados propios de cada sucursal (sin los de marca). */
  menu: Map<number, MenuSucursal>;
  /** Apagados en casi todas las tiendas (≥ 80 %): decisión de marca, no de la sucursal. */
  apagadosMarca: { clave: string; nombre: string }[];
}

function indices(e: EntradaVista): Indices {
  const venta = new Map<number, Map<string, { venta: number; pedidos: number; origenes: Cifras }>>();
  for (const d of e.dias) {
    const t = filtrar(d.origenes ?? {}, 'todos');
    const m = venta.get(d.company_id) ?? new Map();
    m.set(d.fecha, { venta: Number(t.venta_cent), pedidos: Number(t.pedidos), origenes: d.origenes ?? {} });
    venta.set(d.company_id, m);
  }
  const metaDia = new Map<number, Map<string, number>>();
  for (const m of e.metasDiarias) {
    const x = metaDia.get(m.company_id) ?? new Map();
    x.set(m.fecha, Number(m.venta_cent));
    metaDia.set(m.company_id, x);
  }
  const rappi = new Map<number, RappiDia[]>();
  for (const r of e.rappi) rappi.set(r.company_id, [...(rappi.get(r.company_id) ?? []), r]);
  return {
    venta,
    metaDia,
    metaMes: new Map(e.metas.map((m) => [`${m.company_id}|${m.mes}`, Number(m.venta_cent)])),
    rappi,
    oper: new Map(e.operacion.map((o) => [o.company_id, o])),
    // Denominador: sucursales con menú leído (el servidor manda también las que no tienen apagados).
    ...menuSeparado(e.menu, e.menu.length),
  };
}

/**
 * El menú de Rappi es de marca: un producto apagado en casi todas las tiendas (≥ 80 % de las que tienen menú, con 3 o
 * más) se apagó para todas; se dice una vez y no se carga a cada sucursal.
 */
function menuSeparado(menu: MenuSucursal[], tiendas: number): Pick<Indices, 'menu' | 'apagadosMarca'> {
  const cuenta = new Map<string, { nombre: string; n: number }>();
  for (const m of menu)
    for (const a of new Map(m.apagados.map((x) => [x.clave, x])).values()) {
      const c = cuenta.get(a.clave) ?? { nombre: a.nombre, n: 0 };
      c.n++;
      cuenta.set(a.clave, c);
    }
  const marca = new Set(
    tiendas >= 3 ? [...cuenta].filter(([, c]) => c.n >= Math.ceil(tiendas * 0.8)).map(([k]) => k) : [],
  );
  return {
    apagadosMarca: [...cuenta]
      .filter(([k]) => marca.has(k))
      .map(([clave, c]) => ({ clave, nombre: c.nombre })),
    menu: new Map(
      menu.map((m) => [
        m.company_id,
        {
          ...m,
          apagados: [
            ...new Map(m.apagados.filter((a) => !marca.has(a.clave)).map((a) => [a.clave, a])).values(),
          ],
        },
      ]),
    ),
  };
}

const sumaVenta = (ix: Indices, id: number, desde: string, hasta: string) => {
  let venta = 0;
  let pedidos = 0;
  for (const [f, v] of ix.venta.get(id) ?? [])
    if (f >= desde && f <= hasta) {
      venta += v.venta;
      pedidos += v.pedidos;
    }
  return { venta, pedidos };
};

const sumaMeta = (ix: Indices, id: number, desde: string, hasta: string): number | null => {
  const m = ix.metaDia.get(id);
  if (!m) return null;
  let s = 0;
  let hay = false;
  for (const [f, v] of m)
    if (f >= desde && f <= hasta) {
      s += v;
      hay = true;
    }
  return hay ? s : null;
};

function rappiDe(ix: Indices, id: number, desde: string, hasta: string, conRappi: boolean) {
  if (!conRappi) return null;
  const filas = (ix.rappi.get(id) ?? []).filter((f) => f.fecha >= desde && f.fecha <= hasta);
  const t = sumarServicio(filas);
  // Rappi reporta 0.00 cuando no midió la espera: esos días no cuentan (ni bajan el promedio).
  let esperaSuma = 0;
  let esperaPeso = 0;
  for (const f of filas)
    if (Number(f.espera_repartidor) > 0 && Number(f.finalizados) > 0) {
      esperaSuma += Number(f.espera_repartidor) * Number(f.finalizados);
      esperaPeso += Number(f.finalizados);
    }
  return {
    pedidos: t.pedidos,
    // Rappi da la disponibilidad en % (0–100); aquí todo va de 0 a 1.
    disponibilidad: t.disponibilidad === null ? null : t.disponibilidad / 100,
    cocina: t.tasaCocina,
    reclamos: t.tasaReclamos,
    rechazos: t.tasaRechazos,
    espera: esperaPeso ? esperaSuma / esperaPeso : null,
    apagados: ix.menu.get(id)?.apagados.length ?? null,
  };
}

/** Días seguidos (cerrados, hasta ayer) con venta abajo de la meta diaria. */
function rachaBajoMeta(ix: Indices, id: number, hoy: string): number {
  const metas = ix.metaDia.get(id);
  if (!metas) return 0;
  let n = 0;
  for (let d = sumarDias(hoy, -1); n < 31; d = sumarDias(d, -1)) {
    const meta = metas.get(d);
    const v = ix.venta.get(id)?.get(d);
    if (meta === undefined || meta <= 0 || !v || v.venta >= meta) break;
    n++;
  }
  return n;
}

// ─── Panel de inicio ─────────────────────────────────────────────────────────────────────────────────────────────

export function armarPanel(e: EntradaVista): Panel {
  const ix = indices(e);
  const ayer = sumarDias(e.hoy, -1);
  const mes = primeroDe(e.hoy);
  const desde7 = sumarDias(e.hoy, -7);
  const tablero = new Map(e.tablero.map((t) => [t.companyId, t]));
  const conRappi = new Set(e.conRappi);
  let hoyTotal = 0;
  let hoyComp = 0;
  let baseComp = 0;
  let mesTotal = 0;
  let mesConMeta = 0;
  let metaTotal = 0;
  let ritmoVenta = 0;
  let ritmoMeta = 0;
  let conMeta = 0;
  const cortes = new Map<number, number>();

  const tarjetas = e.sucursales.map((s): TarjetaPanel => {
    const t = tablero.get(s.companyId);
    const ventaHoy = t && !t.sinCorte ? filtrar(t.hoy, 'todos').venta_cent : null;
    if (ventaHoy !== null) hoyTotal += ventaHoy;
    if (t?.corteSegundo !== null && t?.corteSegundo !== undefined && !t.sinCorte)
      cortes.set(t.corteSegundo, (cortes.get(t.corteSegundo) ?? 0) + 1);
    let cambioHoy: number | null = null;
    if (t?.comparable) {
      const h = filtrar(t.comparable.hoy, 'todos').venta_cent;
      const b = filtrar(t.comparable.base, 'todos').venta_cent;
      cambioHoy = div(h - b, b);
      if (b > 0) {
        hoyComp += h;
        baseComp += b;
      }
    }
    // El mes: días cerrados del resumen más lo de hoy (la misma cifra que la tarjeta de hoy).
    const ventaMes = sumaVenta(ix, s.companyId, mes, ayer).venta + (ventaHoy ?? 0);
    mesTotal += ventaMes;
    const metaMes = metaDelMes(
      mes,
      ix.metaMes.get(`${s.companyId}|${mes}`) ?? null,
      ix.metaDia.get(s.companyId) ?? [],
    );
    const metaAyer = mes <= ayer ? sumaMeta(ix, s.companyId, mes, ayer) : null;
    const ventaAyer = sumaVenta(ix, s.companyId, mes, ayer).venta;
    const ritmo = metaAyer ? ventaAyer / metaAyer : null;
    if (metaMes !== null) {
      metaTotal += metaMes;
      mesConMeta += ventaMes;
      conMeta++;
    }
    // Mismo conjunto que metaTotal (las que tienen meta del mes y metas diarias), para que la marca no mezcle.
    if (metaAyer && metaMes !== null) {
      ritmoVenta += ventaAyer;
      ritmoMeta += metaAyer;
    }
    const serie = Array.from(
      { length: 14 },
      (_, i) => ix.venta.get(s.companyId)?.get(sumarDias(e.hoy, i - 14))?.venta ?? 0,
    );
    const op = ix.oper.get(s.companyId);
    const diaOp = e.diaOperacion ?? e.hoy;
    const usa = usaPlataforma(op?.ultimoRegistro ?? null, diaOp);
    const r = rappiDe(ix, s.companyId, desde7, ayer, conRappi.has(s.companyId));

    // 14 días con su meta, promedio y días en meta.
    const dias: DiaSerie[] = serie.map((v, i) => {
      const fecha = sumarDias(e.hoy, i - 14);
      return { fecha, ventaCent: v, metaCent: ix.metaDia.get(s.companyId)?.get(fecha) ?? null };
    });
    const conVenta = dias.filter((d) => d.ventaCent > 0);
    const conMetaDia = dias.filter((d) => d.metaCent !== null && d.metaCent > 0);
    // Canales y ticket del mes (días cerrados + hoy).
    const porOrigen: Partial<Record<Origen, number>> = {};
    let pedidosMes = 0;
    const sumarCifras = (c: Cifras) => {
      for (const o of ORIGENES) {
        const x = c[o];
        if (!x) continue;
        porOrigen[o] = (porOrigen[o] ?? 0) + Number(x.venta_cent);
        pedidosMes += Number(x.pedidos);
      }
    };
    for (const [fecha, v] of ix.venta.get(s.companyId) ?? [])
      if (fecha >= mes && fecha <= ayer) sumarCifras(v.origenes);
    if (t && !t.sinCorte) sumarCifras(t.hoy);
    const totalOrigen = Object.values(porOrigen).reduce((a, b) => a + b, 0);
    const mezclaMes: Partial<Record<Origen, number>> = {};
    for (const [o, v] of Object.entries(porOrigen) as [Origen, number][])
      if (totalOrigen > 0 && v > 0) mezclaMes[o] = v / totalOrigen;
    // Checklist: hoy por fase y los últimos 7 días de operación cerrados.
    const operacion: OperacionTarjeta | null =
      usa && op
        ? {
            hoy: op.hoy
              ? { avance: op.hoy.avance, avisos: op.hoy.avisos, secciones: op.hoy.secciones ?? [] }
              : null,
            semana: Array.from({ length: 7 }, (_, i) => {
              const dia = sumarDias(diaOp, i - 7);
              return { dia, avance: op.checklist.find((c) => c.dia === dia)?.avance ?? null };
            }),
            ultimoConteo: [...op.conteos].sort().at(-1) ?? null,
            conteoAyer: op.conteos.includes(sumarDias(diaOp, -1)),
          }
        : null;

    const insignias: Insignia[] = [];
    if (ritmo !== null && ritmo < UMBRALES.metaRitmo)
      insignias.push({ tono: 'bad', texto: `Meta en riesgo · ${pct(ritmo)}` });
    if (r?.disponibilidad != null && r.disponibilidad < UMBRALES.disponibilidad)
      insignias.push({ tono: 'bad', texto: `Rappi disponible ${pct(r.disponibilidad)}` });
    if (usa && op?.hoy && op.hoy.avisos > 0)
      insignias.push({
        tono: 'warn',
        texto: `${op.hoy.avisos} ${op.hoy.avisos === 1 ? 'aviso' : 'avisos'} del checklist`,
      });
    if (r?.apagados)
      insignias.push({
        tono: 'warn',
        texto: `${r.apagados} ${r.apagados === 1 ? 'producto apagado' : 'productos apagados'} en Rappi`,
      });
    if (r?.reclamos != null && r.reclamos > UMBRALES.reclamos)
      insignias.push({ tono: 'warn', texto: `Reclamos Rappi ${pct(r.reclamos, 1)}` });
    if (r?.cocina != null && r.cocina > UMBRALES.cocina)
      insignias.push({ tono: 'warn', texto: `Cocina demorada ${pct(r.cocina)}` });
    const urgencia =
      insignias.filter((i) => i.tono === 'bad').length * 3 +
      insignias.filter((i) => i.tono === 'warn').length;
    if (!usa) insignias.push({ tono: 'neutro', texto: 'Sin plataforma' });
    if (urgencia === 0 && ritmo !== null && ritmo >= 1)
      insignias.unshift({ tono: 'ok', texto: 'Arriba de la meta' });

    return {
      ...s,
      ventaHoyCent: ventaHoy,
      cambioHoy,
      ventaMesCent: ventaMes,
      metaMesCent: metaMes,
      avanceMes: metaMes ? ventaMes / metaMes : null,
      ritmo,
      esperadoMes: metaMes && metaAyer ? metaAyer / metaMes : null,
      serie,
      dias,
      promedio14Cent: conVenta.length
        ? Math.round(conVenta.reduce((a, d) => a + d.ventaCent, 0) / conVenta.length)
        : null,
      diasEnMeta: conMetaDia.filter((d) => d.ventaCent >= d.metaCent!).length,
      diasConMeta: conMetaDia.length,
      mezclaMes,
      pedidosMes,
      ticketMesCent: pedidosMes > 0 ? Math.round(totalOrigen / pedidosMes) : null,
      operacion,
      rappi7: r
        ? { pedidos: r.pedidos, disponibilidad: r.disponibilidad, cocina: r.cocina, reclamos: r.reclamos }
        : null,
      insignias: insignias.slice(0, 4),
      usaPlataforma: usa,
      urgencia,
    };
  });

  tarjetas.sort((a, b) => b.urgencia - a.urgencia || a.nombre.localeCompare(b.nombre, 'es'));
  const corte = [...cortes].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0]?.[0] ?? null;
  return {
    hoy: e.hoy,
    corteSegundo: corte,
    ventaHoyCent: hoyTotal,
    cambioHoy: div(hoyComp - baseComp, baseComp),
    ventaMesCent: mesTotal,
    metaMesCent: conMeta ? metaTotal : null,
    avanceMes: conMeta && metaTotal > 0 ? mesConMeta / metaTotal : null,
    ritmo: div(ritmoVenta, ritmoMeta),
    esperadoMes: conMeta && metaTotal > 0 && ritmoMeta > 0 ? ritmoMeta / metaTotal : null,
    alertas: tarjetas.reduce((s, t) => s + (t.urgencia > 0 ? 1 : 0), 0),
    sinPlataforma: tarjetas.filter((t) => !t.usaPlataforma).length,
    tarjetas,
  };
}

// ─── Rendimiento del periodo ─────────────────────────────────────────────────────────────────────────────────────

const ORIGENES: Origen[] = ['mostrador', 'app', 'rappi', 'desconocido'];

export function armarRendimiento(e: EntradaVista, periodo: Periodo): Rendimiento {
  const ix = indices(e);
  const conRappi = new Set(e.conRappi);
  const dias = diasEntre(periodo.desde, periodo.hasta);
  const costeo = new Map<number, CosteoMes>();
  // Margen: el mes del periodo; si aún no se calcula, el último mes que haya (se dice en la fuente).
  for (const c of [...e.costeo].sort((a, b) => a.mes.localeCompare(b.mes)))
    if (c.mes <= primeroDe(periodo.hasta) && c.margen !== null) costeo.set(c.company_id, c);

  // Solo crece contra el periodo anterior la que ya había abierto cuando empezó; las demás van sin cambio.
  const comparable = (id: number) => abiertaDesde(configDe(id), periodo.anteriorDesde);

  const filas = e.sucursales.map((s): FilaRendimiento => {
    const v = sumaVenta(ix, s.companyId, periodo.desde, periodo.hasta);
    const ant = sumaVenta(ix, s.companyId, periodo.anteriorDesde, periodo.anteriorHasta);
    const porOrigen: Partial<Record<Origen, number>> = {};
    let pedidosRappi = 0;
    for (const [f, x] of ix.venta.get(s.companyId) ?? [])
      if (f >= periodo.desde && f <= periodo.hasta) {
        for (const o of ORIGENES) {
          const c = Number(x.origenes[o]?.venta_cent ?? 0);
          if (c) porOrigen[o] = (porOrigen[o] ?? 0) + c;
        }
        pedidosRappi += Number(x.origenes.rappi?.pedidos ?? 0);
      }
    const mezcla: Partial<Record<Origen, number>> = {};
    for (const [o, c] of Object.entries(porOrigen) as [Origen, number][])
      if (v.venta > 0) mezcla[o] = c / v.venta;
    const metaCent = sumaMeta(ix, s.companyId, periodo.desde, periodo.hasta);
    const op = ix.oper.get(s.companyId);
    const usa = usaPlataforma(op?.ultimoRegistro ?? null, sumarDias(periodo.hasta, 1));
    const r = rappiDe(ix, s.companyId, periodo.desde, periodo.hasta, conRappi.has(s.companyId));
    const enPeriodo = (d: string) => d >= periodo.desde && d <= periodo.hasta;
    return {
      ...s,
      ventaCent: v.venta,
      ventaAnteriorCent: ant.venta,
      crecimiento: ant.venta > 0 && comparable(s.companyId) ? (v.venta - ant.venta) / ant.venta : null,
      pedidos: v.pedidos,
      ticketCent: v.pedidos > 0 ? Math.round(v.venta / v.pedidos) : null,
      mezcla,
      ventaRappiCent: porOrigen.rappi ?? 0,
      pedidosRappi,
      metaCent,
      cumplimiento: metaCent ? v.venta / metaCent : null,
      margen: costeo.get(s.companyId)?.margen ?? null,
      rappi: r
        ? {
            pedidos: r.pedidos,
            disponibilidad: r.disponibilidad,
            cocina: r.cocina,
            reclamos: r.reclamos,
            rechazos: r.rechazos,
            espera: r.espera,
            apagados: r.apagados,
          }
        : null,
      usaPlataforma: usa,
      checklist: usa
        ? (op?.checklist ?? []).filter((c) => enPeriodo(c.dia)).reduce((a, c) => a + c.avance, 0) / dias
        : null,
      conteos: usa ? new Set((op?.conteos ?? []).filter(enPeriodo)).size / dias : null,
      diario: Array.from({ length: dias }, (_, i) => {
        const fecha = sumarDias(periodo.desde, i);
        return {
          fecha,
          ventaCent: ix.venta.get(s.companyId)?.get(fecha)?.venta ?? 0,
          metaCent: ix.metaDia.get(s.companyId)?.get(fecha) ?? null,
        };
      }),
    };
  });

  const t = filas.reduce(
    (a, f) => {
      a.ventaCent += f.ventaCent;
      a.ventaAnteriorCent += f.ventaAnteriorCent;
      if (comparable(f.companyId)) {
        a.comparableCent += f.ventaCent;
        a.baseCent += f.ventaAnteriorCent;
      } else a.sinBase++;
      a.pedidos += f.pedidos;
      if (f.metaCent !== null) a.metaCent = (a.metaCent ?? 0) + f.metaCent;
      for (const [o, x] of Object.entries(f.mezcla) as [Origen, number][])
        a.mezclaCent[o] = (a.mezclaCent[o] ?? 0) + x * f.ventaCent;
      return a;
    },
    {
      ventaCent: 0,
      ventaAnteriorCent: 0,
      comparableCent: 0,
      baseCent: 0,
      sinBase: 0,
      pedidos: 0,
      metaCent: null as number | null,
      mezclaCent: {} as Partial<Record<Origen, number>>,
    },
  );
  const metaDe = new Set(filas.filter((f) => f.metaCent !== null).map((f) => f.companyId));
  const ventaConMeta = filas.filter((f) => metaDe.has(f.companyId)).reduce((s, f) => s + f.ventaCent, 0);
  // Margen total: Σ margen ÷ Σ venta sin IVA no está aquí (solo el %); se pondera por venta como aproximación clara.
  const conMargen = filas.filter((f) => f.margen !== null);
  const ventaMargen = conMargen.reduce((s, f) => s + f.ventaCent, 0);
  return {
    periodo,
    filas: filas.sort((a, b) => b.ventaCent - a.ventaCent),
    total: {
      ventaCent: t.ventaCent,
      ventaAnteriorCent: t.ventaAnteriorCent,
      crecimiento: t.baseCent > 0 ? (t.comparableCent - t.baseCent) / t.baseCent : null,
      sinBase: t.sinBase,
      pedidos: t.pedidos,
      ticketCent: t.pedidos > 0 ? Math.round(t.ventaCent / t.pedidos) : null,
      mezcla: Object.fromEntries(
        Object.entries(t.mezclaCent).map(([o, c]) => [o, t.ventaCent > 0 ? (c as number) / t.ventaCent : 0]),
      ),
      ventaRappiCent: filas.reduce((x, f) => x + f.ventaRappiCent, 0),
      pedidosRappi: filas.reduce((x, f) => x + f.pedidosRappi, 0),
      metaCent: t.metaCent,
      cumplimiento: t.metaCent ? ventaConMeta / t.metaCent : null,
      margen:
        ventaMargen > 0 ? conMargen.reduce((s, f) => s + f.margen! * f.ventaCent, 0) / ventaMargen : null,
      // Día a día del grupo: Σ venta y Σ meta. La meta solo si todas la tienen ese día: la venta de todas contra
      // la meta de unas cuantas no se compara.
      diario: Array.from({ length: dias }, (_, i) => {
        const fecha = sumarDias(periodo.desde, i);
        let venta = 0;
        let meta = 0;
        let todas = filas.length > 0;
        for (const f of filas) {
          const d = f.diario[i];
          venta += d.ventaCent;
          if (d.metaCent === null) todas = false;
          else meta += d.metaCent;
        }
        return { fecha, ventaCent: venta, metaCent: todas ? meta : null };
      }),
    },
    hallazgos: armarHallazgos(e),
  };
}

// ─── Qué revisar ─────────────────────────────────────────────────────────────────────────────────────────────────

const RUTA = (id: number, seccion = '') => `/franquiciatarios/${id}${seccion ? `/${seccion}` : ''}`;

/**
 * Hallazgos con ventanas fijas (no dependen del periodo elegido): meta = mes en curso a ayer; Rappi = últimos 7 días
 * cerrados; checklist = hoy y ayer; margen = último mes calculado. Cada hallazgo agrupa sus sucursales una sola vez.
 */
export function armarHallazgos(e: EntradaVista): Hallazgo[] {
  const ix = indices(e);
  const ayer = sumarDias(e.hoy, -1);
  const mes = primeroDe(e.hoy);
  const desde7 = sumarDias(e.hoy, -7);
  const conRappi = new Set(e.conRappi);
  // Checklist y conteos van por día de operación (de 4:00 a 4:00): entre 00:00 y 4:00 «ayer» sigue siendo antier.
  const diaOp = e.diaOperacion ?? e.hoy;
  const ayerOp = sumarDias(diaOp, -1);
  const margenUltimo = new Map<number, CosteoMes>();
  for (const c of [...e.costeo].sort((a, b) => a.mes.localeCompare(b.mes)))
    if (c.margen !== null) margenUltimo.set(c.company_id, c);
  const lista: Hallazgo[] = [];
  const agregar = (
    h: Omit<Hallazgo, 'sucursales'>,
    filtro: (s: SucursalBase) => { dato?: string; seccion?: string } | null,
  ) => {
    const sucursales = e.sucursales.flatMap((s) => {
      const r = filtro(s);
      return r ? [{ ...s, href: RUTA(s.companyId, r.seccion), dato: r.dato }] : [];
    });
    if (sucursales.length) lista.push({ ...h, sucursales });
  };

  agregar(
    {
      id: 'meta',
      severidad: 'alta',
      titulo: 'Meta del mes en riesgo',
      detalle: `Van abajo del ${pct(UMBRALES.metaRitmo)} de la meta acumulada a ayer.`,
      fuente: 'Metas BI del mes y venta POS + Rappi',
    },
    (s) => {
      const meta = mes <= ayer ? sumaMeta(ix, s.companyId, mes, ayer) : null;
      if (!meta) return null;
      const r = sumaVenta(ix, s.companyId, mes, ayer).venta / meta;
      return r < UMBRALES.metaRitmo ? { dato: `${pct(r)} del ritmo`, seccion: 'pyl' } : null;
    },
  );
  agregar(
    {
      id: 'disponibilidad',
      severidad: 'alta',
      titulo: 'Rappi con poca disponibilidad',
      detalle: `Abierta en Rappi menos del ${pct(UMBRALES.disponibilidad)} del tiempo en los últimos 7 días.`,
      fuente: 'Nivel de servicio Rappi (portal)',
    },
    (s) => {
      const r = rappiDe(ix, s.companyId, desde7, ayer, conRappi.has(s.companyId));
      return r?.disponibilidad != null && r.disponibilidad < UMBRALES.disponibilidad
        ? { dato: pct(r.disponibilidad), seccion: 'servicio' }
        : null;
    },
  );
  agregar(
    {
      id: 'checklist-ayer',
      severidad: 'alta',
      titulo: 'Checklist de ayer sin terminar',
      detalle: 'Quedaron tareas sin registrar en el día de operación de ayer.',
      fuente: 'Checklist de la sucursal',
    },
    (s) => {
      const op = ix.oper.get(s.companyId);
      if (!op || !usaPlataforma(op.ultimoRegistro, diaOp)) return null;
      const d = op.checklist.find((c) => c.dia === ayerOp);
      if (d && d.avance >= 1) return null;
      return { dato: d ? `${pct(d.avance)} hecho` : 'sin registrar', seccion: 'checklist' };
    },
  );
  agregar(
    {
      id: 'checklist-hoy',
      severidad: 'media',
      titulo: 'Avisos abiertos en el checklist de hoy',
      detalle: 'Respuestas en «No» o incidencias que la gerencia tiene que atender.',
      fuente: 'Checklist de la sucursal',
    },
    (s) => {
      const op = ix.oper.get(s.companyId);
      return op?.hoy && op.hoy.avisos > 0 && usaPlataforma(op.ultimoRegistro, diaOp)
        ? { dato: `${op.hoy.avisos} ${op.hoy.avisos === 1 ? 'aviso' : 'avisos'}`, seccion: 'avisos' }
        : null;
    },
  );
  agregar(
    {
      id: 'conteo',
      severidad: 'media',
      titulo: 'Sin conteo de inventario ayer',
      detalle: 'No se registró el conteo diario (vasos, leche y café).',
      fuente: 'Conteos de la sucursal',
    },
    (s) => {
      const op = ix.oper.get(s.companyId);
      if (!op || !usaPlataforma(op.ultimoRegistro, diaOp)) return null;
      return op.conteos.includes(ayerOp) ? null : { dato: 'sin conteo', seccion: 'conteo' };
    },
  );
  agregar(
    {
      id: 'traspaso-transito',
      severidad: 'media',
      titulo: 'Traspasos con diferencias sin resolver',
      detalle: 'Llegó menos de lo enviado: la sucursal que envió marca si regresó o se perdió.',
      fuente: 'Traspasos entre sucursales',
    },
    (s) => {
      const n = ix.oper.get(s.companyId)?.traspasos?.transito ?? 0;
      return n > 0 ? { dato: `${n} ${n === 1 ? 'renglón' : 'renglones'}`, seccion: 'traspasos?vista=enviados' } : null;
    },
  );
  agregar(
    {
      id: 'traspaso-sin-recibir',
      severidad: 'media',
      titulo: 'Traspasos sin recibir',
      detalle: 'Se enviaron hace más de un día y la sucursal que recibe no los ha confirmado.',
      fuente: 'Traspasos entre sucursales',
    },
    (s) => {
      const n = ix.oper.get(s.companyId)?.traspasos?.sinRecibir ?? 0;
      return n > 0 ? { dato: `${n} por recibir`, seccion: 'traspasos' } : null;
    },
  );
  agregar(
    {
      id: 'bajo-meta',
      severidad: 'media',
      titulo: `Abajo de la meta diaria ${UMBRALES.diasBajoMeta} días seguidos o más`,
      detalle: 'Días cerrados con venta menor a la meta del día.',
      fuente: 'Metas BI diarias y venta POS + Rappi',
    },
    (s) => {
      const n = rachaBajoMeta(ix, s.companyId, e.hoy);
      return n >= UMBRALES.diasBajoMeta ? { dato: `${n} días`, seccion: 'ventas' } : null;
    },
  );
  agregar(
    {
      id: 'cocina',
      severidad: 'media',
      titulo: 'Cocina demorada en Rappi',
      detalle: `Más del ${pct(UMBRALES.cocina)} de los pedidos de Rappi salieron tarde de cocina (últimos 7 días).`,
      fuente: 'Nivel de servicio Rappi (portal)',
    },
    (s) => {
      const r = rappiDe(ix, s.companyId, desde7, ayer, conRappi.has(s.companyId));
      return r?.cocina != null && r.cocina > UMBRALES.cocina
        ? { dato: pct(r.cocina), seccion: 'servicio' }
        : null;
    },
  );
  agregar(
    {
      id: 'reclamos',
      severidad: 'media',
      titulo: 'Reclamos altos en Rappi',
      detalle: `Más de ${UMBRALES.reclamos * 100} reclamos por cada 100 pedidos (últimos 7 días).`,
      fuente: 'Nivel de servicio Rappi (portal)',
    },
    (s) => {
      const r = rappiDe(ix, s.companyId, desde7, ayer, conRappi.has(s.companyId));
      return r?.reclamos != null && r.reclamos > UMBRALES.reclamos
        ? { dato: pct(r.reclamos, 1), seccion: 'servicio' }
        : null;
    },
  );
  agregar(
    {
      id: 'apagados',
      severidad: 'media',
      titulo: 'Productos apagados solo en esa sucursal',
      detalle: 'Productos del menú de Rappi que las demás sí venden y aquí no se pueden pedir.',
      fuente: 'Menú de Rappi',
    },
    (s) => {
      const m = ix.menu.get(s.companyId);
      if (!m || !m.apagados.length) return null;
      const nombres = m.apagados.map((x) => x.nombre.replace(/\s+[\u3000-\u9fff].*$/u, '').trim());
      return {
        dato: nombres.length <= 2 ? nombres.join(', ') : `${nombres.length} productos`,
        seccion: 'servicio',
      };
    },
  );
  if (ix.apagadosMarca.length && e.conRappi.length)
    lista.push({
      id: 'apagados-marca',
      severidad: 'info',
      titulo: `${ix.apagadosMarca.length} ${ix.apagadosMarca.length === 1 ? 'producto apagado' : 'productos apagados'} en todas las tiendas de Rappi`,
      detalle: `Apagados a nivel marca: ${ix.apagadosMarca
        .map((x) => x.nombre.replace(/\s+[\u3000-\u9fff].*$/u, '').trim())
        .join(', ')}.`,
      fuente: 'Menú de Rappi',
      sucursales: [],
    });
  agregar(
    {
      id: 'margen',
      severidad: 'media',
      titulo: 'Margen bruto bajo',
      detalle: `Margen menor al ${pct(UMBRALES.margen)} con el costeo y los precios de la sucursal.`,
      fuente: 'Costeo mensual por sucursal',
    },
    (s) => {
      const c = margenUltimo.get(s.companyId);
      return c?.margen != null && c.margen < UMBRALES.margen
        ? { dato: pct(c.margen, 1), seccion: 'pyl' }
        : null;
    },
  );
  agregar(
    {
      id: 'plataforma',
      severidad: 'info',
      titulo: 'Todavía no usan la plataforma',
      detalle: `Sin checklist ni conteos en los últimos ${UMBRALES.diasPlataforma} días: su operación no se puede medir.`,
      fuente: 'Checklist y conteos',
    },
    (s) => (usaPlataforma(ix.oper.get(s.companyId)?.ultimoRegistro ?? null, diaOp) ? null : {}),
  );
  const orden = { alta: 0, media: 1, info: 2 };
  return lista.sort(
    (a, b) => orden[a.severidad] - orden[b.severidad] || b.sucursales.length - a.sucursales.length,
  );
}

// ─── Comparativa ─────────────────────────────────────────────────────────────────────────────────────────────────

const MIN_PEDIDOS_RAPPI = 20;

export function armarComparativa(e: EntradaVista, periodo: Periodo): Comparativa {
  const { filas } = armarRendimiento(e, periodo);
  const total = filas.length;
  const ranking = (
    r: Omit<Ranking, 'filas' | 'todas' | 'conDatos' | 'total' | 'sinDatos'>,
    valor: (f: FilaRendimiento) => number | null,
    texto: (v: number, f: FilaRendimiento) => string,
    detalle?: (f: FilaRendimiento) => string | undefined,
    desempate?: (f: FilaRendimiento) => number,
  ): Ranking => {
    const con = filas.filter((f) => valor(f) !== null);
    const signo = r.orden === 'mayor' ? -1 : 1;
    const ordenadas = con
      .map((f) => ({ f, v: valor(f)! }))
      .sort(
        (a, b) =>
          signo * (a.v - b.v) ||
          (desempate ? desempate(a.f) - desempate(b.f) : 0) ||
          a.f.nombre.localeCompare(b.f.nombre, 'es'),
      );
    const todas: FilaRanking[] = ordenadas.map(({ f, v }) => ({
      companyId: f.companyId,
      nombre: f.nombre,
      ubicacion: f.ubicacion,
      valor: v,
      texto: texto(v, f),
      detalle: detalle?.(f),
      desempate: desempate?.(f),
    }));
    const sinDatos = filas.filter((f) => valor(f) === null).map((f) => f.nombre);
    return {
      ...r,
      filas: todas.slice(0, 5),
      todas,
      conDatos: con.length,
      total,
      sinDatos,
      aviso:
        r.aviso ??
        (con.length < 3 && con.length < total
          ? `Solo ${con.length} de ${total} ${con.length === 1 ? 'tiene' : 'tienen'} ${r.textos ? 'periodo anterior completo para comparar' : 'datos en el periodo'}.`
          : undefined),
    };
  };
  const signo = (x: number) => `${x >= 0 ? '+' : '−'}${pct(Math.abs(x), 1)}`;

  const rankings: Ranking[] = [
    ranking(
      {
        id: 'ventas',
        titulo: 'Top 5 en ventas',
        criterio: 'Venta del periodo (POS + Rappi neto)',
        fuente: 'Ventas del POS y portal de Rappi',
        orden: 'mayor',
      },
      (f) => (f.ventaCent > 0 ? f.ventaCent : null),
      (v) => pesos(v),
      (f) => `${f.pedidos.toLocaleString('es-MX')} pedidos`,
    ),
    ranking(
      {
        id: 'tiempos',
        titulo: 'Top 5 en tiempos',
        criterio: 'Menor % de pedidos con cocina demorada; empata la menor espera del repartidor',
        fuente: `Nivel de servicio Rappi (solo Rappi; mínimo ${MIN_PEDIDOS_RAPPI} pedidos)`,
        orden: 'menor',
        aviso: 'El POS no registra tiempos de preparación: este ranking es solo de pedidos de Rappi.',
      },
      (f) =>
        f.rappi && f.rappi.cocina !== null && f.rappi.pedidos >= MIN_PEDIDOS_RAPPI ? f.rappi.cocina : null,
      (v) => `${pct(v, 1)} demorados`,
      (f) => (f.rappi?.espera != null ? `Espera del repartidor ${f.rappi.espera.toFixed(1)} min` : undefined),
      (f) => f.rappi?.espera ?? Number.POSITIVE_INFINITY,
    ),
    ranking(
      {
        id: 'checklist',
        titulo: 'Top 5 en checklist',
        criterio: 'Avance promedio del checklist por día del periodo (día sin checklist = 0)',
        fuente: 'Checklist de la sucursal (solo las que usan la plataforma)',
        orden: 'mayor',
      },
      (f) => f.checklist,
      (v) => `${pct(v)} de avance`,
    ),
    ranking(
      {
        id: 'ventas-rappi',
        titulo: 'Top 5 en ventas Rappi',
        criterio: 'Venta neta del periodo en Rappi (tienda normal + Turbo)',
        fuente: 'Portal de Rappi (solo sucursales con tienda)',
        orden: 'mayor',
      },
      (f) => (f.ventaRappiCent > 0 ? f.ventaRappiCent : null),
      (v) => pesos(v),
      (f) =>
        `${f.pedidosRappi.toLocaleString('es-MX')} pedidos · ${pct(f.ventaCent > 0 ? f.ventaRappiCent / f.ventaCent : 0)} de su venta`,
    ),
    ranking(
      {
        id: 'meta',
        titulo: 'Avance contra la meta',
        criterio: 'Venta del periodo ÷ meta del periodo',
        fuente: 'Metas BI diarias',
        orden: 'mayor',
      },
      (f) => f.cumplimiento,
      (v) => pct(v),
      (f) => (f.metaCent !== null ? `Meta ${pesos(f.metaCent)}` : undefined),
    ),
    ranking(
      {
        id: 'margen',
        titulo: 'Margen bruto',
        criterio: 'Margen con el costeo y los precios de la sucursal',
        fuente: 'Costeo mensual por sucursal',
        orden: 'mayor',
      },
      (f) => f.margen,
      (v) => pct(v, 1),
    ),
    ranking(
      {
        id: 'rappi',
        titulo: 'Salud en Rappi',
        criterio: 'Mayor tiempo abierta en Rappi; empatan menos reclamos',
        fuente: 'Nivel de servicio Rappi (portal)',
        orden: 'mayor',
      },
      (f) => f.rappi?.disponibilidad ?? null,
      (v) => `${pct(v, 1)} abierta`,
      (f) => (f.rappi?.reclamos != null ? `${pct(f.rappi.reclamos, 1)} reclamos` : undefined),
      (f) => f.rappi?.reclamos ?? Number.POSITIVE_INFINITY,
    ),
    ranking(
      {
        id: 'ticket',
        titulo: 'Ticket promedio',
        criterio: 'Venta ÷ pedidos del periodo',
        fuente: 'Ventas del POS y portal de Rappi',
        orden: 'mayor',
      },
      (f) => f.ticketCent,
      (v) => pesos(v),
      (f) => (f.crecimiento !== null ? `Venta ${signo(f.crecimiento)} vs periodo anterior` : undefined),
    ),
    ranking(
      {
        id: 'crecimiento',
        titulo: 'Crecimiento',
        criterio: 'Venta contra el periodo anterior de la misma duración',
        fuente: 'Ventas del POS y portal de Rappi',
        orden: 'mayor',
        textos: { con: 'con periodo anterior completo', sin: 'Sin periodo anterior completo' },
      },
      (f) => f.crecimiento,
      (v) => signo(v),
      (f) => `${pesos(f.ventaCent)} vs ${pesos(f.ventaAnteriorCent)}`,
    ),
  ];

  // Puntaje general: en cada ranking con 2+ sucursales con datos, la primera vale 1 y la última 0; se promedia.
  // Tiempos, checklist e inventario solo cuentan para quien tiene datos (no castigan a las que no usan la plataforma).
  const acumulado = new Map<number, { suma: number; n: number; primeros: number }>();
  for (const r of rankings) {
    if (r.todas.length < 2) continue;
    // Empates: el mismo valor ocupa el mismo lugar (el promedio de las posiciones que comparten).
    const n = r.todas.length;
    const lugar: number[] = [];
    for (let k = 0; k < n;) {
      let j = k;
      // Empate = mismo valor y misma clave de desempate (como en la tarjeta del ranking).
      while (
        j + 1 < n &&
        r.todas[j + 1].valor === r.todas[k].valor &&
        r.todas[j + 1].desempate === r.todas[k].desempate
      )
        j++;
      for (let m = k; m <= j; m++) lugar[m] = (k + j) / 2;
      k = j + 1;
    }
    r.todas.forEach((x, k) => {
      const a = acumulado.get(x.companyId) ?? { suma: 0, n: 0, primeros: 0 };
      a.suma += 1 - lugar[k] / (n - 1);
      a.n++;
      if (lugar[k] === lugar[0]) a.primeros++;
      acumulado.set(x.companyId, a);
    });
  }
  const general = filas
    .filter((f) => acumulado.has(f.companyId))
    .map((f) => {
      const a = acumulado.get(f.companyId)!;
      return {
        companyId: f.companyId,
        nombre: f.nombre,
        ubicacion: f.ubicacion,
        puntaje: a.suma / a.n,
        rankings: a.n,
        primeros: a.primeros,
      };
    })
    .sort((a, b) => b.puntaje - a.puntaje || a.nombre.localeCompare(b.nombre, 'es'));
  return { periodo, rankings, filas, general };
}
