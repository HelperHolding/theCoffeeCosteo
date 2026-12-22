import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Indicadores, SinDisponibilidadPorDia } from '../../components/sucursales/nivel-servicio';
import { sumar, type FilaDiaRpc } from '../../lib/sucursales/servicio';

// Migración 140: los días antes de activarse en Rappi llegan sin disponibilidad (null), que no es «sin fallas».
const fila = (fecha: string, disponibilidad: number | null): FilaDiaRpc => ({
  tienda: 'N',
  fecha,
  pedidos: 0,
  rech_cbpi: 0,
  rech_cbpr: 0,
  rech_tienda_cerrada: 0,
  rech_sin_stock: 0,
  rech_demora: 0,
  finalizados: 0,
  recl_mal_estado: 0,
  recl_faltante: 0,
  recl_incorrecto: 0,
  disponibilidad,
  indisponibilidad: disponibilidad === null ? null : 100 - disponibilidad,
  cocina_pedidos: 0,
  cocina_demorada: 0,
  sin_disp_minutos: null,
  espera_repartidor: null,
});
const indicadores = (d: number | null) =>
  renderToStaticMarkup(<Indicadores titulo="Periodo" t={sumar([fila('2026-11-30', d)])} />);

describe('Nivel de servicio sin dato de disponibilidad', () => {
  it('no afirma que no hubo tiempo sin disponibilidad', () => {
    expect(indicadores(null)).toContain('Rappi no tiene dato de disponibilidad en estos días');
    expect(indicadores(100)).toContain('Sin reclamos, rechazos ni tiempo sin disponibilidad.');
  });

  it('la gráfica dice cuántos días no tienen dato', () => {
    const dias = (ds: (number | null)[]) =>
      renderToStaticMarkup(
        <SinDisponibilidadPorDia
          d={{ dias: ds.map((x, i) => ({ fecha: `2026-12-0${i + 1}`, total: sumar([fila('x', x)]) })) }}
        />,
      );
    expect(dias([null, null, 95])).toContain('2 días sin dato.');
    expect(dias([100, 95])).not.toContain('sin dato.');
  });
});
