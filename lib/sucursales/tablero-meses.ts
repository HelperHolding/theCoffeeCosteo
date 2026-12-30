import { abiertaDesde, type ConfigSucursal } from './config';
import type { FiltroOrigen } from './metricas';
import type { Origen } from './normalizar';
import { sumarDias } from './tiempo';

/**
 * Venta por mes del Tablero de México y de los de ciudad (docs/sucursales/16, migración 144): un año completo, mes por
 * mes, con las vistas de Zoho Analytics que no estaban en la plataforma. La base suma; aquí se arma la respuesta de la
 * ruta y, en el navegador, las cifras con el filtro de origen.
 */

/** Primer mes con historial del POS. */
export const MESES_DESDE = '2025-10';
/** Desde este mes el Rappi sale de su portal; antes, de Zoho Analytics. */
export const RAPPI_PORTAL_DESDE = '2026-10';
export const GRUPOS = ['Bebida', 'Comida', 'Combo', 'Merch', 'Otros'] as const;
export type Grupo = (typeof GRUPOS)[number];

/** Filas compactas de la RPC. */
export interface RpcMeses {
  /** Última vez que se guardaron los meses cerrados. */
  guardado_en: string | null;
  /** [sucursal, 'AAAA-MM', origen, pedidos, venta, días con venta] */
  meses: [number, string, Origen, number, number, number][];
  /** ['AAAA-MM', origen, día de la semana (0 = domingo), pedidos, venta], sin el día en curso. */
  semana: [string, Origen, number, number, number][];
  /** ['AAAA-MM', origen, grupo, líneas, importe] */
  grupos: [string, Origen, string, number, number][];
  /**
   * [ventana, sucursal, origen, pedidos, venta] del mes en curso: `cerrado`, todos sus días cerrados; `actual`, los que se
   * comparan con los mismos días del mes anterior (`previo`) y del año pasado (`anio`).
   */
  al_dia: ['cerrado' | 'actual' | 'previo' | 'anio', number, Origen, number, number][];
  /** [sucursal, 'AAAA-MM', meta del mes, meta hasta el último día cerrado] */
  metas: [number, string, number, number | null][];
}

export interface TableroMeses {
  generadoEn: string;
  guardadoEn: string | null;
  anio: number;
  /** Años que se pueden elegir. */
  anios: number[];
  hoy: string;
  /** Último día cerrado en todas las sucursales. */
  corte: string;
  sucursales: { companyId: number; nombre: string; ciudad: string; apertura: string | null }[];
  meses: RpcMeses['meses'];
  semana: RpcMeses['semana'];
  grupos: RpcMeses['grupos'];
  alDia: RpcMeses['al_dia'];
  metas: RpcMeses['metas'];
}

export const aniosDisponibles = (hoy: string) => {
  const primero = Number(MESES_DESDE.slice(0, 4));
  return Array.from({ length: Number(hoy.slice(0, 4)) - primero + 1 }, (_, i) => primero + i);
};

/** `?anio=` de la consulta; sin él, el año en curso. */
export function leerAnio(q: URLSearchParams, hoy: string): number | { error: string } {
  const t = q.get('anio');
  if (t === null) return Number(hoy.slice(0, 4));
  const anios = aniosDisponibles(hoy);
  const n = Number(t);
  return anios.includes(n) ? n : { error: `Elige un año de ${anios[0]} a ${anios.at(-1)}.` };
}

export function armarMeses(
  rpc: RpcMeses,
  c: { anio: number; hoy: string; corte: string; generadoEn: string },
  sucursales: ConfigSucursal[],
): TableroMeses {
  return {
    generadoEn: c.generadoEn,
    guardadoEn: rpc.guardado_en,
    anio: c.anio,
    anios: aniosDisponibles(c.hoy),
    hoy: c.hoy,
    corte: c.corte,
    sucursales: sucursales.map((s) => ({
      companyId: s.companyId,
      nombre: s.nombre,
      ciudad: s.ciudad,
      apertura: s.apertura ?? null,
    })),
    meses: rpc.meses,
    semana: rpc.semana,
    grupos: rpc.grupos,
    alDia: rpc.al_dia,
    metas: rpc.metas,
  };
}

