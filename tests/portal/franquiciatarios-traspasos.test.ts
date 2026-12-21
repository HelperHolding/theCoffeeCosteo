import { describe, expect, it } from 'vitest';
import { armarExistencias } from '../../lib/franquiciatarios/existencias';
import { armarTraspasos, porRecibir, traspasosPeriodo } from '../../lib/franquiciatarios/traspasos';
import { armarPyl } from '../../lib/franquiciatarios/pyl';
import type {
  FranqConteo,
  FranqInsumo,
  FranqTraspaso,
  FranqTraspasoLinea,
} from '../../lib/franquiciatarios/tipos';

// Traspasos (migración 133): estado, tránsito, salidas en Existencias y montos del P&L.
const t = (id: number, origen: number, destino: number, en: string): FranqTraspaso => ({
  id,
  company_id: origen,
  destino_id: destino,
  dia: en.slice(0, 10),
  nota: null,
  idempotencia: `i-${id}`,
  nombre: 'Gerente',
  registrado_por: 'u',
  registrado_en: en,
});
const linea = (
  id: number,
  traspaso: number,
  cantidad: number,
  factor = 1,
  extra: Partial<FranqTraspasoLinea> = {},
) =>
  ({
    id,
    traspaso_id: traspaso,
    company_id: 514,
    destino_id: 532,
    orden: id,
    insumo_id: 1,
    insumo_destino_id: 91,
    nombre: 'Café',
    unidad: 'kg',
    nombre_destino: 'Café',
    unidad_destino: 'gr',
    cantidad,
    factor,
    cantidad_destino: cantidad * factor,
    alta_destino: false,
    registrado_en: '2026-12-20T16:00:00Z',
    ...extra,
  }) as FranqTraspasoLinea;
const recep = (id: number, traspaso: number, en: string, completo = false) => ({
  id,
  traspaso_id: traspaso,
  company_id: 514,
  destino_id: 532,
  completo,
  observacion: completo ? null : 'Se rompió',
  barista_id: null,
  nombre: 'Ana',
  registrado_por: 'u',
  registrado_en: en,
});

describe('traspasos · estado y tránsito', () => {
  const base = {
    traspasos: [
      t(1, 514, 532, '2026-12-20T16:00:00Z'),
      t(2, 514, 532, '2026-12-20T17:00:00Z'),
      t(3, 513, 514, '2026-12-20T18:00:00Z'),
      t(4, 514, 567, '2026-12-20T19:00:00Z'),
    ],
    lineas: [
      linea(10, 1, 2, 1000),
      linea(11, 2, 1),
      linea(12, 3, 5, 1, { company_id: 513, destino_id: 514 }),
      linea(13, 4, 1, 1, { destino_id: 567 }),
    ],
    costos: [
      { linea_id: 10, company_id: 514, destino_id: 532, costo_unitario: 380, fuente: 'sucursal' as const },
      { linea_id: 11, company_id: 514, destino_id: 532, costo_unitario: null, fuente: 'sin-costo' as const },
    ],
    cancelaciones: [
      {
        traspaso_id: 4,
        company_id: 514,
        destino_id: 567,
        motivo: 'Error',
        nombre: 'G',
        registrado_por: 'u',
        registrado_en: '2026-12-20T20:00:00Z',
      },
    ],
    recepciones: [recep(100, 1, '2026-12-21T15:00:00Z'), recep(101, 2, '2026-12-21T15:00:00Z', true)],
    recibido: [
      { recepcion_id: 100, linea_id: 10, company_id: 514, destino_id: 532, recibido: 1500 },
      { recepcion_id: 101, linea_id: 11, company_id: 514, destino_id: 532, recibido: 1 },
    ],
    resoluciones: [],
  };

  it('estados, tránsito en la unidad del destino y valor solo con costos completos', () => {
    const v = armarTraspasos(base);
    const de = (id: number) => v.find((x) => x.id === id)!;
    expect(de(1).estado).toBe('diferencias');
    expect(de(1).renglones[0]).toMatchObject({ recibido: 1500, diferencia: 500, transito: 500 });
    expect(de(1).pendientes).toBe(1);
    expect(de(1).valor).toBe(760);
    expect(de(2).estado).toBe('recibido');
    expect(de(2).valor).toBeNull(); // sin costo conocido
    expect(de(3).estado).toBe('enviado');
    expect(de(4).estado).toBe('cancelado');
    expect(porRecibir(v, 514).map((x) => x.id)).toEqual([3]);
    // Sin costos (cuenta de baristas): no hay montos.
    expect(armarTraspasos({ ...base, costos: null })[0].renglones[0].costoUnitario).toBeUndefined();
  });

  it('resuelto deja de estar en tránsito', () => {
    const v = armarTraspasos({
      ...base,
      resoluciones: [
        {
          linea_id: 10,
          company_id: 514,
          destino_id: 532,
          resultado: 'perdida',
          cantidad: 0.5,
          nota: null,
          nombre: 'G',
          registrado_por: 'u',
          registrado_en: '2026-12-21T16:00:00Z',
        },
      ],
    });
    expect(v.find((x) => x.id === 1)!).toMatchObject({ pendientes: 0, estado: 'diferencias' });
  });

  it('P&L: lo recibido × costo por la fecha de recepción; suma a quien recibe, resta a quien envía', () => {
    const v = armarTraspasos(base);
    // 1500 g / 1000 = 1.5 kg × 380 = 570; el renglón sin costo se cuenta aparte.
    expect(traspasosPeriodo(v, 532, '2026-12-01', '2026-12-31')).toEqual({
      recibidos: 570,
      enviados: 0,
      sinCosto: 1,
    });
    expect(traspasosPeriodo(v, 514, '2026-12-01', '2026-12-31')).toEqual({
      recibidos: 0,
      enviados: 570,
      sinCosto: 1,
    });
    expect(traspasosPeriodo(v, 514, '2026-11-01', '2026-11-30').enviados).toBe(0);
    const pyl = (rec: number, env: number) =>
      armarPyl({
        diasMes: 31,
        diasTranscurridos: 21,
        ventaCent: 1_160_000,
        descuentoCent: 0,
        ventaRappiCent: 0,
        comisionPosCent: 0,
        iva: 0.16,
        comisionRappi: 0.18,
        compras: 1160,
        traspasosRecibidos: rec,
        traspasosEnviados: env,
        cajaChica: 0,
        fijos: [],
      });
    const r = pyl(0, 116);
    expect(r.lineas.find((l) => l.clave === 'traspasos')).toMatchObject({ real: 100, tipo: 'ingreso' });
    expect(r.lineas.find((l) => l.clave === 'bruto')!.real).toBe(10000 - 1000 + 100);
    expect(pyl(0, 0).lineas.some((l) => l.clave === 'traspasos')).toBe(false);
  });
});

