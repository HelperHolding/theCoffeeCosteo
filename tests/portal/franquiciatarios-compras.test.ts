import { describe, expect, it } from 'vitest';
import {
  armarComprasGestor,
  comprasProveedoresPeriodo,
  comprasRecepcion,
  preciosVigentes,
  type RpcCompraRecepcion,
} from '@/lib/franquiciatarios/compras';
import type { FranqCompra, FranqCompraLinea } from '@/lib/franquiciatarios/tipos';

const compra = (id: number, o: Partial<FranqCompra> = {}): FranqCompra => ({
  id,
  company_id: 514,
  proveedor_id: 1,
  sin_solicitud: false,
  fecha_esperada: null,
  nota: null,
  barista_id: null,
  nombre: 'Gerente',
  registrado_por: 'u',
  registrado_en: `2026-12-0${id}T15:00:00Z`,
  ...o,
});
const linea = (
  id: number,
  compraId: number,
  cantidad: number,
  precio: number | null,
  orden = id,
): FranqCompraLinea => ({
  id,
  compra_id: compraId,
  company_id: 514,
  orden,
  insumo_id: id % 2 ? 7 : null,
  descripcion: `Renglón ${id}`,
  unidad: 'pieza',
  cantidad,
  precio,
});
const rec = (id: number, compraId: number, completo: boolean, en: string) => ({
  id,
  compra_id: compraId,
  company_id: 514,
  completo,
  observacion: completo ? null : 'Faltó',
  barista_id: null,
  nombre: 'Ana',
  registrado_por: 'u',
  registrado_en: en,
});

const datos = () => ({
  compras: [compra(1), compra(2), compra(3), compra(4, { sin_solicitud: true })],
  lineas: [
    linea(1, 1, 10, 18),
    linea(2, 1, 2, 45),
    linea(3, 2, 5, 20),
    linea(4, 3, 1, 99),
    linea(5, 4, 24, null),
  ],
  precios: [
    { id: 1, linea_id: 5, company_id: 514, precio: 15, nombre: 'G', registrado_por: 'u', registrado_en: '' },
    { id: 2, linea_id: 5, company_id: 514, precio: 16, nombre: 'G', registrado_por: 'u', registrado_en: '' },
  ],
  cancelaciones: [
    { compra_id: 3, company_id: 514, motivo: 'Doble', nombre: 'G', registrado_por: 'u', registrado_en: '' },
  ],
  recepciones: [rec(10, 1, false, '2026-12-05T18:00:00Z'), rec(11, 4, true, '2026-12-06T03:00:00Z')],
  recibido: [
    { recepcion_id: 10, linea_id: 1, company_id: 514, recibido: 8 },
    { recepcion_id: 10, linea_id: 2, company_id: 514, recibido: 2 },
    { recepcion_id: 11, linea_id: 5, company_id: 514, recibido: 24 },
  ],
  proveedores: [{ id: 1, nombre: 'Panadería Sol' }],
});

describe('compras a proveedores', () => {
  it('el último precio capturado manda sobre el del renglón', () => {
    const d = datos();
    const p = preciosVigentes(d.lineas, d.precios);
    expect(p.get(1)).toBe(18);
    expect(p.get(5)).toBe(16);
  });

  it('estado, totales pedidos y recibidos, y renglones sin precio', () => {
    const c = armarComprasGestor(datos());
    expect(c.map((x) => [x.id, x.estado])).toEqual([
      [4, 'recibida'],
      [3, 'cancelada'],
      [2, 'solicitada'],
      [1, 'con-diferencias'],
    ]);
    const uno = c.find((x) => x.id === 1)!;
    expect(uno).toMatchObject({
      totalPedido: 270,
      totalRecibido: 234,
      sinPrecio: 0,
      proveedor: 'Panadería Sol',
    });
    expect(c.find((x) => x.id === 2)).toMatchObject({ totalPedido: 100, totalRecibido: null });
    expect(c.find((x) => x.id === 4)).toMatchObject({ sinSolicitud: true, totalRecibido: 384, sinPrecio: 0 });
  });

  it('al P&L va lo recibido × precio por el día de operación de la recepción; sin precio se avisa', () => {
    const d = datos();
    // Sin la corrección de precio, la entrada directa queda sin precio.
    const sinCorreccion = armarComprasGestor({ ...d, precios: [] });
    expect(comprasProveedoresPeriodo(sinCorreccion, '2026-12-01', '2026-12-31')).toEqual({
      monto: 234,
      sinPrecio: 1,
    });
    const c = armarComprasGestor(d);
    expect(comprasProveedoresPeriodo(c, '2026-12-01', '2026-12-31')).toEqual({ monto: 618, sinPrecio: 0 });
    // La recepción del 6-dic a las 3:00 UTC (21:00 del 5 en CDMX) cuenta en el día 5.
    expect(comprasProveedoresPeriodo(c, '2026-12-05', '2026-12-05')).toEqual({ monto: 618, sinPrecio: 0 });
    expect(comprasProveedoresPeriodo(c, '2026-12-06', '2026-12-31')).toEqual({ monto: 0, sinPrecio: 0 });
  });

  it('la vista de Recepciones no trae precios aunque la RPC los mandara', () => {
    const rpc = [
      {
        id: 9,
        proveedor: 'Lala',
        sin_solicitud: false,
        fecha_esperada: null,
        nota: null,
        nombre: 'G',
        registrado_en: '2026-12-01T15:00:00Z',
        recepcion: null,
        lineas: [
          {
            id: 1,
            insumo_id: 7,
            descripcion: 'Leche',
            unidad: 'litro',
            cantidad: '12',
            recibido: null,
            precio: 26,
          },
        ],
      },
    ] as unknown as RpcCompraRecepcion[];
    const v = comprasRecepcion(rpc);
    expect(v[0]).toMatchObject({ estado: 'solicitada', lineas: [{ cantidad: 12, recibido: null }] });
    expect(JSON.stringify(v)).not.toMatch(/precio/);
  });
});
