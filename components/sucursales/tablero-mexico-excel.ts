import type { TableroMexico } from '@/lib/sucursales/contratos';
import { etiquetaOrigen, type FiltroOrigen } from '@/lib/sucursales/metricas';
import type { Origen } from '@/lib/sucursales/normalizar';
import { filtrar } from '@/lib/sucursales/resumen';
import { pct, pesos, type Filtro, type Fila, type Hoja } from '@/lib/reportes/excel';
import { ORIGENES } from './graficas-mexico';
import type { calcular } from './tablero-mexico';

type Calculo = ReturnType<typeof calcular>;

const nombreOrigen = (o: Origen) => (o === 'app' ? 'App' : etiquetaOrigen[o]);
const pasa = (o: Origen, f: FiltroOrigen) => f === 'todos' || o === f;
const hh = (h: number) => `${String(h).padStart(2, '0')}:00`;

/** Columnas «Venta <origen> (MXN)» de los orígenes del filtro. */
function porOrigen(por: Partial<Record<Origen, number>>, f: FiltroOrigen): Fila {
  const fila: Fila = {};
  for (const o of ORIGENES.filter((x) => pasa(x, f)))
    fila[`Venta ${nombreOrigen(o)} (MXN)`] = pesos(por[o] ?? 0);
  return fila;
}

/** Todos los productos de una lista (no solo el top 10 de la pantalla), con el filtro de origen. */
function productos(lista: TableroMexico['periodo']['productos'], f: FiltroOrigen): Fila[] {
  const filas = lista
    .map((p) => {
      const de = (Object.entries(p.por) as [Origen, [number, number]][]).filter(([o]) => pasa(o, f));
      return {
        p,
        lineas: de.reduce((a, [, x]) => a + x[0], 0),
        importe: de.reduce((a, [, x]) => a + x[1], 0),
        por: Object.fromEntries(de.map(([o, x]) => [o, x[1]])) as Partial<Record<Origen, number>>,
      };
    })
    .filter((x) => x.importe > 0)
    .sort((a, b) => b.importe - a.importe);
  const total = filas.reduce((a, x) => a + x.importe, 0);
  return filas.map((x, i) => ({
    Lugar: i + 1,
    Producto: x.p.nombre,
    Código: x.p.codigo || null,
    'Venta (MXN)': pesos(x.importe),
    'Parte (%)': pct(total ? x.importe / total : null),
    Líneas: x.lineas,
    Sucursales: x.p.sucursales,
    ...porOrigen(x.por, f),
  }));
}

/** Filtros del Tablero para la hoja «Filtros». */
export function filtrosTablero(datos: TableroMexico, v: Calculo, origen: FiltroOrigen): Filtro[] {
  return [
    ['Fechas', `${v.titulo}${v.modo === 'vivo' ? ' (en vivo)' : ''}`],
    ['Origen', origen === 'todos' ? 'Todo' : nombreOrigen(origen)],
    ['Periodo de abajo', `${datos.periodo.desde} al ${datos.periodo.hasta}`],
  ];
}

/**
 * Hojas del Excel de Ventas del Tablero (México o una ciudad): lo de arriba (el día o el rango) y el periodo de abajo,
 * con el filtro de origen, y todas las sucursales de cada ciudad (lo que en pantalla va plegado).
 */
