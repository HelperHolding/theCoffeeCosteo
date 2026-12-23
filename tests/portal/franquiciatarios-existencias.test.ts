import { describe, expect, it } from 'vitest';
import {
  armarExistencias,
  consumoAntes,
  cortesConteo,
  MAX_CORTES_POR_FECHA,
  momentoConteo,
  desdeConsumo,
  entradasDePedido,
  factorConteo,
} from '../../lib/franquiciatarios/existencias';
import type { FranqConteo, FranqEntrada, FranqInsumo, FranqMerma } from '../../lib/franquiciatarios/tipos';

const insumo = (id: number, insumo_id: string | null, unidad = 'paquete de 1000 ml'): FranqInsumo => ({
  id,
  company_id: 514,
  insumo_id,
  nombre: `Insumo ${id}`,
  unidad,
  orden: id,
  activo: true,
  origen: 'sugerido',
  creado_por: 'u',
  creado_en: '2026-11-01T00:00:00Z',
  actualizado_por: null,
  actualizado_en: null,
});
let n = 1;
const conteo = (
  insumo_id: number,
  dia: string,
  hora: string,
  cantidad: number,
  momento: 'apertura' | 'medio' = 'apertura',
): FranqConteo => ({
  id: n++,
  company_id: 514,
  dia,
  momento,
  insumo_id,
  cantidad,
  barista_id: null,
  nombre: 'Ana',
  registrado_por: 'u',
  registrado_en: `${dia}T${hora}:00Z`,
  sesion: null,
  dispositivo: null,
  corrige_id: null,
});
const entrada = (
  insumo_id: number,
  en: string,
  cantidad: number,
  extra: Partial<FranqEntrada> = {},
): FranqEntrada => ({
  id: n++,
  company_id: 514,
  dia: en.slice(0, 10),
  insumo_id,
  cantidad,
  origen: 'proveedor',
  recepcion_id: null,
  sku: null,
  proveedor: 'Lala',
  nota: null,
  anulada: false,
  corrige_id: null,
  motivo_correccion: null,
  barista_id: null,
  nombre: 'Ana',
  registrado_por: 'u',
  registrado_en: en,
  ...extra,
});
const merma = (insumo_id: number, en: string, cantidad: number): FranqMerma => ({
  id: n++,
  company_id: 514,
  dia: en.slice(0, 10),
  insumo_id,
  cantidad,
  motivo: 'caducidad',
  nota: null,
  anulada: false,
  corrige_id: null,
  motivo_correccion: null,
  barista_id: null,
  nombre: 'Ana',
  registrado_por: 'u',
  registrado_en: en,
});

