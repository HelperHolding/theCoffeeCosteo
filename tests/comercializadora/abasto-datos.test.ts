import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
const leer = vi.fn();
vi.mock('@/lib/comercializadora/consultas', () => ({ leerTodoCom: (...a: unknown[]) => leer(...a) }));

import { leerEstatusSku } from '@/lib/comercializadora/abasto/datos';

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
