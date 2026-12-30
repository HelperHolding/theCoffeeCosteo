import type {
  Conciliacion,
  LecturaInfo,
  PedidoVista,
  RespuestaPedidos,
  RespuestaProductos,
  RespuestaRango,
  RespuestaTendencias,
  RespuestaVivo,
} from '@/lib/sucursales/contratos';
import {
  etiquetaOrigen,
  type FiltroOrigen,
  type ProductoResumen,
  type Resumen,
} from '@/lib/sucursales/metricas';
import { abiertaDesde, configDe } from '@/lib/sucursales/config';
import { PERIODOS_RAPIDOS, textoSinBase } from '@/lib/sucursales/periodo-rapido';
import type { CanalRappi, RappiPortalVista, TotalesRappi } from '@/lib/sucursales/rappi-portal';
import { pct, pesos, type Filtro, type Fila, type Hoja } from '@/lib/reportes/excel';

/**
 * Hojas del Excel de las pestañas de Ventas de una sucursal (En vivo, Rango, Tendencias, Productos, Pedidos y el portal
 * de Rappi). Cada una lleva lo que la pestaña muestra con sus filtros y el detalle completo (lo plegado o recortado en
 * pantalla). Los importes vienen en centavos y salen en pesos; la moneda va en el nombre de la columna.
 */

const hh = (h: number) => `${String(h).padStart(2, '0')}:00`;
const DIAS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];

/** Columna de dinero con la moneda de la sucursal: «Venta (MXN)». */
const $ = (nombre: string, moneda: string) => `${nombre} (${moneda})`;

export const nombreFiltroOrigen = (o: FiltroOrigen) => etiquetaOrigen[o];

/** Filas «Dato / Valor / Unidad» de los totales de un periodo (venta, ticket, descuentos, Rappi completa y neta). */
/**
 * `sinDetalle`: periodos de calendario, que no traen lo que la base no guarda por día. `sinDescuentos`: además hay Rappi de
 * Zoho, que no los trae.
 */
function filasTotales(
  k: Resumen,
  moneda: string,
  prefijo = '',
  sinDetalle = false,
  sinDescuentos = false,
): Fila[] {
  const p = prefijo ? `${prefijo}: ` : '';
  const filas: Fila[] = [
    { Dato: `${p}Venta cobrada`, Valor: pesos(k.ventaCent), Unidad: moneda },
    { Dato: `${p}Pedidos`, Valor: k.pedidos, Unidad: 'pedidos' },
    { Dato: `${p}Ticket promedio`, Valor: pesos(k.ticketCent), Unidad: moneda },
    ...(sinDescuentos
      ? []
      : [
          { Dato: `${p}Descuento otorgado`, Valor: pesos(k.descuentoCent), Unidad: moneda },
          { Dato: `${p}Descuento sobre precio de lista`, Valor: pct(k.tasaDescuento), Unidad: '%' },
        ]),
    ...(sinDetalle
      ? []
      : [{ Dato: `${p}Pedidos con descuento`, Valor: k.pedidosConDescuento, Unidad: 'pedidos' }]),
    { Dato: `${p}Líneas de producto`, Valor: k.lineas, Unidad: 'líneas' },
  ];
  if (sinDetalle) return filas;
  return [
    ...filas,
    { Dato: `${p}Venta completa (antes de descuentos)`, Valor: pesos(k.brutoCent), Unidad: moneda },
    { Dato: `${p}Promociones que paga Rappi`, Valor: pesos(k.descuentoRappiCent), Unidad: moneda },
    { Dato: `${p}Pagado con saldo de la app (no es venta)`, Valor: pesos(k.saldoAppCent), Unidad: moneda },
    ...(k.netoCent !== null
      ? [{ Dato: `${p}Neto reportado por la API`, Valor: pesos(k.netoCent), Unidad: moneda }]
      : []),
  ];
}

function filasComparativo(
  c: { venta: number | null; pedidos: number | null; ticket: number | null } | null,
  contra: string,
): Fila[] {
  if (!c) return [{ Dato: 'Comparativo', Valor: 'No disponible: lectura incompleta', Unidad: null }];
  return [
    { Dato: `Cambio de venta vs ${contra}`, Valor: pct(c.venta), Unidad: '%' },
    { Dato: `Cambio de pedidos vs ${contra}`, Valor: pct(c.pedidos), Unidad: '%' },
    { Dato: `Cambio de ticket vs ${contra}`, Valor: pct(c.ticket), Unidad: '%' },
  ];
}

