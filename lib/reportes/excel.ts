/**
 * Excel de una vista de Sucursales (botón «Descargar Excel»): cada sección de la vista aporta sus hojas con los datos que
 * tiene en pantalla, con los filtros aplicados y con el detalle completo (también lo que en pantalla va plegado). Aquí
 * solo viven los tipos y el armado del libro; los datos los da cada vista (useHojasReporte).
 */

export type Celda = string | number | boolean | null | undefined;
export type Fila = Record<string, Celda>;
export type Hoja = { nombre: string; filas: Fila[] };
/** Un filtro de la vista para la hoja «Filtros»: [campo, valor]. */
export type Filtro = [campo: string, valor: string];

export type MetaLibro = {
  /** Pantalla: «Tablero de México», «Plaza Norte»… */
  titulo: string;
  /** Vista: «Ventas», «Consumo»… */
  vista: string;
  generado: string;
  filtros: Filtro[];
};

/** Centavos a pesos, como número (el Excel les da formato de moneda por la columna «(MXN)»). */
export const pesos = (cent: number | null | undefined) =>
  cent === null || cent === undefined || !Number.isFinite(cent) ? null : Math.round(cent) / 100;

/** Fracción a porcentaje con un decimal (0.123 → 12.3), para columnas «(%)». */
export const pct = (x: number | null | undefined) =>
  x === null || x === undefined || !Number.isFinite(x) ? null : Math.round(x * 1000) / 10;

const PROHIBIDOS = /[\\/?*[\]:]/g;

/** Nombres de hoja válidos en Excel: sin \ / ? * [ ] :, hasta 31 caracteres y sin repetirse. */
export function nombresUnicos(nombres: string[]) {
  const usados = new Set<string>();
  return nombres.map((n) => {
    const base = (n.replace(PROHIBIDOS, ' ').replace(/\s+/g, ' ').trim() || 'Hoja').slice(0, 31);
    let nombre = base;
    for (let i = 2; usados.has(nombre.toLowerCase()); i++) {
      const sufijo = ` (${i})`;
      nombre = base.slice(0, 31 - sufijo.length) + sufijo;
    }
    usados.add(nombre.toLowerCase());
    return nombre;
  });
}

/** Las hojas del libro: primero «Filtros» (qué se descargó), luego las de la vista; una hoja vacía lo dice. */
export function hojasDelLibro(hojas: Hoja[], meta: MetaLibro): Hoja[] {
  const filtros: Hoja = {
    nombre: 'Filtros',
    filas: [
      { Campo: 'Reporte', Valor: meta.titulo },
      { Campo: 'Vista', Valor: meta.vista },
      ...meta.filtros.map(([Campo, Valor]) => ({ Campo, Valor })),
      { Campo: 'Generado', Valor: meta.generado },
    ],
  };
  const todas = [
    filtros,
    ...hojas.map((h) => (h.filas.length ? h : { ...h, filas: [{ Aviso: 'Sin datos' }] })),
  ];
  const nombres = nombresUnicos(todas.map((h) => h.nombre));
  return todas.map((h, i) => ({ ...h, nombre: nombres[i] }));
}

/** Columnas en el orden en que aparecen (una fila puede no traer todas). */
export function columnasDe(filas: Fila[]) {
  const cols: string[] = [];
  const vistas = new Set<string>();
  for (const f of filas)
    for (const k of Object.keys(f))
      if (!vistas.has(k)) {
        vistas.add(k);
        cols.push(k);
      }
  return cols;
}

/** Formato de número por el nombre de la columna. */
export const formatoDe = (columna: string) =>
  /\(MXN\)/.test(columna)
    ? '"$"#,##0.00'
    : /\((BRL|USD|COP|EUR)\)/.test(columna)
      ? '#,##0.00'
      : /\(%\)/.test(columna)
        ? '0.0'
        : /\((g|ml|kg|l|pzas?|piezas|unidades)\)/i.test(columna)
          ? '#,##0.##'
          : null;

/** Arma el .xlsx con SheetJS (`xlsx`, ya en el portal) y lo baja. */
export async function descargarLibro(hojas: Hoja[], meta: MetaLibro, archivo: string) {
  const XLSX = await import('xlsx');
  const libro = XLSX.utils.book_new();
  for (const h of hojasDelLibro(hojas, meta)) {
    const columnas = columnasDe(h.filas);
    const hoja = XLSX.utils.json_to_sheet(h.filas, { header: columnas });
    columnas.forEach((c, j) => {
      const z = formatoDe(c);
      if (!z) return;
      for (let i = 1; i <= h.filas.length; i++) {
        const celda = hoja[XLSX.utils.encode_cell({ r: i, c: j })];
        if (celda && celda.t === 'n') celda.z = z;
      }
    });
    hoja['!cols'] = columnas.map((c) => ({
      wch: Math.min(
        48,
        Math.max(c.length, ...h.filas.slice(0, 300).map((f) => String(f[c] ?? '').length)) + 2,
      ),
    }));
    if (columnas.length) hoja['!autofilter'] = { ref: hoja['!ref'] ?? 'A1' };
    XLSX.utils.book_append_sheet(libro, hoja, h.nombre);
  }
  // Comprimido: una semana de órdenes pesaba 73 MB.
  XLSX.writeFile(libro, archivo, { compression: true });
}
