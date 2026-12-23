import {
  ErrorFormato,
  type Celda,
  type Hoja,
  type LibroCrudo,
  type LibroRh,
  type Persona,
  type Problema,
  type SucursalPlantilla,
  type Turno,
} from './tipos';

/**
 * Normalización de los Sheets de RH (docs/rh/01-ANALISIS-SHEETS.md §1 y §3). Todo es puro:
 * - Columnas por ENCABEZADO, nunca por letra: mover una columna en el Sheet no rompe el tablero.
 * - Quita espacios sobrantes («BARISTA », «HP FORUM ») y unifica mayúsculas y acentos para comparar.
 * - Salta filas separadoras (sin nombre ni estatus) y los renglones «VACANTE».
 * - Marca problemas de captura para el panel de calidad; las cifras no los inventan ni los corrigen.
 */

const sinAcentos = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
/** Clave de comparación: sin acentos, sin espacios sobrantes, en mayúsculas. */
export const clave = (v: Celda) => sinAcentos(texto(v)).replace(/\s+/g, ' ').toUpperCase();
const texto = (v: Celda) => (v === null || v === undefined || typeof v === 'boolean' ? '' : String(v)).trim();
const numero = (v: Celda): number | null => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v !== 'string' || !v.trim()) return null;
  const n = Number(v.replace(/[$,\s]/g, ''));
  return Number.isFinite(n) ? n : null;
};

/** Nombres de sucursal que el P.E. escribe distinto que la Plantilla. */
const ALIAS: Record<string, string> = { 'CHAPULTEPEC 67': 'CHAPU 67' };

const iso = (d: Date) => d.toISOString().slice(0, 10);
/** Fecha de Sheets: número serial (días desde 1899-12-30), «dd/mm/aaaa» o ISO. null si vacía; undefined si inválida. */
export function fecha(v: Celda): string | null | undefined {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number') {
    if (v < 20000 || v > 80000) return undefined;
    return iso(new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 864e5));
  }
  const s = texto(v);
  if (!s) return null;
  let m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s);
  if (m) {
    const d = new Date(Date.UTC(+m[3], +m[2] - 1, +m[1]));
    return d.getUTCDate() === +m[1] ? iso(d) : undefined;
  }
  m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (m) {
    const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    return d.getUTCDate() === +m[3] ? iso(d) : undefined;
  }
  const n = numero(s);
  return n === null ? undefined : fecha(n);
}

/** Primera fila (en las primeras 10) que tiene todos los encabezados pedidos; devuelve su índice y el mapa de columnas. */
function encabezados(hoja: Hoja, requeridos: string[], nombreHoja: string) {
  for (let r = 0; r < Math.min(hoja.length, 10); r++) {
    const fila = (hoja[r] ?? []).map(clave);
    if (requeridos.every((h) => fila.includes(h))) {
      // Con encabezados repetidos («Fecha de Ingreso» dos veces) gana el primero.
      const col = (h: string) => fila.indexOf(h);
      return { fila: r, col };
    }
  }
  const faltan = requeridos.map((h) => h.toLowerCase()).join(', ');
  throw new ErrorFormato(`La hoja «${nombreHoja}» cambió: no se encontraron los encabezados (${faltan}).`);
}

function leerPlantilla(hoja: Hoja): SucursalPlantilla[] {
  const { fila, col } = encabezados(hoja, ['SUCURSAL', 'PLANTILLA AUTORIZADA'], 'Plantilla Autorizada');
  const cabecera = (hoja[fila] ?? []).map(clave);
  const puestos = cabecera
    .map((h, i) => ({ h, i }))
    .filter(({ h }) => h.startsWith('PUESTO ') && h !== 'PUESTOS AUTORIZADOS');
  const cSuc = col('SUCURSAL');
  const cTotal = col('PLANTILLA AUTORIZADA');
  const etiquetas = (hoja[fila] ?? []).map(texto);
  const salida: SucursalPlantilla[] = [];
  for (const f of hoja.slice(fila + 1)) {
    const sucursal = clave(f?.[cSuc]);
    if (!sucursal) continue;
    const porPuesto = puestos.map(({ i }) => ({
      puesto: etiquetas[i].replace(/^puesto\s+/i, ''),
      autorizados: numero(f[i]) ?? 0,
    }));
    const autorizados = numero(f[cTotal]) ?? porPuesto.reduce((s, p) => s + p.autorizados, 0);
    salida.push({ sucursal, puestos: porPuesto, autorizados });
  }
  return salida;
}

/** Inputs: sueldo mensual por puesto en la columna E (la que usa el VLOOKUP del Contador base). */
function leerSueldos(hoja: Hoja): Record<string, number> {
  const sueldos: Record<string, number> = {};
  for (const f of hoja) {
    const puesto = clave(f?.[0]);
    const sueldo = numero(f?.[4]);
    if (puesto && sueldo !== null && sueldo > 0 && !(puesto in sueldos)) sueldos[puesto] = sueldo;
  }
  return sueldos;
}

/**
 * Un renglón del P.E. por sucursal, buscado por ETIQUETA (el Dashboard del Sheet apunta a filas fijas y dos sucursales
 * leen «Total ventas» por error, §3 #1). Las sucursales salen de la fila que más nombres de la Plantilla contiene.
 * Presupuesto = «MANO DE OBRA DIRECTA»; ventas = «TOTAL VENTAS».
 */
