import type { Celda, Hoja, IdLibro, LibroCrudo } from './tipos';

/**
 * DATOS DE PRUEBA (F1) con la forma real de los Sheets de RH (docs/rh/01-ANALISIS-SHEETS.md), como los devuelve la
 * API de Sheets (UNFORMATTED_VALUE, fechas como número serial). Nombres FICTICIOS y cifras inventadas con conteos
 * parecidos a los reales; ninguna persona real va en el repo. Incluye las mañas reales: filas separadoras, espacios
 * sobrantes, «ACTIVO» en mayúsculas, renglón VACANTE, bajas sin fecha, un activo con fecha de baja, una baja anterior a
 * su ingreso y puestos sin sueldo en Inputs. Determinista: mismas cifras en cada carga.
 */

/** «Hoy» de los datos de prueba: el tablero lo usa mientras la fuente sea el fixture, para que no envejezcan. */
export const HOY_PRUEBA = '2026-12-11';

const serial = (iso: string) =>
  Math.round(
    (Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) - Date.UTC(1899, 11, 30)) / 864e5,
  );
const deSerial = (n: number) => new Date(Date.UTC(1899, 11, 30) + n * 864e5).toISOString().slice(0, 10);

function azar(semilla: number) {
  let s = semilla;
  return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
}

const NOMBRES = [
  'Ana',
  'Luis',
  'Sofía',
  'Diego',
  'Valeria',
  'Jorge',
  'Mariana',
  'Iván',
  'Paola',
  'Raúl',
  'Elena',
  'Tomás',
];
const APELLIDOS = ['Prueba', 'Ejemplo', 'Ficticio', 'Muestra', 'Demo', 'Simulado', 'Modelo', 'Ensayo'];

interface Grupo {
  sucursal: string;
  activos: string[];
  bajas: string[];
}

/**
 * Contador base: encabezado en la fila 2 (como el real) y una fila vacía entre sucursales.
 * Columnas: Sucursal, Nombre, Puesto, Turno, Estatus, Fecha de Ingreso, Fecha de baja, «Fecha de Ingreso» (sueldo).
 */
function contador(grupos: Grupo[], semilla: number, sueldos: Record<string, number>, hoy: string) {
  const r = azar(semilla);
  const filas: Hoja = [
    [],
    [
      'Sucursal',
      'Nombre',
      'Puesto',
      'Turno',
      'Estatus',
      'Fecha de Ingreso',
      'Fecha de baja',
      'Fecha de Ingreso',
      'Sueldo Mnesual',
    ],
  ];
  const hoyS = serial(hoy);
  let k = 0;
  const nombre = () =>
    `${NOMBRES[k % NOMBRES.length]} ${APELLIDOS[Math.floor(k++ / NOMBRES.length) % APELLIDOS.length]} ${k}`;
  // Antigüedad al irse: 1/4 en el primer mes, la mitad antes de 3 meses, el resto hasta ~1 año (como los datos reales).
  const duracion = () => {
    const u = r();
    return u < 0.25
      ? 3 + Math.floor(r() * 27)
      : u < 0.5
        ? 31 + Math.floor(r() * 60)
        : 92 + Math.floor(r() * 300);
  };
  for (const g of grupos) {
    for (const puesto of g.activos) {
      const ingreso = hoyS - 5 - Math.floor(r() ** 1.6 * 560);
      filas.push([
        g.sucursal,
        nombre(),
        puesto,
        r() < 0.2 ? '24 hrs' : '48 hrs',
        'Activo',
        ingreso,
        '',
        sueldos[puesto.trim()] ?? '',
      ]);
    }
    for (const puesto of g.bajas) {
      const d = duracion();
      const baja = hoyS - 3 - Math.floor(r() * 400);
      filas.push([
        g.sucursal,
        nombre(),
        puesto,
        r() < 0.2 ? '24 hrs' : '48 hrs',
        'Baja',
        baja - d,
        baja,
        sueldos[puesto.trim()] ?? '',
      ]);
    }
    filas.push(['', '', '', '', '', '', '', '']);
  }
  return filas;
}