function filasLectura(nombre: string, l: LecturaInfo): Fila[] {
  return [
    ...(l.estado !== 'completa'
      ? [
          {
            Dato: `Lectura ${nombre}`,
            Valor: l.estado === 'error' ? `Error: ${l.error ?? ''}` : 'Incompleta',
            Unidad: null,
          },
        ]
      : []),
    ...l.avisos.map((a) => ({ Dato: `Aviso (${nombre})`, Valor: a, Unidad: null })),
  ];
}

function filaConciliacion(c: Conciliacion, moneda: string): Fila[] {
  return [
    { Dato: 'Conciliación: suma de productos', Valor: pesos(c.productosCent), Unidad: moneda },
    { Dato: 'Conciliación: diferencia contra la venta', Valor: pesos(c.diferenciaCent), Unidad: moneda },
    { Dato: 'Conciliación: pedidos que no cuadran', Valor: c.pedidosNoCuadran, Unidad: 'pedidos' },
  ];
}

/** Todos los productos (no solo los primeros de la pantalla). */
function hojaProductos(
  nombre: string,
  productos: ProductoResumen[],
  moneda: string,
  sinDetalle = false,
): Hoja {
  return {
    nombre,
    filas: productos.map((x, i) => ({
      Lugar: i + 1,
      Producto: x.nombre,
      Código: x.sinCodigo ? null : x.codigo,
      'Sin código': x.sinCodigo ? 'Sí' : null,
      [$('Importe', moneda)]: pesos(x.importeCent),
      'Parte de la venta (%)': pct(x.participacion),
      ...(sinDetalle ? {} : { Pedidos: x.pedidos }),
      Líneas: x.lineas,
      ...(sinDetalle
        ? {}
        : {
            [$('Extra por personalización', moneda)]: pesos(x.extraCustomsCent),
            'Nombre en el POS': x.nombreProveedor ?? null,
          }),
    })),
  };
}

/** Lo que se ve al desplegar un producto: tamaños y personalizaciones. */
function hojaDetalleProductos(productos: ProductoResumen[], moneda: string): Hoja {
  return {
    nombre: 'Tamaños y personalizaciones',
    filas: productos.flatMap((x) => [
      ...x.tamanos.map((t) => ({
        Producto: x.nombre,
        Tipo: 'Tamaño',
        Nombre: t.nombre,
        'Líneas o veces': t.lineas,
        [$('Importe', moneda)]: null,
      })),
      ...x.customs.map((c) => ({
        Producto: x.nombre,
        Tipo: 'Personalización',
        Nombre: c.nombre,
        'Líneas o veces': c.veces,
        [$('Importe', moneda)]: pesos(c.importeCent),
      })),
    ]),
  };
}

function hojaPagos(
  pagos: { etiqueta: string; pedidos: number; ventaCent: number; participacion: number | null }[],
  moneda: string,
): Hoja {
  return {
    nombre: 'Formas de pago',
    filas: [...pagos]
      .sort((a, b) => b.ventaCent - a.ventaCent)
      .map((p) => ({
        'Forma de pago': p.etiqueta,
        Pedidos: p.pedidos,
        [$('Venta', moneda)]: pesos(p.ventaCent),
        'Parte (%)': pct(p.participacion),
      })),
  };
}

function hojaOrigenes(origenes: RespuestaVivo['origenes'], moneda: string): Hoja {
  return {
    nombre: 'Origen del pedido',
    filas: origenes.map((o) => ({
      Origen: etiquetaOrigen[o.origen],
      Pedidos: o.pedidos,
      [$('Venta', moneda)]: pesos(o.ventaCent),
      'Parte (%)': pct(o.participacion),
    })),
  };
}

