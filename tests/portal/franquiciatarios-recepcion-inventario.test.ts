import { describe, expect, it } from 'vitest';
import {
  conversionesDePedido,
  entradasDePedido,
  previaEntradas,
  type EquivalenciaSku,
} from '../../lib/franquiciatarios/existencias';

// Recepción de pedidos de la Comercializadora → inventario, con los factores reales de Essentia (prod, 2026-12-10).
// Lo que entra lo decide la equivalencia del SKU (com_insumo_sku) y la unidad del artículo, nunca el nombre: varios
// nombres dicen una cantidad distinta a la del paquete real.
const INSUMOS = [
  {
    id: 11,
    insumo_id: 'vaso12',
    unidad: 'piezas',
    activo: true,
    nombre: 'Vaso Caliente Papel Kraft 12 Oz (1,000 Pzs)',
  },
  { id: 20, insumo_id: 'bolsapan', unidad: 'piezas', activo: true, nombre: 'Bolsas Para Pan (500 Pzs)' },
  {
    id: 120,
    insumo_id: 'vasoesp',
    unidad: 'piezas',
    activo: true,
    nombre: 'Vaso Espresso Papel Kraft 4 Oz (500 Pzs)',
  },
  { id: 22, insumo_id: 'cafe', unidad: 'kg', activo: true, nombre: 'Café Tostado en Grano Black 1.5 Kg' },
  { id: 46, insumo_id: 'pulpa', unidad: 'litros', activo: true, nombre: 'Pulpa de Maracuyá 500 ML' },
  { id: 47, insumo_id: 'caramelo', unidad: 'litros', activo: true, nombre: 'Salsa de Caramelo Bote 4 Lts' },
  { id: 99, insumo_id: 'baja', unidad: 'piezas', activo: false, nombre: 'Artículo dado de baja' },
];
const EQUIVALENCIAS: EquivalenciaSku[] = [
  { sku: 'INS-DES-021', insumoId: 'vaso12', factor: 500 },
  { sku: 'INS-FOD-001', insumoId: 'bolsapan', factor: 1000 },
  { sku: 'INS-DES-002', insumoId: 'vasoesp', factor: 2500 },
  { sku: 'INS-CAF-001', insumoId: 'cafe', factor: 1500 },
  { sku: 'INS-BEB-032', insumoId: 'pulpa', factor: 500 },
  { sku: 'INS-BEB-033', insumoId: 'caramelo', factor: 4000 },
  { sku: 'INS-BAJA', insumoId: 'baja', factor: 10 },
];
const PRESENTACIONES = new Map([
  ['vaso12', 500],
  ['bolsapan', 1000],
  ['vasoesp', 2500],
  ['cafe', 1500],
  ['pulpa', 500],
  ['caramelo', 4000],
]);
const datos = { equivalencias: EQUIVALENCIAS, insumos: INSUMOS, presentaciones: PRESENTACIONES };
const entra = (lineas: { nombre: string; sku: string | null; recibido: number; pesado?: number | null }[]) =>
  Object.fromEntries(entradasDePedido({ lineas, ...datos }).entradas.map((e) => [e.insumo, e.cantidad]));

