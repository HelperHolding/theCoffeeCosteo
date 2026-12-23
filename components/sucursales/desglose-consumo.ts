'use client';
import { useMemo } from 'react';
import type { CiudadTablero } from '@/lib/sucursales/alcance';
import type { ConsumoNacional, DesgloseConsumo } from '@/lib/sucursales/contratos';
import { conCiudad } from './ciudad-tablero';
import { useLectura, type ErrorLecturaUi } from './use-lectura';

/**
 * Desglose por sucursal de un insumo (la tabla al abrir un ingrediente y el mapa de la ciudad). Con rango de fechas ya
 * viene en la respuesta (migración 128); por mes se lee de su API al pedirlo.
 */
export function useDesgloseConsumo(
  datos: ConsumoNacional,
  insumoId: string | null,
  ciudad: CiudadTablero | null,
): { filas: DesgloseConsumo['filas'] | null; error: ErrorLecturaUi | null; recargar: () => void } {
  const enRespuesta = datos.desglose;
  const lectura = useLectura<DesgloseConsumo>(
    !enRespuesta && insumoId && datos.mes
      ? conCiudad(
          `/api/sucursales/consumo-nacional/desglose?mes=${datos.mes.slice(0, 7)}&insumo=${insumoId}`,
          ciudad,
        )
      : null,
  );
  const filas = useMemo(
    () => (enRespuesta ? enRespuesta.filter((x) => x.insumoId === insumoId) : (lectura.datos?.filas ?? null)),
    [enRespuesta, insumoId, lectura.datos],
  );
  return { filas, error: enRespuesta ? null : lectura.error, recargar: lectura.recargar };
}