/** Un renglón por pedido y otro por cada línea (con sus personalizaciones): lo que abre el detalle del pedido. */
function hojasPedidosVista(pedidos: PedidoVista[], moneda: string, nombre = 'Pedidos'): Hoja[] {
  return [
    {
      nombre,
      filas: pedidos.map((p) => ({
        Pedido: p.id,
        Fecha: p.fecha,
        Hora: p.hora,
        Origen: etiquetaOrigen[p.origen],
        'Forma de pago': p.pago,
        [$('Venta', moneda)]: pesos(p.ventaCent),
        [$('Descuento', moneda)]: pesos(p.descuentoCent),
        'Orden Rappi': p.numeroPedidoRappi,
        Productos: p.lineas.length,
        Detalle: p.lineas.map((l) => l.nombre).join(', '),
      })),
    },
    {
      nombre: `${nombre}: productos`,
      filas: pedidos.flatMap((p) =>
        p.lineas.flatMap((l) => [
          {
            Pedido: p.id,
            Fecha: p.fecha,
            Hora: p.hora,
            Tipo: 'Producto',
            Código: l.codigo,
            Nombre: l.nombre,
            [$('Importe', moneda)]: pesos(l.importeCent),
            'Descuento (%)': l.descuentoPct || null,
          },
          ...l.customs.map((c) => ({
            Pedido: p.id,
            Fecha: p.fecha,
            Hora: p.hora,
            Tipo: `Personalización de ${l.nombre}`,
            Código: c.codigo,
            Nombre: c.nombre,
            [$('Importe', moneda)]: pesos(c.importeCent),
            'Descuento (%)': c.descuentoPct || null,
          })),
        ]),
      ),
    },
  ];
}

// ——— En vivo (un día) ———

export function filtrosVivo(d: RespuestaVivo): Filtro[] {
  return [
    ['Día', `${d.corte.fecha}${d.corte.cerrado ? ' (día cerrado)' : ` (en vivo, corte ${d.corte.hora})`}`],
    ['Origen', nombreFiltroOrigen(d.origen)],
    ['Comparado con', `${d.base.dia} ${d.base.fecha}`],
  ];
}

export function hojasVivo(d: RespuestaVivo): Hoja[] {
  const m = d.sucursal.moneda;
  const contra = d.corte.cerrado
    ? `${d.base.dia} ${d.base.fecha}, día completo`
    : `${d.base.dia} ${d.base.fecha} a la misma hora`;
  const resumen: Fila[] = [
    { Dato: 'Día', Valor: d.corte.fecha, Unidad: null },
    { Dato: 'Corte (hora local)', Valor: d.corte.hora, Unidad: d.sucursal.zona },
    ...filasTotales(d.kpis, m),
    ...(d.kpisBase ? filasTotales(d.kpisBase, m, contra) : []),
    ...filasComparativo(d.comparativo, contra),
    ...(d.corte.cerrado
      ? []
      : [
          { Dato: 'Pedidos en los últimos 15 minutos', Valor: d.ritmo.ultimos15, Unidad: 'pedidos' },
          { Dato: 'Pedidos en la última hora', Valor: d.ritmo.ultimos60, Unidad: 'pedidos' },
          { Dato: 'Pedidos después del corte', Valor: d.posterioresAlCorte, Unidad: 'pedidos' },
        ]),
    ...(d.ultimoPedido ? [{ Dato: 'Último pedido', Valor: d.ultimoPedido.hora, Unidad: 'hora local' }] : []),
    ...filaConciliacion(d.conciliacion, m),
    ...d.insights.map((x) => ({ Dato: 'Frase', Valor: x.texto, Unidad: null })),
    ...filasLectura('del día', d.lecturas.hoy),
    ...filasLectura('de la comparación', d.lecturas.base),
  ];
  const porHora: Fila[] = d.porHora.hoy.map((h, i) => ({
    Hora: `${hh(i)} a ${hh(i + 1)}`,
    Pedidos: h.pedidos,
    [$('Venta', m)]: pesos(h.ventaCent),
    [$('Venta acumulada', m)]: pesos(d.curva.hoy[i] ?? null),
    'Pedidos comparación': d.porHora.base?.[i]?.pedidos ?? null,
    [$('Venta comparación', m)]: pesos(d.porHora.base?.[i]?.ventaCent ?? null),
    [$('Venta acumulada comparación', m)]: pesos(d.curva.base?.[i] ?? null),
  }));
  return [
    { nombre: 'Resumen', filas: resumen },
    { nombre: 'Por hora', filas: porHora },
    hojaProductos('Lo más vendido', d.productosTop, m),
    hojaDetalleProductos(d.productosTop, m),
    hojaPagos(d.pagos, m),
    hojaOrigenes(d.origenes, m),
    ...hojasPedidosVista(d.ultimosPedidos, m, 'Últimos pedidos'),
  ];
}

// ——— En vivo en modo Rango ———