/** Aplica las mañas reales del Sheet sobre filas ya generadas (por posición, determinista). */
function manas(h: Hoja) {
  const personas = h.map((f, i) => ({ f, i })).filter(({ f }) => f[1]);
  const bajas = personas.filter(({ f }) => f[4] === 'Baja');
  const activas = personas.filter(({ f }) => f[4] === 'Activo');
  // 5 bajas sin fecha de baja.
  for (const { f } of bajas.slice(2, 7)) f[6] = '';
  // 1 baja con la fecha de baja antes del ingreso.
  bajas[10].f[6] = (bajas[10].f[5] as number) - 12;
  // 1 activo con fecha de baja.
  activas[3].f[6] = (activas[3].f[5] as number) + 40;
  // «ACTIVO» en mayúsculas (COUNTIFS no distingue; la normalización tampoco).
  activas[0].f[4] = 'ACTIVO';
  // Puestos con espacio sobrante.
  for (const { f } of personas.filter((_, i) => i % 23 === 5)) f[2] = `${f[2]} `;
  return h;
}

const PLANTILLA_THECOFFEE: Hoja = [
  [
    'Sucursal',
    'Puestos Autorizados',
    'Puesto Gerente',
    'Puesto Barista',
    'Puesto Barista MT',
    'Plantilla Autorizada',
  ],
  ['ALEDEN', 3, 1, 2, 1, 4],
  ['CHAPU 67', 3, 1, 2, 1, 4],
  ['RUBEN DARIO', 2, 1, 2, 1, 4],
  ['ESSENTIA', 3, 1, 2, 1, 4],
  ['GRAN PLAZA', 3, 1, 3, 1, 5],
  ['CIUDAD GRANJA', 3, 1, 3, 0, 4],
  ['LEGACY', 3, 1, 2, 1, 4],
  ['NAMORA', 2, 1, 3, 1, 5],
  ['OTTAWA', 3, 1, 3, 0, 4],
  ['VENTURA', 3, 1, 3, 1, 5],
  ['HP FORUM ', 2, 0, 1, 1, 2],
  ['FORUM TLAQUEPAQUE', 2, 1, 2, 0, 3],
];

/** Inputs: sueldo por puesto en la columna E; el resto de la hoja (nóminas tipo) se ignora. */
const INPUTS: Hoja = [
  [],
  ['', '', 0.13],
  ['BARISTA', 11800, 13334, '', 13500],
  ['BARISTA MEDIO TURNO', 5900, 6667, '', 7100, '', '', '', '', 13400],
  ['GERENTE', 18000, 18000, '', 18500],
  [],
  ['', 1, 1, 1],
  ['', 2, 3, 3],
];

/** P.E.: nombres como los escribe el libro de P.E. («Chapultepec 67»), «Total ventas» antes que mano de obra. */
const PE: Hoja = (() => {
  const nombres = [
    'Aleden',
    'Chapultepec 67',
    'Ciudad Granja',
    'Essentia',
    'Gran Plaza',
    'Legacy',
    'Namora',
    'Ottawa',
    'Ruben Dario',
    'Ventura',
    'Forum Tlaquepaque',
  ];
  const mano = [54000, 54000, 54000, 54000, 60000, 54000, 60000, 54000, 54000, 60000, 48000];
  const ventas = nombres.map((_, i) => 180000 + ((i * 37) % 11) * 9000);
  const h: Hoja = [
    ['Gerente', '', 1],
    ['Barista 48 hrs', '', 2],
    ['Barista 24 hrs', '', 1],
    ['Venta de Sucursal %', '', 0.85],
  ];
  while (h.length < 8) h.push([]);
  h.push(['', '', ...nombres]);
  h.push(['VENTA DE SUCURSAL', '', ...ventas.map((v) => Math.round(v * 0.85))]);
  h.push(['VENTA DE RAPPI', '', ...ventas.map((v) => Math.round(v * 0.15))]);
  h.push([]);
  h.push(['TOTAL VENTAS', '', ...ventas]);
  h.push([], ['COSTO DE VENTA', 0.33], [], ['COSTOS FIJOS']);
  h.push(['MANO DE OBRA DIRECTA', '', ...mano]);
  h.push(['BONOS', '', ...mano.map(() => 3000)]);
  return h;
})();

