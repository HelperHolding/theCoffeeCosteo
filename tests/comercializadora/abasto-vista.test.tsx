import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { ResumenAbasto } from '@/components/comercializadora/abasto/resumen';
import { ChoqueVista } from '@/components/comercializadora/abasto/choque';
import type { Choque } from '../../supabase/functions/_shared/abasto/choque.ts';

const ind = (valor: number | null, meta: number, cumple: boolean | null) => ({ valor, meta, cumple });
const surtido = { fill: ind(0.683, 98, false), stock: ind(0.302, 1, false), casos: { stock: 19 }, conFaltante: 20, pedidos: 63 } as never;
const k = { venta: 1240470, compras: 590189, ratio: 0.4758, semaforo: 'ok', entregas: { aTiempo: 6, tarde: 4, sinFecha: 0, pct: 0.6 } } as never;

const ch: Choque = {
  filas: [{
    sku: 'INS-DES-001', nombre: '12 OZ KRAFT PAPER CUP', sucursales: 2, pedido: 10, enviado: 2, monto: 8000, causa: 'atrasado',
    leadTime: { dias: 60, omision: false },
    oc: { folio: 'COM-OC-01266', proveedor: 'CESAR ALEJANDRO CHAVEZ', emision: '2026-10-01', arribo: '2026-10-15', atraso: 27 },
    ovs: [
      { ov: 'COM-OV-04765', sucursal: 'Ciudad Juárez', cliente: 'Isaac García', fecha: '2026-11-11', pedido: 5, enviado: 1, monto: 4000, causa: 'atrasado', oc: null },
      { ov: 'COM-OV-04771', sucursal: 'Ávila Camacho', cliente: 'Virtuo', fecha: '2026-11-11', pedido: 5, enviado: 1, monto: 4000, causa: 'atrasado', oc: null },
    ],
  }],
  conteo: [{ causa: 'atrasado', ovs: 2, monto: 8000 }],
  sinDetalle: [{ ov: 'COM-OV-04828', sucursal: 'Satélite', cliente: 'C', fecha: '2026-11-12', descripcion: 'Caja de manga', leido: true, lineas: [] },
    { ov: 'COM-OV-04830', sucursal: 'Ottawa', cliente: 'C', fecha: '2026-11-13', descripcion: 'Sin vaso 12 oz', leido: false, lineas: [] }],
};

describe('Abasto vs Venta · vistas', () => {
  it('resumen: venta, compras/venta, fill rate, faltante por stock y entregas a tiempo', () => {
    render(<ResumenAbasto venta={1240470} surtido={surtido} k={k} />);
    for (const t of ['$1,240,470', '47.6%', '68.3%', '30.2%', '60.0%']) expect(screen.getByText(new RegExp(t.replace(/[$.]/g, '\\$&')))).toBeTruthy();
  });
  it('resumen: sin compras ni surtido muestra guiones, no truena', () => {
    render(<ResumenAbasto venta={null} surtido={null} k={null} />);
    expect(screen.getAllByText('—').length).toBeGreaterThanOrEqual(4);
  });
  it('tabla: conteo por causa, fila del SKU con OC y atraso, desglose de OVs y bloque sin detalle', () => {
    render(<ChoqueVista ch={ch} />);
    expect(screen.getByText(/Proveedor atrasado: 2 OVs · \$8,000/)).toBeTruthy();
    const fila = screen.getByText('12 OZ KRAFT PAPER CUP').closest('tr')!;
    expect(within(fila).getByText(/COM-OC-01266/)).toBeTruthy();
    expect(within(fila).getByText(/27 días de atraso/)).toBeTruthy();
    expect(within(fila).getByText('60 días')).toBeTruthy();
    expect(screen.getByText(/COM-OV-04765 · Ciudad Juárez/)).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Sin detalle por artículo' })).toBeTruthy();
    expect(screen.getByText(/Caja de manga/)).toBeTruthy();
    expect(screen.getByText(/COM-OV-04830 · Ottawa — Sin vaso 12 oz · no se pudo leer el detalle en Zoho/)).toBeTruthy();
    expect(screen.getByText(/Sin diferencia en los paquetes enviados en la semana/)).toBeTruthy();
  });
  it('tabla vacía: mensaje claro', () => {
    render(<ChoqueVista ch={{ filas: [], conteo: [], sinDetalle: [] }} />);
    expect(screen.getByText('Sin faltantes por stock esta semana.')).toBeTruthy();
  });
});

describe('Abasto vs Venta · plurales', () => {
  it('una OV y una sucursal en singular', () => {
    const una = { ...ch, filas: [{ ...ch.filas[0], ovs: [ch.filas[0].ovs[0]], sucursales: 1 }], conteo: [{ causa: 'atrasado' as const, ovs: 1, monto: 4000 }] };
    render(<ChoqueVista ch={una} />);
    expect(screen.getByText(/Proveedor atrasado: 1 OV ·/)).toBeTruthy();
    expect(screen.getByText('1 OV · 1 sucursal')).toBeTruthy();
  });
});