export function filtrosRango(d: RespuestaRango): Filtro[] {
  return [
    [
      d.rapido ? nombreRapido(d.rapido.id) : 'Rango',
      `${d.periodo.desde} al ${d.periodo.hasta} (${d.periodo.dias} días${d.periodo.incluyeHoy ? ', hoy hasta ahora' : ''})`,
    ],
    ['Origen', nombreFiltroOrigen(d.origen)],
    ['Comparado con', d.rapido?.sinBase ? 'Sin comparación' : `${d.base.desde} al ${d.base.hasta}`],
  ];
}

const nombreRapido = (id: string) => PERIODOS_RAPIDOS.find((p) => p.id === id)!.texto;

export function hojasRango(d: RespuestaRango): Hoja[] {
  const m = d.sucursal.moneda;
  const r = d.rapido;
  const cfg = configDe(d.sucursal.companyId);
  const contra = `${d.base.desde} al ${d.base.hasta}`;
  const diasConVenta = d.porDia.filter((x) => x.pedidos > 0).length;
  const sinLeer = d.porDia.filter((x) => x.incompleto === 'sin-lectura').length;
  const resumen: Fila[] = [
    { Dato: 'Rango', Valor: `${d.periodo.desde} al ${d.periodo.hasta}`, Unidad: `${d.periodo.dias} días` },
    ...filasTotales(d.kpis, m, '', !!r, !!r?.rappiZohoHasta),
    {
      Dato: 'Venta promedio por día con venta',
      Valor: diasConVenta ? pesos(d.kpis.ventaCent / diasConVenta) : null,
      Unidad: m,
    },
    {
      Dato: 'Días con venta',
      Valor: diasConVenta,
      Unidad: sinLeer ? `de ${d.periodo.dias - sinLeer} leídos` : `de ${d.periodo.dias}`,
    },
    ...(d.kpisBase
      ? filasTotales(d.kpisBase, m, `Periodo anterior (${contra})`, !!r, r?.baseSinDescuentos)
      : []),
    ...(r?.comparable && r.comparable.hasta < d.periodo.hasta && !r.sinBase
      ? [
          {
            Dato: 'Días que entran en el cambio',
            Valor: `${r.comparable.desde} al ${r.comparable.hasta}`,
            Unidad: null,
          },
        ]
      : []),
    ...(r?.sinBase
      ? [{ Dato: 'Comparativo', Valor: textoSinBase(r.sinBase), Unidad: null }]
      : filasComparativo(d.comparativo, contra)),
    ...filaConciliacion(d.conciliacion, m).slice(0, r ? 2 : undefined),
    ...(r?.rappiZohoHasta
      ? [
          {
            Dato: `Rappi hasta el ${r.rappiZohoHasta}`,
            Valor: 'Zoho Analytics, sin desglose de descuentos',
            Unidad: null,
          },
        ]
      : []),
    ...filasLectura('del rango', d.lecturas.periodo),
    ...filasLectura('del periodo anterior', d.lecturas.base),
  ];
  return [
    { nombre: 'Resumen', filas: resumen },
    ...(r?.porMes
      ? [
          {
            nombre: 'Por mes',
            filas: r.porMes.map((x) => ({
              Mes: x.mes,
              'Días sin lectura': x.sinLeer,
              Pedidos: x.sinLectura ? null : x.pedidos,
              [$('Venta', m)]: x.sinLectura ? 'Sin lectura' : pesos(x.ventaCent),
              'Ticket promedio': x.pedidos ? pesos(x.ventaCent / x.pedidos) : null,
              'Días comparados': x.base ? `${x.base.desde} al ${x.base.hasta}` : null,
              'Pedidos año anterior': x.base?.pedidos ?? null,
              [$('Venta año anterior', m)]: pesos(x.base?.ventaCent ?? null),
            })),
          },
        ]
      : []),
    {
      nombre: 'Por día',
      filas: d.porDia.map((x) => ({
        Fecha: x.fecha,
        Pedidos: x.incompleto === 'sin-lectura' ? null : x.pedidos,
        [$('Venta', m)]: x.incompleto === 'sin-lectura' ? 'Sin lectura' : pesos(x.ventaCent),
        'Ticket promedio': x.pedidos ? pesos(x.ventaCent / x.pedidos) : null,
        'Fecha comparada': x.base?.fecha ?? null,
        'Pedidos comparación': x.base?.pedidos ?? null,
        [$('Venta comparación', m)]: pesos(x.base?.ventaCent ?? null),
        'Cambio de venta (%)':
          !x.incompleto && x.base?.ventaCent && abiertaDesde(cfg, x.base.fecha)
            ? pct(x.ventaCent / x.base.ventaCent - 1)
            : null,
      })),
    },
    {
      nombre: 'Por hora',
      filas: d.porHora.periodo.map((h, i) => ({
        Hora: `${hh(i)} a ${hh(i + 1)}`,
        Pedidos: h.pedidos,
        [$('Venta', m)]: pesos(h.ventaCent),
        'Pedidos periodo anterior': d.porHora.base?.[i]?.pedidos ?? null,
        [$('Venta periodo anterior', m)]: pesos(d.porHora.base?.[i]?.ventaCent ?? null),
      })),
    },
    hojaProductos('Lo más vendido', d.productosTop, m, !!r),
    ...(r ? [] : [hojaDetalleProductos(d.productosTop, m)]),
    hojaPagos(d.pagos, m),
    hojaOrigenes(d.origenes, m),
  ];
}

