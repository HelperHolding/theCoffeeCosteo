import { describe, expect, it } from 'vitest';
import {
  altasBajas,
  antiguedadActivos,
  antiguedadAlIrse,
  cobertura,
  filtrar,
  mediana,
  mesesHasta,
  nomina,
  permanencia,
  resumen,
  rotacion,
  rotacionMensual,
  trimestre,
} from '../../lib/rh/calculos';
import { normalizar } from '../../lib/rh/normalizar';
import { FIXTURES, HOY_PRUEBA } from '../../lib/rh/fixtures';
import type { LibroRh, Persona } from '../../lib/rh/tipos';

const p = (o: Partial<Persona>): Persona => ({
  fila: 1,
  sucursal: 'CENTRO',
  puesto: 'BARISTA',
  turno: '48 hrs',
  estatus: 'activo',
  ingreso: '2026-01-01',
  baja: null,
  ...o,
});

const base = (personas: Persona[], extra: Partial<LibroRh> = {}): LibroRh => ({
  personas,
  plantilla: [
    { sucursal: 'CENTRO', puestos: [], autorizados: 4 },
    { sucursal: 'NORTE', puestos: [], autorizados: 2 },
    { sucursal: 'VACIA', puestos: [], autorizados: 0 },
  ],
  sueldos: { BARISTA: 10000, GERENTE: 20000 },
  presupuesto: { CENTRO: 50000, NORTE: 30000 },
  problemas: [],
  ignoradas: 0,
  ...extra,
});

describe('utilidades', () => {
  it('meses, mediana y trimestre', () => {
    expect(mesesHasta('2026-02', 3)).toEqual(['2025-12', '2026-01', '2026-02']);
    expect(mediana([])).toBeNull();
    expect(mediana([3, 1, 2])).toBe(2);
    expect(mediana([4, 1, 2, 3])).toBe(2.5);
    expect(trimestre('2026-05')).toEqual({ q: 2, desde: '2026-04', hasta: '2026-06' });
  });
});

describe('cobertura', () => {
  it('activos contra autorizados, con vacantes, sobra y plantilla 0', () => {
    const l = base([
      p({}),
      p({}),
      p({ estatus: 'baja', baja: '2026-03-01' }),
      p({ sucursal: 'NORTE' }),
      p({ sucursal: 'NORTE' }),
      p({ sucursal: 'NORTE' }),
    ]);
    expect(cobertura(l)).toEqual([
      {
        sucursal: 'CENTRO',
        autorizados: 4,
        activos: 2,
        vacantes: 2,
        sobra: 0,
        cobertura: 0.5,
        estado: 'falta',
      },
      {
        sucursal: 'NORTE',
        autorizados: 2,
        activos: 3,
        vacantes: 0,
        sobra: 1,
        cobertura: 1.5,
        estado: 'sobra',
      },
      {
        sucursal: 'VACIA',
        autorizados: 0,
        activos: 0,
        vacantes: 0,
        sobra: 0,
        cobertura: null,
        estado: 'completa',
      },
    ]);
  });
});

describe('rotación y altas/bajas', () => {
  const l = base([
    p({ ingreso: '2026-01-10', estatus: 'baja', baja: '2026-02-05' }),
    p({ ingreso: '2026-02-01', estatus: 'baja', baja: '2026-02-20' }),
    p({ ingreso: '2026-02-03', sucursal: 'NORTE', estatus: 'baja', baja: '2026-03-01' }),
    p({ ingreso: '2026-03-01', estatus: 'baja', baja: null }),
  ]);
  it('bajas sin fecha no caen en ningún mes', () => {
    expect(altasBajas(l.personas, ['2026-01', '2026-02', '2026-03'])).toEqual([
      { mes: '2026-01', altas: 1, bajas: 0, neto: 1 },
      { mes: '2026-02', altas: 2, bajas: 2, neto: 0 },
      { mes: '2026-03', altas: 1, bajas: 1, neto: 0 },
    ]);
  });
  it('rotación = bajas ÷ plantilla autorizada calculada', () => {
    expect(rotacion(l, '2026-01', '2026-03')).toEqual({ bajas: 3, autorizados: 6, tasa: 0.5 });
    expect(rotacionMensual(l, ['2026-02'])).toEqual([
      { sucursal: 'CENTRO', celdas: [{ mes: '2026-02', bajas: 2, tasa: 0.5 }] },
      { sucursal: 'NORTE', celdas: [{ mes: '2026-02', bajas: 0, tasa: 0 }] },
      { sucursal: 'VACIA', celdas: [{ mes: '2026-02', bajas: 0, tasa: null }] },
    ]);
  });
  it('filtrar recorta personas, plantilla y presupuesto a una sucursal', () => {
    const f = filtrar(l, 'NORTE');
    expect(f.personas).toHaveLength(1);
    expect(f.plantilla.map((x) => x.sucursal)).toEqual(['NORTE']);
    expect(f.presupuesto).toEqual({ NORTE: 30000 });
    expect(filtrar(l, null)).toBe(l);
  });
});

