// Plan de alta de cuentas de Franquiciatarios para UNA sucursal (pedido de Carlos, 2026-12-17: cuentas de Plaza Sania).
// Función pura: decide qué se haría con cada persona, sin tocar la base. La usa invitar-cuentas.ts.
//
// Así quedan las cuentas (igual que las de Essentia y las de Guadalajara en producción):
// - franquiciatario y gerente: perfil 'franquiciado'; la cuenta compartida de baristas: perfil 'tienda';
// - solo el módulo Franquiciatarios en nivel 'lectura' (sin Sucursales: les abriría el Tablero de la ciudad);
// - su membresía en franq_miembros para esa sucursal y nada más (sin perfil_sucursales).
//
// Candados: nunca se cambia una cuenta que ya ve (o vio) otras sucursales (así el franquiciatario de las propias de GDL
// no recibe una franquicia ajena), ni una cuenta interna, ni una con otros módulos o con Franquiciatarios en otro nivel
// que no sea 'lectura' ('desarrollador' = admin del módulo, ve todas), ni el rol de una membresía que ya existe.
// Una cuenta que existe pero nunca ha entrado no recibe otra invitación aquí: el plan lo avisa para reenviarla aparte.

export type RolCuenta = 'franquiciatario' | 'gerente' | 'barista';

export interface PersonaCuenta {
  nombre: string;
  correo: string | null;
  rol: RolCuenta;
}

/** Lo que ya existe en producción para un correo. */
export interface CuentaExistente {
  userId: string;
  /** Rol de perfiles, o null si el usuario de Auth no tiene perfil. */
  perfil: string | null;
  /** Nombre guardado en perfiles: es el que se copia en firmas, checklists y arqueos (no se cambia aquí). */
  nombre?: string | null;
  activo: boolean | null;
  modulos: { modulo: string; nivel: string }[];
  membresias: { companyId: number; rol: string; activo: boolean }[];
  /** Si ya entró alguna vez al portal (last_sign_in_at). */
  entro?: boolean;
}

export type Accion = 'invitar' | 'dar-acceso' | 'sin-cambios' | 'omitir' | 'rechazar';

export interface PasoCuenta {
  persona: PersonaCuenta;
  accion: Accion;
  motivo: string;
  userId?: string;
}

export const ROLES_CUENTA: readonly RolCuenta[] = ['franquiciatario', 'gerente', 'barista'];
export const perfilDeRol = (rol: RolCuenta) => (rol === 'barista' ? 'tienda' : 'franquiciado');
const CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const normalizarCorreo = (c: string) => c.trim().toLowerCase();

/** Errores de la lista misma: se detiene todo antes de leer o escribir nada. */
export function validarPersonas(personas: PersonaCuenta[]) {
  if (!Array.isArray(personas) || personas.length === 0) throw new Error('La lista de personas está vacía.');
  const vistos = new Set<string>();
  let baristas = 0;
  for (const p of personas) {
    if (!p || typeof p.nombre !== 'string' || !p.nombre.trim())
      throw new Error('Hay una persona sin nombre.');
    if (!ROLES_CUENTA.includes(p.rol)) throw new Error(`Rol inválido para ${p.nombre}: «${String(p.rol)}».`);
    if (p.rol === 'barista') baristas++;
    if (p.correo === null || p.correo === undefined || p.correo === '') continue;
    if (typeof p.correo !== 'string' || !CORREO.test(p.correo.trim()))
      throw new Error(`Correo inválido para ${p.nombre}.`);
    const c = normalizarCorreo(p.correo);
    if (c.endsWith('.internal'))
      throw new Error(`El correo de ${p.nombre} no recibe la invitación (dominio interno).`);
    if (vistos.has(c)) throw new Error(`El correo de ${p.nombre} está repetido en la lista.`);
    vistos.add(c);
  }
  if (baristas > 1) throw new Error('La cuenta de baristas es una sola por sucursal (compartida).');
}

export function planearCuentas(
  company: number,
  personas: PersonaCuenta[],
  existentes: Map<string, CuentaExistente>,
): PasoCuenta[] {
  if (!Number.isInteger(company) || company <= 0) throw new Error('company_id inválido.');
  validarPersonas(personas);
  return personas.map((persona): PasoCuenta => {
    if (!persona.correo) return { persona, accion: 'omitir', motivo: 'falta el correo' };
    const e = existentes.get(normalizarCorreo(persona.correo));
    if (!e)
      return {
        persona,
        accion: 'invitar',
        motivo: 'cuenta nueva: recibe la invitación para elegir contraseña',
      };

    const base = { persona, userId: e.userId };
    const esperado = perfilDeRol(persona.rol);
    if (e.perfil !== null && e.perfil !== esperado)
      return {
        ...base,
        accion: 'rechazar',
        motivo: `la cuenta ya existe con perfil «${e.perfil}» (se esperaba «${esperado}»); no se cambia aquí`,
      };
    if (e.perfil !== null && e.activo === false)
      return {
        ...base,
        accion: 'rechazar',
        motivo: 'la cuenta existe pero está desactivada; reactivarla es decisión aparte',
      };
    const otrosModulos = e.modulos.filter((m) => m.modulo !== 'franquiciatarios').map((m) => m.modulo);
    if (otrosModulos.length)
      return {
        ...base,
        accion: 'rechazar',
        motivo: `la cuenta ya tiene otros módulos (${otrosModulos.join(', ')})`,
      };
    const franqModulo = e.modulos.find((m) => m.modulo === 'franquiciatarios');
    if (franqModulo && franqModulo.nivel !== 'lectura')
      return {
        ...base,
        accion: 'rechazar',
        motivo: `la cuenta tiene Franquiciatarios en nivel «${franqModulo.nivel}» (solo se acepta «lectura»)`,
      };
    // Activas o no: reactivar una membresía vieja le daría las dos franquicias con un solo acceso.
    const otras = e.membresias.filter((m) => m.companyId !== company);
    if (otras.length)
      return {
        ...base,
        accion: 'rechazar',
        motivo: `la cuenta ya ve o vio otras sucursales (${otras
          .map((m) => `${m.companyId}${m.activo ? '' : ' inactiva'}`)
          .join(', ')}); no se le suma esta`,
      };
    const aqui = e.membresias.find((m) => m.companyId === company);
    if (aqui && aqui.rol !== persona.rol)
      return {
        ...base,
        accion: 'rechazar',
        motivo: `ya es «${aqui.rol}» en esta sucursal; el cambio de rol va aparte`,
      };
    if (aqui && !aqui.activo)
      return {
        ...base,
        accion: 'rechazar',
        motivo: 'su membresía en esta sucursal está desactivada; reactivarla va aparte',
      };
    const avisos = [
      e.entro === false ? 'nunca ha entrado: reenviar el correo de contraseña aparte' : '',
      e.nombre && e.nombre.trim() !== persona.nombre.trim()
        ? `se queda con el nombre guardado «${e.nombre}»`
        : '',
    ].filter(Boolean);
    const extra = avisos.length ? `; ${avisos.join('; ')}` : '';
    if (aqui && e.perfil === esperado && franqModulo)
      return { ...base, accion: 'sin-cambios', motivo: `ya tiene la cuenta y el acceso${extra}` };
    return {
      ...base,
      accion: 'dar-acceso',
      motivo: `la cuenta ya existe: solo se le da el acceso a esta sucursal${extra}`,
    };
  });
}
