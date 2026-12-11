import { describe, expect, it } from 'vitest';
import { clave, fecha, normalizar, titulo } from '../../lib/rh/normalizar';
import { FIXTURES } from '../../lib/rh/fixtures';
import { ErrorFormato, type LibroCrudo } from '../../lib/rh/tipos';

const PLANTILLA = [
  ['Sucursal', 'Puestos Autorizados', 'Puesto Gerente', 'Puesto Barista', 'Plantilla Autorizada'],
  ['CENTRO', 2, 1, 2, 3],
  ['NORTE ', 2, 1, 1, ''],
];
const INPUTS = [[], ['BARISTA', 1, 2, '', 10000], ['GERENTE', 1, 2, '', 20000]];
const CAB = [
  'Sucursal',
  'Nombre',
  'Puesto',
  'Turno',
  'Estatus',
  'Fecha de Ingreso',
  'Fecha de baja',
  'Fecha de Ingreso',
];

const libro = (filas: unknown[][], extra: Partial<LibroCrudo> = {}): LibroCrudo => ({
  contador: [[], CAB, ...filas] as LibroCrudo['contador'],
  plantilla: PLANTILLA,
  inputs: INPUTS,
  pe: null,
  ...extra,
});

describe('fecha', () => {
  it('lee seriales de Sheets, dd/mm/aaaa e ISO', () => {
    expect(fecha(45992)).toBe('2025-12-01');
    expect(fecha('01/12/2025')).toBe('2025-12-01');
    expect(fecha('2025-12-01')).toBe('2025-12-01');
    expect(fecha('')).toBeNull();
    expect(fecha(null)).toBeNull();
    expect(fecha('31/02/2025')).toBeUndefined();
    expect(fecha('mañana')).toBeUndefined();
  });
});

describe('clave y titulo', () => {
  it('quita espacios, acentos y unifica mayúsculas', () => {
    expect(clave(' Barista  ')).toBe('BARISTA');
    expect(clave('Rubén  Darío')).toBe('RUBEN DARIO');
    expect(titulo('HP FORUM')).toBe('HP Forum');
    expect(titulo('CHAPU 67')).toBe('Chapu 67');
    expect(titulo('LA CALMA')).toBe('La Calma');
    expect(titulo('RUBEN DARIO')).toBe('Ruben Dario');
  });
});

