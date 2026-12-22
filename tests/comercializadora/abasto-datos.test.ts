import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
const leer = vi.fn();
vi.mock('@/lib/comercializadora/consultas', () => ({ leerTodoCom: (...a: unknown[]) => leer(...a) }));

import { leerEstatusSku, leerHistorialOc } from '@/lib/comercializadora/abasto/datos';

describe('leerEstatusSku', () => {
  it('estatus vigente: el de Zoho y, si no hay, el del catálogo', async () => {
    leer.mockResolvedValue([
      { sku: 'INS-DES-001', estatus: 'Compra Recurrente', zoho_estatus: null },
      { sku: 'EQ-DEL-003', estatus: 'Compra Recurrente', zoho_estatus: 'Prueba' },
      { sku: 'X', estatus: null, zoho_estatus: null },
    ]);
    expect(await leerEstatusSku({})).toEqual({ 'INS-DES-001': 'Compra Recurrente', 'EQ-DEL-003': 'Prueba', X: null });
    expect(leer).toHaveBeenCalledWith({}, 'com_catalogo', 'sku,estatus,zoho_estatus', 'sku');
  });
});

describe('leerHistorialOc', () => {
  it('líneas por OC (sin las aún no releídas) y lo recibido por SKU en cada recepción', async () => {
    leer.mockReset();
    leer.mockImplementation((_db: unknown, tabla: string) => Promise.resolve(tabla === 'com_compras_oc'
      ? [{ zoho_po_id: '1266', lineas: [{ sku: 'INS-DES-001', cantidad: 23, recibida: 23 }] }, { zoho_po_id: '1300', lineas: null }]
      : [{ zoho_receive_id: 'R1', zoho_po_id: '1266', fecha: '2026-10-28', skus: { 'INS-DES-001': 23 } }, { zoho_receive_id: 'R0', zoho_po_id: '1300', fecha: '2026-10-01', skus: null }]));
    expect(await leerHistorialOc({})).toEqual({
      lineas: { '1266': [{ sku: 'INS-DES-001', cantidad: 23, recibida: 23 }] },
      recibido: [{ zoho_po_id: '1266', fecha: '2026-10-28', skus: { 'INS-DES-001': 23 } }, { zoho_po_id: '1300', fecha: '2026-10-01', skus: {} }],
    });
  });
});
