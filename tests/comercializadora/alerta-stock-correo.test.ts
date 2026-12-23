// tests/comercializadora/alerta-stock-correo.test.ts
import { describe, expect, it } from 'vitest';
import { configAlertaStock, correoAlerta, destinatarios, DESTINATARIOS_INICIALES } from '@/lib/comercializadora/alertaStockCorreo';
import type { FilaAlerta, NivelAlerta } from '@/lib/comercializadora/alertaStock';

const f = (o: Partial<FilaAlerta>): FilaAlerta => ({
  nivel: 'agotado', sku: 'INS-DES-001', nombre: 'Vaso 12 oz', estatus: 'Compra Recurrente', proveedor: 'Prov A', categoria: 'DES',
  disponible: 0, fisico: null, faltante: 0, ventaDiaria: 5, dias: 0, enCamino: 0, llega: null, llegaTarde: false, llegaAtrasada: false,
  minimo: 50, maximo: 200, bajoMinimo: true, pedir: 200, monto: 2000, sinCosto: false, alta: null, nuevo: false, ...o,
});
const datos = (filas: FilaAlerta[], ultimaSync: string | null = '2026-11-30T12:30:00Z') => {
  const conteo = Object.fromEntries((['agotado', 'porAgotarse', 'pedir', 'vigilar', 'sinVenta'] as NivelAlerta[]).map((n) => [n, filas.filter((x) => x.nivel === n).length])) as Record<NivelAlerta, number>;
  return { alerta: { filas, conteo, montoPedir: filas.filter((x) => x.bajoMinimo).reduce((a, x) => a + x.monto, 0) }, ultimaSync, maxEdadSyncHoras: 2 };
};
const AHORA = new Date('2026-11-30T13:00:00Z');

describe('configuración y destinatarios del correo', () => {
  it('sin configuración guardada: apagado y los destinatarios iniciales en las dos listas', () => {
    expect(configAlertaStock({})).toEqual({ activo: false, compras: DESTINATARIOS_INICIALES, ventas: DESTINATARIOS_INICIALES });
    expect(DESTINATARIOS_INICIALES).toEqual(['halim@helperholding.com', 'emarin@mx.thecoffee.jp', 'jbauer@mx.thecoffee.jp', 'gbuenfil@mx.thecoffee.jp']);
  });
  it('configuración guardada: se respeta, también vacía; correos inválidos fuera, minúsculas y sin repetir', () => {
    expect(configAlertaStock({ alerta_stock: { activo: true, compras: [], ventas: [] } })).toEqual({ activo: true, compras: [], ventas: [] });
    expect(configAlertaStock({ alerta_stock: { activo: 'si', compras: ['A@x.com', 'a@x.com', 'malo', 3], ventas: 'b@x.com' } }))
      .toEqual({ activo: false, compras: ['a@x.com'], ventas: [] });
  });
  it('quien está en las dos listas recibe solo el de compras', () => {
    expect(destinatarios({ activo: true, compras: ['a@x.com', 'b@x.com'], ventas: ['b@x.com', 'c@x.com'] }))
      .toEqual({ compras: ['a@x.com', 'b@x.com'], ventas: ['c@x.com'] });
  });
});

