import { describe, expect, it, vi } from 'vitest';
vi.mock('server-only', () => ({}));
import { archivoAbasto, htmlAbasto } from '@/lib/comercializadora/exportar/reporteAbasto';
import { hojasAbasto } from '@/lib/comercializadora/exportar/excelAbasto';
import type { DatosAbasto } from '@/lib/comercializadora/abasto/armar';
import { armarChoque } from '../../supabase/functions/_shared/abasto/choque.ts';

const choque = armarChoque(
  [
    { ov: 'COM-OV-04765', sucursal: 'Ciudad Juárez', cliente: 'Franquicia CJ', fecha: '2026-11-10', descripcion: '', leido: true,
      lineas: [{ sku: 'INS-DES-026', nombre: 'Vaso 12 oz + manga', pedido: 2, enviado: 1, precio: 2800 }] },
    { ov: 'COM-OV-04830', sucursal: 'Ottawa', cliente: 'C', fecha: '2026-11-13', descripcion: 'Sin <vaso>', leido: false, lineas: [] },
  ],
  { ocs: [{ zoho_po_id: '1', folio: 'COM-OC-01266', proveedor: 'Prov', comprador: 'V', emision: '2026-10-01', arribo: '2026-10-15', estado: 'issued',
    received_status: '', monto_ins: 0, por_categoria: {}, es_registro: false }],
    recepciones: [], lineas: [{ zoho_po_id: '1', sku: 'INS-DES-026', nombre: 'x', pendiente: 5 }], leadTimes: { 'INS-DES-026': { dias: 15, omision: false } } },
  { 'INS-DES-026': 'Prueba' },
);
const a: DatosAbasto = {
  semana: '2026-11-09', aviso: null, venta: 1231357.1,
  surtido: { fill: { valor: 0.81, meta: 98, cumple: false }, stock: { valor: 0.172, meta: 1, cumple: false }, casos: { stock: 20 } } as DatosAbasto['surtido'],
  k: { venta: 0, compras: 620134.37, ratio: 0.504, semaforo: 'ok', llegaron: { n: 0, primeras: 0, mismas: 0, antes: 0 }, entregas: { aTiempo: 12, tarde: 5, sinFecha: 0, pct: 0.706 }, lead: null, mayor: null },
  choque: { ok: true, datos: choque },
};

describe('exportar Abasto vs Venta', () => {
  it('HTML: resumen, conteo por causa, la fila del artículo con su OC y el bloque sin detalle, escapado y sin scripts', () => {
    const h = htmlAbasto(a);
    expect(h).toContain('Abasto vs Venta');
    expect(h).toContain('9 nov – 15 nov');
    expect(h).toContain('$1,231,357.10');
    expect(h).toContain('50.4%');
    expect(h).toContain('Proveedor atrasado: 1 OV');
    expect(h).toContain('INS-DES-026');
    expect(h).toContain('COM-OC-01266');
    expect(h).toContain('COM-OV-04765 · Ciudad Juárez');
    expect(h).toContain('Sin &lt;vaso&gt;');
    expect(h).toContain('no se pudo leer el detalle en Zoho');
    expect(h).not.toContain('<script');
    expect(h).not.toMatch(/[▲▼≥≤→]/);
  });
  it('HTML: sección pendiente de actualizar o con error', () => {
    expect(htmlAbasto({ ...a, choque: null })).toContain('Actualiza el reporte');
    expect(htmlAbasto({ ...a, choque: { ok: false, error: 'No se pudo leer com_compras_oc' } })).toContain('No se pudo leer com_compras_oc');
  });
  it('hojas: resumen, una fila por artículo y OV con números, y sin detalle', () => {
    const [resumen, faltantes, sinDetalle] = hojasAbasto(a);
    expect(resumen.nombre).toBe('Resumen');
    expect(resumen.filas).toContainEqual(['Venta (con IVA)', 1231357.1]);
    expect(resumen.filas).toContainEqual(['Fill rate', 0.81]);
    expect(faltantes.filas[0]).toEqual(['SKU', 'Artículo', 'OV', 'Sucursal', 'Cliente', 'Fecha de surtido', 'Pedido', 'Enviado', 'Venta no surtida',
      'OC que lo cubría', 'Proveedor', 'Llegada', 'Días de atraso', 'Lead time (días)', 'Causa']);
    expect(faltantes.filas[1]).toEqual(['INS-DES-026', 'Vaso 12 oz + manga', 'COM-OV-04765', 'Ciudad Juárez', 'Franquicia CJ', '2026-11-10', 2, 1, 2800,
      'COM-OC-01266', 'Prov', '2026-10-15', 26, 15, 'Proveedor atrasado']);
    expect(sinDetalle.filas).toEqual([['OV', 'Sucursal', 'Incidencia', 'Detalle en Zoho'], ['COM-OV-04830', 'Ottawa', 'Sin <vaso>', 'No se pudo leer']]);
  });
  it('hojas con la sección en error', () => {
    const hojas = hojasAbasto({ ...a, choque: { ok: false, error: 'falló' } });
    expect(hojas[1].filas).toEqual([['No se pudo leer esta sección'], ['falló']]);
  });
  it('nombre de archivo', () => {
    expect(archivoAbasto('2026-11-09', 'pdf')).toBe('abasto-vs-venta-2026-11-09.pdf');
  });
});
