import { describe, expect, it } from 'vitest';
import { avisosEntregas, type FilaEntregaZoho } from '@/lib/comercializadora/entregasZoho';

const f = (x: Partial<FilaEntregaZoho>): FilaEntregaZoho => ({
  id: 1,
  folio: '#CMS3395',
  fecha: '2026-12-11',
  estado: 'pendiente',
  intentos: 0,
  salesorder_number: null,
  motivo: null,
  error: null,
  ...x,
});

describe('avisosEntregas', () => {
  it('avisa errores, omisiones por revisar y pendientes que ya fallaron', () => {
    const a = avisosEntregas([
      f({ id: 1 }),
      f({ id: 2, intentos: 2, error: 'Zoho 500' }),
      f({ id: 3, estado: 'error', salesorder_number: 'COM-OV-1', error: 'COM-OV-1: sin permiso' }),
      f({ id: 4, estado: 'omitido', motivo: 'Hay 2 OVs con la referencia CMS1.' }),
      f({
        id: 5,
        estado: 'omitido',
        motivo: 'El pedido no tiene número de Shopify (CMS…): no hay OV que buscar.',
      }),
      f({ id: 6, estado: 'hecho' }),
      f({ id: 7, estado: 'sin_cambios' }),
    ]);
    expect(a.map((x) => [x.id, x.tono])).toEqual([
      [2, 'reintento'],
      [3, 'error'],
      [4, 'error'],
    ]);
    expect(a[0].texto).toBe('Se reintentará (2 intentos): Zoho 500');
    expect(a[1]).toMatchObject({ ov: 'COM-OV-1', texto: 'COM-OV-1: sin permiso' });
  });
});
