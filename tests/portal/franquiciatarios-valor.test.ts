import { describe, expect, it } from 'vitest';
import { factorConteo } from '@/lib/franquiciatarios/unidades';
import { armarValor, ultimosConteos, type CosteoInsumo } from '@/lib/franquiciatarios/valor';
import type { FranqConteo, FranqInsumo } from '@/lib/franquiciatarios/tipos';

describe('unidad de conteo → unidad base de Costeo', () => {
  it('kg y litros valen 1,000; paquete su presentación; lo demás 1', () => {
    expect(factorConteo('kg', 1500)).toBe(1000);
    expect(factorConteo('KG', null)).toBe(1000);
    expect(factorConteo('Kilos', 1)).toBe(1000);
    expect(factorConteo('litros', 2000)).toBe(1000);
    expect(factorConteo('L', 1)).toBe(1000);
    expect(factorConteo('paquete de 1500 gr', 1500)).toBe(1500);
    expect(factorConteo('piezas', 1000)).toBe(1);
    expect(factorConteo('gr', 1500)).toBe(1);
    // «lata» no son litros.
    expect(factorConteo('lata', 1)).toBe(1);
  });
});

const ins = (
  id: number,
  nombre: string,
  unidad: string,
  categoria: string | null,
  insumo_id: string | null,
  o: Partial<FranqInsumo> = {},
): FranqInsumo => ({
  id,
  company_id: 514,
  insumo_id,
  nombre,
  unidad,
  orden: id,
  activo: true,
  origen: 'importado',
  categoria,
  creado_por: 'u',
  creado_en: '',
  actualizado_por: null,
  actualizado_en: null,
  ...o,
});
let n = 1;
const conteo = (insumo: number, dia: string, cantidad: number, o: Partial<FranqConteo> = {}) =>
  ({
    id: n++,
    company_id: 514,
    dia,
    momento: 'apertura',
    insumo_id: insumo,
    cantidad,
    barista_id: null,
    nombre: 'X',
    registrado_por: 'u',
    registrado_en: '',
    sesion: null,
    dispositivo: null,
    corrige_id: null,
    ...o,
  }) as FranqConteo;
const costo = (id: number, insumo: number, c: number) => ({
  id,
  company_id: 514,
  insumo_id: insumo,
  costo: c,
  fuente: 'importado' as const,
  nombre: 'X',
  registrado_por: 'u',
  registrado_en: '',
});

describe('valor del inventario y cotejo con Costeo', () => {
  it('último conteo de apertura vigente (el recuento corrige al anterior; el medio turno no cuenta)', () => {
    const a = conteo(1, '2026-12-06', 5);
    const b = conteo(1, '2026-12-06', 6, { corrige_id: a.id });
    const m = conteo(1, '2026-12-07', 9, { momento: 'medio' });
    expect(ultimosConteos([a, b, m]).get(1)?.cantidad).toBe(6);
  });

  it('valúa con el costo de la sucursal (si no, el de Costeo), agrupa por categoría y marca diferencias', () => {
    const costeo = new Map<string, CosteoInsumo>([
      ['cafe', { nombre: 'CAFÉ WHITE', unidad: 'gr', presentacion: 1500, costoUnitario: 0.4 }],
      ['leche', { nombre: 'LECHE ENTERA', unidad: 'ml', presentacion: 2000, costoUnitario: 0.022 }],
      ['vaso', { nombre: 'VASO 12 OZ', unidad: 'pza', presentacion: 500, costoUnitario: 2.8 }],
    ]);
    const v = armarValor({
      insumos: [
        ins(1, 'Café White 1.5 Kg', 'kg', 'CAFÉ', 'cafe'),
        ins(2, 'Leche entera', 'litros', 'LECHE', 'leche'),
        ins(3, 'Vaso 12 oz', 'kg', 'DESECHABLE', 'vaso'),
        ins(4, 'Arugula', 'kg', null, null),
        ins(5, 'Dado de baja', 'kg', 'CAFÉ', null, { activo: false }),
      ],
      costos: [costo(1, 1, 400), costo(2, 2, 30), costo(3, 4, 475)],
      conteos: [conteo(1, '2026-12-06', 5), conteo(2, '2026-12-06', 38), conteo(4, '2026-12-06', 0.2)],
      costeo,
    });
    expect(v.grupos.map((g) => g.categoria)).toEqual(['CAFÉ', 'DESECHABLE', 'LECHE', 'Sin categoría']);
    const cafe = v.grupos[0].filas[0];
    expect(cafe).toMatchObject({ cantidad: 5, costo: 400, costoCosteo: 400, diferencia: 0, valor: 2000 });
    const leche = v.grupos[2].filas[0];
    // Costeo: 0.022 × 1000 = 22 por litro; la sucursal paga 30 → +36 %.
    expect(leche).toMatchObject({ costoCosteo: 22, valor: 1140 });
    expect(leche.diferencia).toBeCloseTo(30 / 22 - 1, 6);
    expect(v.grupos[1].filas[0]).toMatchObject({ unidadDudosa: true, valor: null, cantidad: null });
    expect(v.grupos[3].filas[0]).toMatchObject({ costeo: null, valor: 95 });
    expect(v).toMatchObject({ valor: 3235, insumos: 4, ligados: 3, sinCosto: 0, conDiferencia: 1 });
  });
});