// ——— Cálculo en pantalla ———

export interface Suma {
  pedidos: number;
  venta: number;
}
export interface Mes {
  mes: string;
  /** Mes en curso: su cambio compara solo días cerrados. */
  abierto: boolean;
  por: Partial<Record<Origen, number>>;
  pedidosPor: Partial<Record<Origen, number>>;
  venta: number;
  pedidos: number;
  ticket: number | null;
  sucursales: number;
  /** Cambio contra el mes anterior y contra el mismo mes del año pasado, solo con las que ya abrían en los dos. */
  cambio: Cambios | null;
  cambioAnio: Cambios | null;
  grupos: Partial<Record<Grupo, number>>;
  /** Solo sin filtro de origen: la meta es de toda la venta. `comparada` es la venta de las sucursales con meta. */
  meta: { venta: number; comparada: number; avance: number; alCorte: number | null } | null;
}
export interface Cambios {
  venta: number;
  pedidos: number | null;
  ticket: number | null;
}
export interface FilaSucursal {
  companyId: number;
  nombre: string;
  ciudad: string;
  total: number;
  pedidos: number;
  /** Venta por mes, en el orden de `meses`; null = sin venta ese mes. */
  porMes: (number | null)[];
}
export interface DiaSemana {
  /** 0 = lunes … 6 = domingo. */
  dia: number;
  venta: number;
  pedidos: number;
  /** Cuántos de esos días hay en los meses que se ven. */
  dias: number;
}

const pasa = (o: Origen, f: FiltroOrigen) => f === 'todos' || o === f;
const mas = (a: Suma | undefined, pedidos: number, venta: number): Suma => ({
  pedidos: (a?.pedidos ?? 0) + pedidos,
  venta: (a?.venta ?? 0) + venta,
});
export const mesAnterior = (mes: string) => sumarDias(`${mes}-01`, -1).slice(0, 7);
export const mesDelAnioPasado = (mes: string) => `${Number(mes.slice(0, 4)) - 1}${mes.slice(4)}`;
const finDeMes = (mes: string) => {
  const [a, m] = mes.split('-').map(Number);
  return new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10);
};

/** Los meses del año con historial, hasta el que corre. */
export function mesesDelAnio(anio: number, hoy: string) {
  return Array.from({ length: 12 }, (_, i) => `${anio}-${String(i + 1).padStart(2, '0')}`).filter(
    (m) => m >= MESES_DESDE && m <= hoy.slice(0, 7),
  );
}

/**
 * Cambio entre dos lecturas por sucursal, solo con las que ya abrían al empezar la base y tienen venta en ella.
 * `aMedias` quita las que en ese mes apenas empezaban con el origen filtrado (p. ej. Rappi desde el día 25).
 */
function cambiosDe(
  actual: Map<number, Suma> | undefined,
  base: Map<number, Suma> | undefined,
  desdeBase: string,
  sucursales: TableroMeses['sucursales'],
  aMedias: (companyId: number) => boolean,
): Cambios | null {
  if (!base) return null;
  let a: Suma = { pedidos: 0, venta: 0 };
  let b: Suma = { pedidos: 0, venta: 0 };
  for (const s of sucursales) {
    const x = base.get(s.companyId);
    if (!x || x.venta <= 0 || aMedias(s.companyId)) continue;
    if (!abiertaDesde({ apertura: s.apertura ?? undefined } as ConfigSucursal, desdeBase)) continue;
    const y = actual?.get(s.companyId);
    a = mas(a, y?.pedidos ?? 0, y?.venta ?? 0);
    b = mas(b, x.pedidos, x.venta);
  }
  if (b.venta <= 0) return null;
  const ticket = (s: Suma) => (s.pedidos ? s.venta / s.pedidos : null);
  const ta = ticket(a);
  const tb = ticket(b);
  return {
    venta: a.venta / b.venta - 1,
    pedidos: b.pedidos ? a.pedidos / b.pedidos - 1 : null,
    ticket: ta !== null && tb ? ta / tb - 1 : null,
  };
}

