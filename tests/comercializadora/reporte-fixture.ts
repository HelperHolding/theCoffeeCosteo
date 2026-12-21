// tests/comercializadora/reporte-fixture.ts
// Reporte semanal de ejemplo (semana del 16 nov) para las pruebas de las descargas HTML/PDF y Excel.
import type { Reporte } from '../../supabase/functions/_shared/reporte/reporte.ts';

const ind = (valor: number | null, meta: number, cumple: boolean | null) => ({ valor, meta, cumple });
export const base = (): Reporte => ({
  lunes: '2026-11-16', fin: '2026-11-22', corte: '2026-11-25', leidoEn: '2026-11-25T17:00:00Z', sinClasificar: [],
  ventas: { ok: true, datos: {
    total: 1193333.39, sinIva: 1028735.68, pedidos: 97, promedio: 1218378.9, vsPromedio: -0.021,
    difAnterior: -73601.84, vsAnterior: -0.058, difAnteriorOrdinario: -24657.99, vsAnteriorOrdinario: -0.023,
    top: Array.from({ length: 9 }, (_, i) => ({ nombre: `Cliente ${i + 1}`, sucursales: ['Suc A'], total: 1000 - i })),
    semanas: [{ lunes: '2026-11-16', total: 1193333.39, porTipo: { Ordinario: 1053000, 'Llenado de canal': 6000, Apertura: 134333.39 } }],
  } },
  surtido: { ok: true, datos: {
    pedidos: 97, enviados: 71, conFaltante: 35, incidenciasTotal: 36, casos: { stock: 29, pickeo: 6, paqueteria: 1, otro: 0 },
    fill: ind(0.507, 98, false), stock: ind(0.408, 1, false), pickeo: ind(0.915, 98, false), fisica: ind(0.014, 1, false),
    envio: { ...ind(1, 100, true), universo: 54, enMeta: 54, buckets: [8, 24, 22, 0], fuera: [] },
    incidencias: [{ ov: 'COM-OV-04809', sucursal: 'Marina Vallarta', cliente: 'MOP', origen: 'paqueteria', tipo: 'Derrame', resolucion: 'Resuelto' }],
  } },
  atencion: { ok: true, datos: {
    propias: { abiertas: 0, resueltasSemana: 0, semanas: [] },
    externos: { abiertas: 1, resueltasSemana: 0, semanas: [{ lunes: '2026-11-16', casos: [
      { ov: 'COM-OV-04883', fecha: '2026-11-17', sucursal: 'Ávila Camacho', cliente: 'Virtuo <MKT>', tipo: 'Pedido Incompleto', resolucion: 'En Proceso', resuelto: false, descripcion: 'Falta vaso\n12 oz' },
    ] }] },
  } },
  notas: { ok: false, error: 'Zoho no respondió: 429' },
  sucursales: { ok: true, datos: { anio: 2026, total: 30, dentro: 10, fueraAnio: 20, anteriores: 0, facturas: 2, filas: [{ sucursal: 'Ventura', dentro: 10, fueraAnio: 20, anteriores: 0, facturas: 2 }] } },
  externos: { ok: true, datos: {
    filas: [{ cliente: 'Tandem', nota: '', masAntigua: '2026-10-13', dias: 43, saldo: 100, llenado: 100 }], subtotal: 100,
    creditos: [{ cliente: 'Tandem', nota: 'Patio Santa Fe · crédito', masAntigua: '2026-06-29', dias: 149, saldo: 50, llenado: 0 }], subtotalCreditos: 50,
    total: 150, interna: [{ cliente: 'Marketing', nota: '', masAntigua: '2026-04-21', dias: 218, saldo: 70, llenado: 0 }], totalInterna: 70,
    excluidos: [{ cliente: 'Dodo Pizza', saldo: 22 }], anterior: 266433.05,
  } },
  aperturas: { ok: true, datos: [{ ov: 'COM-OV-05069', fecha: '2026-11-24', sucursal: 'Plaza Sania', cliente: 'Jorge Montelongo', envio: null, estadoEnvio: '' }] },
});
