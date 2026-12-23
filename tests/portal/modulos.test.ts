import { beforeEach, describe, expect, it, vi } from 'vitest';
import { modulosVisibles, puedeEditarCom, puedeEditarCrm } from '../../lib/portal/modulos';

const mocks = vi.hoisted(() => ({
  user: vi.fn(),
  perfil: vi.fn(),
  modulos: vi.fn(),
  redirect: vi.fn((path: string) => {
    throw new Error(`REDIRECT:${path}`);
  }),
}));
vi.mock('../../lib/supabase/servidor', () => ({
  servidor: async () => ({
    auth: { getUser: mocks.user },
    from: (tabla: string) =>
      tabla === 'perfil_modulos'
        ? { select: () => ({ eq: mocks.modulos }) }
        : { select: () => ({ eq: () => ({ maybeSingle: mocks.perfil }) }) },
  }),
}));
vi.mock('next/navigation', () => ({ redirect: mocks.redirect }));
import { sesion, sesionCrm, sesionRh, sesionSoporte } from '../../lib/supabase/sesion';

beforeEach(() => {
  vi.clearAllMocks();
  mocks.user.mockResolvedValue({ data: { user: { id: 'u' } }, error: null });
  mocks.perfil.mockResolvedValue({
    data: { user_id: 'u', nombre: 'Carlos', rol: 'admin', activo: true },
    error: null,
  });
  mocks.modulos.mockResolvedValue({ data: [], error: null });
});

it('Costeo es visible para todo perfil con rol de Costeo; el CRM solo con acceso explícito', () => {
  expect(modulosVisibles({}, 'compras')).toEqual(['costeo']);
  expect(modulosVisibles({ crm: 'lectura' }, 'admin')).toEqual(['costeo', 'crm']);
  expect(puedeEditarCrm({ crm: 'lectura' })).toBe(false);
  expect(puedeEditarCrm({ crm: 'desarrollador' })).toBe(true);
});

it('sin acceso al CRM redirige a Inicio, aunque el perfil sea admin de Costeo', async () => {
  await expect(sesionCrm()).rejects.toThrow('REDIRECT:/');
  await expect(sesionCrm(false)).rejects.toThrow('No tienes acceso al CRM');
});

it('falla cerrado si la tabla de módulos aún no existe en la base', async () => {
  mocks.modulos.mockResolvedValue({ data: null, error: { code: 'PGRST205', message: 'not found' } });
  await expect(sesionCrm()).rejects.toThrow('REDIRECT:/');
});

it('con acceso devuelve el nivel del CRM', async () => {
  mocks.modulos.mockResolvedValue({ data: [{ modulo: 'crm', nivel: 'desarrollador' }], error: null });
  const s = await sesionCrm();
  expect(s.nivel).toBe('desarrollador');
  expect(s.perfil.nombre).toBe('Carlos');
});

describe('rol sucursales (migración 24): sin Costeo', () => {
  beforeEach(() => {
    mocks.perfil.mockResolvedValue({
      data: { user_id: 'u', nombre: 'Dione', rol: 'sucursales', activo: true },
      error: null,
    });
  });

  it('solo ve Sucursales en el tablero, aunque tenga Costeo en lectura dentro de Sucursales', () => {
    expect(modulosVisibles({ sucursales: 'lectura', sucursales_costeo: 'lectura' }, 'sucursales')).toEqual([
      'sucursales',
    ]);
  });

  it('las páginas de Costeo la mandan a /sucursales y las acciones fallan', async () => {
    await expect(sesion()).rejects.toThrow('REDIRECT:/sucursales');
    await expect(sesion('insumos', false)).rejects.toThrow('Tu perfil no tiene acceso a Costeo.');
  });

  it('Inicio la deja pasar; el CRM la manda a Inicio por no tener el módulo', async () => {
    await expect(sesion(undefined, true, { sinCosteo: true })).resolves.toMatchObject({
      perfil: { rol: 'sucursales' },
    });
    await expect(sesionCrm()).rejects.toThrow('REDIRECT:/');
  });
});

it('los roles sin Costeo no ven Costeo; un rol desconocido tampoco (falla cerrado)', () => {
  for (const rol of ['sucursales', 'interno', 'franquiciado', 'proveedor', 'desconocido'])
    expect(modulosVisibles({}, rol)).toEqual([]);
  expect(modulosVisibles({ crm: 'lectura' }, 'franquiciado')).toEqual(['crm']);
});

