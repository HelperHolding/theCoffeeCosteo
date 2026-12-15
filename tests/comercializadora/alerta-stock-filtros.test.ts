// tests/comercializadora/alerta-stock-filtros.test.ts
import { describe, expect, it } from 'vitest';
import { filtrarAlerta, filtrosAlertaDeUrl, hrefAlerta, opcionesAlerta } from '@/lib/comercializadora/alertaStockFiltros';
import type { FilaAlerta } from '@/lib/comercializadora/alertaStock';

const f = (o: Partial<FilaAlerta>): FilaAlerta => ({
  nivel: 'pedir', sku: 'INS-DES-001', nombre: 'Vaso', estatus: 'Compra Recurrente', proveedor: 'Prov A', categoria: 'DES',
  disponible: 1, fisico: null, faltante: 0, ventaDiaria: 1, dias: 1, enCamino: 0, llega: null, llegaTarde: false, llegaAtrasada: false,
  minimo: 5, maximo: 10, bajoMinimo: true, pedir: 9, monto: 90, sinCosto: false, alta: null, nuevo: false, ...o,
});

describe('filtros de la alerta de stock', () => {
  it('lee la URL; nivel o categoría inválidos se ignoran', () => {
    expect(filtrosAlertaDeUrl({ nivel: 'pedir', proveedor: 'JOSÉ & HIJOS', categoria: 'CAF' }))
      .toEqual({ nivel: 'pedir', proveedor: 'JOSÉ & HIJOS', categoria: 'CAF' });
    expect(filtrosAlertaDeUrl({ nivel: 'x', categoria: 'ZZZ', proveedor: '' })).toEqual({ nivel: null, proveedor: null, categoria: null });
  });
  it('arma el enlace codificado y quita lo vacío', () => {
    const base = { nivel: null, proveedor: 'JOSÉ & HIJOS', categoria: null };
    expect(hrefAlerta(base)).toBe('/comercializadora/alerta-stock?proveedor=JOS%C3%89+%26+HIJOS');
    expect(hrefAlerta(base, { proveedor: null, nivel: 'agotado' })).toBe('/comercializadora/alerta-stock?nivel=agotado');
    expect(hrefAlerta({ nivel: null, proveedor: null, categoria: null })).toBe('/comercializadora/alerta-stock');
  });
  it('filtra por nivel, proveedor y categoría; un proveedor que no está deja la lista vacía', () => {
    const xs = [f({ sku: 'A' }), f({ sku: 'B', nivel: 'agotado', proveedor: 'Prov B', categoria: 'CAF' })];
    expect(filtrarAlerta(xs, { nivel: 'agotado', proveedor: null, categoria: null }).map((x) => x.sku)).toEqual(['B']);
    expect(filtrarAlerta(xs, { nivel: null, proveedor: 'Prov A', categoria: null }).map((x) => x.sku)).toEqual(['A']);
    expect(filtrarAlerta(xs, { nivel: null, proveedor: null, categoria: 'CAF' }).map((x) => x.sku)).toEqual(['B']);
    expect(filtrarAlerta(xs, { nivel: null, proveedor: 'No existe', categoria: null })).toEqual([]);
  });
  it('opciones: proveedores y categorías presentes, ordenados, sin «otros»', () => {
    const xs = [f({ proveedor: 'Zeta', categoria: 'DES' }), f({ proveedor: 'Alfa', categoria: 'otros' }), f({ proveedor: 'Alfa', categoria: 'CAF' })];
    expect(opcionesAlerta(xs)).toEqual({ proveedores: ['Alfa', 'Zeta'], categorias: ['CAF', 'DES'] });
  });
});
