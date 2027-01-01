/**
 * Excel «Costeo y menú» de Costeo: el menú con sus precios, el costeo por canal, las recetas y los insumos.
 * Función pura sobre las tablas ya leídas (exportar-servidor.ts). Los números salen de las mismas vistas que las
 * pantallas (v_resumen, v_costo_producto): aquí no se recalcula nada.
 */
import type { Celda, HojaExcel } from '@/lib/comercializadora/exportar/excel';
import { comparar, filasExportRecetas, num, redondo, type DatosExportRecetas, type Num } from './exportar';

export interface DatosExcelCosteo extends DatosExportRecetas {
  insumos: (DatosExportRecetas['insumos'][number] & {
    costo_paquete: Num;
    presentacion: Num;
    activo: boolean;
  })[];
  resumen: {
    producto_id: string;
    producto: string;
    activo: boolean;
    categoria: string;
    tamano_id: string;
    tamano: string;
    tamano_orden: number;
    canal: string;
    canal_orden: number;
    precio_canal: Num;
    venta_neta: Num;
    comision: Num;
    costo_envase: Num;
    costo: Num;
    food_cost: Num;
    margen: Num;
    margen_pct: Num;
  }[];
  canales: { nombre: string; orden: number }[];
  codigosPos: { codigo: string; receta_id: string }[];
  preciosLista: { producto_id: string; tamano_id: string; lista: string; canal: string; precio: Num }[];
}

const siNo = (v: boolean) => (v ? 'Sí' : 'No');

/** Listas de precio por sucursal (precios_lista): la A es el precio de cada canal. */
const LISTAS = [
  { titulo: 'Lista B · Mostrador', lista: 'B', canal: 'mostrador' },
  { titulo: 'Lista C · Mostrador', lista: 'C', canal: 'mostrador' },
  { titulo: 'Lista B · Rappi', lista: 'B', canal: 'rappi' },
  { titulo: 'Lista C · Rappi', lista: 'C', canal: 'rappi' },
];

function hojaMenu(d: DatosExcelCosteo): HojaExcel {
  const canales = [...d.canales].sort((a, b) => a.orden - b.orden).map((c) => c.nombre);
  const categorias = new Map(d.categorias.map((c) => [c.id, c.nombre]));
  const tamanos = new Map(d.tamanos.map((t) => [t.id, t]));
  const costos = new Map(d.costosProducto.map((c) => [`${c.producto_id}|${c.tamano_id}`, num(c.costo)]));
  const precios = new Map(
    d.resumen.map((r) => [`${r.producto_id}|${r.tamano_id}|${r.canal}`, num(r.precio_canal)]),
  );
  const listas = new Map(
    d.preciosLista.map((p) => [`${p.producto_id}|${p.tamano_id}|${p.lista}|${p.canal}`, num(p.precio)]),
  );
  const codigos = new Map<string, string[]>();
  for (const c of d.codigosPos) codigos.set(c.receta_id, [...(codigos.get(c.receta_id) ?? []), c.codigo]);
  const tamanosDe = new Map<string, string[]>();
  for (const t of d.productoTamanos)
    tamanosDe.set(t.producto_id, [...(tamanosDe.get(t.producto_id) ?? []), t.tamano_id]);
  const orden = (id: string) => tamanos.get(id)?.orden ?? 0;

  const filas = d.recetas
    .filter((r) => r.tipo === 'producto')
    .map((r) => ({ r, categoria: categorias.get(r.categoria_id ?? '') ?? '' }))
    .sort((a, b) => comparar(a.categoria, b.categoria) || comparar(a.r.nombre, b.r.nombre))
    .flatMap(({ r, categoria }): Celda[][] => {
      const cabeza = [(codigos.get(r.id) ?? []).sort().join(' '), categoria, r.nombre, siNo(r.activo)];
      const suyos = (tamanosDe.get(r.id) ?? []).sort((a, b) => orden(a) - orden(b));
      if (!suyos.length)
        return [[...cabeza, '', null, ...canales.map(() => null), ...LISTAS.map(() => null)]];
      return suyos.map((t) => [
        ...cabeza,
        tamanos.get(t)?.nombre ?? '',
        redondo(costos.get(`${r.id}|${t}`) ?? null, 4),
        ...canales.map((c) => precios.get(`${r.id}|${t}|${c}`) ?? null),
        ...LISTAS.map((l) => listas.get(`${r.id}|${t}|${l.lista}|${l.canal}`) ?? null),
      ]);
    });
  const encabezado = [
    'Código POS',
    'Categoría',
    'Producto',
    'Activo',
    'Tamaño',
    'Costo',
    ...canales,
    ...LISTAS.map((l) => l.titulo),
  ];
  return {
    nombre: 'Menú',
    filas: [encabezado, ...filas],
    formatos: Object.fromEntries(encabezado.slice(5).map((_, i) => [i + 5, 'pesos' as const])),
  };
}