describe('normalizar', () => {
  it('lee la plantilla por encabezado, con espacios y total vacío', () => {
    const l = normalizar(libro([]));
    expect(l.plantilla).toEqual([
      {
        sucursal: 'CENTRO',
        puestos: [
          { puesto: 'Gerente', autorizados: 1 },
          { puesto: 'Barista', autorizados: 2 },
        ],
        autorizados: 3,
      },
      {
        sucursal: 'NORTE',
        puestos: [
          { puesto: 'Gerente', autorizados: 1 },
          { puesto: 'Barista', autorizados: 1 },
        ],
        autorizados: 2,
      },
    ]);
    expect(l.sueldos).toEqual({ BARISTA: 10000, GERENTE: 20000 });
  });

  it('salta separadores y vacantes, ignora sucursales fuera de la plantilla y no guarda nombres', () => {
    const l = normalizar(
      libro([
        ['CENTRO', 'Persona Uno', 'BARISTA ', '48 hrs', 'ACTIVO', 45900, ''],
        ['', '', '', '', '', '', ''],
        ['CENTRO', '', 'GERENTE'],
        ['CENTRO', '', 'VACANTE', '48 hrs'],
        ['OTRA', 'Persona Dos', 'BARISTA', '48 hrs', 'Activo', 45900, ''],
        ['NORTE ', 'Persona Tres', 'Gerente', '24 hrs', 'Baja', 45900, 45950],
      ]),
    );
    expect(l.personas).toHaveLength(2);
    expect(l.ignoradas).toBe(1);
    expect(l.personas[0]).toEqual({
      fila: 3,
      sucursal: 'CENTRO',
      puesto: 'BARISTA',
      turno: '48 hrs',
      estatus: 'activo',
      ingreso: '2025-08-31',
      baja: null,
    });
    expect(JSON.stringify(l)).not.toContain('Persona');
    expect(l.problemas).toEqual([
      { fila: 3, tipo: 'espacios', sucursal: 'CENTRO' },
      { fila: 8, tipo: 'espacios', sucursal: 'NORTE' },
    ]);
  });

  it('marca los problemas de captura sin corregirlos', () => {
    const l = normalizar(
      libro([
        ['CENTRO', 'a', 'BARISTA', '48 hrs', 'Baja', 45900, ''],
        ['CENTRO', 'b', 'BARISTA', '48 hrs', 'Activo', 45900, 45950],
        ['CENTRO', 'c', 'BARISTA', '48 hrs', 'Baja', 45900, 45800],
        ['CENTRO', 'd', 'BARISTA', '48 hrs', 'Activo', '', ''],
        ['CENTRO', 'e', 'BARISTA', '48 hrs', '', 45900, ''],
        ['CENTRO', 'f', 'OPERATIVO', '48 hrs', 'Activo', 'ayer', ''],
      ]),
    );
    expect(l.problemas.map((p) => `${p.fila}:${p.tipo}`)).toEqual([
      '3:baja-sin-fecha',
      '4:activo-con-baja',
      '5:baja-antes-ingreso',
      '6:sin-ingreso',
      '7:sin-estatus',
      '8:fecha-invalida',
      '8:puesto-sin-sueldo',
    ]);
    // La fila sin estatus no cuenta; las demás sí.
    expect(l.personas).toHaveLength(5);
  });

  it('presupuesto del P.E. por etiqueta y con alias de nombre, no por fila fija', () => {
    const pe = [
      ['', '', 'Centro', 'Norte'],
      ['TOTAL VENTAS', '', 200000, 150000],
      ['MANO DE OBRA DIRECTA', '', 50000, 40000],
    ];
    expect(normalizar(libro([], { pe })).presupuesto).toEqual({ CENTRO: 50000, NORTE: 40000 });
    expect(normalizar(libro([], { pe: [['TOTAL VENTAS', 1]] })).presupuesto).toBeNull();
  });

  it('falla con un error de formato si la hoja cambió', () => {
    expect(() => normalizar(libro([], { contador: [['Sucursal', 'Nombre']] }))).toThrow(ErrorFormato);
    expect(() => normalizar(libro([], { plantilla: [['Tienda', 'Total']] }))).toThrow(/Plantilla Autorizada/);
  });
});

describe('fixtures', () => {
  it('The Coffee: 12 sucursales, 44 activos, 79 bajas y las mañas reales marcadas', () => {
    const l = normalizar(FIXTURES.thecoffee());
    expect(l.plantilla).toHaveLength(12);
    expect(l.personas.filter((p) => p.estatus === 'activo')).toHaveLength(44);
    expect(l.personas.filter((p) => p.estatus === 'baja')).toHaveLength(79);
    expect(l.ignoradas).toBe(0);
    const tipos = (t: string) => l.problemas.filter((p) => p.tipo === t).length;
    expect(tipos('baja-sin-fecha')).toBe(5);
    expect(tipos('activo-con-baja')).toBe(1);
    expect(tipos('baja-antes-ingreso')).toBe(1);
    expect(tipos('puesto-sin-sueldo')).toBe(3);
    expect(tipos('espacios')).toBeGreaterThan(3);
    // HP Forum (con espacio en el Sheet) sí queda en el tablero; el Dashboard del Sheet lo omite.
    expect(l.plantilla.map((p) => p.sucursal)).toContain('HP FORUM');
    expect(l.presupuesto?.['CHAPU 67']).toBe(54000);
    expect(l.presupuesto?.['HP FORUM']).toBeUndefined();
  });

  it('Dodo: solo La Calma; las filas de The Coffee se ignoran y no hay P.E.', () => {
    const l = normalizar(FIXTURES.dodo());
    expect(l.plantilla.map((p) => p.sucursal)).toEqual(['LA CALMA']);
    expect(new Set(l.personas.map((p) => p.sucursal))).toEqual(new Set(['LA CALMA']));
    expect(l.personas.filter((p) => p.estatus === 'activo')).toHaveLength(6);
    expect(l.ignoradas).toBe(11);
    expect(l.presupuesto).toBeNull();
  });
});
