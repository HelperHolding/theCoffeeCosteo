// tests/comercializadora/alerta-stock.test.ts
import { describe, expect, it } from 'vitest';
import { alertaStock } from '@/lib/comercializadora/alertaStock';
import type { FilaInventario } from '@/lib/comercializadora/inventario';

const fila = (o: Partial<FilaInventario>): FilaInventario => ({
  sku: 'INS-DES-001',
  nombre: 'Vaso',
  categoria: '',
  estatus: 'Compra Recurrente',
  proveedor: 'Prov A',
  fisico: 0,
  contable: null,
  fisicoZoho: null,
  comprometido: 0,
  disponible: 100,
  camino: 0,
  ocsCamino: '',
  borrador: 0,
  ocsBorrador: '',
  llegada: null,
  llegadaEstimada: false,
  llegadaAtrasada: false,
  llegadaMas: 0,
  minimo: 50,
  maximo: 200,
  minManual: false,
  maxManual: false,
  venta: 5,
  cobertura: null,
  estado: null,
  tresPl: 0,
  costo: 10,
  ...o,
});
const HOY = '2026-11-30';
const una = (o: Partial<FilaInventario>, venta30: Record<string, number> | null = null) =>
  alertaStock([fila(o)], venta30, HOY).filas[0];

describe('alerta de bajo stock', () => {
  it('el inventario es el contable de Zoho, como la pantalla de Inventario; sin sync, el disponible', () => {
    // Rollo Beltek (30 nov): contable 18, físico −1 → Inventario muestra 18 y 25 días; no está agotado.
    const f = una({ contable: 18, disponible: -1, venta: 0.7, minimo: 10, maximo: 40 });
    expect(f).toBeUndefined();
    expect(una({ contable: 0, disponible: 50 })?.nivel).toBe('agotado');
    expect(una({ contable: null, disponible: 0 })?.nivel).toBe('agotado');
  });
  it('el físico de Zoho viaja en la fila pero no cambia el nivel ni los días', () => {
    const base = { contable: 20, disponible: 20, venta: 5 };
    const con = una({ ...base, fisicoZoho: 0 });
    expect(con).toMatchObject({ nivel: 'porAgotarse', dias: 4, disponible: 20, fisico: 0 });
    expect(una({ ...base, fisicoZoho: null })).toEqual({ ...con, fisico: null });
    expect(una({ ...base, venta: 0, contable: 0, fisicoZoho: 7 })).toMatchObject({ nivel: 'sinVenta', fisico: 7 });
  });
  it('con el disponible para la venta de Zoho, el inventario resta lo comprometido en OV', () => {
    // Contable 5 con 5 comprometidas: disponible 0 → agotado aunque el contable diga 5.
    expect(una({ contable: 5, disponibleVenta: 0, disponible: 50 })?.nivel).toBe('agotado');
    expect(
      una({ contable: 5, disponibleVenta: 5, disponible: 50, venta: 0.1, minimo: 1, maximo: 10 }),
    ).toBeUndefined();
  });
  it('con contable, en camino deja fuera las OCs facturadas (ya están en el contable), como Qué pedir', () => {
    // OC de 500 facturada sin recibir: el contable ya la cuenta; sumar f.camino la contaría dos veces.
    const conFacturada = { contable: 520, disponible: 0, camino: 500, minimo: 600, maximo: 1000, venta: 5 };
    const f = alertaStock([fila(conFacturada)], null, HOY, {
      yulius: true,
      caminoContable: { 'INS-DES-001': 0 },
    }).filas[0];
    expect([f?.nivel, f?.enCamino, f?.pedir]).toEqual(['pedir', 0, 480]);
    // Sin el mapa (sin datos de Zoho), se usa f.camino como antes.
    expect(alertaStock([fila(conFacturada)], null, HOY).filas[0]).toBeUndefined();
  });
  it('con contable, el 3PL se suma si está activo, como Qué pedir y Esta semana', () => {
    const tres = { contable: 0, disponible: 0, tresPl: 300 };
    expect(
      alertaStock([fila(tres)], null, HOY, { yulius: true, caminoContable: null }).filas[0],
    ).toBeUndefined();
    expect(
      alertaStock([fila(tres)], null, HOY, { yulius: false, caminoContable: null }).filas[0]?.nivel,
    ).toBe('agotado');
  });
  it('una OC con la llegada ya vencida se marca como atrasada', () => {
    const f = una({ disponible: 20, camino: 10, llegada: '2026-11-20', llegadaAtrasada: true });
    expect([f?.llegaAtrasada, f?.llegaTarde]).toEqual([true, false]);
    expect(una({ disponible: 20, camino: 10, llegada: '2026-12-02' })?.llegaAtrasada).toBe(false);
  });
  it('cada nivel con su regla (venta 5/día, mínimo 50)', () => {
    expect(una({ disponible: 0 })?.nivel).toBe('agotado');
    expect(una({ disponible: 30 })?.nivel).toBe('porAgotarse'); // 6 días
    expect(una({ disponible: 45 })?.nivel).toBe('pedir'); // 9 días, 45 ≤ 50
    expect(una({ disponible: 80 })?.nivel).toBe('vigilar'); // 80 ≤ 50 + 35
    expect(una({ disponible: 100 })).toBeUndefined(); // 100 > 85
  });
  it('lo en camino cuenta para Pedir ya y Vigilar, no para Agotado ni Por agotarse', () => {
    expect(una({ disponible: 45, camino: 100 })).toBeUndefined();
    expect(una({ disponible: 20, camino: 500 })?.nivel).toBe('porAgotarse');
  });
  it('el nivel más grave gana y el pedir sugerido sale en todo lo que está bajo su mínimo', () => {
    const f = una({ disponible: 15, camino: 10, maximo: 200, costo: 10 });
    expect([f?.nivel, f?.bajoMinimo, f?.pedir, f?.monto]).toEqual(['porAgotarse', true, 175, 1750]);
    const g = una({ disponible: -4, camino: 0 });
    expect([g?.nivel, g?.faltante, g?.dias, g?.pedir]).toEqual(['agotado', 4, 0, 204]);
  });
  it('Hasta Agotar Existencias y café: solo Agotado y Por agotarse, sin pedir', () => {
    expect(una({ estatus: 'Hasta Agotar Existencias', disponible: 45 })).toBeUndefined();
    const h = una({ estatus: 'Hasta Agotar Existencias', disponible: 10 });
    expect([h?.nivel, h?.pedir, h?.bajoMinimo]).toEqual(['porAgotarse', 0, false]);
    expect(una({ sku: 'INS-CAF-001', minimo: null, maximo: null, disponible: 45 })).toBeUndefined();
    expect(una({ sku: 'INS-CAF-001', minimo: null, maximo: null, disponible: 0 })?.nivel).toBe('agotado');
  });
  it('Recurrente sin mínimo: solo Agotado y Por agotarse; estatus fuera no entra; venta 0 solo si está agotado', () => {
    expect(una({ minimo: null, maximo: null, disponible: 45 })).toBeUndefined();
    expect(una({ minimo: null, maximo: null, disponible: 10 })?.nivel).toBe('porAgotarse');
    for (const estatus of ['Inactivo', 'Compra Unica', 'Prueba', ''])
      expect(una({ estatus, disponible: 0 })).toBeUndefined();
    // Desde 2026-12-08 un recurrente agotado sin venta sale en "Nuevos o sin venta"; con existencias y sin alta reciente, no.
    expect(una({ venta: 0, disponible: 0 })?.nivel).toBe('sinVenta');
    expect(una({ venta: 0, disponible: 40 })).toBeUndefined();
  });
  it('venta de 30 días primero; la del plan si el SKU no tiene venta de 30 días', () => {
    const f = una({ disponible: 30, venta: 5 }, { 'INS-DES-001': 1 });
    expect([f?.nivel, f?.ventaDiaria, f?.dias]).toEqual(['pedir', 1, 30]);
    expect(una({ disponible: 30, venta: 5 }, { OTRO: 9 })?.ventaDiaria).toBe(5);
  });
  it('llega tarde si la OC llega después del día en que se agota', () => {
    expect(una({ disponible: 20, camino: 10, llegada: '2026-12-10' })?.llegaTarde).toBe(true); // se agota en 4 días
    expect(una({ disponible: 20, camino: 10, llegada: '2026-12-02' })?.llegaTarde).toBe(false);
    expect(una({ disponible: 20, camino: 0, llegada: null })?.llegaTarde).toBe(false);
  });
  it('sin costo: monto 0 y marcado', () => {
    const f = una({ disponible: 45, costo: null });
    expect([f?.monto, f?.sinCosto]).toEqual([0, true]);
  });
  it('orden por nivel, luego días, luego nombre; conteo y monto total de lo bajo mínimo', () => {
    const a = alertaStock(
      [
        fila({ sku: 'A', nombre: 'Zeta', disponible: 80 }),
        fila({ sku: 'B', nombre: 'Beta', disponible: 45 }),
        fila({ sku: 'C', nombre: 'Gama', disponible: 0 }),
        fila({ sku: 'D', nombre: 'Alfa', disponible: 20 }),
        fila({ sku: 'E', nombre: 'Delta', disponible: 10 }),
      ],
      null,
      HOY,
    );
    expect(a.filas.map((f) => f.sku)).toEqual(['C', 'E', 'D', 'B', 'A']);
    expect(a.conteo).toEqual({ agotado: 1, porAgotarse: 2, pedir: 1, vigilar: 1, sinVenta: 0 });
    expect(a.montoPedir).toBe((200 + 180 + 190 + 155) * 10);
  });
});