it('un perfil externo que entra a Costeo va a Inicio', async () => {
  mocks.perfil.mockResolvedValue({
    data: { user_id: 'u', nombre: 'Ana', rol: 'franquiciado', activo: true },
    error: null,
  });
  await expect(sesion()).rejects.toThrow(/^REDIRECT:\/$/);
  await expect(sesion(undefined, false)).rejects.toThrow('Tu perfil no tiene acceso a Costeo.');
  await expect(sesion(undefined, true, { sinCosteo: true })).resolves.toMatchObject({
    perfil: { rol: 'franquiciado' },
  });
});

it('el rol sucursales sigue yendo a /sucursales al entrar a Costeo', async () => {
  mocks.perfil.mockResolvedValue({
    data: { user_id: 'u', nombre: 'Ana', rol: 'sucursales', activo: true },
    error: null,
  });
  await expect(sesion()).rejects.toThrow(/^REDIRECT:\/sucursales$/);
});

describe('módulo Comercializadora', () => {
  it('se ve con el acceso, con cualquier rol, y no sin él', () => {
    expect(modulosVisibles({ comercializadora: 'lectura' }, 'interno')).toContain('comercializadora');
    expect(modulosVisibles({ comercializadora: 'edicion' }, 'proveedor')).toContain('comercializadora');
    expect(modulosVisibles({}, 'admin')).not.toContain('comercializadora');
  });
  it('solo edición y desarrollador editan', () => {
    expect(puedeEditarCom({ comercializadora: 'lectura' })).toBe(false);
    expect(puedeEditarCom({ comercializadora: 'edicion' })).toBe(true);
    expect(puedeEditarCom({ comercializadora: 'desarrollador' })).toBe(true);
    expect(puedeEditarCom({})).toBe(false);
  });
});

describe('Help Desk (migración 104): sesionSoporte', () => {
  it('lo abre cualquier perfil activo, incluso externo y sin módulos; soporte solo con la fila', async () => {
    mocks.perfil.mockResolvedValue({
      data: { user_id: 'u', nombre: 'Ana', rol: 'franquiciado', activo: true },
      error: null,
    });
    const s = await sesionSoporte();
    expect(s.soporte).toBe(false);
    expect(s.perfil.rol).toBe('franquiciado');
  });

  it('con la fila soporte (edición) atiende el Help Desk', async () => {
    mocks.modulos.mockResolvedValue({ data: [{ modulo: 'soporte', nivel: 'edicion' }], error: null });
    expect((await sesionSoporte()).soporte).toBe(true);
    mocks.modulos.mockResolvedValue({ data: [{ modulo: 'soporte', nivel: 'lectura' }], error: null });
    expect((await sesionSoporte()).soporte).toBe(false);
  });

  it('un admin de Costeo sin la fila no es soporte', async () => {
    expect((await sesionSoporte()).soporte).toBe(false);
  });

  it('perfil inactivo: redirige al login', async () => {
    mocks.perfil.mockResolvedValue({
      data: { user_id: 'u', nombre: 'Ana', rol: 'tienda', activo: false },
      error: null,
    });
    await expect(sesionSoporte()).rejects.toThrow('REDIRECT:/login?aviso=perfil');
  });
});

describe('RH (migración 124): solo con la fila rh en perfil_modulos', () => {
  it('no se ve ni se entra sin el módulo, aunque el perfil sea admin', async () => {
    expect(modulosVisibles({ crm: 'desarrollador' }, 'admin')).not.toContain('rh');
    await expect(sesionRh()).rejects.toThrow('REDIRECT:/');
    await expect(sesionRh(false)).rejects.toThrow('No tienes acceso a RH');
  });

  it('con la fila se ve en el menú y la sesión devuelve el nivel', async () => {
    expect(modulosVisibles({ rh: 'desarrollador' }, 'admin')).toEqual(['costeo', 'rh']);
    mocks.modulos.mockResolvedValue({ data: [{ modulo: 'rh', nivel: 'desarrollador' }], error: null });
    await expect(sesionRh()).resolves.toMatchObject({ nivel: 'desarrollador' });
  });
});
