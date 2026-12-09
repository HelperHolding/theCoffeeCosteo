import { describe, expect, it } from 'vitest';
import { entradasDePedido, pesablesDePedido } from '../../lib/franquiciatarios/existencias';
import { medidaDe } from '../../lib/franquiciatarios/unidades';
import { comprasRecepcion } from '../../lib/franquiciatarios/compras';
import { leerPeso, textoPeso } from '../../components/franquiciatarios/peso';
import type { FranqInsumo } from '../../lib/franquiciatarios/tipos';

// Peso real al recibir (migración 113): lo que marca la báscula entra al inventario; lo del pedido queda como nominal.
const insumo = (id: number, insumo_id: string, unidad: string): FranqInsumo => ({
  id,
  company_id: 514,
  insumo_id,
  nombre: `Insumo ${id}`,
  unidad,
  orden: id,
  activo: true,
  origen: 'importado',
  creado_por: 'u',
  creado_en: '2026-12-01T00:00:00Z',
  actualizado_por: null,
  actualizado_en: null,
});
const base = {
  equivalencias: [
    { sku: 'JIT-5', insumoId: 'jit', factor: 5000 }, // caja de 5 kg (en gr de Costeo)
    { sku: 'LEC-1', insumoId: 'lec', factor: 1000 }, // 1 litro
    { sku: 'VAS-50', insumoId: 'vas', factor: 50 }, // 50 piezas
    { sku: 'KIT', insumoId: 'jit', factor: 1000 }, // un kit que va a dos insumos
    { sku: 'KIT', insumoId: 'lec', factor: 1000 },
  ],
  insumos: [insumo(1, 'jit', 'kg'), insumo(2, 'lec', 'litros'), insumo(3, 'vas', 'piezas')],
  presentaciones: new Map<string, number>(),
};

describe('unidades que se pesan', () => {
  it('kg y gramos se pesan; litros y ml se miden; piezas y paquetes no', () => {
    for (const u of ['kg', 'KG', 'Kilos', 'gr', 'gramos', 'g']) expect(medidaDe(u)).toBe('peso');
    for (const u of ['litros', 'L', 'lt', 'ml']) expect(medidaDe(u)).toBe('volumen');
    for (const u of ['piezas', 'paquete de 1000 ml', 'caja', 'galón']) expect(medidaDe(u)).toBeNull();
  });
});

describe('entradas de un pedido con peso real', () => {
  it('lo que pesó entra al inventario y lo del pedido queda como nominal', () => {
    const r = entradasDePedido({
      ...base,
      lineas: [
        { nombre: 'Jitomate caja 5 kg', sku: 'JIT-5', recibido: 2, pesado: 9.4 },
        { nombre: 'Leche', sku: 'LEC-1', recibido: 12 },
        { nombre: 'Vasos', sku: 'VAS-50', recibido: 2, pesado: 99 }, // piezas: el peso no aplica
      ],
    });
    expect(r.entradas).toEqual([
      { insumo: 1, cantidad: 9.4, nominal: 10, sku: 'JIT-5' },
      { insumo: 2, cantidad: 12, sku: 'LEC-1' },
      { insumo: 3, cantidad: 100, sku: 'VAS-50' },
    ]);
  });

  it('un SKU que va a dos insumos no se pesa; dos renglones del mismo insumo suman', () => {
    const r = entradasDePedido({
      ...base,
      lineas: [
        { nombre: 'Kit', sku: 'KIT', recibido: 1, pesado: 0.5 },
        { nombre: 'Jitomate caja 5 kg', sku: 'JIT-5', recibido: 1, pesado: 4.8 },
      ],
    });
    // Jitomate: 1 kg del kit (sin pesar) + 4.8 kg pesados; nominal 1 + 5.
    expect(r.entradas).toEqual([
      { insumo: 1, cantidad: 5.8, nominal: 6, sku: 'KIT' },
      { insumo: 2, cantidad: 1, sku: 'KIT' },
    ]);
  });

  it('sin peso (o peso inválido) entra lo del pedido, como antes', () => {
    const r = entradasDePedido({
      ...base,
      lineas: [
        { nombre: 'Jitomate', sku: 'JIT-5', recibido: 1, pesado: null },
        { nombre: 'Leche', sku: 'LEC-1', recibido: 2, pesado: Number.NaN },
      ],
    });
    expect(r.entradas).toEqual([
      { insumo: 1, cantidad: 5, sku: 'JIT-5' },
      { insumo: 2, cantidad: 2, sku: 'LEC-1' },
    ]);
  });

  it('pesables: solo los SKU de un solo insumo que se pesa o se mide, con lo que da cada paquete', () => {
    expect(pesablesDePedido({ ...base, skus: ['JIT-5', 'LEC-1', 'VAS-50', 'KIT', null, 'OTRO'] })).toEqual({
      'JIT-5': { unidad: 'kg', medida: 'peso', porUnidad: 5 },
      'LEC-1': { unidad: 'litros', medida: 'volumen', porUnidad: 1 },
    });
  });
});