describe('traspasos · Existencias', () => {
  const insumo: FranqInsumo = {
    id: 1,
    company_id: 514,
    insumo_id: null,
    nombre: 'Bolsa',
    unidad: 'pieza',
    orden: 1,
    activo: true,
    origen: 'manual',
    creado_por: 'u',
    creado_en: '2026-12-01T00:00:00Z',
    actualizado_por: null,
    actualizado_en: null,
  } as FranqInsumo;
  const conteo = (id: number, dia: string, cantidad: number): FranqConteo =>
    ({
      id,
      company_id: 514,
      dia,
      momento: 'apertura',
      insumo_id: 1,
      cantidad,
      barista_id: null,
      nombre: 'Ana',
      registrado_por: 'u',
      registrado_en: `${dia}T13:00:00Z`,
      sesion: null,
      dispositivo: null,
      corrige_id: null,
    }) as FranqConteo;

  it('conteo 10, envía 3 → esperado 7; la salida entra a la conciliación del conteo siguiente', () => {
    const f = armarExistencias({
      insumos: [insumo],
      conteos: [conteo(1, '2026-12-20', 10)],
      entradas: [],
      mermas: [],
      salidas: [{ insumo_id: 1, cantidad: 3, registrado_en: '2026-12-20T16:00:00Z' }],
      consumo: new Map(),
      presentaciones: new Map(),
      hoy: '2026-12-20',
    })[0];
    // Sin insumo de Costeo no hay consumo: el esperado es null, pero la salida sí se cuenta.
    expect(f.salidas).toBe(3);
    const g = armarExistencias({
      insumos: [{ ...insumo, insumo_id: 'x' }],
      conteos: [conteo(1, '2026-12-20', 10), conteo(2, '2026-12-21', 7)],
      entradas: [],
      mermas: [],
      salidas: [{ insumo_id: 1, cantidad: 3, registrado_en: '2026-12-20T16:00:00Z' }],
      consumo: new Map([['2026-12-20', new Map()]]),
      presentaciones: new Map(),
      hoy: '2026-12-21',
    })[0];
    expect(g.conciliacion).toEqual({ dia: '2026-12-21', esperado: 7, contado: 7, diferencia: 0 });
    expect(g.salidas).toBe(0);
  });
});
