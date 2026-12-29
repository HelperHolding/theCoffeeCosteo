// lib/comercializadora/exportar/excelVentas.ts
// El Reporte semanal como libro de Excel: una hoja por sección, con los mismos datos que el HTML y el PDF.
import type { Reporte } from '../../../supabase/functions/_shared/reporte/reporte.ts';
import type { Seccion } from '../../../supabase/functions/_shared/reporte/tipos.ts';
import { SIN_CLASIFICAR, TIPOS_ENVIO } from '../../../supabase/functions/_shared/reporte/config.ts';
import { finSemana } from '../../../supabase/functions/_shared/reporte/fechas.ts';
import { basePedidos, type Indicador, type Origen } from '../../../supabase/functions/_shared/reporte/surtido.ts';
import type { GrupoAtencion } from '../../../supabase/functions/_shared/reporte/atencion.ts';
import type { SaldoCliente } from '../../../supabase/functions/_shared/reporte/saldos.ts';
import { hojaError, type Celda, type HojaExcel } from './excel';

const TIPOS = [...TIPOS_ENVIO, SIN_CLASIFICAR];
const ORIGEN: Record<Origen, string> = { stock: 'Error de surtido (falta de stock)', pickeo: 'Error de pickeo', paqueteria: 'Paquetería', otro: 'Sin clasificar' };

function o<T>(nombre: string, s: Seccion<T>, f: (d: T) => HojaExcel[]): HojaExcel[] {
  return s.ok ? f(s.datos) : [hojaError(nombre, s.error)];
}
const cumple = (i: Indicador) => (i.cumple == null ? '' : i.cumple ? 'Sí' : 'No');
/** Metas en el reporte van en puntos (98 = 98%); en Excel, como fracción para el formato de porcentaje. */
const meta = (i: Indicador) => i.meta / 100;

function filasAtencion(grupo: string, g: GrupoAtencion): Celda[][] {
  return g.semanas.flatMap((s) => s.casos.map((c) => [grupo, s.lunes, c.ov, c.fecha, c.sucursal, c.cliente, c.tipo, c.resolucion, c.descripcion]));
}

const filasCliente = (tipo: string, fs: SaldoCliente[]): Celda[][] =>
  fs.map((f) => [tipo, f.cliente, f.nota, f.llenado, f.masAntigua, f.dias, f.saldo]);

