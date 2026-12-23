import type { RespuestaConsumo } from '@/lib/sucursales/contratos';
import type { MotivoExcluido } from '@/lib/sucursales/consumo';
import type { FiltroOrigen } from '@/lib/sucursales/metricas';
import { pct, type Filtro, type Fila, type Hoja } from '@/lib/reportes/excel';
import { textoOrigen, textoPeriodo } from './costeo-excel';

const MOTIVOS: Record<MotivoExcluido, string> = {
  tamano: 'Tamaño sin verificar',
  personalizacion: 'Con personalización sin calcular',
  receta: 'Sin cantidades para el tamaño',
};
const UNIDAD: Record<string, string> = { gr: 'g', ml: 'ml', pza: 'pza' };
const unidad = (u: string) => UNIDAD[u] ?? u;
/** Cantidades con 3 decimales (las recetas traen fracciones). */
const q = (x: number) => Math.round(x * 1000) / 1000;

/**
 * Hojas del Excel de la sección Consumo de una sucursal: consumo TEÓRICO según receta (solo cantidades). Trae todo lo
 * que en pantalla se abre aparte: el cuadre de cada insumo, los insumos de cada producto y el consumo por día de cada
 * insumo (en pantalla, uno a la vez).
 */
export function hojasConsumoSucursal(d: RespuestaConsumo): Hoja[] {
  const separa = d.sucursal.rappi && d.origen === 'todos';
  const c = d.cobertura;
  const cobertura: Fila[] = [
    { Concepto: 'Unidades vendidas (A)', Unidades: c.lineas, 'Parte (%)': 100 },
    {
      Concepto: 'Generic (sin identificación)',
      Unidades: c.generico,
      'Parte (%)': pct(c.lineas ? c.generico / c.lineas : null),
    },
    {
      Concepto: 'Identificables (B = A − Generic)',
      Unidades: c.identificables,
      'Parte (%)': pct(c.lineas ? c.identificables / c.lineas : null),
    },
    {
      Concepto: 'Sin código (nombre ambiguo)',
      Unidades: c.sinCodigo,
      'Parte (%)': pct(c.lineas ? c.sinCodigo / c.lineas : null),
    },
    {
      Concepto: 'Código sin receta enlazada',
      Unidades: c.sinEnlace,
      'Parte (%)': pct(c.lineas ? c.sinEnlace / c.lineas : null),
    },
    {
      Concepto: 'Con receta enlazada',
      Unidades: c.conReceta,
      'Parte (%)': pct(c.lineas ? c.conReceta / c.lineas : null),
    },
    ...(Object.keys(MOTIVOS) as MotivoExcluido[]).map((k) => ({
      Concepto: `Fuera: ${MOTIVOS[k].toLocaleLowerCase('es-MX')}`,
      Unidades: c.excluidas[k],
      'Parte (%)': pct(c.lineas ? c.excluidas[k] / c.lineas : null),
    })),
    { Concepto: 'Entran al consumo', Unidades: c.incluidas, 'Parte (%)': pct(c.sobreTotal) },
    {
      Concepto: 'Entran al consumo, sobre identificables',
      Unidades: null,
      'Parte (%)': pct(c.sobreIdentificable),
    },
    { Concepto: 'De las que entran: con personalización ajustada', Unidades: c.ajustadas, 'Parte (%)': null },
    {
      Concepto: 'De las que entran: con opción con costo aún sin calcular',
      Unidades: c.sinContar,
      'Parte (%)': null,
    },
  ];

  const insumos: Fila[] = d.insumos.map((i) => ({
    Insumo: i.insumo,
    Categoría: i.categoria,
    Unidad: unidad(i.unidad),
    Cantidad: q(i.cantidad),
    ...(separa ? { 'Cantidad POS': q(i.cantidad - i.rappi), 'Cantidad Rappi': q(i.rappi) } : {}),
    'Productos que lo consumen': i.productos,
    'Unidades vendidas que lo llevan': i.unidades,
    'Unidades fuera': i.fuera.reduce((a, x) => a + x.unidades, 0),
  }));

  const cuadre: Fila[] = d.insumos.flatMap((i) => [
    ...i.detalle.map((x) => ({
      Insumo: i.insumo,
      Unidad: unidad(i.unidad),
      Producto: x.receta,
      'En combo': x.combo ?? null,
      Estado: 'Entra',
      Unidades: x.unidades,
      Cantidad: q(x.cantidad),
      ...(separa ? { 'Unidades Rappi': null as number | null, 'Cantidad Rappi': q(x.rappi) } : {}),
      Motivo: x.sinContar.length
        ? `Sin contar: ${x.sinContar.map((s) => `${s.nombre} (${s.unidades})`).join(', ')}`
        : null,
    })),
    ...i.fuera.map((x) => ({
      Insumo: i.insumo,
      Unidad: unidad(i.unidad),
      Producto: x.receta,
      'En combo': x.combo ?? null,
      Estado: `Fuera: ${MOTIVOS[x.motivo].toLocaleLowerCase('es-MX')}`,
      Unidades: x.unidades,
      Cantidad: null,
      ...(separa ? { 'Unidades Rappi': x.rappi, 'Cantidad Rappi': null as number | null } : {}),
      Motivo: x.razon,
    })),
  ]);

  const categorias: Fila[] = d.categorias.flatMap((g) =>
    g.totales.map((t) => ({
      Categoría: g.categoria,
      Insumos: g.insumos,
      Unidad: unidad(t.unidad),
      Cantidad: q(t.cantidad),
      ...(separa ? { 'Cantidad POS': q(t.cantidad - t.rappi), 'Cantidad Rappi': q(t.rappi) } : {}),
    })),
  );

  const productos: Fila[] = d.productos.map((p) => ({
    Producto: p.receta,
    'En combo': p.combo ?? null,
    'Unidades que entran': p.lineas,
    ...(Object.keys(MOTIVOS) as MotivoExcluido[]).reduce<Fila>((f, k) => {
      f[`Fuera: ${MOTIVOS[k].toLocaleLowerCase('es-MX')}`] = p.excluidas[k];
      return f;
    }, {}),
    Tamaños: p.tamanos.map((t) => `${t.tamano} (${t.lineas})`).join(', ') || null,
    Razones: p.razones.map((r) => `${r.razon} (${r.unidades})`).join('; ') || null,
  }));

  const insumosProducto: Fila[] = d.productos.flatMap((p) =>
    p.insumos.map((i) => ({
      Producto: p.receta,
      'En combo': p.combo ?? null,
      Insumo: i.insumo,
      Categoría: i.categoria,
      Unidad: unidad(i.unidad),
      Cantidad: q(i.cantidad),
    })),
  );

  const nombre = new Map(d.insumos.map((i) => [i.insumoId, i]));
  const porDia: Fila[] = d.diario.map((x) => ({
    Fecha: x.fecha,
    'Unidades vendidas': x.lineas,
    'Unidades que entran': x.incluidas,
  }));
  const porDiaInsumo: Fila[] = d.diario.flatMap((x) =>
    Object.entries(x.cantidades)
      .filter(([, v]) => v > 0)
      .map(([id, v]) => {
        const i = nombre.get(id);
        return {
          Fecha: x.fecha,
          Insumo: i?.insumo ?? id,
          Unidad: i ? unidad(i.unidad) : null,
          Cantidad: q(v),
          'Productos que lo llevan': x.unidades[id] ?? 0,
        };
      }),
  );

  const tamanos: Fila[] = d.tamanos.map((t) => ({ Tamaño: t.tamano, Unidades: t.lineas }));

  const sinReceta: Fila[] = d.sinReceta.map((x) => ({
    Producto: x.nombre,
    Unidades: x.unidades,
    ...(separa ? { 'De Rappi': x.rappi } : {}),
    Motivo: x.sinCodigo ? 'Sin código (nombre ambiguo)' : 'Código sin receta enlazada',
  }));

  return [
    { nombre: 'Cobertura', filas: cobertura },
    { nombre: 'Insumos', filas: insumos },
    { nombre: 'Cuadre por insumo', filas: cuadre },
    { nombre: 'Por categoría', filas: categorias },
    { nombre: 'Por producto', filas: productos },
    { nombre: 'Insumos por producto', filas: insumosProducto },
    { nombre: 'Por día', filas: porDia },
    { nombre: 'Por día e insumo', filas: porDiaInsumo },
    { nombre: 'Por tamaño', filas: tamanos },
    { nombre: 'Sin receta todavía', filas: sinReceta },
  ];
}

export function filtrosConsumoSucursal(
  d: RespuestaConsumo,
  desde: string,
  hasta: string,
  origen: FiltroOrigen,
): Filtro[] {
  return [
    ['Periodo', textoPeriodo(desde, hasta)],
    ['Origen', textoOrigen(origen)],
    ['Recetas leídas', d.recetasLeidasEn],
    ['Cantidades', 'Consumo teórico según receta, en la unidad de cada insumo (g, ml o pza)'],
  ];
}
