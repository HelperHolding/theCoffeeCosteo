import type { RespuestaCosteo } from '@/lib/sucursales/contratos';
import type { MotivoParcial } from '@/lib/sucursales/costeo';
import type { OrigenCosteo, RespuestaCosteoCiudad } from '@/lib/sucursales/costeo-mes';
import { CODIGO_GENERICO, etiquetaOrigen, type FiltroOrigen } from '@/lib/sucursales/metricas';
import { pct, pesos, type Filtro, type Fila, type Hoja } from '@/lib/reportes/excel';

const MOTIVOS: Record<MotivoParcial, string> = {
  tamano: 'Tamaño sin verificar',
  personalizacion: 'Con personalización que puede cambiar la receta',
  costo: 'Sin costo disponible o con insumo inactivo',
};

const MESES = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];
export const nombreMes = (mes: string) => `${MESES[Number(mes.slice(5, 7)) - 1]} ${mes.slice(0, 4)}`;
const ORIGEN_COSTEO: Record<OrigenCosteo, string> = {
  todos: 'Todo',
  mostrador: 'Mostrador',
  app: 'App',
  rappi: 'Rappi',
};

/** Hojas del Excel de la sección Costeo de una sucursal: el resumen y TODOS los productos (no solo los filtrados). */
export function hojasCosteoSucursal(d: RespuestaCosteo): Hoja[] {
  const m = d.sucursal.moneda;
  const din = `(${m})`;
  const c = d.costeo;
  const cob = c.cobertura;
  const resumen: Fila[] = [
    { Dato: 'Costos leídos', Valor: c.leidoEn, Unidad: null },
    { Dato: 'Venta total (A)', Valor: pesos(cob.totalCent), Unidad: m },
    { Dato: 'Venta identificable (B = A − Generic)', Valor: pesos(cob.identificableCent), Unidad: m },
    { Dato: 'Venta con receta enlazada', Valor: pesos(cob.conRecetaCent), Unidad: m },
    { Dato: 'Cobertura sobre toda la venta', Valor: pct(cob.sobreTotal), Unidad: '%' },
    { Dato: 'Cobertura sobre la venta identificable', Valor: pct(cob.sobreIdentificable), Unidad: '%' },
    { Dato: 'Generic (fuera de B)', Valor: pesos(cob.genericoCent), Unidad: m },
    { Dato: 'Sin código', Valor: pesos(cob.sinCodigoCent), Unidad: m },
    { Dato: 'Código sin enlace', Valor: pesos(cob.sinEnlaceCent), Unidad: m },
    { Dato: 'Costeo completo: líneas', Valor: c.completo.lineas, Unidad: 'líneas' },
    { Dato: 'Costeo completo: importe cobrado', Valor: pesos(c.completo.importeCent), Unidad: m },
    { Dato: 'Costeo completo: venta sin IVA', Valor: pesos(c.completo.ventaSinIvaCent), Unidad: m },
    { Dato: 'Costeo completo: costo actual', Valor: pesos(c.completo.costoCent), Unidad: m },
    { Dato: 'Margen bruto teórico', Valor: pesos(c.completo.margenCent), Unidad: m },
    { Dato: 'Margen bruto teórico sobre venta sin IVA', Valor: pct(c.completo.margenPct), Unidad: '%' },
    { Dato: 'Costeo parcial: líneas (excluidas del margen)', Valor: c.parcial.lineas, Unidad: 'líneas' },
    { Dato: 'Costeo parcial: importe cobrado', Valor: pesos(c.parcial.importeCent), Unidad: m },
    ...(Object.keys(MOTIVOS) as MotivoParcial[]).map((k) => ({
      Dato: `Parcial: ${MOTIVOS[k].toLocaleLowerCase('es-MX')}`,
      Valor: c.parcial.motivos[k],
      Unidad: 'líneas',
    })),
    ...(c.costeoSucursal
      ? [
          {
            Dato: 'Insumos con precio propio de la sucursal',
            Valor: c.costeoSucursal.insumos,
            Unidad: 'insumos',
          },
        ]
      : []),
    { Dato: 'IVA aplicado', Valor: pct(c.iva), Unidad: '%' },
  ];
  const productos: Fila[] = [...d.productos]
    .sort((a, b) => b.importeCent - a.importeCent)
    .map((x) => {
      const k = x.costeo;
      const generico = x.codigo === CODIGO_GENERICO && !x.sinCodigo;
      const total = k ? k.completo.lineas + k.parcial.lineas : 0;
      return {
        'Producto (POS)': x.nombre,
        Código: x.sinCodigo ? 'sin código' : x.codigo || null,
        [`Importe ${din}`]: pesos(x.importeCent),
        'Parte de la venta (%)': pct(x.participacion),
        Líneas: x.lineas,
        'Receta de Costeo': generico ? 'excluido (Generic)' : (k?.receta ?? 'sin enlace a receta'),
        Estado: !k
          ? null
          : k.parcial.lineas === 0
            ? 'costeo completo'
            : k.completo.lineas === 0
              ? 'costeo parcial'
              : `completo ${k.completo.lineas} de ${total} líneas`,
        'Líneas costeo completo': k?.completo.lineas ?? null,
        [`Venta sin IVA ${din}`]: k ? pesos(k.completo.ventaSinIvaCent) : null,
        [`Costo actual ${din}`]: k ? pesos(k.completo.costoCent) : null,
        [`Ganancia teórica ${din}`]: k?.completo.lineas ? pesos(k.completo.margenCent) : null,
        'Margen (%)':
          k?.completo.lineas && k.completo.ventaSinIvaCent
            ? pct(k.completo.margenCent / k.completo.ventaSinIvaCent)
            : null,
        'Líneas costeo parcial': k?.parcial.lineas ?? null,
        ...(Object.keys(MOTIVOS) as MotivoParcial[]).reduce<Fila>((f, mo) => {
          f[`Parcial: ${MOTIVOS[mo].toLocaleLowerCase('es-MX')}`] = k ? k.parcial.motivos[mo] : null;
          return f;
        }, {}),
      };
    });
  return [
    { nombre: 'Costeo resumen', filas: resumen },
    { nombre: 'Costeo por producto', filas: productos },
  ];
}