// ——— Tendencias (semanas) ———

export function filtrosTendencias(d: RespuestaTendencias, semanas: number): Filtro[] {
  const s = d.semanas;
  return [
    [
      'Semanas',
      `${semanas} semanas${s.length ? ` (${s[0].desde} al ${s.at(-1)!.hasta}), lunes a domingo` : ''}`,
    ],
    ['Origen', nombreFiltroOrigen(d.origen)],
  ];
}

export function hojasTendencias(d: RespuestaTendencias): Hoja[] {
  const m = d.sucursal.moneda;
  const resumen: Fila[] = [
    { Dato: 'Semanas completas', Valor: d.semanasCompletas, Unidad: `de ${d.semanas.length}` },
    ...filasTotales(d.totales, m, 'Semanas completas'),
    {
      Dato: 'Promedio semanal',
      Valor: d.semanasCompletas ? pesos(d.totales.ventaCent / d.semanasCompletas) : null,
      Unidad: m,
    },
    ...filaConciliacion(d.conciliacion, m),
    ...d.semanas.flatMap((s) => filasLectura(`semana del ${s.desde}`, s.lectura)),
  ];
  return [
    { nombre: 'Resumen', filas: resumen },
    {
      nombre: 'Por semana',
      filas: d.semanas.map((s) => ({
        Desde: s.desde,
        Hasta: s.hasta,
        Completa: s.kpis ? 'Sí' : 'No (lectura incompleta)',
        [$('Venta', m)]: pesos(s.kpis?.ventaCent ?? null),
        Pedidos: s.kpis?.pedidos ?? null,
        [$('Ticket promedio', m)]: pesos(s.kpis?.ticketCent ?? null),
        [$('Descuento', m)]: pesos(s.kpis?.descuentoCent ?? null),
        'Descuento sobre precio de lista (%)': pct(s.kpis?.tasaDescuento ?? null),
        'Cambio vs semana anterior (%)': pct(s.variacionVenta),
      })),
    },
    {
      nombre: 'Pagos por semana',
      filas: d.semanas.flatMap((s) =>
        s.pagos.map((p) => ({
          Semana: s.desde,
          'Forma de pago': p.etiqueta,
          Pedidos: p.pedidos,
          [$('Venta', m)]: pesos(p.ventaCent),
          'Parte (%)': pct(p.participacion),
        })),
      ),
    },
    {
      nombre: 'Origen por semana',
      filas: d.semanas.flatMap((s) =>
        s.origenes.map((o) => ({
          Semana: s.desde,
          Origen: etiquetaOrigen[o.origen],
          Pedidos: o.pedidos,
          [$('Venta', m)]: pesos(o.ventaCent),
          'Parte (%)': pct(o.participacion),
        })),
      ),
    },
    {
      nombre: 'Pedidos por día y hora',
      filas: d.mapa.map((horas, i) => ({
        Día: DIAS[i] ?? `Día ${i + 1}`,
        ...Object.fromEntries(horas.map((v, h) => [hh(h), v === null ? null : Math.round(v * 10) / 10])),
      })),
    },
  ];
}

// ——— Productos ———

export function filtrosProductos(d: RespuestaProductos, a: { buscar: string; orden: string }): Filtro[] {
  return [
    ['Periodo', `${d.lectura.desde} al ${d.lectura.hasta}`],
    ['Origen', nombreFiltroOrigen(d.origen)],
    ...(a.buscar.trim() ? ([['Búsqueda', a.buscar.trim()]] as Filtro[]) : []),
    ['Orden', a.orden],
  ];
}