describe('antigüedad', () => {
  it('tramos y mediana de los activos; al irse, primer mes y 90 días', () => {
    const l = [
      p({ ingreso: '2026-12-01' }),
      p({ ingreso: '2026-10-01' }),
      p({ ingreso: '2025-01-01' }),
      p({ ingreso: null }),
      p({ ingreso: '2026-01-01', estatus: 'baja', baja: '2026-01-20' }),
      p({ ingreso: '2026-01-01', estatus: 'baja', baja: '2026-03-01' }),
      p({ ingreso: '2026-01-01', estatus: 'baja', baja: '2026-12-01' }),
      p({ ingreso: '2026-05-01', estatus: 'baja', baja: '2026-04-01' }),
    ];
    const a = antiguedadActivos(l, '2026-12-11');
    expect(a.conFecha).toBe(3);
    expect(a.mediana).toBe(71);
    expect(a.tramos.map((t) => t.personas)).toEqual([1, 1, 0, 0, 1]);
    expect(antiguedadAlIrse(l)).toEqual({ mediana: 59, n: 3, primerMes: 1, primeros90: 2 });
  });
});

describe('permanencia (Kaplan–Meier)', () => {
  it('censura a los activos y da null donde no hay nadie en riesgo', () => {
    const l = [
      p({ ingreso: '2026-01-01', estatus: 'baja', baja: '2026-01-11' }), // 10 días
      p({ ingreso: '2026-01-01', estatus: 'baja', baja: '2026-03-02' }), // 60 días
      p({ ingreso: '2026-11-21' }), // activo, 20 días
      p({ ingreso: '2026-09-02' }), // activo, 100 días
    ];
    const k = permanencia(l, '2026-12-11');
    expect(k.n).toBe(4);
    // t=10: 4 en riesgo, 1 baja → 0.75; t=60: 2 en riesgo (60 y 100), 1 baja → 0.375.
    expect(k.puntos).toEqual([
      { dia: 0, valor: 1 },
      { dia: 10, valor: 0.75 },
      { dia: 60, valor: 0.375 },
    ]);
    expect(k.hitos).toEqual([
      { dia: 30, valor: 0.75 },
      { dia: 60, valor: 0.375 },
      { dia: 90, valor: 0.375 },
      { dia: 180, valor: null },
      { dia: 365, valor: null },
    ]);
    expect(k.seguimiento).toBe(100);
  });
});

describe('nómina', () => {
  it('suma el sueldo del puesto de los activos; puestos sin sueldo aparte; sin P.E. = sin presupuesto', () => {
    const l = base([
      p({}),
      p({ puesto: 'GERENTE', sucursal: 'NORTE' }),
      p({ puesto: 'OPERATIVO' }),
      p({ estatus: 'baja' }),
    ]);
    expect(nomina(l)).toEqual({
      estimada: 30000,
      sinSueldo: 1,
      presupuesto: 80000,
      diferencia: 50000,
      sinPresupuesto: ['VACIA'],
    });
    expect(nomina({ ...l, presupuesto: null })).toMatchObject({ presupuesto: null, diferencia: null });
  });
});

describe('resumen sobre los fixtures', () => {
  it('The Coffee', () => {
    const r = resumen(normalizar(FIXTURES.thecoffee()), { hoy: HOY_PRUEBA, mes: '2026-12' });
    expect(r.activos).toBe(44);
    expect(r.autorizados).toBe(48);
    expect(r.vacantes).toBe(5);
    expect(r.sobra).toBe(1);
    expect(r.filas.find((f) => f.sucursal === 'ALEDEN')).toMatchObject({
      activos: 5,
      autorizados: 4,
      estado: 'sobra',
    });
    expect(r.meses).toHaveLength(12);
    expect(r.calor).toHaveLength(12);
    expect(r.nomina.sinPresupuesto).toEqual(['HP FORUM']);
    // Todas las bajas con fecha caen en los 12 meses del tablero o antes.
    expect(r.alIrse.n).toBe(79 - 5 - 1);
  });
  it('Dodo, sin presupuesto y con puestos sin sueldo', () => {
    const r = resumen(normalizar(FIXTURES.dodo()), { hoy: HOY_PRUEBA, mes: '2026-12' });
    expect(r).toMatchObject({ activos: 6, autorizados: 7, vacantes: 1 });
    expect(r.nomina).toMatchObject({ presupuesto: null, sinSueldo: 5 });
  });
});