/** Origen legible para la hoja «Filtros» de las secciones de una sucursal. */
export const textoOrigen = (o: FiltroOrigen) =>
  o === 'todos' ? 'Todo' : o === 'app' ? 'App' : etiquetaOrigen[o];
export const textoPeriodo = (desde: string, hasta: string) =>
  desde === hasta ? desde : `${desde} al ${hasta}`;

/** Filtros de la sección Costeo de una sucursal. */
export function filtrosCosteoSucursal(
  desde: string,
  hasta: string,
  origen: FiltroOrigen,
  busqueda: string,
): Filtro[] {
  return [
    ['Periodo', textoPeriodo(desde, hasta)],
    ['Origen', textoOrigen(origen)],
    ...(busqueda.trim()
      ? ([['Búsqueda en pantalla', `«${busqueda.trim()}» (el Excel trae todos los productos)`]] as Filtro[])
      : []),
  ];
}

/** Hojas del Excel del Costeo de una ciudad (mes cerrado): totales, margen por sucursal y todos los productos. */
export function hojasCosteoCiudad(d: RespuestaCosteoCiudad, ciudad: string): Hoja[] {
  if (!d.mes) return [];
  const t = d.totales;
  const resumen: Fila[] = [
    {
      Dato: `Margen teórico de ${ciudad}, ${nombreMes(d.mes)}`,
      Valor: pct(t.completo.margenPct),
      Unidad: '%',
    },
    { Dato: 'Venta total del origen', Valor: pesos(t.ventaCent), Unidad: 'MXN' },
    { Dato: 'Venta con costeo (sin IVA)', Valor: pesos(t.completo.ventaSinIvaCent), Unidad: 'MXN' },
    { Dato: 'Costo de receta', Valor: pesos(t.completo.costoCent), Unidad: 'MXN' },
    { Dato: 'Margen', Valor: pesos(t.completo.margenCent), Unidad: 'MXN' },
    { Dato: 'Líneas con costeo completo', Valor: t.completo.lineas, Unidad: 'líneas' },
    { Dato: 'Con receta (de la venta identificable)', Valor: pct(t.cobertura), Unidad: '%' },
    { Dato: 'Costos de Costeo leídos', Valor: d.costosLeidosEn, Unidad: null },
    { Dato: 'Mes calculado', Valor: d.calculadoEn, Unidad: null },
    ...(d.sinCalcular.length
      ? [{ Dato: 'Sin costeo del mes', Valor: d.sinCalcular.join(', '), Unidad: null }]
      : []),
  ];
  const sucursales: Fila[] = d.sucursales.map((s, i) => ({
    Lugar: i + 1,
    Sucursal: s.nombre,
    'Margen (%)': pct(s.completo.margenPct),
    'Venta total (MXN)': pesos(s.ventaCent),
    'Venta con costeo sin IVA (MXN)': pesos(s.completo.ventaSinIvaCent),
    'Costo de receta (MXN)': pesos(s.completo.costoCent),
    'Margen (MXN)': pesos(s.completo.margenCent),
    'Líneas con costeo completo': s.completo.lineas,
    'Con receta (%)': pct(s.cobertura),
    Nota: s.completa ? null : 'Lectura del mes incompleta',
  }));
  const productos: Fila[] = d.productos.map((p, i) => ({
    Lugar: i + 1,
    Producto: p.nombre,
    'Venta (MXN)': pesos(p.importeCent),
    'Venta con costeo (MXN)': pesos(p.completo.importeCent),
    'Venta con costeo sin IVA (MXN)': pesos(p.completo.ventaSinIvaCent),
    'Costo de receta (MXN)': pesos(p.completo.costoCent),
    'Margen (MXN)': pesos(p.completo.margenCent),
    'Margen (%)': pct(p.completo.margenPct),
    Vendidos: p.lineas,
    'Líneas con costeo completo': p.completo.lineas,
    Sucursales: p.sucursales,
  }));
  return [
    { nombre: 'Costeo resumen', filas: resumen },
    { nombre: 'Margen por sucursal', filas: sucursales },
    { nombre: 'Productos y margen', filas: productos },
  ];
}

export function filtrosCosteoCiudad(d: RespuestaCosteoCiudad, origen: OrigenCosteo): Filtro[] {
  return [
    ['Mes', d.mes ? nombreMes(d.mes) : 'sin meses con costeo'],
    ['Origen', ORIGEN_COSTEO[origen]],
  ];
}
