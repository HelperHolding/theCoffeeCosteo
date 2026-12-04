import { describe, expect, it, vi } from 'vitest';
vi.mock('server-only', () => ({}));
import { dbFalsa } from './db-falsa';
import { conEstatusVigente, esInactivo, estatusVigente } from '../../lib/comercializadora/estatus';
import { leerCatalogoVigente } from '../../lib/comercializadora/catalogoVigente';
import { estatusVigente as deQuePedir } from '../../lib/comercializadora/quepedir';
import { filasInventario, valorInventario, type ArticuloInventario } from '../../lib/comercializadora/inventario';
import { afectados } from '../../lib/comercializadora/cierres';
import { calcularLineas } from '../../lib/comercializadora/ovSugerida';
import { resumenInventario } from '../../lib/comercializadora/inicio';

// Estatus vigente = el de Zoho del último sync (zoho_estatus) y, si Zoho no lo manda, el del catálogo. Mismo criterio que
// la simulación de Qué pedir (PR 244): el sync de artículos está en modo "registrar" y com_catalogo.estatus se queda viejo.
describe('estatus vigente (helper compartido)', () => {
  it('Zoho manda; sin dato de Zoho queda el del catálogo; sin ninguno, vacío', () => {
    expect(estatusVigente({ estatus: 'Compra Recurrente', zoho_estatus: 'Inactivo' })).toBe('Inactivo');
    expect(estatusVigente({ estatus: 'Inactivo', zoho_estatus: 'Prueba' })).toBe('Prueba');
    expect(estatusVigente({ estatus: 'Compra Unica', zoho_estatus: null })).toBe('Compra Unica');
    expect(estatusVigente({ estatus: null, zoho_estatus: null })).toBe('');
    expect(estatusVigente(undefined)).toBe('');
  });
  it('esInactivo solo con "Inactivo" vigente', () => {
    expect(esInactivo({ estatus: 'Compra Recurrente', zoho_estatus: 'Inactivo' })).toBe(true);
    expect(esInactivo({ estatus: 'Inactivo', zoho_estatus: 'Compra Unica' })).toBe(false);
    expect(esInactivo({ estatus: 'Inactivo' })).toBe(true);
    expect(esInactivo({ estatus: null, zoho_estatus: null })).toBe(false);
  });
  it('conEstatusVigente deja en `estatus` el vigente (sin tocar lo demás) y Qué pedir usa el mismo helper', () => {
    expect(conEstatusVigente({ sku: 'A', estatus: 'Inactivo', zoho_estatus: 'Prueba' })).toEqual({
      sku: 'A',
      estatus: 'Prueba',
      zoho_estatus: 'Prueba',
    });
    expect(conEstatusVigente({ sku: 'B', estatus: null, zoho_estatus: null }).estatus).toBeNull();
    expect(deQuePedir).toBe(estatusVigente);
  });
});

const CAT = [
  { sku: 'A', nombre: 'Activo en ambos', estatus: 'Compra Recurrente', zoho_estatus: 'Compra Recurrente' },
  { sku: 'B', nombre: 'Inactivado en Zoho', estatus: 'Compra Recurrente', zoho_estatus: 'Inactivo' },
  { sku: 'C', nombre: 'Reactivado en Zoho', estatus: 'Inactivo', zoho_estatus: 'Prueba' },
  { sku: 'D', nombre: 'Zoho sin estatus', estatus: 'Hasta Agotar Existencias', zoho_estatus: null },
  { sku: 'E', nombre: 'Inactivo sin Zoho', estatus: 'Inactivo', zoho_estatus: null },
  { sku: 'F', nombre: 'Sin estatus', estatus: null, zoho_estatus: null },
];

describe('leerCatalogoVigente', () => {
  it('normaliza el estatus al vigente; con sinInactivos quita los inactivos vigentes y conserva los NULL', async () => {
    const { db } = dbFalsa({ com_catalogo: structuredClone(CAT) });
    const todo = await leerCatalogoVigente<{ sku: string; estatus: string | null }>(db, 'sku,nombre,estatus');
    expect(todo.map((c) => [c.sku, c.estatus])).toEqual([
      ['A', 'Compra Recurrente'],
      ['B', 'Inactivo'],
      ['C', 'Prueba'],
      ['D', 'Hasta Agotar Existencias'],
      ['E', 'Inactivo'],
      ['F', null],
    ]);
    const activos = await leerCatalogoVigente<{ sku: string }>(db, 'sku,nombre,estatus', { sinInactivos: true });
    expect(activos.map((c) => c.sku)).toEqual(['A', 'C', 'D', 'F']);
  });

  it('pide zoho_estatus y estatus aunque la pantalla no los liste', async () => {
    const columnas: string[] = [];
    const q = {
      select: (c: string) => (columnas.push(c), q),
      order: () => q,
      range: () => Promise.resolve({ data: [], error: null }),
    };
    await leerCatalogoVigente({ from: () => q }, 'sku,nombre');
    expect(columnas[0].split(',').sort()).toEqual(['estatus', 'nombre', 'sku', 'zoho_estatus']);
  });

  it('sin la migración de zoho_estatus (la lectura falla), vuelve a leer sin esa columna', async () => {
    const { db, consultas } = dbFalsa(
      { com_catalogo: [{ sku: 'A', estatus: 'Inactivo' }, { sku: 'B', estatus: 'Prueba' }] },
      [{ tabla: 'com_catalogo', op: 'select', veces: 1 }],
    );
    const r = await leerCatalogoVigente<{ sku: string }>(db, 'sku,estatus', { sinInactivos: true });
    expect(r.map((c) => c.sku)).toEqual(['B']);
    expect(consultas.filter((c) => c.tabla === 'com_catalogo')).toHaveLength(2);
  });

  it('si también falla sin la columna, propaga el error', async () => {
    const { db } = dbFalsa({}, [{ tabla: 'com_catalogo', op: 'select' }]);
    await expect(leerCatalogoVigente(db, 'sku,estatus')).rejects.toThrow();
  });
});

