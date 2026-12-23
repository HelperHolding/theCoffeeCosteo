import type { CanalServicio } from '@/lib/sucursales/servicio';
import {
  textoIguales,
  type ApagadosIguales,
  type ConteoMenu,
  type ItemRevisar,
  type LecturaMenu,
  type Nivel,
  type RespuestaMenu,
  type RespuestaMenuNacional,
} from '@/lib/sucursales/menu-rappi';
import { pct, type Filtro, type Fila, type Hoja } from '@/lib/reportes/excel';

const CANAL: Record<CanalServicio, string> = { normal: 'Rappi', turbo: 'Rappi Turbo' };
const NIVEL: Record<Nivel, string> = { grave: 'Grave', alto: 'Revisar', medio: 'Apagado', info: 'Info' };
/** «2026-12-24 00:00», en hora del centro como la pantalla: la hora de Rappi viene en UTC y cambiaba hasta el día. */
const centro = (iso: string | null) =>
  iso === null
    ? null
    : new Intl.DateTimeFormat('sv-SE', {
        timeZone: 'America/Mexico_City',
        dateStyle: 'short',
        timeStyle: 'short',
      }).format(new Date(iso));
const horas = (h: number | null) => (h === null ? null : Math.round(h * 10) / 10);

function conteo(c: ConteoMenu): Fila {
  return {
    Productos: c.productos,
    'Productos apagados': c.apagados,
    'Parte del menú apagada (%)': pct(c.productos ? c.apagados / c.productos : null),
    Toppings: c.toppings,
    'Toppings apagados': c.toppingsApagados,
    'No se pueden pedir': c.noSePuedenPedir,
    'Por revisar': c.revisar,
    'Sin foto': c.sinFoto,
    'Sin descripción': c.sinDescripcion,
  };
}

const revisar = (x: ItemRevisar & { sucursal?: string }, conSucursal: boolean): Fila => ({
  Nivel: NIVEL[x.nivel],
  ...(conSucursal ? { Sucursal: x.sucursal ?? null } : {}),
  Tienda: CANAL[x.canal],
  Tipo: x.tipo === 'topping' ? 'Topping' : 'Producto',
  Nombre: x.nombre,
  Categoría: x.categoria,
  'Precio (MXN)': x.precio === null ? null : Number(x.precio),
  Motivo: x.motivo,
  'Desde (hora del centro)': centro(x.desde),
  'Horas en ese estado': horas(x.horas),
  // Sin lectura propia de la tienda (`primera` null) no se sabe si ya estaba así.
  'Ya estaba así en la primera lectura': x.previo && x.primera ? 'Sí' : null,
  'Primera lectura (hora del centro)': x.previo ? centro(x.primera) : null,
  'Programado para volver (hora del centro)': centro(x.hasta),
});

/** Filtros del Menú en Rappi: cuándo fue la lectura. */
export function filtrosMenu(l: LecturaMenu, iguales: ApagadosIguales[] = []): Filtro[] {
  return [
    ['Menú en Rappi, lectura (hora del centro)', centro(l.fin) ?? 'sin lectura todavía'],
    ...(l.fallidas.length
      ? ([['Tiendas que fallaron en la lectura', l.fallidas.join(', ')]] as Filtro[])
      : []),
    ...(l.primeraProductos
      ? ([
          ['Productos apagados de cada tienda, leídos desde (hora del centro)', centro(l.primeraProductos)],
        ] as Filtro[])
      : []),
    ...(l.compartidas.length
      ? ([['Productos apagados del menú compartido (no usar)', l.compartidas.join(', ')]] as Filtro[])
      : []),
    ...iguales.map((x): Filtro => ['Revisar antes de usar', textoIguales(x)]),
  ];
}

/** Hojas del Menú en Rappi de una sucursal: conteo por tienda, todo lo por revisar (alertas e info), toppings y cambios. */
export function hojasMenu(d: RespuestaMenu): Hoja[] {
  if (d.lectura.estado === 'sin') return [];
  return [
    {
      nombre: 'Menú por tienda',
      filas: [
        ...d.canales.map((c) => ({ Tienda: CANAL[c.canal], ...conteo(c.conteo) })),
        ...(d.canales.length > 1 ? [{ Tienda: 'Total', ...conteo(d.totales) }] : []),
      ],
    },
    { nombre: 'Menú por revisar', filas: d.revisar.map((x) => revisar(x, false)) },
    {
      nombre: 'Toppings apagados',
      filas: d.toppingsApagados.flatMap((g) =>
        g.items.map((x) => ({
          Grupo: g.grupo,
          Topping: x.nombre,
          Tienda: CANAL[x.canal],
          'Productos que lo usan': x.productos,
          'Horas apagado': horas(x.horas),
          'Ya estaba así en la primera lectura': x.previo ? 'Sí' : null,
        })),
      ),
    },
    {
      nombre: 'Cambios del menú (24 h)',
      filas: d.cambios.map((x) => ({
        'Cuándo (hora del centro)': centro(x.cuando),
        Tienda: CANAL[x.canal],
        Tipo: x.tipo === 'topping' ? 'Topping' : 'Producto',
        Nombre: x.nombre,
        Cambio: x.disponible ? 'Se prendió' : 'Se apagó',
      })),
    },
  ];
}

/** Hojas del Menú en Rappi del Tablero (México o una ciudad): cada sucursal por canal (todas), apagados en varias y revisar. */
export function hojasMenuNacional(d: RespuestaMenuNacional): Hoja[] {
  if (d.lectura.estado === 'sin') return [];
  const porCanal = (['normal', 'turbo'] as const).flatMap((canal) =>
    d.porCanal[canal].map((s) => ({
      Tienda: CANAL[canal],
      Sucursal: s.nombre,
      Ciudad: s.ciudad,
      ...conteo(s.conteo),
      'Apagado más antiguo (horas)': horas(s.masAntiguo?.horas ?? null),
    })),
  );
  const enVarias = (['normal', 'turbo'] as const).flatMap((canal) =>
    d.enVarias[canal].map((x) => ({
      Tienda: CANAL[canal],
      Producto: x.nombre,
      Sucursales: x.sucursales.length,
      'Tiendas con el producto apagado': x.tiendasApagado,
      'Tiendas que tienen el producto': x.tiendasConProducto,
      'Parte apagada (%)': pct(x.parte),
      Abasto: x.abasto ? 'Posible falta de abasto' : null,
      'Sucursales con el producto apagado': x.sucursales.map((s) => s.nombre).join(', '),
    })),
  );
  return [
    {
      nombre: 'Menú por sucursal',
      filas: [
        ...d.sucursales.map((s) => ({ Sucursal: s.nombre, Ciudad: s.ciudad, ...conteo(s.conteo) })),
        { Sucursal: 'Total', Ciudad: null, ...conteo(d.totales) },
      ],
    },
    { nombre: 'Menú por sucursal y tienda', filas: porCanal },
    { nombre: 'Apagados en varias', filas: enVarias },
    { nombre: 'Menú por revisar', filas: d.revisar.map((x) => revisar(x, true)) },
    ...(d.sinLectura.length || d.sinTienda.length
      ? [
          {
            nombre: 'Menú sin lectura',
            filas: [
              ...d.sinLectura.map((s) => ({ Sucursal: s, Motivo: 'Sin lectura del menú todavía' })),
              ...d.sinTienda.map((s) => ({ Sucursal: s, Motivo: 'Sin tienda en el portal de Rappi' })),
            ],
          },
        ]
      : []),
  ];
}