/** `lista`: los productos como se ven (búsqueda y orden aplicados). */
export function hojasProductos(d: RespuestaProductos, lista: ProductoResumen[]): Hoja[] {
  const m = d.sucursal.moneda;
  return [
    {
      nombre: 'Resumen',
      filas: [
        { Dato: 'Periodo', Valor: `${d.lectura.desde} al ${d.lectura.hasta}`, Unidad: null },
        ...filasTotales(d.totales, m),
        ...filaConciliacion(d.conciliacion, m),
        ...filasLectura('del periodo', d.lectura),
      ],
    },
    hojaProductos('Productos', lista, m),
    hojaDetalleProductos(lista, m),
    {
      nombre: 'Personalizaciones',
      filas: [...d.personalizaciones]
        .sort((a, b) => b.veces - a.veces)
        .map((c) => ({ Personalización: c.nombre, Veces: c.veces, [$('Importe', m)]: pesos(c.importeCent) })),
    },
  ];
}

// ——— Pedidos (paginados) ———

export function filtrosPedidos(d: RespuestaPedidos, a: { desde: string; hasta: string }): Filtro[] {
  const pago = d.pago ? (d.metodos.find((x) => x.metodo === d.pago)?.etiqueta ?? d.pago) : 'Todas';
  return [
    ['Fechas', a.desde === a.hasta ? a.desde : `${a.desde} al ${a.hasta}`],
    ['Origen', nombreFiltroOrigen(d.origen)],
    ['Forma de pago', pago],
    [
      'Página',
      `${d.pagina} de ${d.paginas}: el Excel trae solo los ${d.pedidos.length} pedidos de esta página (${d.total} en total con estos filtros)`,
    ],
  ];
}

export function hojasPedidos(d: RespuestaPedidos): Hoja[] {
  return hojasPedidosVista(d.pedidos, d.sucursal.moneda);
}

// ——— Portal de Rappi ———

const CANALES: { id: CanalRappi; nombre: string }[] = [
  { id: 'normal', nombre: 'Normal' },
  { id: 'turbo', nombre: 'Turbo' },
];

export function filtrosRappiPortal(
  d: RappiPortalVista,
  a: { canal: CanalRappi | 'todos'; buscar: string },
): Filtro[] {
  return [
    ['Periodo', `${d.desde} al ${d.hasta}`],
    ['Tienda de Rappi', a.canal === 'todos' ? 'Normal + Turbo' : a.canal === 'normal' ? 'Normal' : 'Turbo'],
    ...(a.buscar.trim() ? ([['Búsqueda', a.buscar.trim()]] as Filtro[]) : []),
  ];
}

function filasTotalesRappi(t: TotalesRappi, moneda: string, prefijo: string): Fila[] {
  const p = `${prefijo}: `;
  return [
    { Dato: `${p}Pedidos terminados`, Valor: t.pedidos, Unidad: 'pedidos' },
    { Dato: `${p}Venta completa (precio Rappi)`, Valor: pesos(t.ventaCent), Unidad: moneda },
    { Dato: `${p}Descuento que paga la tienda`, Valor: pesos(t.descuentoTiendaCent), Unidad: moneda },
    { Dato: `${p}Venta neta`, Valor: pesos(t.ventaNetaCent), Unidad: moneda },
    { Dato: `${p}Promociones que paga Rappi`, Valor: pesos(t.descuentoRappiCent), Unidad: moneda },
    {
      Dato: `${p}Ticket promedio (venta completa)`,
      Valor: t.pedidos ? pesos(t.ventaCent / t.pedidos) : null,
      Unidad: moneda,
    },
    { Dato: `${p}Unidades vendidas`, Valor: t.unidades, Unidad: 'unidades' },
    { Dato: `${p}Cancelados`, Valor: t.cancelados, Unidad: 'pedidos' },
    { Dato: `${p}Venta cancelada`, Valor: pesos(t.canceladosCent), Unidad: moneda },
    { Dato: `${p}En otro estado`, Valor: t.otros, Unidad: 'pedidos' },
    { Dato: `${p}En disputa`, Valor: t.enDisputa, Unidad: 'pedidos' },
  ];
}