const B = 'BARISTA';
const MT = 'BARISTA MEDIO TURNO';
const G = 'GERENTE';
const rep = (puesto: string, n: number) => Array<string>(n).fill(puesto);

/** The Coffee: 12 sucursales, 44 activos, 79 bajas (incluye 5 sin fecha y 1 incoherente), separadores y vacante. */
function theCoffee(): LibroCrudo {
  const sueldos = { [B]: 13500, [MT]: 7100, [G]: 18500 };
  const grupos: Grupo[] = [
    { sucursal: 'ALEDEN', activos: [G, B, B, B, MT], bajas: [...rep(B, 7), G, MT] },
    { sucursal: 'CHAPU 67', activos: [G, B, B, MT], bajas: rep(B, 4) },
    { sucursal: 'RUBEN DARIO', activos: [G, B, B, MT], bajas: [...rep(B, 4), MT] },
    { sucursal: 'ESSENTIA', activos: [G, B, B, MT], bajas: rep(B, 3) },
    { sucursal: 'GRAN PLAZA', activos: [G, B, B, B, MT], bajas: [...rep(B, 10), G, MT] },
    { sucursal: 'CIUDAD GRANJA', activos: [G, B, B], bajas: [...rep(B, 8), G] },
    { sucursal: 'LEGACY', activos: [G, B, B, MT], bajas: rep(B, 4) },
    { sucursal: 'NAMORA', activos: [G, B, B, MT], bajas: [...rep(B, 9), MT] },
    { sucursal: 'OTTAWA', activos: [G, B, B], bajas: [...rep(B, 5), G] },
    { sucursal: 'VENTURA', activos: [G, B, B, B, MT], bajas: [...rep(B, 8), MT] },
    { sucursal: 'HP FORUM ', activos: [], bajas: ['VENDEDORA', 'VENDEDORA', 'VENDEDOR'] },
    { sucursal: 'FORUM TLAQUEPAQUE', activos: [G, B, B], bajas: [...rep(B, 4), G] },
  ];
  const h = manas(contador(grupos, 11, sueldos, HOY_PRUEBA));
  // Renglones que no son personas: un puesto sin nombre ni estatus y una vacante.
  h.splice(8, 0, ['CHAPU 67', '', 'GERENTE'], ['NAMORA', '', 'VACANTE', '48 hrs']);
  return { contador: h, plantilla: PLANTILLA_THECOFFEE, inputs: INPUTS, pe: PE };
}

/**
 * Dodo: copia a medio adaptar (§2). Solo La Calma en la Plantilla (Gerente / Subgerente / Operativo = 7), su Contador
 * todavía trae filas de The Coffee (se ignoran, D6), Inputs sin sueldo de Subgerente ni Operativo y sin hoja P.E.
 */
function dodo(): LibroCrudo {
  const sueldos = { [B]: 13500, [MT]: 7100, [G]: 18500 };
  const grupos: Grupo[] = [
    { sucursal: 'ALEDEN', activos: [], bajas: rep(B, 6) },
    {
      sucursal: 'LA CALMA',
      activos: [G, 'SUBGERENTE', 'SUBGERENTE', 'OPERATIVO', 'OPERATIVO', 'OPERATIVO'],
      bajas: [...rep('OPERATIVO', 6), 'SUBGERENTE'],
    },
    { sucursal: 'GRAN PLAZA', activos: [], bajas: rep(B, 5) },
  ];
  return {
    contador: contador(grupos, 29, sueldos, HOY_PRUEBA),
    plantilla: [
      [
        'Sucursal',
        'Puestos Autorizados',
        'Puesto Gerente',
        'Puesto Subgerente',
        'Puesto Operativo',
        'Plantilla Autorizada',
      ],
      ['LA CALMA', 3, 1, 2, 4, 7],
    ],
    inputs: INPUTS,
    pe: null,
  };
}

export const FIXTURES: Record<IdLibro, () => LibroCrudo> = { thecoffee: theCoffee, dodo };

/** Para las pruebas: fecha ISO de un serial de Sheets. */
export const fechaDeSerial = (v: Celda) => (typeof v === 'number' ? deSerial(v) : null);