export function calcularMeses(d: TableroMeses, f: FiltroOrigen) {
  const lista = mesesDelAnio(d.anio, d.hoy);
  const porMes = new Map<string, Map<number, Suma>>();
  const origenes = new Map<string, Partial<Record<Origen, Suma>>>();
  for (const [c, mes, o, pedidos, venta] of d.meses) {
    if (!pasa(o, f)) continue;
    const m = porMes.get(mes) ?? new Map<number, Suma>();
    m.set(c, mas(m.get(c), pedidos, venta));
    porMes.set(mes, m);
    const x = origenes.get(mes) ?? {};
    x[o] = mas(x[o], pedidos, venta);
    origenes.set(mes, x);
  }
  // Con un origen elegido: el primer mes en que cada sucursal lo tuvo. El primero de la lectura no dice cuándo empezó.
  const inicio = d.meses.reduce((a, x) => (x[1] < a ? x[1] : a), '9999-12');
  const empezo = new Map<number, string>();
  if (f !== 'todos')
    for (const [c, m, o, pedidos] of d.meses)
      if (o === f && pedidos > 0 && m < (empezo.get(c) ?? '9999-12')) empezo.set(c, m);
  const aMedias = (base: string) => (c: number) => base > inicio && empezo.get(c) === base;
  const ventanas = new Map<string, Map<number, Suma>>();
  for (const [clave, c, o, pedidos, venta] of d.alDia) {
    if (!pasa(o, f)) continue;
    const m = ventanas.get(clave) ?? new Map<number, Suma>();
    m.set(c, mas(m.get(c), pedidos, venta));
    ventanas.set(clave, m);
  }
  const grupos = new Map<string, Partial<Record<Grupo, number>>>();
  for (const [mes, o, grupo, , importe] of d.grupos) {
    if (!pasa(o, f)) continue;
    const g = (GRUPOS as readonly string[]).includes(grupo) ? (grupo as Grupo) : 'Otros';
    const x = grupos.get(mes) ?? {};
    x[g] = (x[g] ?? 0) + importe;
    grupos.set(mes, x);
  }

  const mesHoy = d.hoy.slice(0, 7);
  // El primer día del mes aún no hay días cerrados: el mes en curso va sin cambio.
  const hayCerrados = d.corte.slice(0, 7) === mesHoy;
  const meses: Mes[] = lista.map((mes) => {
    const abierto = mes === mesHoy;
    const actual = porMes.get(mes);
    const x = origenes.get(mes) ?? {};
    const t = Object.values(x).reduce<Suma>((a, s) => mas(a, s.pedidos, s.venta), { pedidos: 0, venta: 0 });
    const previo = mesAnterior(mes);
    const pasado = mesDelAnioPasado(mes);
    const cambio = (base: string, ventana: 'previo' | 'anio') =>
      abierto
        ? hayCerrados
          ? cambiosDe(
              ventanas.get('actual'),
              ventanas.get(ventana),
              `${base}-01`,
              d.sucursales,
              aMedias(base),
            )
          : null
        : cambiosDe(actual, porMes.get(base), `${base}-01`, d.sucursales, aMedias(base));
    let meta: Mes['meta'] = null;
    if (f === 'todos') {
      const m = d.metas.filter((y) => y[1] === mes);
      const total = m.reduce((a, y) => a + y[2], 0);
      if (total > 0) {
        const comparada = m.reduce((a, y) => a + (actual?.get(y[0])?.venta ?? 0), 0);
        // Hasta el último día cerrado: la venta de esos días contra la meta repartida por día.
        const metaCorte = m.reduce((a, y) => a + (y[3] ?? 0), 0);
        const cerrada = m.reduce((a, y) => a + (ventanas.get('cerrado')?.get(y[0])?.venta ?? 0), 0);
        meta = {
          venta: total,
          comparada,
          avance: comparada / total,
          alCorte: abierto && hayCerrados && metaCorte > 0 ? cerrada / metaCorte : null,
        };
      }
    }
    return {
      mes,
      abierto,
      por: Object.fromEntries(Object.entries(x).map(([o, s]) => [o, s.venta])),
      pedidosPor: Object.fromEntries(Object.entries(x).map(([o, s]) => [o, s.pedidos])),
      venta: t.venta,
      pedidos: t.pedidos,
      ticket: t.pedidos ? t.venta / t.pedidos : null,
      sucursales: [...(actual?.values() ?? [])].filter((s) => s.pedidos > 0).length,
      cambio: cambio(previo, 'previo'),
      cambioAnio: cambio(pasado, 'anio'),
      grupos: grupos.get(mes) ?? {},
      meta,
    };
  });

  const total = meses.reduce<Suma>((a, m) => mas(a, m.pedidos, m.venta), { pedidos: 0, venta: 0 });
  const cerrados = meses.filter((m) => !m.abierto);
  const sucursales: FilaSucursal[] = d.sucursales
    .map((s) => {
      const celdas = lista.map((mes) => porMes.get(mes)?.get(s.companyId) ?? null);
      return {
        companyId: s.companyId,
        nombre: s.nombre,
        ciudad: s.ciudad,
        total: celdas.reduce((a, x) => a + (x?.venta ?? 0), 0),
        pedidos: celdas.reduce((a, x) => a + (x?.pedidos ?? 0), 0),
        porMes: celdas.map((x) => (x && x.pedidos > 0 ? x.venta : null)),
      };
    })
    .filter((s) => s.pedidos > 0)
    .sort((a, b) => b.total - a.total || a.nombre.localeCompare(b.nombre, 'es'));

  // Días de la semana: cuántos lunes, martes… cerrados hay en los meses que se ven, para el promedio.
  const cuantos = Array<number>(7).fill(0);
  if (lista.length) {
    const fin = finDeMes(lista.at(-1)!);
    const ultimo = fin < d.hoy ? fin : sumarDias(d.hoy, -1);
    for (let x = `${lista[0]}-01`; x <= ultimo; x = sumarDias(x, 1))
      cuantos[(new Date(`${x}T12:00:00Z`).getUTCDay() + 6) % 7]++;
  }
  const semana: DiaSemana[] = cuantos.map((dias, dia) => ({ dia, dias, venta: 0, pedidos: 0 }));
  for (const [mes, o, dow, pedidos, venta] of d.semana) {
    if (!pasa(o, f) || !lista.includes(mes)) continue;
    const s = semana[(dow + 6) % 7];
    s.venta += venta;
    s.pedidos += pedidos;
  }

  return {
    meses,
    total,
    /** Promedio de los meses cerrados; null si todavía no hay ninguno. */
    promedio: cerrados.length ? cerrados.reduce((a, m) => a + m.venta, 0) / cerrados.length : null,
    mejor: meses.reduce<Mes | null>((a, m) => (m.venta > (a?.venta ?? 0) ? m : a), null),
    sucursales,
    semana,
    gruposTotal: GRUPOS.map((g) => ({ grupo: g, venta: meses.reduce((a, m) => a + (m.grupos[g] ?? 0), 0) })),
    /** El usuario recibe metas de este año (la base solo las manda con acceso al BI), con cualquier origen. */
    conMeta: d.metas.length > 0,
    /** Los meses cerrados se guardan cada madrugada: más de 30 h es que no corrió. */
    atrasado: !d.guardadoEn || Date.parse(d.generadoEn) - Date.parse(d.guardadoEn) > 30 * 3_600_000,
    /** Hay Rappi de antes de su portal: sale de Zoho Analytics. */
    rappiZoho: pasa('rappi', f) && meses.some((m) => m.mes < RAPPI_PORTAL_DESDE && (m.por.rappi ?? 0) > 0),
  };
}
export type CalculoMeses = ReturnType<typeof calcularMeses>;
