import { describe, expect, it } from 'vitest';
import {
  planearCuentas,
  validarPersonas,
  type CuentaExistente,
  type PersonaCuenta,
} from '../../scripts/franquiciatarios/cuentas-plan';

/** Plan de cuentas de Franquiciatarios por sucursal (Plaza Sania, 2026-12-17): candados antes de invitar. */
const SANIA = 808;
const franq: PersonaCuenta = {
  nombre: 'Franquiciatario Sania',
  correo: 'franq@ejemplo.com',
  rol: 'franquiciatario',
};
const gerente: PersonaCuenta = { nombre: 'Gerente Sania', correo: 'Gerente@Ejemplo.com ', rol: 'gerente' };
const baristas: PersonaCuenta = { nombre: 'Baristas Sania', correo: 'baristas@ejemplo.com', rol: 'barista' };
const cuenta = (c: Partial<CuentaExistente>): CuentaExistente => ({
  userId: 'u-1',
  perfil: 'franquiciado',
  activo: true,
  modulos: [{ modulo: 'franquiciatarios', nivel: 'lectura' }],
  membresias: [],
  ...c,
});

describe('plan de cuentas de una sucursal', () => {
  it('cuentas nuevas: se invita a las tres; sin correo se omite', () => {
    const plan = planearCuentas(
      SANIA,
      [franq, gerente, baristas, { ...gerente, correo: null, nombre: 'Otro' }],
      new Map(),
    );
    expect(plan.map((p) => p.accion)).toEqual(['invitar', 'invitar', 'invitar', 'omitir']);
  });

  it('el franquiciatario de las propias de GDL (ya ve otras sucursales) no recibe esta', () => {
    const existentes = new Map([
      [
        'franq@ejemplo.com',
        cuenta({
          membresias: [384, 457, 514].map((companyId) => ({
            companyId,
            rol: 'franquiciatario',
            activo: true,
          })),
        }),
      ],
    ]);
    const [p] = planearCuentas(SANIA, [franq], existentes);
    expect(p.accion).toBe('rechazar');
    expect(p.motivo).toMatch(/otras sucursales \(384, 457, 514\)/);
  });

  it('no toca cuentas internas, con otros módulos, desactivadas o con otro rol en la sucursal', () => {
    const casos: [CuentaExistente, RegExp][] = [
      [
        cuenta({
          perfil: 'admin',
          modulos: [
            { modulo: 'sucursales', nivel: 'lectura' },
            { modulo: 'franquiciatarios', nivel: 'lectura' },
          ],
        }),
        /perfil «admin»/,
      ],
      [
        cuenta({
          modulos: [
            { modulo: 'franquiciatarios', nivel: 'lectura' },
            { modulo: 'sucursales', nivel: 'lectura' },
          ],
        }),
        /otros módulos \(sucursales\)/,
      ],
      [cuenta({ activo: false }), /desactivada/],
      [
        cuenta({ modulos: [{ modulo: 'franquiciatarios', nivel: 'desarrollador' }] }),
        /nivel «desarrollador»/,
      ],
      [
        cuenta({ membresias: [{ companyId: 514, rol: 'gerente', activo: false }] }),
        /vio otras sucursales \(514 inactiva\)/,
      ],
      [cuenta({ membresias: [{ companyId: SANIA, rol: 'gerente', activo: true }] }), /ya es «gerente»/],
      [
        cuenta({ membresias: [{ companyId: SANIA, rol: 'franquiciatario', activo: false }] }),
        /membresía .* desactivada/,
      ],
    ];
    for (const [e, motivo] of casos) {
      const [p] = planearCuentas(SANIA, [franq], new Map([['franq@ejemplo.com', e]]));
      expect(p.accion).toBe('rechazar');
      expect(p.motivo).toMatch(motivo);
    }
  });

  it('la cuenta de baristas debe tener perfil tienda; una persona franquiciada no puede serlo', () => {
    const [p] = planearCuentas(SANIA, [baristas], new Map([['baristas@ejemplo.com', cuenta({})]]));
    expect(p).toMatchObject({ accion: 'rechazar' });
    expect(p.motivo).toMatch(/se esperaba «tienda»/);
  });

  it('cuenta ya existente sin sucursales: solo se le da el acceso; si ya lo tiene, sin cambios', () => {
    const correo = 'gerente@ejemplo.com';
    expect(
      planearCuentas(SANIA, [gerente], new Map([[correo, cuenta({ perfil: null, modulos: [] })]]))[0],
    ).toMatchObject({ accion: 'dar-acceso', userId: 'u-1' });
    const yaEsta = cuenta({ membresias: [{ companyId: SANIA, rol: 'gerente', activo: true }] });
    expect(planearCuentas(SANIA, [gerente], new Map([[correo, yaEsta]]))[0].accion).toBe('sin-cambios');
  });

  it('avisa si la cuenta nunca ha entrado y si se queda con otro nombre guardado', () => {
    const e = cuenta({ perfil: null, modulos: [], entro: false, nombre: 'G. Sania' });
    const [p] = planearCuentas(SANIA, [gerente], new Map([['gerente@ejemplo.com', e]]));
    expect(p.accion).toBe('dar-acceso');
    expect(p.motivo).toMatch(/nunca ha entrado/);
    expect(p.motivo).toMatch(/nombre guardado «G\. Sania»/);
  });

  it('errores de la lista detienen todo', () => {
    expect(() => validarPersonas([])).toThrow(/vacía/);
    expect(() => validarPersonas([{ ...franq, rol: 'admin' as never }])).toThrow(/Rol inválido/);
    expect(() => validarPersonas([franq, { ...gerente, correo: 'FRANQ@ejemplo.com' }])).toThrow(/repetido/);
    expect(() => validarPersonas([baristas, { ...baristas, correo: 'otra@ejemplo.com' }])).toThrow(
      /una sola/,
    );
    expect(() => validarPersonas([{ ...baristas, correo: 'tienda@thecoffee.internal' }])).toThrow(
      /dominio interno/,
    );
    expect(() => validarPersonas([{ ...franq, correo: 'sin-arroba' }])).toThrow(/Correo inválido/);
    expect(() => validarPersonas([{ ...franq, nombre: ' ' }])).toThrow(/sin nombre/);
    expect(() => planearCuentas(0, [franq], new Map())).toThrow(/company_id/);
  });
});
