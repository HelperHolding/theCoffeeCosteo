/**
 * Sucursales cerradas en Rappi ahora mismo (alerta de Nivel de servicio, docs/rappi-portal/08). Rappi manda:
 * - ACTIVE: abierta.
 * - ON_HOLD: «Cerrada» en su portal; con el motivo «fuera de horario regular» es el cierre normal del día.
 * - SUSPENDED: la suspendió Rappi.
 * - INACTIVE: «No está listo para vender». Las que llevan más de una semana así (Turbo que nunca abrió) no son
 *   novedad: van aparte para no tapar las que se cerraron hoy.
 */
import type { CanalServicio } from './servicio';
import type { RespuestaServicioNacional } from './servicio-nacional';

const DIAS_SIN_ACTIVAR = 7;

export const fueraDeHorario = (motivo: string | null) =>
  /fuera de horario|out of regular hours/i.test(motivo ?? '');

export function nombreEstado(estado: string, motivo: string | null): string {
  if (estado === 'ACTIVE') return 'Activa';
  if (fueraDeHorario(motivo)) return 'Fuera de horario';
  if (estado === 'ON_HOLD') return 'Cerrada';
  if (estado === 'SUSPENDED') return 'Suspendida';
  return 'Desactivada';
}

/** El motivo de Rappi; cuando no lo manda se dice, en vez de enseñar su código (ON_HOLD). */
export const motivoEstado = (estado: string, motivo: string | null) =>
  motivo ?? `${nombreEstado(estado, motivo)}, sin motivo de Rappi`;

/** Un cierre en Rappi, desde la primera foto cerrada dentro de su horario hasta que volvió a encender (migración 143). */
export interface CierreRpc {
  tienda: string;
  company_id: number;
  canal: CanalServicio;
  estado: string;
  motivo: string | null;
  desde: string;
  hasta: string | null;
  minutos: number;
  fuera_ahora: boolean;
}

export interface Cierre {
  companyId: number;
  sucursal: string;
  canal: CanalServicio;
  estado: string;
  motivo: string | null;
  desde: string;
  /** Cuándo volvió a encender; null si sigue cerrada. */
  hasta: string | null;
  /** Minutos cerrada dentro de su horario. */
  minutos: number;
  /** Sigue sin encender y ya pasó su hora normal de cierre. */
  fueraAhora: boolean;
}

export const cierresDe = (rpc: CierreRpc[], nombres: Map<number, string>): Cierre[] =>
  rpc.map((c) => ({
    companyId: c.company_id,
    sucursal: nombres.get(c.company_id) ?? c.tienda,
    canal: c.canal,
    estado: c.estado,
    motivo: c.motivo,
    desde: c.desde,
    hasta: c.hasta,
    minutos: Number(c.minutos),
    fueraAhora: c.fuera_ahora,
  }));

/** Turbo que nunca abrió: no es un cierre del día. */
const nuncaActiva = (x: { estado: string; desde: string }, ahoraMs: number) =>
  x.estado === 'INACTIVE' && ahoraMs - new Date(x.desde).getTime() > DIAS_SIN_ACTIVAR * 86_400_000;

/** Los cierres que tocaron el periodo (ms), sin las tiendas que nunca se activaron. */
export const cierresEntre = (cierres: Cierre[], desdeMs: number, hastaMs: number, ahoraMs: number) =>
  cierres.filter(
    (c) =>
      new Date(c.desde).getTime() < hastaMs &&
      (c.hasta === null || new Date(c.hasta).getTime() >= desdeMs) &&
      !(c.hasta === null && nuncaActiva(c, ahoraMs)),
  );

export interface SucursalCerrada {
  companyId: number;
  sucursal: string;
  /** Tiendas cerradas de la sucursal, primero la que lleva más tiempo. */
  tiendas: {
    canal: CanalServicio;
    estado: string;
    motivo: string | null;
    desde: string;
    fueraAhora: boolean;
  }[];
  /** La sucursal tiene otra tienda que sí está activa: el cierre es de un solo canal. */
  parcial: boolean;
  /** Se cerró en su horario, no volvió a encender y ya pasó su hora de cierre. */
  fueraAhora: boolean;
}

export interface Cerradas {
  /**
   * Cerradas dentro de su horario que no han vuelto a encender: primero las que no tienen ninguna tienda abierta y al
   * final las que ya pasaron su hora de cierre.
   */
  cerradas: SucursalCerrada[];
  /** Tiendas desactivadas hace más de una semana. */
  sinActivar: SucursalCerrada[];
  fueraDeHorario: number;
}

export function sucursalesCerradas(
  d: Pick<RespuestaServicioNacional, 'desactivadas' | 'sucursales' | 'cierres'>,
  ahoraMs: number,
): Cerradas {
  // El cierre sin apertura da el inicio real y mantiene la alarma aunque ya sea su hora normal de cierre. Sin ellos (no se
  // pudieron leer) queda la foto de ahora.
  const abiertos = new Map(
    (d.cierres ?? []).filter((c) => c.hasta === null).map((c) => [`${c.companyId}|${c.canal}`, c]),
  );
  const lista = d.desactivadas.map((x) => {
    const c = abiertos.get(`${x.companyId}|${x.canal}`);
    const fueraAhora = fueraDeHorario(x.motivo);
    if (!c) return { ...x, fueraAhora, alarma: !fueraAhora };
    return { ...x, estado: c.estado, motivo: c.motivo, desde: c.desde, fueraAhora, alarma: true };
  });
  const ahoraDe = new Map(d.sucursales.map((s) => [s.companyId, s.ahora]));
  const agrupar = (cuales: typeof lista): SucursalCerrada[] => {
    const grupos = new Map<number, SucursalCerrada>();
    for (const x of cuales) {
      const g = grupos.get(x.companyId) ?? {
        companyId: x.companyId,
        sucursal: x.sucursal,
        tiendas: [],
        parcial: Object.values(ahoraDe.get(x.companyId) ?? {}).some((t) => t.activa),
        fueraAhora: true,
      };
      g.tiendas.push({
        canal: x.canal,
        estado: x.estado,
        motivo: x.motivo,
        desde: x.desde,
        fueraAhora: x.fueraAhora,
      });
      g.fueraAhora &&= x.fueraAhora;
      grupos.set(x.companyId, g);
    }
    return [...grupos.values()];
  };
  const enAlarma = lista.filter((x) => x.alarma).sort((a, b) => a.desde.localeCompare(b.desde));
  return {
    cerradas: agrupar(enAlarma.filter((x) => !nuncaActiva(x, ahoraMs))).sort(
      (a, b) => Number(a.fueraAhora) - Number(b.fueraAhora) || Number(a.parcial) - Number(b.parcial),
    ),
    sinActivar: agrupar(enAlarma.filter((x) => nuncaActiva(x, ahoraMs))),
    fueraDeHorario: lista.length - enAlarma.length,
  };
}
