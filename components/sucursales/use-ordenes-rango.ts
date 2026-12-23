'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { publica } from '@/lib/ruta';
import type { RespuestaOrdenes } from '@/lib/sucursales/ordenes';
import type { ErrorLecturaUi } from './use-lectura';

export interface ConsultaRango {
  /** Del más reciente al más antiguo. */
  dias: string[];
  /** Los demás filtros, ya como parámetros de la ruta (sin la fecha). */
  filtros: string;
  simultaneos: number;
}

export const claveDe = (c: ConsultaRango | null) => (c ? `${c.dias.join()}|${c.filtros}` : '');
export const urlOrdenes = (fecha: string, filtros: string, pagina: number) =>
  `/api/sucursales/ordenes?fecha=${fecha}&${filtros}&pagina=${pagina}`;

interface Estado {
  clave: string;
  porDia: Record<string, RespuestaOrdenes>;
  /** Días que no se pudieron leer. */
  fallas: Record<string, string>;
  /** Sin acceso o filtro rechazado: no tiene caso seguir con los demás días. */
  fatal: ErrorLecturaUi | null;
}
const vacio = (clave: string): Estado => ({ clave, porDia: {}, fallas: {}, fatal: null });

/**
 * Lee un rango de órdenes, un día por petición y del más reciente al más antiguo. Al cambiar la consulta se corta lo que
 * iba en camino y nunca se muestran datos de otra. Un día que falla no detiene a los demás: se dice y se puede repetir.
 */
export function useOrdenesRango(consulta: ConsultaRango | null) {
  const clave = claveDe(consulta);
  const [estado, setEstado] = useState<Estado>(() => vacio(clave));
  const [repetir, setRepetir] = useState<{ clave: string; dias: string[] | null }>({ clave: '', dias: null });
  // Cada «volver a leer» vale una vez: al regresar después a la misma consulta se leen todos sus días.
  const atendido = useRef(repetir);

  useEffect(() => {
    if (!consulta) return;
    const deNuevo = repetir !== atendido.current && repetir.clave === clave && repetir.dias;
    atendido.current = repetir;
    const cola = [...(deNuevo || consulta.dias)];
    const ctrl = new AbortController();
    setEstado((e) => {
      if (!deNuevo || e.clave !== clave) return vacio(clave);
      const sin = <T>(x: Record<string, T>) =>
        Object.fromEntries(Object.entries(x).filter(([f]) => !deNuevo.includes(f)));
      return { clave, porDia: sin(e.porDia), fallas: sin(e.fallas), fatal: null };
    });
    const poner = (cambio: (e: Estado) => Estado) =>
      setEstado((e) => (ctrl.signal.aborted || e.clave !== clave ? e : cambio(e)));
    const leer = async () => {
      for (let fecha = cola.shift(); fecha && !ctrl.signal.aborted; fecha = cola.shift()) {
        const dia = fecha;
        try {
          const res = await fetch(publica(urlOrdenes(dia, consulta.filtros, 1)), {
            signal: ctrl.signal,
            cache: 'no-store',
            credentials: 'same-origin',
          });
          const cuerpo = (await res.json().catch(() => null)) as
            (RespuestaOrdenes & { error?: string }) | null;
          if (res.ok && cuerpo) {
            poner((e) => ({ ...e, porDia: { ...e.porDia, [dia]: cuerpo } }));
            continue;
          }
          const mensaje = cuerpo?.error ?? 'No se pudo cargar la información.';
          if (res.status >= 400 && res.status < 500 && res.status !== 408 && res.status !== 429) {
            cola.length = 0;
            poner((e) => ({ ...e, fatal: { status: res.status, mensaje } }));
          } else poner((e) => ({ ...e, fallas: { ...e.fallas, [dia]: mensaje } }));
        } catch {
          poner((e) => ({ ...e, fallas: { ...e.fallas, [dia]: 'Sin conexión con el portal.' } }));
        }
      }
    };
    for (let i = 0; i < consulta.simultaneos; i++) void leer();
    return () => ctrl.abort();
    // La clave ya lleva los días y los filtros; `consulta` puede ser otro objeto con lo mismo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clave, repetir]);

  const e = estado.clave === clave ? estado : null;
  const dias = consulta?.dias;
  return {
    // Hasta el primer día que falta: así una página no cambia de lugar cuando llega un día más reciente.
    listos: useMemo(() => {
      if (!e || !dias) return [];
      const corte = dias.findIndex((f) => !e.porDia[f] && !e.fallas[f]);
      return (corte < 0 ? dias : dias.slice(0, corte)).flatMap((f) => e.porDia[f] ?? []);
    }, [e, dias]),
    leidos: e ? Object.keys(e.porDia).length + Object.keys(e.fallas).length : 0,
    fallas: e?.fallas ?? {},
    fatal: e?.fatal ?? null,
    cargando: !!dias && !e?.fatal && (!e || dias.some((f) => !e.porDia[f] && !e.fallas[f])),
    /** Vuelve a leer esos días (o todos) sin tocar los filtros. */
    releer: useCallback((cuales: string[] | null = null) => setRepetir({ clave, dias: cuales }), [clave]),
  };
}