function hojaCosteo(d: DatosExcelCosteo): HojaExcel {
  const filas = [...d.resumen]
    .sort(
      (a, b) =>
        comparar(a.categoria, b.categoria) ||
        comparar(a.producto, b.producto) ||
        a.tamano_orden - b.tamano_orden ||
        a.canal_orden - b.canal_orden,
    )
    .map((r) => [
      r.categoria,
      r.producto,
      siNo(r.activo),
      r.tamano,
      r.canal,
      num(r.precio_canal),
      redondo(num(r.venta_neta), 4),
      redondo(num(r.comision), 4),
      redondo(num(r.costo_envase), 4),
      redondo(num(r.costo), 4),
      redondo(num(r.food_cost), 6),
      redondo(num(r.margen), 4),
      redondo(num(r.margen_pct), 6),
    ]);
  return {
    nombre: 'Costeo',
    filas: [
      [
        'Categoría',
        'Producto',
        'Activo',
        'Tamaño',
        'Canal',
        'Precio',
        'Venta sin IVA',
        'Comisión',
        'Costo de envase',
        'Costo',
        'Food cost',
        'Margen',
        'Margen %',
      ],
      ...filas,
    ],
    formatos: {
      5: 'pesos',
      6: 'pesos',
      7: 'pesos',
      8: 'pesos',
      9: 'pesos',
      10: 'porcentaje',
      11: 'pesos',
      12: 'porcentaje',
    },
  };
}

function hojaInsumos(d: DatosExcelCosteo): HojaExcel {
  const categorias = new Map(d.categoriasInsumo.map((c) => [c.id, c.nombre]));
  const proveedores = new Map(d.proveedores.map((p) => [p.id, p.nombre]));
  return {
    nombre: 'Insumos',
    filas: [
      [
        'Insumo',
        'Categoría',
        'Proveedor',
        'Activo',
        'Costo del paquete',
        'Presentación',
        'Unidad',
        'Costo unitario',
      ],
      ...[...d.insumos]
        .sort((a, b) => comparar(a.nombre, b.nombre))
        .map((i) => [
          i.nombre,
          categorias.get(i.categoria_id) ?? '',
          proveedores.get(i.proveedor_id) ?? '',
          siNo(i.activo),
          num(i.costo_paquete),
          num(i.presentacion),
          i.unidad,
          redondo(num(i.costo_unitario), 6),
        ]),
    ],
    formatos: { 4: 'pesos' },
  };
}

/** Las hojas del libro. `fecha`: a qué momento corresponden los datos, ya en texto. */
export function hojasCosteo(d: DatosExcelCosteo, fecha: string): HojaExcel[] {
  return [
    {
      nombre: 'Información',
      filas: [
        ['Hoja', 'Qué trae'],
        ['Datos al', fecha],
        [
          'Menú',
          'Cada producto y tamaño dado de alta, con su código del POS, costo y precio por canal (con IVA).',
        ],
        ['Costeo', 'Costo, comisión, food cost y margen de cada producto, tamaño y canal.'],
        [
          'Recetas',
          'Qué lleva cada producto y sub-receta: insumo, cantidad y costo, un renglón por componente y tamaño.',
        ],
        ['Insumos', 'Costo del paquete, presentación y costo por unidad de cada insumo.'],
      ],
    },
    hojaMenu(d),
    hojaCosteo(d),
    { nombre: 'Recetas', filas: filasExportRecetas(d), formatos: { 5: 'pesos', 16: 'pesos' } },
    hojaInsumos(d),
  ];
}
