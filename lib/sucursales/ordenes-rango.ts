/**
 * Órdenes de varios días (Tablero de México). La API del POS no alcanza a dar una semana de todas las sucursales en una
 * sola lectura (el 23-dic fallaron 50 de 92 por tiempo; un día completo tarda ~14 s), así que la pantalla pide un día
 * por petición y aquí se juntan: los totales son la suma de los días y cada página sale de un solo día. Puro.
 */
import { POR_PAGINA_ORDENES, type RespuestaOrdenes, type ResumenOrdenes } from './ordenes';
import { diasEntre, sumarDias } from './tiempo';

export const DIAS_MAXIMOS_ORDENES = 62;
/** Con cualquier número de sucursales siempre se puede ver una semana. */
const DIAS_MINIMOS = 7;
/** Lecturas de un día de una sucursal por consulta (~100 s con las 4 simultáneas que permite el proveedor). */
const LECTURAS_MAXIMAS = 700;

/** Días que se pueden pedir de una vez con ese número de sucursales. */
export const diasPermitidos = (sucursales: number) =>
  Math.min(
    DIAS_MAXIMOS_ORDENES,
    Math.max(DIAS_MINIMOS, Math.floor(LECTURAS_MAXIMAS / Math.max(1, sucursales))),
  );

/** Sucursales con las que cabe un rango de tantos días. */
export const sucursalesPermitidas = (dias: number) => Math.max(1, Math.floor(LECTURAS_MAXIMAS / dias));

/** Días que se piden a la vez: con pocas sucursales varios, con muchas uno (el proveedor atiende 4 lecturas). */
export const diasSimultaneos = (sucursales: number) => Math.min(4, Math.max(1, Math.floor(8 / sucursales)));

/** Del más reciente al más antiguo, como la tabla. */
export const diasDelRango = (inicio: string, fin: string) =>
  Array.from({ length: diasEntre(inicio, fin) + 1 }, (_, i) => sumarDias(fin, -i));

/** Las del POS de The Coffee México y las de Rappi: la lista del filtro no depende de lo que haya cargado. */
export const FORMAS_CONOCIDAS = [
  'APP - CARD',
  'APP - WALLET',
  'CONTINGENCY - CARD',
  'CONTINGENCY - MONEY',
  'RAPPI',
  'RAPPI TURBO',
  'TABLET - CARD',
];

export interface OrdenesJuntas {
  total: number;
  paginas: number;
  resumen: ResumenOrdenes;
  /** Sucursales con órdenes en el rango. */
  sucursales: number;
  formas: string[];
  /** Avisos de lectura: el día y las sucursales. */
  conError: { fecha: string; sucursales: string[] }[];
  incompletas: { fecha: string; sucursales: string[] }[];
}

export function juntarOrdenes(dias: RespuestaOrdenes[]): OrdenesJuntas {
  const resumen: ResumenOrdenes = {
    ordenes: 0,
    listaCent: 0,
    descuentoCent: 0,
    cobradoCent: 0,
    voucherCent: 0,
    porCobrarCent: 0,
    sinLista: 0,
  };
  for (const d of dias)
    for (const k of Object.keys(resumen) as (keyof ResumenOrdenes)[]) resumen[k] += d.resumen[k];
  const total = dias.reduce((s, d) => s + d.total, 0);
  const avisos = (k: 'conError' | 'incompletas') =>
    dias.filter((d) => d.lectura[k].length).map((d) => ({ fecha: d.fecha, sucursales: d.lectura[k] }));
  return {
    total,
    paginas: Math.max(
      1,
      dias.reduce((s, d) => s + (d.total ? d.paginas : 0), 0),
    ),
    resumen,
    sucursales: new Set(dias.flatMap((d) => d.sucursales.map((s) => s.companyId))).size,
    formas: [...new Set(dias.flatMap((d) => d.formas))].sort(),
    conError: avisos('conError'),
    incompletas: avisos('incompletas'),
  };
}

/**
 * Hasta qué orden leer las páginas que siguen a la primera: una orden que entre mientras tanto no las recorre. Sin
 * órdenes de una fuente en la primera página va 0 (ninguna).
 */
export const anclaDe = (d: Pick<RespuestaOrdenes, 'hastaId' | 'hastaRappi'>) =>
  `&hastaId=${d.hastaId ?? 0}&hastaRappi=${d.hastaRappi ?? 0}`;

/** Página del rango → el día y la página de ese día. `antes`: órdenes de las páginas anteriores. */
export function ubicarPagina(dias: RespuestaOrdenes[], pagina: number) {
  let quedan = Math.max(1, pagina);
  let antes = 0;
  for (const d of dias) {
    if (!d.total) continue;
    if (quedan <= d.paginas)
      return {
        fecha: d.fecha,
        pagina: quedan,
        antes: antes + (quedan - 1) * POR_PAGINA_ORDENES,
      };
    quedan -= d.paginas;
    antes += d.total;
  }
  return null;
}