describe('existencias', () => {
  it('factor de conteo: paquete con presentación > 1, si no la unidad base', () => {
    expect(factorConteo('paquete de 1000 ml', 1000)).toBe(1000);
    expect(factorConteo('plancha (280 g)', 280)).toBe(280); // migración 119: Plancha Focaccia
    expect(factorConteo('botella (355 ml)', 355)).toBe(355); // migración 121: Topo Chico
    expect(factorConteo('ml', 1000)).toBe(1);
    expect(factorConteo('pza', 1)).toBe(1);
  });

  it('un pedido recibido se convierte a la unidad de conteo; lo que no se sigue se dice aparte', () => {
    const r = entradasDePedido({
      lineas: [
        { nombre: 'Café White 1.5 kg', sku: 'INS-CAF-003', recibido: 7 },
        { nombre: 'Tote bag', sku: 'MER-TOT-001', recibido: 1 },
        { nombre: 'Leche (no llegó)', sku: 'INS-LEC-001', recibido: 0 },
      ],
      equivalencias: [
        { sku: 'INS-CAF-003', insumoId: 'cafe', factor: 1500 },
        { sku: 'INS-LEC-001', insumoId: 'leche', factor: 1000 },
      ],
      insumos: [insumo(1, 'cafe', 'paquete de 1500 gr'), insumo(2, 'leche')],
      presentaciones: new Map([
        ['cafe', 1500],
        ['leche', 1000],
      ]),
    });
    expect(r.entradas).toEqual([{ insumo: 1, cantidad: 7, sku: 'INS-CAF-003' }]);
    expect(r.sinSeguir).toEqual(['Tote bag']);
  });

  it('esperado = conteo de apertura + entradas − consumo − mermas, y concilia contra el conteo anterior', () => {
    const leche = insumo(1, 'leche');
    const filas = armarExistencias({
      insumos: [leche],
      conteos: [
        conteo(1, '2026-11-23', '13:00', 10),
        conteo(1, '2026-11-23', '19:00', 99, 'medio'), // el de medio turno no es base
        conteo(1, '2026-11-24', '13:00', 7),
      ],
      entradas: [
        entrada(1, '2026-11-23T15:00:00Z', 4), // entre los dos conteos
        entrada(1, '2026-11-24T14:00:00Z', 6), // después del último
        entrada(1, '2026-11-24T12:00:00Z', 50, { anulada: true, corrige_id: 1 }), // anulada: no cuenta
      ],
      mermas: [merma(1, '2026-11-23T16:00:00Z', 1), merma(1, '2026-11-24T16:00:00Z', 0.5)],
      consumo: new Map([
        ['2026-11-23', new Map([['leche', 5000]])],
        ['2026-11-24', new Map([['leche', 2000]])],
      ]),
      presentaciones: new Map([['leche', 1000]]),
      hoy: '2026-11-24',
    });
    // Conciliación del 24: 10 + 4 − 1 − 5 (consumo del 23) = 8 esperado; se contaron 7 → falta 1.
    expect(filas[0].conciliacion).toEqual({ dia: '2026-11-24', esperado: 8, contado: 7, diferencia: -1 });
    // Hoy: 7 + 6 − 2 − 0.5 = 10.5
    expect(filas[0]).toMatchObject({ entradas: 6, consumo: 2, mermas: 0.5, esperado: 10.5 });
  });

  it('inventario a media tarde: cuenta desde la hora en que se contó, no desde que se guardó', () => {
    const leche = insumo(1, 'leche');
    // Contado a las 21:00Z, guardado a las 23:00Z; entre ambas entró 1 paquete (ya no estaba al contar: suma).
    const base = {
      insumos: [leche],
      conteos: [
        conteo(1, '2026-11-22', '13:00', 10),
        { ...conteo(1, '2026-11-23', '23:00', 4), contado_en: '2026-11-23T21:00:00Z' },
      ],
      entradas: [entrada(1, '2026-11-23T22:00:00Z', 1)],
      mermas: [],
      consumo: new Map([
        ['2026-11-22', new Map([['leche', 5000]])],
        ['2026-11-23', new Map([['leche', 3000]])],
        ['2026-11-24', new Map([['leche', 2000]])],
      ]),
      presentaciones: new Map([['leche', 1000]]),
      hoy: '2026-11-24',
    };
    // Al contar ya se habían vendido 2 de los 3 del 23.
    const antes = new Map([
      ['2026-11-23T21:00:00Z', { fecha: '2026-11-23', parcial: new Map([['leche', 2000]]) }],
    ]);
    const [f] = armarExistencias({ ...base, antes });
    // Desde el conteo: 1 del 23 + 2 del 24 = 3 → 4 + 1 − 3 = 2.
    expect(f).toMatchObject({ entradas: 1, consumo: 3, esperado: 2 });
    // Conciliación: 10 − 5 (22) − 2 (23 antes de contar) = 3 esperado; se contaron 4.
    expect(f.conciliacion).toEqual({ dia: '2026-11-23', esperado: 3, contado: 4, diferencia: 1 });
    // Sin el dato de lo vendido antes, el conteo vale desde el inicio de su día (como antes de la migración 126).
    const [g] = armarExistencias(base);
    expect(g).toMatchObject({ consumo: 5, esperado: 0 });
    expect(g.conciliacion?.esperado).toBe(5);
  });

  it('lo vendido antes de cada conteo: por hora local, después de la medianoche y sin recalcular por insumo', () => {
    const p = (fecha: string, hh: number, mm = 0) => ({ fecha, segundo: hh * 3600 + mm * 60 });
    const pedidos = [p('2026-11-23', 8), p('2026-11-23', 12), p('2026-11-23', 16), p('2026-11-24', 0, 30)];
    let llamadas = 0;
    const calcular = (ps: unknown[]) => {
      llamadas++;
      return [{ insumoId: 'x', cantidad: ps.length }];
    };
    const r = consumoAntes(
      [
        '2026-11-23T21:00:00Z', // 15:00 CDMX: 2 pedidos antes
        '2026-11-23T21:30:00Z', // 15:30: los mismos 2 (no recalcula)
        '2026-11-23T13:00:00Z', // 07:00: antes de abrir, nada
        '2026-11-24T07:00:00Z', // 01:00 del 24: 1 pedido de la fecha 24
        '2026-11-25T07:00:00Z', // 01:00 del 25, aún día de operación 24 (hoy): el 24 completo, nada del 25
        '2026-11-01T13:00:00Z', // fuera de la ventana
      ],
      'America/Mexico_City',
      '2026-11-20',
      '2026-11-24',
      pedidos,
      calcular,
    );
    expect(llamadas).toBe(2);
    expect(r.get('2026-11-23T21:00:00Z')).toEqual({ fecha: '2026-11-23', parcial: new Map([['x', 2]]) });
    expect(r.get('2026-11-23T21:30:00Z')?.parcial.get('x')).toBe(2);
    expect(r.get('2026-11-23T13:00:00Z')).toEqual({ fecha: '2026-11-23', parcial: new Map() });
    expect(r.get('2026-11-24T07:00:00Z')).toEqual({ fecha: '2026-11-24', parcial: new Map([['x', 1]]) });
    expect(r.get('2026-11-25T07:00:00Z')).toEqual({ fecha: '2026-11-25', parcial: new Map() });
    expect(r.has('2026-11-01T13:00:00Z')).toBe(false);

    // Un inventario de muchas horas con ventas entre cada renglón no pasa del tope de cálculos por fecha.
    llamadas = 0;
    const muchos = Array.from({ length: 200 }, (_, k) => p('2026-11-23', 9, k));
    const momentos = muchos.map((x) => new Date(Date.UTC(2026, 10, 23, 6, 0, x.segundo + 30)).toISOString());
    consumoAntes(momentos, 'America/Mexico_City', '2026-11-20', '2026-11-24', muchos, calcular);
    expect(llamadas).toBeLessThanOrEqual(MAX_CORTES_POR_FECHA);
  });

  it('para el consumo solo cuenta la hora de captura; los conteos de antes de la 126 valen desde el inicio del día', () => {
    const a = conteo(1, '2026-11-23', '21:00', 4);
    const b = { ...conteo(2, '2026-11-23', '22:00', 4), contado_en: '2026-11-23T20:15:00Z' };
    const corregido = conteo(3, '2026-11-23', '14:00', 1);
    const nuevo = { ...conteo(3, '2026-11-23', '21:00', 2), corrige_id: corregido.id };
    expect(
      cortesConteo([a, b, corregido, nuevo, conteo(1, '2026-11-23', '23:00', 1, 'medio')]).sort(),
    ).toEqual(['2026-11-23T20:15:00Z']);
    expect(momentoConteo(b)).toBe('2026-11-23T20:15:00Z');
    // Solo la base y el anterior de cada insumo (los únicos que usa Existencias).
    const h = (dia: string, hh: string) => ({ ...conteo(4, dia, hh, 1), contado_en: `${dia}T${hh}:00Z` });
    expect(
      cortesConteo([h('2026-11-20', '15:00'), h('2026-11-21', '15:00'), h('2026-11-22', '15:00')]).sort(),
    ).toEqual(['2026-11-21T15:00:00Z', '2026-11-22T15:00:00Z']);
    // Para entradas y mermas, el de antes de la 126 corta por su hora de guardado (como siempre).
    expect(momentoConteo(a)).toBe(a.registrado_en);
    // Aunque haya consumo calculado con su hora de guardado como llave, no se usa: cuenta el día completo.
    const [f] = armarExistencias({
      insumos: [insumo(1, 'leche')],
      conteos: [a],
      entradas: [],
      mermas: [],
      consumo: new Map([['2026-11-23', new Map([['leche', 3000]])]]),
      antes: new Map([[a.registrado_en, { fecha: '2026-11-23', parcial: new Map([['leche', 2000]]) }]]),
      presentaciones: new Map([['leche', 1000]]),
      hoy: '2026-11-23',
    });
    expect(f).toMatchObject({ consumo: 3, esperado: 1 });
  });

  it('sin conteo de apertura no hay base; sin receta no hay esperado', () => {
    const filas = armarExistencias({
      insumos: [insumo(1, 'leche'), insumo(2, null, 'pza')],
      conteos: [conteo(2, '2026-11-24', '13:00', 5)],
      entradas: [],
      mermas: [],
      consumo: new Map(),
      presentaciones: new Map(),
      hoy: '2026-11-24',
    });
    expect(filas[0].base).toBeNull();
    expect(filas[1]).toMatchObject({ consumo: null, esperado: null });
    expect(filas[1].base?.cantidad).toBe(5);
  });

  it('la ventana de ventas empieza en el conteo de apertura anterior, acotada a 14 días', () => {
    const c = [
      conteo(1, '2026-11-20', '13:00', 1),
      conteo(1, '2026-11-24', '13:00', 1),
      conteo(2, '2026-11-01', '13:00', 1),
    ];
    expect(desdeConsumo(c, '2026-11-24')).toBe('2026-11-11');
    expect(desdeConsumo(c.slice(0, 2), '2026-11-24')).toBe('2026-11-20');
  });
});