describe('captura y textos', () => {
  it('leerPeso: vacío = no se pesó; coma decimal; inválido = NaN', () => {
    expect(leerPeso('')).toBeNull();
    expect(leerPeso(' 1,85 ')).toBe(1.85);
    expect(leerPeso('0')).toBeNaN();
    expect(leerPeso('abc')).toBeNaN();
    // Coma de miles (es-MX): «1,850» son 1,850, no 1.85.
    expect(leerPeso('1,850')).toBe(1850);
    expect(leerPeso('12,500.5')).toBe(12500.5);
    expect(leerPeso('1.2.3')).toBeNaN();
    // Contra la referencia: de la mitad a vez y media.
    expect(leerPeso('1,85', 2)).toBe(1.85);
    expect(leerPeso('1,850', 2000)).toBe(1850);
    expect(leerPeso('1,85', 2000)).toBeNaN(); // mil veces menos: dedazo
    expect(leerPeso('0.9', 2)).toBeNaN();
  });

  it('textoPeso: diferencia contra lo del ticket o el pedido', () => {
    expect(textoPeso(1.85, 2, 'kg')).toBe('pesó 1.85 de 2 kg (−7.5 %)');
    expect(textoPeso(1.1, 1, 'litros')).toBe('midió 1.1 de 1 litros (+10 %)');
    expect(textoPeso(2, 2, 'kg')).toBeNull();
    expect(textoPeso(null, 2, 'kg')).toBeNull();
    expect(textoPeso(4999, 5000, 'gr')).toBe('pesó 4,999 de 5,000 gr'); // sin «−0 %»
  });

  it('Recepciones lee el peso de cada renglón sin precios', () => {
    const [c] = comprasRecepcion([
      {
        id: 1,
        proveedor: 'Mercado',
        sin_solicitud: false,
        fecha_esperada: null,
        nota: null,
        nombre: 'Gerente',
        registrado_en: '2026-12-09T15:00:00Z',
        recepcion: {
          completo: true,
          observacion: null,
          nombre: 'Ana',
          registrado_en: '2026-12-09T16:00:00Z',
        },
        lineas: [
          {
            id: 5,
            insumo_id: 1,
            descripcion: 'Jitomate',
            unidad: 'kg',
            cantidad: '2',
            recibido: '2',
            pesado: '1.85',
          },
          {
            id: 6,
            insumo_id: null,
            descripcion: 'Bolsas',
            unidad: 'paquete',
            cantidad: 1,
            recibido: 1,
            pesado: null,
          },
        ],
      },
    ]);
    expect(c.lineas.map((l) => [l.recibido, l.pesado])).toEqual([
      [2, 1.85],
      [1, null],
    ]);
  });
});