describe('recepción → inventario con los factores de Essentia', () => {
  it('cada paquete entra en la unidad del artículo: piezas, kg o litros', () => {
    expect(
      entra([
        { nombre: 'Vaso 12', sku: 'INS-DES-021', recibido: 2 },
        { nombre: 'Bolsas pan', sku: 'INS-FOD-001', recibido: 1 },
        { nombre: 'Vaso espresso', sku: 'INS-DES-002', recibido: 1 },
        { nombre: 'Café', sku: 'INS-CAF-001', recibido: 4 },
        { nombre: 'Pulpa', sku: 'INS-BEB-032', recibido: 6 },
        { nombre: 'Caramelo', sku: 'INS-BEB-033', recibido: 1 },
      ]),
    ).toEqual({ 11: 1000, 20: 1000, 120: 2500, 22: 6, 46: 3, 47: 4 });
  });

  it('el nombre no suma piezas: «(1,000 Pzs)» con caja de 500 entra 500; «(500 Pzs)» con caja de 2,500 entra 2,500', () => {
    const una = entra([
      { nombre: 'Vaso Caliente Papel Kraft 12 Oz (1,000 Pzs)', sku: 'INS-DES-021', recibido: 1 },
      { nombre: 'Vaso Espresso Papel Kraft 4 Oz (500 Pzs)', sku: 'INS-DES-002', recibido: 1 },
    ]);
    expect(una).toEqual({ 11: 500, 120: 2500 });
    // Mismo SKU con otro nombre en el pedido: entra igual.
    expect(entra([{ nombre: 'Cualquier nombre 9,999 pzas', sku: 'INS-DES-021', recibido: 1 }])).toEqual({
      11: 500,
    });
  });

  it('el mismo SKU en dos renglones se suma una sola vez por renglón (sin duplicar)', () => {
    expect(
      entra([
        { nombre: 'Vaso 12', sku: 'INS-DES-021', recibido: 1 },
        { nombre: 'Vaso 12 (regalo)', sku: 'INS-DES-021', recibido: 1 },
      ]),
    ).toEqual({ 11: 1000 });
  });

  it('cero, negativo o sin SKU no entra; lo que no está en la lista o está de baja se avisa aparte', () => {
    const r = entradasDePedido({
      lineas: [
        { nombre: 'Vaso 12', sku: 'INS-DES-021', recibido: 0 },
        { nombre: 'Vaso 12', sku: 'INS-DES-021', recibido: -3 },
        { nombre: 'Sin SKU', sku: null, recibido: 2 },
        { nombre: 'Desconocido', sku: 'INS-XXX', recibido: 2 },
        { nombre: 'De baja', sku: 'INS-BAJA', recibido: 2 },
      ],
      ...datos,
    });
    expect(r.entradas).toEqual([]);
    expect(r.sinSeguir).toEqual(['Sin SKU', 'Desconocido', 'De baja']);
  });

  it('lo que pesó la báscula manda en lo que se pesa (kg y litros); en piezas se ignora', () => {
    expect(
      entra([
        { nombre: 'Café', sku: 'INS-CAF-001', recibido: 2, pesado: 2.95 },
        { nombre: 'Vaso 12', sku: 'INS-DES-021', recibido: 1, pesado: 7 },
      ]),
    ).toEqual({ 22: 2.95, 11: 500 });
  });
});

describe('vista previa antes de confirmar', () => {
  const conversiones = conversionesDePedido({
    skus: ['INS-DES-021', 'INS-DES-002', 'INS-CAF-001', 'INS-BEB-032', 'INS-XXX', 'INS-BAJA', null],
    ...datos,
  });

  it('dice a qué artículo entra cada SKU y cuánto da cada paquete; lo que no se sigue no aparece', () => {
    expect(conversiones['INS-DES-021']).toEqual([
      { insumo: 11, nombre: 'Vaso Caliente Papel Kraft 12 Oz (1,000 Pzs)', unidad: 'piezas', porUnidad: 500 },
    ]);
    expect(conversiones['INS-CAF-001'][0]).toMatchObject({ unidad: 'kg', porUnidad: 1.5 });
    expect(conversiones['INS-BEB-032'][0]).toMatchObject({ unidad: 'litros', porUnidad: 0.5 });
    expect(conversiones['INS-XXX']).toBeUndefined();
    expect(conversiones['INS-BAJA']).toBeUndefined();
  });

  it('lo que se confirma en pantalla es exactamente lo que se guarda', () => {
    const casos = [
      [
        { nombre: 'Vaso 12', sku: 'INS-DES-021', recibido: 3 },
        { nombre: 'Vaso esp', sku: 'INS-DES-002', recibido: 1 },
        { nombre: 'Café', sku: 'INS-CAF-001', recibido: 2, pesado: 3.1 },
        { nombre: 'Pulpa', sku: 'INS-BEB-032', recibido: 5 },
        { nombre: 'Vaso 12 otra vez', sku: 'INS-DES-021', recibido: 1 },
        { nombre: 'Desconocido', sku: 'INS-XXX', recibido: 4 },
      ],
      [{ nombre: 'Café', sku: 'INS-CAF-001', recibido: 1.5 }],
      [{ nombre: 'Nada', sku: 'INS-DES-021', recibido: 0 }],
    ];
    for (const lineas of casos) {
      const previa = Object.fromEntries(
        previaEntradas(lineas, conversiones).map((e) => [e.insumo, e.cantidad]),
      );
      expect(previa).toEqual(entra(lineas));
    }
  });
});
