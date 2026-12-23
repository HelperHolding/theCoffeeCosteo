import { describe, expect, it } from 'vitest';
import {
  altasBajas,
  antiguedadActivos,
  antiguedadAlIrse,
  cobertura,
  costoRotacion,
  filtrar,
  mediana,
  mesesHasta,
  nomina,
  nominaPorSucursal,
  permanencia,
  resumen,
  rotacion,
  rotacionMensual,
  rotacionPorPuesto,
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
  ventas: { CENTRO: 200000, NORTE: 100000 },
  problemas: [],
  ignoradas: 0,
  origen: null,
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

describe('F3: rotación por puesto y turno', () => {
  it('bajas de la ventana ÷ activos de hoy, tempranas (≤90 días) y mediana al irse, por puesto × turno', () => {
    const meses = mesesHasta('2026-12', 12);
    const r = rotacionPorPuesto(
      [
        p({}),
        p({}),
        p({ estatus: 'baja', ingreso: '2026-03-01', baja: '2026-03-31' }), // 30 días
        p({ estatus: 'baja', ingreso: '2026-01-01', baja: '2026-07-20' }), // 200 días
        p({ estatus: 'baja', ingreso: '2025-01-01', baja: '2025-06-01' }), // fuera de la ventana
        p({ turno: '24 hrs', estatus: 'baja', ingreso: null, baja: '2026-05-01' }), // sin ingreso: cuenta la baja
        p({ puesto: 'GERENTE' }),
      ],
      meses,
    );
    expect(r).toEqual([
      { puesto: 'BARISTA', turno: '48 hrs', activos: 2, bajas: 2, tasa: 1, tempranas: 1, medianaAlIrse: 115 },
      {
        puesto: 'BARISTA',
        turno: '24 hrs',
        activos: 0,
        bajas: 1,
        tasa: null,
        tempranas: 0,
        medianaAlIrse: null,
      },
      {
        puesto: 'GERENTE',
        turno: '48 hrs',
        activos: 1,
        bajas: 0,
        tasa: 0,
        tempranas: 0,
        medianaAlIrse: null,
      },
    ]);
  });
});

describe('F3: nómina por sucursal', () => {
  it('nómina, presupuesto, diferencia y % de mano de obra contra la venta del P.E.', () => {
    const l = base([
      p({}),
      p({}),
      p({ puesto: 'GERENTE', sucursal: 'NORTE' }),
      p({ puesto: 'GERENTE', sucursal: 'NORTE' }),
    ]);
    const [centro, norte, vacia] = nominaPorSucursal(l);
    expect(centro).toMatchObject({
      nomina: 20000,
      presupuesto: 50000,
      diferencia: 30000,
      labor: 0.1,
      laborPresupuesto: 0.25,
      estado: 'dentro',
    });
    expect(norte).toMatchObject({ nomina: 40000, diferencia: -10000, labor: 0.4, estado: 'excede' });
    expect(vacia).toMatchObject({
      nomina: 0,
      presupuesto: null,
      ventas: null,
      labor: null,
      estado: 'sin-presupuesto',
    });
    expect(
      nominaPorSucursal({ ...l, presupuesto: null, ventas: null }).every(
        (f) => f.estado === 'sin-presupuesto',
      ),
    ).toBe(true);
    // Un activo sin sueldo en Inputs: no pasa el presupuesto, pero tampoco se puede decir que esté dentro.
    expect(nominaPorSucursal(base([p({}), p({ puesto: 'OPERATIVO' })]))[0]).toMatchObject({
      nomina: 10000,
      sinSueldo: 1,
      estado: 'incompleta',
    });
  });
});

describe('F3: costo de la rotación', () => {
  it('una baja abre vacante solo si la sucursal queda bajo su plantilla; cada alta cubre la más antigua', () => {
    const meses = mesesHasta('2026-12', 12);
    const ant = '2025-01-01';
    const l = base([
      // CENTRO (autorizados 4): 4 personas desde 2025.
      p({ fila: 2, estatus: 'baja', ingreso: ant, baja: '2026-03-01' }), // abre V1
      p({ fila: 4, estatus: 'baja', ingreso: ant, baja: '2026-03-05' }), // abre V2
      p({ fila: 3, ingreso: '2026-03-11' }), // cubre V1 en 10 días
      p({ fila: 6, ingreso: '2026-04-04' }), // cubre V2 en 30 días
      p({ fila: 8, estatus: 'baja', ingreso: ant, baja: '2026-06-01', puesto: 'OPERATIVO' }), // abierta, sin sueldo
      p({ fila: 7, estatus: 'baja', ingreso: ant, baja: '2026-11-21', puesto: 'GERENTE' }), // abierta: 20 días
      // NORTE (autorizados 2): alguien entra antes de que otro se vaya → se cubre el mismo día.
      p({ fila: 20, sucursal: 'NORTE', estatus: 'baja', ingreso: ant, baja: '2026-05-01' }),
      p({ fila: 21, sucursal: 'NORTE', ingreso: ant }),
      p({ fila: 5, sucursal: 'NORTE', ingreso: '2026-04-04' }),
    ]);
    const c = costoRotacion(l, meses, '2026-12-11');
    expect(c.reemplazos.map((r) => [r.fila, r.cubierta, r.dias])).toEqual([
      [2, '2026-03-11', 10],
      [4, '2026-04-04', 30],
      [20, '2026-05-01', 0],
      [8, null, 193],
      [7, null, 20],
    ]);
    // 10 × 10000/30.4 = 3289; 30 × 10000/30.4 = 9868; 20 × 20000/30.4 = 13158.
    expect(c.reemplazos.map((r) => r.costo)).toEqual([3289, 9868, 0, null, 13158]);
    // La de NORTE no dejó hueco: no entra al tiempo para cubrir (mediana de 10 y 30).
    expect(c.reemplazos.find((r) => r.fila === 20)!.vacante).toBe(false);
    expect(c).toMatchObject({ total: 3289 + 9868 + 13158, medianaCubrir: 20, abiertas: 2, sinSueldo: 1 });
    expect(c.porMes.find((m) => m.mes === '2026-03')).toEqual({
      mes: '2026-03',
      bajas: 2,
      costo: 3289 + 9868,
    });
    // Las vacantes que siguen abiertas cuadran con la cobertura de hoy (CENTRO: 2 activos de 4).
    expect(cobertura(l).find((f) => f.sucursal === 'CENTRO')!.vacantes).toBe(c.abiertas);
  });
});

describe('F3: costo de la rotación con filas incoherentes', () => {
  it('una baja sin fecha o con baja antes del ingreso no mueve la plantilla', () => {
    const meses = mesesHasta('2026-12', 12);
    const ant = '2025-01-01';
    const limpias = [
      p({ fila: 2, ingreso: ant }),
      p({ fila: 3, ingreso: ant }),
      p({ fila: 4, estatus: 'baja', ingreso: ant, baja: '2026-06-01' }),
      p({ fila: 5, ingreso: '2026-08-01' }),
    ];
    const plantilla = [{ sucursal: 'CENTRO', puestos: [], autorizados: 3 }];
    const c0 = costoRotacion(base(limpias, { plantilla }), meses, '2026-12-11');
    expect(c0.reemplazos.map((r) => [r.fila, r.dias, r.vacante])).toEqual([[4, 61, true]]);
    const sucias = [
      ...limpias,
      p({ fila: 6, estatus: 'baja', ingreso: '2024-06-01', baja: null }), // baja sin fecha
      p({ fila: 7, estatus: 'baja', ingreso: '2026-07-01', baja: '2026-06-01' }), // baja antes del ingreso
    ];
    const c1 = costoRotacion(base(sucias, { plantilla }), meses, '2026-12-11');
    expect(c1.reemplazos).toEqual(c0.reemplazos);
    expect(c1.total).toBe(c0.total);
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
    // F3: el P.E. trae ventas; las vacantes abiertas por bajas no pasan de las vacantes de hoy.
    expect(r.nominaSucursal.find((f) => f.sucursal === 'ALEDEN')!.ventas).toBeGreaterThan(0);
    expect(r.costo.abiertas).toBeLessThanOrEqual(r.vacantes);
    expect(r.porPuesto.reduce((s, f) => s + f.activos, 0)).toBe(44);
  });
  it('Dodo, sin presupuesto y con puestos sin sueldo', () => {
    const r = resumen(normalizar(FIXTURES.dodo()), { hoy: HOY_PRUEBA, mes: '2026-12' });
    expect(r).toMatchObject({ activos: 6, autorizados: 7, vacantes: 1 });
    expect(r.nomina).toMatchObject({ presupuesto: null, sinSueldo: 5 });
    expect(r.nominaSucursal.every((f) => f.estado === 'sin-presupuesto' && f.ventas === null)).toBe(true);
  });
});
