// tests/comercializadora/alerta-stock-nuevos.test.ts
// Caso real (2026-12-08): INS-DES-028 PS Black Lid 80mm se dio de alta el 3 dic a las 18:27 y la alerta lo saltaba
// mientras no tuviera venta: un insumo recurrente recién dado de alta no salía en ningún nivel.
import { describe, expect, it } from 'vitest';
import { alertaStock, DIAS_NUEVO, ETIQUETA_NIVEL } from '@/lib/comercializadora/alertaStock';
import { correoAlerta } from '@/lib/comercializadora/alertaStockCorreo';
import type { FilaInventario } from '@/lib/comercializadora/inventario';

const fila = (o: Partial<FilaInventario>): FilaInventario => ({
  sku: 'INS-DES-028',
  nombre: 'PS Black Lid 80mm',
  categoria: '',
  estatus: 'Compra Recurrente',
  proveedor: '',
  fisico: 0,
  contable: 48,
  fisicoZoho: 61,
  comprometido: 0,
  disponible: 48,
  camino: 0,
  ocsCamino: '',
  borrador: 0,
  ocsBorrador: '',
  llegada: null,
  llegadaEstimada: false,
  llegadaAtrasada: false,
  llegadaMas: 0,
  minimo: 0,
  maximo: 0,
  minManual: false,
  maxManual: false,
  venta: 0,
  cobertura: null,
  estado: null,
  tresPl: 0,
  costo: 900,
  ...o,
});
const HOY = '2026-12-04';
const ALTA = { 'INS-DES-028': '2026-12-04T00:27:36Z' };
const op = (altas: Record<string, string> = ALTA) => ({ yulius: true, caminoContable: null, altas });

describe('alerta de stock: nuevos o sin venta', () => {
  it('un recurrente sin venta dado de alta hace poco sale en "Nuevos o sin venta"', () => {
    const f = alertaStock([fila({})], null, HOY, op()).filas[0];
    expect(f?.nivel).toBe('sinVenta');
    expect(f?.nuevo).toBe(true);
    expect(f?.alta).toBe('2026-12-03');
    expect(ETIQUETA_NIVEL.sinVenta).toBe('Nuevos o sin venta');
  });

  it('la fecha de alta es la de CDMX (UTC−6)', () => {
    expect(
      alertaStock([fila({})], null, HOY, op({ 'INS-DES-028': '2026-12-04T06:00:00Z' })).filas[0]?.alta,
    ).toBe('2026-12-04');
  });

  it(`deja de ser nuevo a los ${DIAS_NUEVO} días; ya sin venta y con existencias sale de la alerta`, () => {
    const viejo = { 'INS-DES-028': '2026-10-01T12:00:00Z' };
    expect(alertaStock([fila({})], null, HOY, op(viejo)).filas).toEqual([]);
  });

  it('un recurrente sin venta y agotado sale aunque no sea nuevo', () => {
    const viejo = { 'INS-DES-028': '2026-01-01T12:00:00Z' };
    const f = alertaStock([fila({ contable: 0, disponible: 0 })], null, HOY, op(viejo)).filas[0];
    expect([f?.nivel, f?.nuevo]).toEqual(['sinVenta', false]);
  });

  it('sin fecha de alta conocida y con existencias, no sale (como antes)', () => {
    expect(alertaStock([fila({})], null, HOY, op({})).filas).toEqual([]);
  });

  it('"Hasta Agotar" sin venta no entra (solo recurrentes)', () => {
    expect(alertaStock([fila({ estatus: 'Hasta Agotar Existencias' })], null, HOY, op()).filas).toEqual([]);
  });

  it('en cuanto tiene venta pasa a los niveles de siempre', () => {
    const f = alertaStock([fila({ venta: 1.25, minimo: 137.5, maximo: 152.5 })], null, HOY, op()).filas[0];
    expect([f?.nivel, f?.pedir]).toEqual(['pedir', 105]);
  });

  it('va después de Vigilar y no cuenta en el monto por pedir', () => {
    const a = alertaStock(
      [
        fila({}),
        fila({ sku: 'INS-X', nombre: 'Vaso', venta: 5, contable: 0, disponible: 0, minimo: 50, maximo: 100 }),
      ],
      null,
      HOY,
      op(),
    );
    expect(a.filas.map((f) => f.nivel)).toEqual(['agotado', 'sinVenta']);
    expect(a.conteo.sinVenta).toBe(1);
    expect(a.montoPedir).toBe(100 * 900);
  });

  it('el correo de compras trae la sección con "sin venta", la fecha de alta y "sin proveedor en Zoho"', () => {
    const alerta = alertaStock([fila({})], null, HOY, op());
    // Solo "Nuevos o sin venta" no dispara el correo (como Vigilar)...
    expect(correoAlerta({ alerta, ultimaSync: null, maxEdadSyncHoras: 2 }, 'compras', new Date())).toBeNull();
    // ...pero sale junto con lo urgente.
    const conUrgente = alertaStock(
      [
        fila({}),
        fila({ sku: 'INS-X', nombre: 'Vaso', proveedor: 'Prov', venta: 5, contable: 0, disponible: 0 }),
      ],
      null,
      HOY,
      op(),
    );
    const c = correoAlerta(
      { alerta: conUrgente, ultimaSync: null, maxEdadSyncHoras: 2 },
      'compras',
      new Date(),
    )!;
    expect(c.html).toContain('Nuevos o sin venta (1)');
    expect(c.html).toContain('sin venta');
    expect(c.html).toContain('alta 3 dic');
    expect(c.html).toContain('sin proveedor en Zoho');
    // El de ventas no la lleva.
    const v = correoAlerta(
      { alerta: conUrgente, ultimaSync: null, maxEdadSyncHoras: 2 },
      'ventas',
      new Date(),
    )!;
    expect(v.html).not.toContain('Nuevos o sin venta');
  });
});
