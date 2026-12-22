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

export interface SucursalCerrada {
  companyId: number;
  sucursal: string;
  /** Tiendas cerradas de la sucursal, primero la que lleva más tiempo. */
  tiendas: { canal: CanalServicio; estado: string; motivo: string | null; desde: string }[];
  /** La sucursal tiene otra tienda que sí está activa: el cierre es de un solo canal. */
  parcial: boolean;
}

export interface Cerradas {
  /** Cerradas dentro de su horario, primero las que no tienen ninguna tienda abierta. */
  cerradas: SucursalCerrada[];
  /** Tiendas desactivadas hace más de una semana. */
  sinActivar: SucursalCerrada[];
  fueraDeHorario: number;
}

export function sucursalesCerradas(
  d: Pick<RespuestaServicioNacional, 'desactivadas' | 'sucursales'>,
  ahoraMs: number,
): Cerradas {
  const ahoraDe = new Map(d.sucursales.map((s) => [s.companyId, s.ahora]));
  const agrupar = (lista: RespuestaServicioNacional['desactivadas']): SucursalCerrada[] => {
    const grupos = new Map<number, SucursalCerrada>();
    for (const x of lista) {
      const g = grupos.get(x.companyId) ?? {
        companyId: x.companyId,
        sucursal: x.sucursal,
        tiendas: [],
        parcial: Object.values(ahoraDe.get(x.companyId) ?? {}).some((t) => t.activa),
      };
      g.tiendas.push({ canal: x.canal, estado: x.estado, motivo: x.motivo, desde: x.desde });
      grupos.set(x.companyId, g);
    }
    return [...grupos.values()];
  };
  const enHorario = d.desactivadas.filter((x) => !fueraDeHorario(x.motivo));
  const vieja = (x: { estado: string; desde: string }) =>
    x.estado === 'INACTIVE' && ahoraMs - new Date(x.desde).getTime() > DIAS_SIN_ACTIVAR * 86_400_000;
  return {
    cerradas: agrupar(enHorario.filter((x) => !vieja(x))).sort(
      (a, b) => Number(a.parcial) - Number(b.parcial),
    ),
    sinActivar: agrupar(enHorario.filter(vieja)),
    fueraDeHorario: d.desactivadas.length - enHorario.length,
  };
}
