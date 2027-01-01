/**
 * Exportación «Productos, recetas y costos» de Costeo: un renglón por línea de receta en cada tamaño, con el precio de
 * lista y el costo del producto, y las sub-recetas con su costo por unidad de rendimiento. Mismo formato que
 * «Productos_recetas_y_costos_2026-10-30.csv» (17 columnas). Función pura: recibe las tablas ya leídas.
 */

export const ENCABEZADO_EXPORT = [
  'Tipo',
  'Categoría',
  'Producto',
  'Activo',
  'Tamaño',
  'Precio de lista',
  'Costo del producto',
  'Estado de la receta',
  'Orden',
  'Tipo de componente',
  'Componente',
  'Categoría del insumo',
  'Proveedor',
  'Cantidad',
  'Unidad',
  'Costo unitario',
  'Costo de la línea',
] as const;

export type Num = number | string | null;
/** Celda del archivo: texto, número o vacía. */
export type CeldaExport = string | number | null;

export interface DatosExportRecetas {
  recetas: {
    id: string;
    nombre: string;
    tipo: 'producto' | 'subreceta' | string;
    activo: boolean;
    categoria_id: string | null;
    rendimiento: Num;
    unidad_rendimiento: string | null;
  }[];
  categorias: { id: string; nombre: string }[];
  tamanos: { id: string; nombre: string; orden: number }[];
  productoTamanos: { producto_id: string; tamano_id: string; precio_lista: Num }[];
  costosProducto: { producto_id: string | null; tamano_id: string | null; costo: Num }[];
  costosSubreceta: { subreceta_id: string | null; costo_unitario: Num }[];
  lineas: { id: string; receta_id: string; insumo_id: string | null; subreceta_id: string | null; orden: number }[];
  cantidades: { linea_id: string; tamano_id: string | null; cantidad: Num }[];
  insumos: {
    id: string;
    nombre: string;
    categoria_id: string;
    proveedor_id: string;
    costo_unitario: Num;
    unidad: string;
  }[];
  categoriasInsumo: { id: string; nombre: string }[];
  proveedores: { id: string; nombre: string }[];
}

export const num = (v: Num) => (v === null || v === '' ? null : Number(v));
/** Número redondeado; null si no hay dato. */
export const redondo = (v: number | null, decimales: number) =>
  v === null || !Number.isFinite(v) ? null : Number(v.toFixed(decimales));