/**
 * `productos` y `pedidos`: como se ven (tienda y búsqueda aplicadas). Los pedidos van todos, no solo la primera tanda
 * de la tabla; los importes del portal llegan en pesos.
 */
export function hojasRappiPortal(
  d: RappiPortalVista,
  a: {
    moneda: string;
    canal: CanalRappi | 'todos';
    productos: RappiPortalVista['productos'];
    pedidos: RappiPortalVista['pedidos'];
  },
): Hoja[] {
  const m = a.moneda;
  const canales = a.canal === 'todos' ? CANALES : CANALES.filter((c) => c.id === a.canal);
  const nombreCanal = (c: CanalRappi) => CANALES.find((x) => x.id === c)!.nombre;
  const resumen: Fila[] = [
    { Dato: 'Periodo', Valor: `${d.desde} al ${d.hasta}`, Unidad: null },
    ...(a.canal === 'todos' ? filasTotalesRappi(d.totales, m, 'Normal + Turbo') : []),
    ...canales.flatMap((c) => filasTotalesRappi(d.porCanal[c.id], m, `Tienda ${c.nombre}`)),
    ...(d.ultimaOk ? [{ Dato: 'Última lectura del portal', Valor: d.ultimaOk, Unidad: null }] : []),
    ...(d.ultimaCorrida && !['ok', 'sin_ordenes'].includes(d.ultimaCorrida.estado)
      ? [
          {
            Dato: 'Última corrida con falla',
            Valor: `${d.ultimaCorrida.estado}: ${d.ultimaCorrida.mensaje ?? ''}`,
            Unidad: d.ultimaCorrida.inicio,
          },
        ]
      : []),
  ];
  const hojas: Hoja[] = [
    { nombre: 'Resumen', filas: resumen },
    {
      nombre: 'Productos Rappi',
      filas: a.productos.map((p, i) => ({
        Lugar: i + 1,
        Producto: p.nombre,
        Unidades: p.unidades,
        [$('Venta completa', m)]: pesos(p.ventaCent),
        ...Object.fromEntries(canales.map((c) => [`Unidades ${c.nombre}`, p.porCanal[c.id]])),
      })),
    },
    {
      nombre: 'Opciones por producto',
      filas: a.productos.flatMap((p) =>
        p.opciones.map((o) => ({
          Producto: p.nombre,
          Categoría: o.categoria,
          Opción: o.descripcion,
          Veces: o.veces,
        })),
      ),
    },
    {
      nombre: 'Pedidos Rappi',
      filas: a.pedidos.map((p) => ({
        Pedido: p.id,
        Tienda: nombreCanal(p.canal),
        Fecha: p.fecha,
        Hora: p.creado.slice(11, 16),
        Estado: p.estado_nombre,
        'En disputa': p.en_disputa ? (p.estado_disputa ?? 'Sí') : null,
        'Forma de pago': p.metodo_pago,
        [$('Venta completa', m)]: p.bruto,
        [$('Descuento que paga la tienda', m)]: p.descuento_venta ?? null,
        [$('Descuento total del aliado', m)]: p.descuento_aliado,
        Unidades: p.productos.reduce((s, x) => s + x.unidades, 0),
        Productos: p.productos.map((x) => `${x.unidades} × ${x.nombre}`).join(', '),
      })),
    },
    {
      nombre: 'Pedidos Rappi: productos',
      filas: a.pedidos.flatMap((p) =>
        p.productos.flatMap((x) => [
          {
            Pedido: p.id,
            Fecha: p.fecha,
            Tipo: 'Producto',
            Nombre: x.nombre,
            Categoría: null,
            Unidades: x.unidades,
            [$('Precio', m)]: x.precio,
          },
          ...x.opciones.map((o) => ({
            Pedido: p.id,
            Fecha: p.fecha,
            Tipo: `Opción de ${x.nombre}`,
            Nombre: o.descripcion,
            Categoría: o.categoria,
            Unidades: o.unidades,
            [$('Precio', m)]: o.precio,
          })),
        ]),
      ),
    },
  ];
  if (d.faltantes.length)
    hojas.push({
      nombre: 'Días con pedidos faltantes',
      filas: d.faltantes.map((f) => ({
        Fecha: f.fecha,
        Tienda: nombreCanal(f.canal),
        'Pedidos contados': f.total,
        'Pedidos devueltos': f.devueltos,
      })),
    });
  return hojas;
}
