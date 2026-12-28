// tests/comercializadora/alerta-stock-correo.test.ts
import { describe, expect, it } from 'vitest';
import { configAlertaStock, correoAlerta, destinatarios, DESTINATARIOS_INICIALES } from '@/lib/comercializadora/alertaStockCorreo';
import { datosCorreo as datos } from './correo-fixture';

const AHORA = new Date('2026-11-30T13:00:00Z');

describe('configuración y destinatarios del correo', () => {
  it('sin configuración guardada: apagado y los destinatarios iniciales en las dos listas', () => {
    expect(configAlertaStock({})).toEqual({ activo: false, compras: DESTINATARIOS_INICIALES, ventas: DESTINATARIOS_INICIALES });
    expect(DESTINATARIOS_INICIALES).toEqual(['halim@helperholding.com', 'emarin@mx.thecoffee.jp', 'jbauer@mx.thecoffee.jp', 'gbuenfil@mx.thecoffee.jp', 'adelamora@mx.thecoffee.jp']);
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
  const agotado = { sku: 'A', nombre: 'Café <grano> & "molido"', proveedor: 'JOSÉ & HIJOS', inventario: -3, pedir: 20 };
  const poco = { sku: 'B', inventario: 17, camino: 10, llega: '2026-11-20', atrasada: true };
  const pedir = { sku: 'C', inventario: 45, pedir: 155 };
  const enCamino = { sku: 'D', inventario: 80, camino: 12 };
  const nada = { sku: 'E', inventario: 500 };
  const todos = [agotado, poco, pedir, enCamino, nada];

  it('compras: agrupa en Agotado, Por agotarse, Pedir y En camino, con cantidad y monto', () => {
    const c = correoAlerta(datos(todos), 'compras', AHORA)!;
    expect(c.asunto).toBe('Alerta de stock · 1 agotado · 2 por pedir');
    expect([...c.html.matchAll(/<h2[^>]*>(.*?)<\/h2>/g)].map((m) => m[1])).toEqual(['Agotado (1)', 'Por agotarse (1)', 'Pedir (1)', 'En camino (1)']);
    for (const t of ['Cantidad', 'Monto', '$1,550.00', '$1,750.00']) expect(c.html).toContain(t);
    expect(c.html).not.toContain('Artículo E');
    expect(c.html).not.toMatch(/Vigilar|Nuevos o sin venta/);
    expect(c.html).toMatch(/<a href="https:\/\/portal\.thecoffeemexico\.com\/thecoffee\/comercializadora\?marca=the-coffee" target="_blank"[^>]*>Abrir Qué pedir<\/a>/);
    expect(c.html).not.toMatch(/<script|<img|<link/);
  });
  it('ventas: solo Agotado y Por agotarse, sin cantidad ni monto', () => {
    const v = correoAlerta(datos(todos), 'ventas', AHORA)!;
    expect(v.asunto).toBe('Alerta de stock · 1 agotado · 1 por agotarse');
    expect(v.html).not.toMatch(/Cantidad|Monto|Pedir \(|En camino \(|\$/);
  });
  it('otras marcas y kits no salen ni cuentan en el asunto, el resumen o el monto', () => {
    const fuera = [
      { sku: 'DOD-1', marca: 'Dodo', inventario: 0, pedir: 9 },
      { sku: 'K-1', nombre: 'Kit de apertura', inventario: 0, pedir: 9 },
      { sku: 'K-2', nombre: 'Vaso + Tapa', inventario: 0, pedir: 9 },
    ];
    for (const tipo of ['compras', 'ventas'] as const) {
      expect(correoAlerta(datos([...todos, ...fuera]), tipo, AHORA)).toEqual(correoAlerta(datos(todos), tipo, AHORA));
      expect(correoAlerta(datos(fuera), tipo, AHORA)).toBeNull();
    }
  });
  it('urgentes sin proveedor: aviso en los dos correos y dispara el envío aunque no haya nada más', () => {
    const urgente = { sku: 'S', nombre: 'Tapa <80>', proveedor: null, inventario: 10 };
    for (const tipo of ['compras', 'ventas'] as const) {
      const c = correoAlerta(datos([urgente]), tipo, AHORA)!;
      expect(c.asunto).toMatch(/ · 1 sin proveedor$/);
      expect(c.html).toContain('Tapa &lt;80&gt; (S): 10 disponibles, 2 días de inventario');
    }
  });
  it('sin proveedor pero no urgente, sin venta, ya en camino, kit u otra marca: sin aviso', () => {
    const p = { sku: 'S', proveedor: null, inventario: 10 };
    const casos = [{ ...p, inventario: 35 }, { ...p, venta: 0 }, { ...p, camino: 5 }, { ...p, nombre: 'Kit X' }, { ...p, marca: 'Dodo' }, { ...p, proveedor: 'Prov A' }];
    for (const x of casos) expect(correoAlerta(datos([agotado, x]), 'compras', AHORA)!.html).not.toContain('data-sin-proveedor');
  });
  it('escapa el texto de Zoho y marca lo atrasado', () => {
    const c = correoAlerta(datos(todos), 'compras', AHORA)!;
    expect(c.html).toContain('Café &lt;grano&gt; &amp; &quot;molido&quot;');
    expect(c.html).toContain('JOSÉ &amp; HIJOS');
    expect(c.html).not.toContain('<grano>');
    expect(c.html).toMatch(/color:#b3362b[^>]*>atrasada desde 20 nov/);
  });
  it('nada urgente para la lista: no hay correo (solo lo que ya viene en camino no dispara)', () => {
    expect(correoAlerta(datos([enCamino, nada]), 'compras', AHORA)).toBeNull();
    expect(correoAlerta(datos([pedir, enCamino]), 'ventas', AHORA)).toBeNull();
    expect(correoAlerta(datos([pedir]), 'compras', AHORA)).not.toBeNull();
  });
  it('sincronización o simulación viejas: aviso arriba', () => {
    expect(correoAlerta(datos(todos, { ultimaSync: '2026-11-30T09:00:00Z' }), 'ventas', AHORA)!.html).toContain('más de 4 h sin sincronizar con Zoho');
    expect(correoAlerta(datos(todos, { ultimaSync: null }), 'ventas', AHORA)!.html).toContain('sin sincronizar con Zoho');
    expect(correoAlerta(datos(todos), 'ventas', AHORA)!.html).not.toContain('sin sincronizar con Zoho');
    expect(correoAlerta(datos(todos, { edadHoras: 40 }), 'compras', AHORA)!.html).toContain('hace más de 36 horas');
    expect(correoAlerta(datos(todos), 'compras', AHORA)!.html).not.toContain('hace más de 36 horas');
  });
});