export function hojasReporteVentas(r: Reporte, opc: { excluidasSucursales: string[]; aviso: string | null }): HojaExcel[] {
  const general: HojaExcel = {
    nombre: 'Reporte',
    filas: [
      ['Dato', 'Valor'],
      ['Reporte', 'Reporte semanal · Comercializadora'],
      ['Semana', `${r.lunes} a ${finSemana(r.lunes)}`],
      ['Saldos al', r.corte],
      ['Leído de Zoho Books', r.leidoEn],
      ...(opc.aviso ? [['Aviso', opc.aviso]] : []),
      ...(r.sinClasificar.length ? [['Valores de Zoho sin clasificar', r.sinClasificar.join('; ')]] : []),
      ['Fuente', 'Zoho Books (facturas, órdenes de venta, paquetes, notas de crédito y saldos). Las incidencias se capturan días después de la entrega; estas cifras pueden moverse.'],
    ],
  };

  const ventas = o('Ventas', r.ventas, (v) => [
    {
      nombre: 'Ventas',
      filas: [
        ['Concepto', 'Valor'],
        ['Ventas con IVA', v.total],
        ['Ventas sin IVA (aprox.)', v.sinIva],
        ['Pedidos facturados', v.pedidos],
        ['Diferencia vs semana anterior', v.difAnterior],
        ['Variación vs semana anterior', v.vsAnterior],
        ['Diferencia vs semana anterior (solo ordinario)', v.difAnteriorOrdinario],
        ['Variación vs semana anterior (solo ordinario)', v.vsAnteriorOrdinario],
        ['Promedio 5 semanas', v.promedio],
        ['Variación vs promedio 5 semanas', v.vsPromedio],
      ],
      formatosPorFila: [null, 'pesos', 'pesos', 'entero', 'pesos', 'porcentaje', 'pesos', 'porcentaje', 'pesos', 'porcentaje'],
    },
    {
      nombre: 'Ventas por semana',
      filas: [
        ['Semana (lunes)', ...TIPOS, 'Total'],
        ...v.semanas.map((s) => [s.lunes, ...TIPOS.map((t) => s.porTipo[t] ?? 0), s.total]),
      ],
      formatos: Object.fromEntries([...TIPOS, 'Total'].map((_, i) => [i + 1, 'pesos'])) as HojaExcel['formatos'],
    },
    {
      nombre: 'Top clientes',
      filas: [['#', 'Cliente', 'Sucursales', 'Total con IVA'], ...v.top.map((t, i) => [i + 1, t.nombre, t.sucursales.join(', '), t.total])],
      formatos: { 3: 'pesos' },
    },
  ]);

  const ENTREGAS = 'Entregas a tiempo Tres Guerras (guías)';
  const filaEntregas: Celda[][] = !r.entregas ? [] : r.entregas.ok
    ? [[ENTREGAS, r.entregas.datos.valor, null, null, r.entregas.datos.aTiempo, r.entregas.datos.universo]]
    : [[ENTREGAS, `No se pudo leer: ${r.entregas.error}`]];

  const surtido = o('Surtido', r.surtido, (s) => {
    const pedidos = basePedidos(s);
    return [
      {
        nombre: 'Surtido',
        filas: [
          ['Indicador', 'Valor', 'Meta', 'Cumple', 'Casos', 'Base (pedidos)'],
          ['Fill rate', s.fill.valor, meta(s.fill), cumple(s.fill), s.conFaltante, pedidos],
          ['Faltante / tardío por stock', s.stock.valor, meta(s.stock), cumple(s.stock), s.casos.stock, pedidos],
          ['Precisión de pickeo', s.pickeo.valor, meta(s.pickeo), cumple(s.pickeo), s.casos.pickeo, pedidos],
          ['Calidad física', s.fisica.valor, meta(s.fisica), cumple(s.fisica), s.casos.paqueteria, pedidos],
          ['Envío en tiempo (foráneos)', s.envio.valor, meta(s.envio), cumple(s.envio), s.envio.enMeta, s.envio.universo],
          ...filaEntregas,
          [],
          ['Pedidos facturados en la semana', s.pedidos ?? null],
          ['Pedidos enviados en la semana', s.enviados],
          ['Incidencias en total', s.incidenciasTotal],
          ['Envíos mismo día', s.envio.buckets[0]],
          ['Envíos a 1 día hábil', s.envio.buckets[1]],
          ['Envíos a 2 días hábiles', s.envio.buckets[2]],
          ['Envíos a más de 2 días hábiles', s.envio.buckets[3]],
        ],
        // Indicadores: valor y meta en porcentaje; casos y base quedan como enteros.
        formatosPorFila: [null, ...Array.from({ length: 5 + filaEntregas.length }, () => ({ 1: 'porcentaje', 2: 'porcentaje' }) as const)],
      },
      {
        nombre: 'Incidencias',
        filas: [['OV', 'Sucursal', 'Cliente', 'Origen', 'Tipo en Zoho', 'Estatus'], ...s.incidencias.map((f) => [f.ov, f.sucursal, f.cliente, ORIGEN[f.origen], f.tipo, f.resolucion || 'Abierta'])],
      },
      {
        nombre: 'Envíos fuera de meta',
        filas: [['OV', 'Sucursal', 'Fecha OV', 'Primer envío', 'Días hábiles'], ...s.envio.fuera.map((f) => [f.ov, f.sucursal, f.fecha, f.envio, f.dias])],
        formatos: { 4: 'entero' },
      },
    ];
  });

  const atencion = o('Atención', r.atencion, (a) => [
    {
      nombre: 'Atención',
      filas: [
        ['Grupo', 'Semana (lunes)', 'OV', 'Fecha OV', 'Sucursal', 'Cliente', 'Tipo', 'Estatus', 'Descripción'],
        ...filasAtencion('Sucursales propias', a.propias),
        ...filasAtencion('Clientes externos', a.externos),
      ],
    },
  ]);

  const notas = o('Notas de crédito', r.notas, (n) => [
    {
      nombre: 'Notas de crédito',
      filas: [['Folio', 'Fecha', 'Cliente', 'Sucursal', 'Descripción', 'Total'], ...n.filas.map((f) => [f.numero, f.fecha, f.cliente, f.sucursal, f.descripcion, f.total]), ['Total NC', null, null, null, null, n.total]],
      formatos: { 5: 'pesos' },
    },
  ]);

  const sucursales = o('Saldos sucursales', r.sucursales, (s) => [
    {
      nombre: 'Saldos sucursales',
      filas: [
        ['Sucursal', 'Dentro de crédito', `Fuera de crédito ${s.anio}`, `Antes de ${s.anio}`, 'Facturas abiertas'],
        ...s.filas.map((f) => [f.sucursal, f.dentro, f.fueraAnio, f.anteriores, f.facturas]),
        ['Total', s.dentro, s.fueraAnio, s.anteriores, s.facturas],
        ...(opc.excluidasSucursales.length ? [[], ['Excluye', opc.excluidasSucursales.join(', ')]] : []),
      ],
      formatos: { 1: 'pesos', 2: 'pesos', 3: 'pesos', 4: 'entero' },
    },
  ]);

  const externos = o('Saldos externos', r.externos, (e) => [
    {
      nombre: 'Saldos externos',
      filas: [
        ['Tipo', 'Cliente', 'Nota', 'Llenado de canal', 'Más antigua', 'Días', 'Saldo'],
        ...filasCliente('Sin crédito activo', e.filas),
        ...filasCliente('Crédito activo', e.creditos),
        ...filasCliente('Deuda interna (mismo corporativo)', e.interna),
        [],
        ['Subtotal sin créditos activos', null, null, null, null, null, e.subtotal],
        ['Subtotal créditos activos', null, null, null, null, null, e.subtotalCreditos],
        ['Total clientes externos', null, null, null, null, null, e.total],
        ['Total deuda interna', null, null, null, null, null, e.totalInterna],
        ...(e.anterior != null ? [['Total la semana pasada', null, null, null, null, null, e.anterior]] : []),
        ...e.excluidos.map((x) => ['Excluido', x.cliente, null, null, null, null, x.saldo]),
      ],
      formatos: { 3: 'pesos', 5: 'entero', 6: 'pesos' },
    },
  ]);

  const aperturas = o('Aperturas', r.aperturas, (a) => [
    {
      nombre: 'Aperturas',
      filas: [['Sucursal', 'Franquiciatario', 'OV', 'Pedido', 'Enviado', 'Estatus'], ...a.map((x) => [x.sucursal, x.cliente, x.ov, x.fecha, x.envio, x.envio ? 'Enviado' : 'Por enviar'])],
    },
  ]);

  return [general, ...ventas, ...surtido, ...atencion, ...notas, ...sucursales, ...externos, ...aperturas];
}