/** Celda de CSV: sin formato de moneda ni ceros de más (como el archivo de referencia). */
const celda = (v: CeldaExport) => {
  const s = v === null ? '' : String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
export const comparar = (a: string, b: string) => a.localeCompare(b, 'es', { sensitivity: 'base' });

/** El archivo en CSV. */
export const armarExportRecetas = (d: DatosExportRecetas): string =>
  filasExportRecetas(d)
    .map((f) => f.map(celda).join(','))
    .join('\r\n');

/** Encabezado y renglones, con los números como números (la hoja «Recetas» del Excel usa los mismos). */
export function filasExportRecetas(d: DatosExportRecetas): CeldaExport[][] {
  const nombreDe = (lista: { id: string; nombre: string }[]) => new Map(lista.map((x) => [x.id, x.nombre]));
  const categorias = nombreDe(d.categorias);
  const categoriasInsumo = nombreDe(d.categoriasInsumo);
  const proveedores = nombreDe(d.proveedores);
  const tamanos = new Map(d.tamanos.map((t) => [t.id, t]));
  const recetas = new Map(d.recetas.map((r) => [r.id, r]));
  const insumos = new Map(d.insumos.map((i) => [i.id, i]));
  const costoProducto = new Map(d.costosProducto.map((c) => [`${c.producto_id}|${c.tamano_id}`, num(c.costo)]));
  const costoSub = new Map(d.costosSubreceta.map((c) => [c.subreceta_id, num(c.costo_unitario)]));
  const cantidad = new Map(d.cantidades.map((c) => [`${c.linea_id}|${c.tamano_id ?? ''}`, num(c.cantidad)]));
  const lineasDe = new Map<string, DatosExportRecetas['lineas']>();
  for (const l of [...d.lineas].sort((a, b) => a.orden - b.orden))
    lineasDe.set(l.receta_id, [...(lineasDe.get(l.receta_id) ?? []), l]);
  const tamanosDe = new Map<string, DatosExportRecetas['productoTamanos']>();
  for (const pt of d.productoTamanos) tamanosDe.set(pt.producto_id, [...(tamanosDe.get(pt.producto_id) ?? []), pt]);

  /** Columnas del componente de una línea (de «Tipo de componente» a «Costo de la línea»). */
  const componente = (l: DatosExportRecetas['lineas'][number], cant: number) => {
    if (l.insumo_id) {
      const i = insumos.get(l.insumo_id);
      const unitario = i ? num(i.costo_unitario) : null;
      return [
        'Insumo',
        i?.nombre ?? '',
        i ? (categoriasInsumo.get(i.categoria_id) ?? '') : '',
        i ? (proveedores.get(i.proveedor_id) ?? '') : '',
        redondo(cant, 6),
        i?.unidad ?? '',
        redondo(unitario, 6),
        redondo(unitario === null ? null : unitario * cant, 4),
      ];
    }
    const s = l.subreceta_id ? recetas.get(l.subreceta_id) : undefined;
    const unitario = l.subreceta_id ? (costoSub.get(l.subreceta_id) ?? null) : null;
    return [
      'Subreceta',
      s?.nombre ?? '',
      'Subreceta',
      '',
      redondo(cant, 6),
      s?.unidad_rendimiento ?? '',
      redondo(unitario, 6),
      redondo(unitario === null ? null : unitario * cant, 4),
    ];
  };

  const filas: CeldaExport[][] = [];
  const productos = d.recetas
    .filter((r) => r.tipo === 'producto')
    .map((r) => ({ r, categoria: r.categoria_id ? (categorias.get(r.categoria_id) ?? '') : '' }))
    .sort((a, b) => comparar(a.categoria, b.categoria) || comparar(a.r.nombre, b.r.nombre));
  for (const { r, categoria } of productos) {
    const encabezado = (tamano: string, precio: Num, costo: number | null, estado: string) => [
      'Producto',
      categoria,
      r.nombre,
      r.activo ? 'Sí' : 'No',
      tamano,
      redondo(num(precio), 4),
      redondo(costo ?? 0, 4),
      estado,
    ];
    const lineas = lineasDe.get(r.id) ?? [];
    const pts = [...(tamanosDe.get(r.id) ?? [])].sort(
      (a, b) => (tamanos.get(a.tamano_id)?.orden ?? 0) - (tamanos.get(b.tamano_id)?.orden ?? 0),
    );
    if (!pts.length) {
      filas.push([...encabezado('', null, 0, 'Sin receta'), '', '', '', '', '', '', '', '', '']);
      continue;
    }
    for (const pt of pts) {
      const tamano = tamanos.get(pt.tamano_id)?.nombre ?? '';
      const costo = costoProducto.get(`${r.id}|${pt.tamano_id}`) ?? 0;
      const usadas = lineas
        .map((l) => ({ l, cant: cantidad.get(`${l.id}|${pt.tamano_id}`) }))
        .filter((x): x is { l: (typeof lineas)[number]; cant: number } => x.cant !== undefined && x.cant !== null);
      // Sin líneas con cantidad en este tamaño: el tamaño no desaparece del archivo, sale «Sin receta».
      if (!usadas.length) {
        filas.push([...encabezado(tamano, pt.precio_lista, costo, 'Sin receta'), '', '', '', '', '', '', '', '', '']);
        continue;
      }
      for (const { l, cant } of usadas)
        filas.push([...encabezado(tamano, pt.precio_lista, costo, 'Con receta'), l.orden, ...componente(l, cant)]);
    }
  }

  const subrecetas = d.recetas
    .filter((r) => r.tipo === 'subreceta')
    .sort((a, b) => comparar(a.nombre, b.nombre));
  for (const s of subrecetas) {
    const rinde = `rinde ${redondo(num(s.rendimiento), 4) ?? ''} ${s.unidad_rendimiento ?? ''}`.trim();
    const cabeza = [
      'Subreceta',
      s.categoria_id ? (categorias.get(s.categoria_id) ?? '') : '',
      s.nombre,
      s.activo ? 'Sí' : 'No',
      rinde,
      '',
      redondo(costoSub.get(s.id) ?? 0, 6),
      'Costo por unidad de rendimiento',
    ];
    const lineas = (lineasDe.get(s.id) ?? [])
      .map((l) => ({ l, cant: cantidad.get(`${l.id}|`) }))
      .filter((x): x is { l: DatosExportRecetas['lineas'][number]; cant: number } => x.cant !== undefined && x.cant !== null);
    if (!lineas.length) filas.push([...cabeza, '', '', '', '', '', '', '', '', '']);
    for (const { l, cant } of lineas) filas.push([...cabeza, l.orden, ...componente(l, cant)]);
  }

  return [[...ENCABEZADO_EXPORT], ...filas];
}