function leerRenglonPe(
  hoja: Hoja | null,
  sucursales: string[],
  etiquetas: string[],
): Record<string, number> | null {
  if (!hoja) return null;
  const conocidas = new Set(sucursales);
  const nombre = (v: Celda) => {
    const k = clave(v);
    return conocidas.has(ALIAS[k] ?? k) ? (ALIAS[k] ?? k) : null;
  };
  let cabecera = -1;
  let mejor = 1;
  hoja.forEach((f, r) => {
    const n = (f ?? []).filter((c) => nombre(c)).length;
    if (n > mejor) [cabecera, mejor] = [r, n];
  });
  const renglon = hoja.find((f) => etiquetas.includes(clave(f?.[0])));
  if (cabecera < 0 || !renglon) return null;
  const presupuesto: Record<string, number> = {};
  (hoja[cabecera] ?? []).forEach((c, i) => {
    const s = nombre(c);
    const v = numero(renglon[i]);
    if (s && v !== null) presupuesto[s] = v;
  });
  return presupuesto;
}

const TURNOS: Record<string, Turno> = { '48 HRS': '48 hrs', '24 HRS': '24 hrs' };

export function normalizar(crudo: LibroCrudo): LibroRh {
  const plantilla = leerPlantilla(crudo.plantilla);
  const sueldos = leerSueldos(crudo.inputs);
  const sucursales = new Set(plantilla.map((p) => p.sucursal));
  const presupuesto = leerRenglonPe(crudo.pe, [...sucursales], ['MANO DE OBRA DIRECTA']);
  const ventas = leerRenglonPe(
    crudo.pe,
    [...sucursales],
    ['TOTAL VENTAS', 'VENTAS TOTALES', 'TOTAL DE VENTAS'],
  );

  const { fila: cab, col } = encabezados(
    crudo.contador,
    ['SUCURSAL', 'PUESTO', 'ESTATUS', 'FECHA DE INGRESO', 'FECHA DE BAJA'],
    'Contador base',
  );
  const c = {
    sucursal: col('SUCURSAL'),
    nombre: col('NOMBRE'),
    puesto: col('PUESTO'),
    turno: col('TURNO'),
    estatus: col('ESTATUS'),
    ingreso: col('FECHA DE INGRESO'),
    baja: col('FECHA DE BAJA'),
  };
  const personas: Persona[] = [];
  const problemas: Problema[] = [];
  let ignoradas = 0;

  crudo.contador.slice(cab + 1).forEach((f, i) => {
    const fila = cab + 2 + i;
    const celda = (k: number) => (k < 0 ? undefined : f?.[k]);
    const nombre = texto(celda(c.nombre));
    const estatusK = clave(celda(c.estatus));
    const puesto = clave(celda(c.puesto));
    // Separadores y renglones de vacante: no son personas.
    if ((!nombre && !estatusK) || puesto === 'VACANTE') return;
    const sucursal = clave(celda(c.sucursal));
    if (!sucursales.has(sucursal)) {
      ignoradas++;
      return;
    }
    const anota = (tipo: Problema['tipo']) => problemas.push({ fila, tipo, sucursal });
    const crudas = [celda(c.sucursal), celda(c.puesto)].map((v) => (typeof v === 'string' ? v : ''));
    if (crudas.some((v) => v !== v.trim() || /\s{2,}/.test(v))) anota('espacios');

    if (estatusK !== 'ACTIVO' && estatusK !== 'BAJA') {
      anota('sin-estatus');
      return;
    }
    const estatus = estatusK === 'ACTIVO' ? 'activo' : 'baja';
    const ingreso = fecha(celda(c.ingreso));
    const baja = fecha(celda(c.baja));
    if (ingreso === undefined || baja === undefined) anota('fecha-invalida');
    if (!ingreso && ingreso !== undefined) anota('sin-ingreso');
    if (estatus === 'baja' && baja === null) anota('baja-sin-fecha');
    if (estatus === 'activo' && baja) anota('activo-con-baja');
    if (ingreso && baja && baja < ingreso) anota('baja-antes-ingreso');
    if (puesto && !(puesto in sueldos)) anota('puesto-sin-sueldo');

    personas.push({
      fila,
      sucursal,
      puesto: puesto || 'SIN PUESTO',
      turno: TURNOS[clave(celda(c.turno))] ?? null,
      estatus,
      ingreso: ingreso ?? null,
      baja: baja ?? null,
    });
  });

  return {
    personas,
    plantilla,
    sueldos,
    presupuesto,
    ventas,
    problemas,
    ignoradas,
    origen: crudo.origen ?? null,
  };
}

/** «CHAPU 67» → «Chapu 67», «HP FORUM» → «HP Forum», «LA CALMA» → «La Calma» (siglas sin vocales quedan en mayúsculas). */
export function titulo(s: string) {
  return s
    .toLowerCase()
    .split(' ')
    .map((p, i) =>
      p.length <= 3 && !/[aeiouáéíóú]/.test(p) && /[a-z]/.test(p)
        ? p.toUpperCase()
        : p.charAt(0).toUpperCase() + p.slice(1),
    )
    .join(' ');
}
