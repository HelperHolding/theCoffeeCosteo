// tests/comercializadora/compras-venta-semanas.test.ts
// Reglas que mantienen al día la venta por semana del tablero de compras (com_compras_venta_semana).
import { describe, expect, it } from 'vitest';
import {
  facturasBorradas, marcaAvanza, marcaConMargen, porLeer, semanasConConfigVieja, tocaConciliar,
} from '../../supabase/functions/_shared/compras/reglas.ts';

describe('marcaConMargen', () => {
  it('relee desde 2 horas antes de la marca, sin empates pendientes', () => {
    expect(marcaConMargen({ t: '2026-12-07T15:11:47Z', ids: ['A'] })).toEqual({ t: '2026-12-07T13:11:47.000Z', ids: [] });
    expect(marcaConMargen({ t: null, ids: [] })).toEqual({ t: null, ids: [] });
  });
});

describe('porLeer', () => {
  const x = (id: string, mod: string) => ({ invoice_id: id, last_modified_time: mod });
  it('solo lo que falta o cambió, del más viejo al más nuevo; compara la hora aunque venga en otra zona', () => {
    const guardadas = new Map<string, string | null>([['S1', '2026-12-07T15:11:47+00:00'], ['S3', '2026-12-01T00:00:00+00:00']]);
    const lista = [x('S3', '2026-12-07T09:30:00-0600'), x('S1', '2026-12-07T09:11:47-0600'), x('S2', '2026-12-07T09:11:40-0600')];
    expect(porLeer(lista, guardadas).map((y) => y.invoice_id)).toEqual(['S2', 'S3']);
  });
});

describe('marcaAvanza', () => {
  it('la marca guardada no retrocede', () => {
    expect(marcaAvanza('2026-12-07T15:11:47Z', '2026-12-07T09:11:40-0600')).toBe(false);
    expect(marcaAvanza('2026-12-07T15:11:47Z', '2026-12-07T09:30:00-0600')).toBe(true);
    expect(marcaAvanza(null, '2026-12-07T09:30:00-0600')).toBe(true);
    expect(marcaAvanza('2026-12-07T15:11:47Z', null)).toBe(false);
  });
});

const f = (id: string, fecha: string) => ({ zoho_invoice_id: id, fecha });

describe('facturasBorradas', () => {
  const guardadas = [f('1', '2026-11-03'), f('2', '2026-11-04'), f('3', '2026-11-05'), f('4', '2026-11-30'), f('5', '2026-12-01'), f('6', '2026-12-02')];

  it('regresa las guardadas del periodo que Zoho ya no lista', () => {
    expect(facturasBorradas(guardadas, ['1', '2', '4', '5', '6'], '2026-08-17')).toEqual({ borradas: [f('3', '2026-11-05')], sospechoso: false });
  });

  it('ignora las guardadas de antes del periodo', () => {
    expect(facturasBorradas([...guardadas, f('9', '2026-07-01')], ['1', '2', '3', '4', '5', '6'], '2026-08-17').borradas).toEqual([]);
  });

  it('no borra nada si Zoho no regresó facturas o si faltaría más de la quinta parte', () => {
    expect(facturasBorradas(guardadas, [], '2026-08-17')).toEqual({ borradas: [], sospechoso: true });
    expect(facturasBorradas(guardadas, ['1', '2', '3', '4'], '2026-08-17')).toEqual({ borradas: [], sospechoso: true });
  });

  it('compara ids como texto', () => {
    expect(facturasBorradas([f('6602667000033868349', '2026-11-30')], ['6602667000033868349'], '2026-08-17').borradas).toEqual([]);
  });
});

describe('semanasConConfigVieja', () => {
  const semanas = [
    { semana: '2026-08-10', calculado_at: '2026-11-01T00:00:00Z' },
    { semana: '2026-11-02', calculado_at: '2026-11-20T00:00:00Z' },
    { semana: '2026-11-09', calculado_at: '2026-11-26T00:00:00Z' },
  ];

  it('las semanas del periodo calculadas antes del último cambio de configuración', () => {
    expect(semanasConConfigVieja(semanas, '2026-11-25T17:07:46Z', '2026-08-17')).toEqual(['2026-11-02']);
  });

  it('sin fecha de cambio no recalcula nada', () => {
    expect(semanasConConfigVieja(semanas, null, '2026-08-17')).toEqual([]);
  });
});

describe('tocaConciliar', () => {
  it('solo la corrida de las 3:07 a. m. CDMX (09:07 UTC), o al forzar', () => {
    expect(tocaConciliar(new Date('2026-12-07T09:07:00Z'), false)).toBe(true);
    expect(tocaConciliar(new Date('2026-12-07T09:22:00Z'), false)).toBe(false);
    expect(tocaConciliar(new Date('2026-12-07T08:52:00Z'), false)).toBe(false);
    expect(tocaConciliar(new Date('2026-12-07T18:07:00Z'), false)).toBe(false);
    expect(tocaConciliar(new Date('2026-12-07T18:07:00Z'), true)).toBe(true);
  });
});
