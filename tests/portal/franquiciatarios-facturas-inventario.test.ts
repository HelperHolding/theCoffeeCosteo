import { describe, expect, it } from 'vitest';
import { archivosFactura, etiquetaFactura, MAX_BYTES_FACTURA } from '@/lib/franquiciatarios/facturas';
import { inventarioDeHoy, ultimoInventario } from '@/lib/franquiciatarios/conteos';
import { armarPedidos } from '@/lib/franquiciatarios/pedidos';

const U = '63e994a6-5cbc-4605-b0d0-78bde4264890';
const ruta = (company = 514, ext = 'jpg', u = U) =>
  `${company}/${u}/0b7d7c1e-0d4e-4a52-9a1f-0c7f2f1d9a11.${ext}`;

describe('factura de la recepción (migración 125)', () => {
  it('acepta de 1 a 10 archivos de la sucursal con su tipo y extensión', () => {
    expect(
      archivosFactura([{ ruta: ruta(), nombre: ' factura.jpg ', tipo: 'image/jpeg', tamano: 1200.4 }], 514),
    ).toEqual([{ ruta: ruta(), nombre: 'factura.jpg', tipo: 'image/jpeg', tamano: 1200 }]);
    expect(
      archivosFactura([{ ruta: ruta(514, 'pdf'), tipo: 'application/pdf' }], 514)?.[0].nombre,
    ).toBeNull();
  });

  it('rechaza vacío, otra sucursal, extensión que no es de su tipo, repetidos, de más o muy pesados', () => {
    expect(archivosFactura([], 514)).toBeNull();
    expect(archivosFactura(null, 514)).toBeNull();
    expect(archivosFactura([{ ruta: ruta(459), tipo: 'image/jpeg' }], 514)).toBeNull();
    expect(archivosFactura([{ ruta: ruta(514, 'pdf'), tipo: 'image/jpeg' }], 514)).toBeNull();
    expect(archivosFactura([{ ruta: ruta(), tipo: 'text/html' }], 514)).toBeNull();
    expect(archivosFactura([{ ruta: '514/../x.jpg', tipo: 'image/jpeg' }], 514)).toBeNull();
    const a = { ruta: ruta(), tipo: 'image/jpeg' };
    expect(archivosFactura([a, a], 514)).toBeNull();
    expect(
      archivosFactura(
        Array.from({ length: 11 }, () => a),
        514,
      ),
    ).toBeNull();
    expect(archivosFactura([{ ...a, tamano: MAX_BYTES_FACTURA + 1 }], 514)).toBeNull();
  });

  it('etiqueta corta de cada archivo', () => {
    expect(etiquetaFactura({ tipo: 'application/pdf' }, 0, 1)).toBe('Factura en PDF');
    expect(etiquetaFactura({ tipo: 'image/jpeg' }, 0, 1)).toBe('Foto de la factura');
    expect(etiquetaFactura({ tipo: 'image/jpeg' }, 1, 3)).toBe('Foto 2 de 3');
  });

  it('la recepción del pedido lleva su id para ligar la factura', () => {
    const [p] = armarPedidos(
      [
        {
          id: 'b20b9146-4b52-451d-8df2-1882c5578d04',
          apertura_id: '397',
          fecha_pedido: '2026-12-11T16:23:19Z',
          status: 'recibido',
          monto: 10460,
          items: [{ nombre: 'Matcha', sku: 'X', cantidad: 1 }],
          items_editados: null,
          shopify_order_number: '#CMS3468',
        },
      ],
      [
        {
          id: 7,
          company_id: 514,
          pedido_id: 'b20b9146-4b52-451d-8df2-1882c5578d04',
          folio: '#CMS3468',
          completo: true,
          diferencias: [],
          observacion: null,
          barista_id: null,
          nombre: 'Carlo',
          registrado_por: U,
          registrado_en: '2026-12-14T19:58:45Z',
          sesion: null,
          dispositivo: null,
        },
      ],
      { conMontos: false, ahora: new Date('2026-12-14T20:00:00Z') },
    );
    expect(p.recepcion?.id).toBe(7);
  });
});

describe('inventario del domingo', () => {
  const insumos = Array.from({ length: 10 }, (_, k) => ({
    id: k + 1,
    activo: k !== 9, // el 10 está dado de baja
    conteo_diario: k < 3, // 1, 2 y 3 se cuentan diario
  }));
  const conteo = (dia: string, ids: number[], nombre = 'Gerente', hora = '13:00:00Z') =>
    ids.map((insumo_id) => ({
      dia,
      momento: 'apertura' as const,
      insumo_id,
      nombre,
      registrado_en: `${dia}T${hora}`,
    }));

  it('el último día cuya apertura contó casi todo (≥ 80 %) y más que el conteo diario', () => {
    const conteos = [
      ...conteo('2026-12-06', [1, 2, 3, 4, 5, 6, 7, 8, 9], 'Ana', '07:00:00Z'),
      ...conteo('2026-12-13', [1, 2, 3]), // apertura normal: solo el conteo diario
      ...conteo('2026-12-14', [1, 2, 3, 4, 5, 6, 7, 8]), // 8 de 9 activos = 89 %
    ];
    expect(ultimoInventario(insumos, conteos)).toEqual({
      dia: '2026-12-14',
      insumos: 8,
      nombre: 'Gerente',
      registrado_en: '2026-12-14T13:00:00Z',
    });
  });

  it('no cuenta aperturas parciales, medio turno ni insumos dados de baja', () => {
    expect(ultimoInventario(insumos, conteo('2026-12-13', [1, 2, 3, 4, 5]))).toBeNull();
    expect(
      ultimoInventario(
        insumos,
        conteo('2026-12-13', [1, 2, 3, 4, 5, 6, 7, 8, 9]).map((c) => ({ ...c, momento: 'medio' as const })),
      ),
    ).toBeNull();
    // 7 activos + el dado de baja: 7 de 9 = 78 % (no llega)
    expect(ultimoInventario(insumos, conteo('2026-12-13', [1, 2, 3, 4, 5, 6, 7, 10]))).toBeNull();
    expect(ultimoInventario([], conteo('2026-12-13', [1]))).toBeNull();
  });

  it('la cuenta de baristas sabe si el de HOY ya está con el estado (sin cantidades), con la misma regla', () => {
    const estado = (momento: string, n: number) => [
      { momento, nombre: 'Ana', registrado_en: '2026-12-20T15:00:00Z', insumos: n },
    ];
    expect(inventarioDeHoy(insumos, estado('apertura', 9), '2026-12-20')).toEqual({
      dia: '2026-12-20',
      insumos: 9,
      nombre: 'Ana',
      registrado_en: '2026-12-20T15:00:00Z',
    });
    expect(inventarioDeHoy(insumos, estado('apertura', 3), '2026-12-20')).toBeNull(); // solo el conteo diario
    expect(inventarioDeHoy(insumos, estado('apertura', 7), '2026-12-20')).toBeNull(); // 78 %
    expect(inventarioDeHoy(insumos, estado('medio', 9), '2026-12-20')).toBeNull();
    expect(inventarioDeHoy(insumos, [], '2026-12-20')).toBeNull();
  });
});