describe('correo de la alerta', () => {
  const filas = [
    f({ sku: 'A', nombre: 'Café <grano> & "molido"', proveedor: 'JOSÉ & HIJOS', nivel: 'agotado', faltante: 3 }),
    f({ sku: 'B', nivel: 'porAgotarse', dias: 3.4, enCamino: 10, llega: '2026-12-10', llegaTarde: true }),
    f({ sku: 'C', nivel: 'pedir', dias: 9, pedir: 155, monto: 1550 }),
    f({ sku: 'D', nivel: 'vigilar', dias: 16, bajoMinimo: false, pedir: 0, monto: 0 }),
  ];
  it('compras: cuatro niveles, pedir y monto, asunto con agotados y por pedir', () => {
    const c = correoAlerta(datos(filas), 'compras', AHORA)!;
    expect(c.asunto).toBe('Alerta de stock · 1 agotado · 1 por pedir');
    for (const t of ['Agotado', 'Por agotarse', 'Pedir ya', 'Vigilar', 'Pedir sugerido', '$1,550.00']) expect(c.html).toContain(t);
    expect(c.html).toMatch(/<a href="https:\/\/portal\.thecoffeemexico\.com\/thecoffee\/comercializadora\/alerta-stock" target="_blank"[^>]*>Abrir alerta de stock<\/a>/);
    expect(c.html).not.toMatch(/<script|<img|<link/);
  });
  it('ventas: solo Agotado y Por agotarse, sin pedir ni monto', () => {
    const v = correoAlerta(datos(filas), 'ventas', AHORA)!;
    expect(v.asunto).toBe('Alerta de stock · 1 agotado · 1 por agotarse');
    expect(v.html).not.toContain('Pedir sugerido');
    expect(v.html).not.toContain('Vigilar');
    expect(v.html).not.toContain('$1,550.00');
  });
  it('muestra el físico junto al contable: en rojo si es 0 o menos, raya si Zoho no lo manda', () => {
    const celdas = (fisico: number | null, tipo: 'compras' | 'ventas') => {
      const { html } = correoAlerta(datos([f({ disponible: 12, fisico })]), tipo, AHORA)!;
      const enc = [...html.matchAll(/<th [^>]*>(.*?)<\/th>/g)].map((m) => m[1]);
      const tds = [...html.matchAll(/<td [^>]*>(.*?)<\/td>/g)].map((m) => m[1]);
      expect(tds).toHaveLength(enc.length);
      return Object.fromEntries(enc.map((h, i) => [h, tds[i]]));
    };
    for (const tipo of ['compras', 'ventas'] as const) {
      expect(celdas(30, tipo)).toMatchObject({ 'Físico': '30', 'Contable disponible': '12' });
      expect(celdas(null, tipo)['Físico']).toBe('—');
      expect(celdas(-2, tipo)['Físico']).toMatch(/color:#b3362b[^>]*>-2</);
    }
  });
  it('los artículos de DODO no salen ni cuentan en el asunto, el resumen o el monto', () => {
    const dodo = [
      f({ sku: 'DOD-FYV-006', nombre: 'Jitomate', nivel: 'agotado', monto: 999 }),
      f({ sku: 'DOD-DES-001', nombre: 'Caja pizza', nivel: 'sinVenta', bajoMinimo: false, monto: 0 }),
    ];
    for (const tipo of ['compras', 'ventas'] as const) {
      expect(correoAlerta(datos([...filas, ...dodo]), tipo, AHORA)).toEqual(correoAlerta(datos(filas), tipo, AHORA));
      expect(correoAlerta(datos(dodo), tipo, AHORA)).toBeNull();
    }
  });
  it('escapa el texto de Zoho y marca la llegada tardía', () => {
    const c = correoAlerta(datos(filas), 'compras', AHORA)!;
    expect(c.html).toContain('Café &lt;grano&gt; &amp; &quot;molido&quot;');
    expect(c.html).toContain('JOSÉ &amp; HIJOS');
    expect(c.html).not.toContain('<grano>');
    expect(c.html).toMatch(/color:#b3362b[^>]*>[^<]*10 dic/);
  });
  it('nada urgente para la lista: no hay correo (Vigilar solo no dispara)', () => {
    expect(correoAlerta(datos([filas[3]]), 'compras', AHORA)).toBeNull();
    expect(correoAlerta(datos([filas[2], filas[3]]), 'ventas', AHORA)).toBeNull();
    expect(correoAlerta(datos([filas[2]]), 'compras', AHORA)).not.toBeNull();
  });
  it('sincronización vieja o ausente: aviso arriba', () => {
    // Última sincronización 09:00 UTC y corrida 13:00 UTC: 4 h, más que el límite de 2 h.
    expect(correoAlerta(datos(filas, '2026-11-30T09:00:00Z'), 'ventas', AHORA)!.html).toContain('más de 4 h sin sincronizar con Zoho');
    expect(correoAlerta(datos(filas, null), 'ventas', AHORA)!.html).toContain('sin sincronizar con Zoho');
    expect(correoAlerta(datos(filas), 'ventas', AHORA)!.html).not.toContain('sin sincronizar con Zoho');
  });
});
