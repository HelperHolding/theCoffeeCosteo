import type { Celda, HojaExcel } from '@/lib/comercializadora/exportar/excel';
import type { ConfigSucursal } from './config';

/** Directorio de Sucursales (HD-5): fecha de apertura y Excel de venta por sucursal y producto (migración 150). */

/** Tope de la base: 120 días contando los dos extremos. */
export const DIAS_VENTA_PRODUCTO = 120;
/** Primer día de la venta diaria guardada. */
export const INICIO_VENTA_PRODUCTO = '2025-10-01';

/**
 * La venta de Zoho, de donde sale bi_tiendas.fecha_apertura, empieza el 2 de enero de 2024: una sucursal con esa fecha
 * (o antes) ya estaba abierta y su día real no se sabe.
 */
const INICIO_ZOHO = '2024-01-02';

/** La del POS (config, primer día con venta normal) manda; si no hay, la del BI. */
export const aperturaDe = (s: Pick<ConfigSucursal, 'companyId' | 'apertura'>, bi: Map<number, string>) =>
  s.apertura ?? bi.get(s.companyId) ?? null;

const corta = new Intl.DateTimeFormat('es-MX', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});
export const textoApertura = (fecha: string | null) =>
  fecha === null
    ? 'Sin fecha de apertura'
    : fecha <= INICIO_ZOHO
      ? 'Abrió antes de 2024'
      : `Abrió el ${corta.format(new Date(`${fecha}T00:00:00Z`))}`;

export interface RpcVentaProducto {
  /** [company_id, codigo, nombre, origen, lineas, importe_cent] */
  productos: [number, string | null, string, string, number, number][];
  /** [company_id, días guardados, días a medias, venta_cent] */
  dias: [number, number, number, number][];
}

const ORIGENES = [
  ['mostrador', 'Mostrador'],
  ['app', 'App'],
  ['rappi', 'Rappi'],
] as const;
const pesos = (cent: number) => Math.round(cent) / 100;

export function hojasVentaProducto(
  d: RpcVentaProducto,
  sucursales: ConfigSucursal[],
  aperturas: Map<number, string>,
  periodo: { desde: string; hasta: string; dias: number },
): HojaExcel[] {
  const orden = [...sucursales].sort(
    (a, b) => a.ciudad.localeCompare(b.ciudad, 'es-MX') || a.nombre.localeCompare(b.nombre, 'es-MX'),
  );
  type Renglon = { codigo: string; nombre: string; por: Map<string, [number, number]> };
  const porSucursal = new Map<number, Map<string, Renglon>>();
  for (const [id, codigo, nombre, origen, lineas, importe] of d.productos) {
    const suyos = porSucursal.get(id) ?? new Map<string, Renglon>();
    // Con código, el producto es su código; sin él, su nombre (misma identidad que metricas.productos).
    const clave = codigo ? `c:${codigo}` : `n:${nombre}`;
    const r = suyos.get(clave) ?? { codigo: codigo ?? '', nombre, por: new Map() };
    const previo = r.por.get(origen) ?? [0, 0];
    r.por.set(origen, [previo[0] + Number(lineas), previo[1] + Number(importe)]);
    suyos.set(clave, r);
    porSucursal.set(id, suyos);
  }
  const total = (r: Renglon, i: 0 | 1) => [...r.por.values()].reduce((a, x) => a + x[i], 0);
  const dias = new Map(d.dias.map((x) => [x[0], x]));

  const productos: Celda[][] = orden.flatMap((s) =>
    [...(porSucursal.get(s.companyId)?.values() ?? [])]
      .sort((a, b) => total(b, 1) - total(a, 1) || a.nombre.localeCompare(b.nombre, 'es-MX'))
      .map((r) => [
        s.nombre,
        s.ciudad,
        r.codigo,
        r.nombre,
        total(r, 0),
        pesos(total(r, 1)),
        ...ORIGENES.flatMap(([o]) => [r.por.get(o)?.[0] ?? 0, pesos(r.por.get(o)?.[1] ?? 0)]),
      ]),
  );
  const resumen: Celda[][] = orden.map((s) => {
    const g = dias.get(s.companyId);
    const apertura = aperturaDe(s, aperturas);
    return [
      s.nombre,
      s.ciudad,
      apertura === null ? '' : apertura <= INICIO_ZOHO ? 'Antes de 2024' : apertura,
      g ? Number(g[1]) : 0,
      g ? Number(g[2]) : 0,
      // Sin días guardados no hay dato: vacío, nunca cero.
      g ? pesos(Number(g[3])) : null,
      g
        ? pesos([...(porSucursal.get(s.companyId)?.values() ?? [])].reduce((a, r) => a + total(r, 1), 0))
        : null,
    ];
  });
  return [
    {
      nombre: 'Información',
      filas: [
        ['Dato', 'Valor'],
        ['Periodo', `${periodo.desde} al ${periodo.hasta} (${periodo.dias} días)`],
        [
          'Venta por producto',
          'Un renglón por sucursal y producto. El código es el del POS, el mismo del Excel de Costeo.',
        ],
        ['Líneas', 'Veces que el producto aparece en un pedido (en el POS, una línea por unidad).'],
        ['Venta', 'Lo cobrado, con IVA y ya con descuentos.'],
        [
          'Sucursales',
          'Fecha de apertura, días con datos en el periodo y venta total. Vacío = sin datos, no venta cero.',
        ],
      ],
    },
    {
      nombre: 'Venta por producto',
      filas: [
        [
          'Sucursal',
          'Ciudad',
          'Código POS',
          'Producto',
          'Líneas',
          'Venta',
          ...ORIGENES.flatMap(([, n]) => [`Líneas ${n}`, `Venta ${n}`]),
        ],
        ...productos,
      ],
      formatos: {
        4: 'entero',
        5: 'pesos',
        6: 'entero',
        7: 'pesos',
        8: 'entero',
        9: 'pesos',
        10: 'entero',
        11: 'pesos',
      },
    },
    {
      nombre: 'Sucursales',
      filas: [
        [
          'Sucursal',
          'Ciudad',
          'Apertura',
          'Días con datos',
          'Días a medias',
          'Venta total',
          'Venta por producto',
        ],
        ...resumen,
      ],
      formatos: { 3: 'entero', 4: 'entero', 5: 'pesos', 6: 'pesos' },
    },
  ];
}