const art = (o: Partial<ArticuloInventario>): ArticuloInventario =>
  ({
    sku: 'A',
    nombre: 'A',
    categoria: null,
    estatus: 'Compra Recurrente',
    zoho_estatus: null,
    zoho_stock: 10,
    zoho_stock_fisico: 10,
    zoho_sync_at: '2026-12-01T12:00:00Z',
    saldo_cedis: 0,
    saldo_yulius: 0,
    yulius_actualizado_at: null,
    costo_unitario: 5,
    zoho_vendor_id: 'v1',
    zoho_vendor_name: 'P',
    ...o,
  }) as ArticuloInventario;

describe('pantallas con el estatus vigente', () => {
  it('Inventario: el valor total deja fuera lo inactivo en Zoho y suma lo reactivado', () => {
    expect(
      valorInventario([
        art({ sku: 'A' }),
        art({ sku: 'B', zoho_estatus: 'Inactivo' }),
        art({ sku: 'C', estatus: 'Inactivo', zoho_estatus: 'Prueba' }),
      ]),
    ).toEqual({ valor: 100, sinCosto: 0 });
  });

  it('Inventario: muestra el estatus vigente e ignora el mín/máx conservado de un artículo inactivo', () => {
    const mm = (sku: string) => ({
      sku,
      minimo: 50,
      maximo: 80,
      minimo_manual: 50,
      maximo_manual: 80,
      venta_diaria: 1,
    });
    const filas = filasInventario({
      catalogo: [art({ sku: 'A' }), art({ sku: 'B', zoho_estatus: 'Inactivo' })],
      minmax: [mm('A'), mm('B')],
      ventas: [],
      lineas: [],
      yulius: false,
    });
    const b = filas.find((f) => f.sku === 'B')!;
    expect([b.estatus, b.minimo, b.maximo, b.minManual]).toEqual(['Inactivo', null, null, false]);
    const a = filas.find((f) => f.sku === 'A')!;
    expect([a.estatus, a.minimo, a.minManual]).toEqual(['Compra Recurrente', 50, true]);
  });

  it('Proveedores sin stock: afectados usa el estatus vigente', () => {
    const cat = [
      { sku: 'A', zoho_vendor_id: 'v1', estatus: 'Compra Recurrente', zoho_estatus: 'Inactivo' },
      { sku: 'B', zoho_vendor_id: 'v1', estatus: 'Inactivo', zoho_estatus: 'Compra Unica' },
      { sku: 'C', zoho_vendor_id: 'v1', estatus: 'Prueba', zoho_estatus: null },
    ];
    expect(afectados({ vendor_id: 'v1', skus: null }, cat).map((a) => a.sku)).toEqual(['B', 'C']);
  });

  it('OV sugerida: lo inactivo en Zoho sale de las líneas y se avisa aparte', () => {
    const r = calcularLineas({
      hoy: '2026-12-04',
      cadencia: 7,
      recetaDiaria: new Map([
        ['A', 1],
        ['B', 1],
      ]),
      skusReceta: new Set(['A', 'B']),
      pedidos: [],
      catalogo: [
        { sku: 'A', nombre: 'Activo', estatus: 'Inactivo', zoho_estatus: 'Compra Recurrente', costo_unitario: 1 },
        { sku: 'B', nombre: 'Inactivado', estatus: 'Compra Recurrente', zoho_estatus: 'Inactivo', costo_unitario: 1 },
      ],
      arrastrePrevio: new Map(),
    });
    expect(r.lineas.map((l) => l.sku)).toEqual(['A']);
    expect(r.inactivos.map((l) => l.sku)).toEqual(['B']);
  });

  it('Inicio: los activos del resumen de inventario usan el estatus vigente', () => {
    const base = { categoria: null, created_at: null, zoho_stock: 0, zoho_stock_fisico: 0 };
    const r = resumenInventario({
      hoy: '2026-12-04',
      catalogo: [
        { ...art({ sku: 'A', zoho_estatus: 'Inactivo' }), ...base },
        { ...art({ sku: 'B', estatus: 'Inactivo', zoho_estatus: 'Prueba' }), ...base },
      ],
      ventas90: [],
      porEnviar: [],
      leadTimes: [],
    });
    expect(r.activos).toBe(1);
    expect(r.sinStock.map((f) => f.sku)).toEqual(['B']);
  });
});