export function hojasTablero(datos: TableroMexico, v: Calculo, origen: FiltroOrigen): Hoja[] {
  const c = v.comparable;
  const ticket = (venta: number, pedidos: number) => (pedidos ? pesos(venta / pedidos) : null);
  const resumen: Fila[] = [
    { Dato: v.titulo, Valor: pesos(v.hoy.venta), Unidad: 'MXN' },
    { Dato: 'Pedidos', Valor: v.hoy.pedidos, Unidad: 'pedidos' },
    { Dato: 'Ticket promedio', Valor: ticket(v.hoy.venta, v.hoy.pedidos), Unidad: 'MXN' },
    { Dato: 'Sucursales con venta', Valor: v.conVenta, Unidad: `de ${v.total}` },
    ...(v.rango ? [{ Dato: 'Promedio por día', Valor: pesos(v.rango.porDia), Unidad: 'MXN' }] : []),
    ...(c
      ? [
          { Dato: `Cambio de venta ${c.sufijo}`, Valor: pct(c.venta), Unidad: '%' },
          { Dato: 'Cambio de pedidos', Valor: pct(c.pedidos), Unidad: '%' },
          { Dato: 'Cambio de ticket', Valor: pct(c.ticket), Unidad: '%' },
        ]
      : []),
    ...(v.pico ? [{ Dato: `Hora pico (${hh(v.pico.hora)})`, Valor: v.pico.pedidos, Unidad: 'pedidos' }] : []),
    ...(v.ultimaHora
      ? [{ Dato: `Última hora (${v.ultimaHora.etiqueta})`, Valor: pesos(v.ultimaHora.venta), Unidad: 'MXN' }]
      : []),
    ...(v.sinCorte ? [{ Dato: 'Sucursales sin corte', Valor: v.sinCorte, Unidad: 'sucursales' }] : []),
    ...v.avisos.map((a) => ({ Dato: 'Aviso', Valor: a, Unidad: null })),
  ];

  const hojas: Hoja[] = [{ nombre: 'Resumen', filas: resumen }];

  if (v.rango)
    hojas.push({
      nombre: 'Venta por día',
      filas: v.rango.columnas.map((col) => {
        const total = Object.values(col.por).reduce<number>((a, x) => a + (x ?? 0), 0);
        return {
          Fecha: col.clave,
          'Venta (MXN)': pesos(total),
          ...porOrigen(col.por, origen),
          'Cambio vs mismo día semana anterior (%)': pct(col.delta),
        };
      }),
    });
  else
    hojas.push({
      nombre: 'Por hora',
      filas: Array.from({ length: 24 }, (_, h) => {
        const ventaHora = (o: Origen) =>
          (v.ventaTramo[o] ?? []).slice(h * 6, h * 6 + 6).reduce((a, x) => a + x, 0);
        const origenes = ORIGENES.filter((o) => pasa(o, origen));
        const pedidos = origenes.reduce((a, o) => a + (v.pedidosHora[o]?.[h] ?? 0), 0);
        return {
          Hora: `${hh(h)} a ${hh(h + 1)}`,
          Pedidos: pedidos,
          'Venta (MXN)': pesos(origenes.reduce((a, o) => a + ventaHora(o), 0)),
          ...Object.fromEntries(
            origenes.map((o) => [`Pedidos ${nombreOrigen(o)}`, v.pedidosHora[o]?.[h] ?? 0]),
          ),
          'Pedidos semana pasada': v.basePedidosHora ? v.basePedidosHora[h] : null,
        };
      }).filter((f) => f.Pedidos || f['Pedidos semana pasada']),
    });

  hojas.push({
    nombre: 'Por origen',
    filas: v.mezcla.map((m) => ({
      Origen: nombreOrigen(m.origen),
      'Venta (MXN)': pesos(m.venta),
      Pedidos: m.pedidos,
      'Ticket (MXN)': ticket(m.venta, m.pedidos),
      [`Cambio ${v.momento.columna} (%)`]: pct(m.delta),
    })),
  });

  hojas.push({
    nombre: 'Por ciudad',
    filas: v.ciudades.map((g) => ({
      Ciudad: g.ciudad,
      Sucursales: g.sucursales.length,
      'Con venta': g.conVenta,
      'Venta (MXN)': pesos(g.venta),
      Pedidos: g.pedidos,
      'Ticket (MXN)': ticket(g.venta, g.pedidos),
      [`Cambio ${v.momento.columna} (%)`]: pct(g.delta),
      ...porOrigen(g.por, origen),
    })),
  });

  hojas.push({
    nombre: 'Sucursales por ciudad',
    filas: v.ciudades.flatMap((g) =>
      g.sucursales.map((s) => ({
        Ciudad: g.ciudad,
        Sucursal: s.nombre,
        'Venta (MXN)': s.sinCorte ? null : pesos(s.venta),
        Pedidos: s.sinCorte ? null : s.pedidos,
        'Ticket (MXN)': s.sinCorte ? null : ticket(s.venta, s.pedidos),
        [`Cambio ${v.momento.columna} (%)`]: pct(s.delta),
        ...porOrigen(s.por, origen),
        Nota: s.sinCorte ? 'Sin corte todavía' : s.completa ? null : 'Lectura incompleta',
      })),
    ),
  });

  hojas.push({
    nombre: 'Por estado',
    filas: v.estados
      .slice()
      .sort((a, b) => b.venta - a.venta)
      .map((e) => ({
        Estado: e.clave,
        Sucursales: e.sucursales,
        'Venta (MXN)': pesos(e.venta),
        [`Cambio ${v.momento.columna} (%)`]: pct(e.delta),
        'Sin tienda en Rappi': e.sinCanal ?? null,
        Nombres: e.nombres.join(', '),
      })),
  });

  if (v.rango)
    hojas.push({ nombre: 'Más vendidos (rango)', filas: productos(datos.rango?.productos ?? [], origen) });

  if (v.sinTienda.length)
    hojas.push({
      nombre: 'Sin tienda en Rappi',
      filas: v.sinTienda.map((s) => ({ Sucursal: s.nombre, Ciudad: s.ciudad })),
    });

  // El periodo de abajo (semanas o rango propio).
  hojas.push({
    nombre: 'Periodo por semana',
    filas: v.semanas.map((w, i) => {
      const s = datos.periodo.semanas[i];
      const t = s ? filtrar(s.cifras, origen) : null;
      return {
        Semana: w.clave,
        'Venta (MXN)': pesos(t?.venta_cent ?? 0),
        Pedidos: t?.pedidos ?? 0,
        'Ticket (MXN)': t ? ticket(t.venta_cent, t.pedidos) : null,
        ...porOrigen(w.por, origen),
        'Cambio vs semana anterior (%)': pct(w.delta),
        'Días guardados': s?.dias ?? null,
      };
    }),
  });
  hojas.push({
    nombre: 'Periodo por día',
    filas: v.calendario.map((d) => ({
      Fecha: d.fecha,
      'Venta (MXN)': pesos(d.venta),
      Pedidos: d.pedidos,
      'Ticket (MXN)': ticket(d.venta, d.pedidos),
    })),
  });
  hojas.push({
    nombre: 'Periodo por sucursal',
    filas: v.tabla.map((s, i) => ({
      Lugar: i + 1,
      Sucursal: s.nombre,
      Ciudad: s.ciudad,
      'Venta (MXN)': pesos(s.venta),
      'Parte (%)': pct(s.parte),
      Pedidos: s.pedidos,
      'Ticket (MXN)': ticket(s.venta, s.pedidos),
      'Última semana vs anterior (%)': pct(s.delta),
      ...porOrigen(s.por, origen),
    })),
  });
  hojas.push({ nombre: 'Periodo más vendidos', filas: productos(datos.periodo.productos, origen) });
  return hojas;
}
