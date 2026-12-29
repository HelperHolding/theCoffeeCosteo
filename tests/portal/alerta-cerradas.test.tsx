import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AlertaCerradas } from '../../components/sucursales/alerta-cerradas';
import { HistorialCierres } from '../../components/sucursales/historial-cierres';
import {
  cierresEntre,
  motivoEstado,
  nombreEstado,
  sucursalesCerradas,
  type CierreRpc,
} from '../../lib/sucursales/cerradas';
import { construirServicioNacional, type RpcServicioNacional } from '../../lib/sucursales/servicio-nacional';

const AHORA = Date.parse('2026-12-22T23:20:00Z');
const hace = (min: number) => new Date(AHORA - min * 60_000).toISOString();
type Foto = [
  companyId: number,
  canal: 'normal' | 'turbo',
  estado: string,
  motivo: string | null,
  min: number,
];
const NOMBRES: Record<number, string> = {
  552: 'Puerto Cancún',
  514: 'Essentia',
  608: 'Interlomas',
  513: 'Namóra',
};

function datos(fotos: Foto[], visto = 3, cierres?: CierreRpc[] | null) {
  const rpc: RpcServicioNacional = {
    cierres,
    tiendas: fotos.map(([c, canal]) => ({ id: `${c}${canal}`, company_id: c, nombre: `T${c}`, canal })),
    por_tienda: [],
    por_dia: [],
    reclamos: [],
    vigente: fotos.map(([c, canal, estado, motivo, min]) => ({
      tienda: `${c}${canal}`,
      estado,
      motivo,
      cierra: null,
      desde: hace(min),
      visto: hace(visto),
    })),
    top: [],
    leido_en: null,
  };
  const sucursales = Object.entries(NOMBRES).map(([id, nombre]) => ({
    companyId: Number(id),
    nombre,
    ciudad: 'X',
  }));
  return construirServicioNacional(rpc, '2026-12-22', '2026-12-22', sucursales);
}
const html = (fotos: Foto[], visto?: number) =>
  renderToStaticMarkup(<AlertaCerradas d={datos(fotos, visto)} ahora={AHORA} />).replace(/<[^>]+>/g, '|');

const CANCUN: Foto[] = [
  [552, 'normal', 'ON_HOLD', null, 43],
  [552, 'turbo', 'ON_HOLD', null, 43],
];
const ESSENTIA: Foto[] = [
  [514, 'normal', 'ACTIVE', null, 300],
  [514, 'turbo', 'ON_HOLD', 'Cerrado por problemas de conectividad', 600],
];
const INTERLOMAS: Foto[] = [
  [608, 'normal', 'ACTIVE', null, 300],
  [608, 'turbo', 'INACTIVE', 'No está listo para vender', 36_480],
];
const NOCHE: Foto = [513, 'normal', 'ON_HOLD', 'Se encuentra fuera de horario regular', 60];

describe('Sucursales cerradas en Rappi', () => {
  it('junta los canales, pone primero las cerradas por completo y aparta horario y Turbo sin activar', () => {
    const r = sucursalesCerradas(datos([...ESSENTIA, ...CANCUN, ...INTERLOMAS, NOCHE]), AHORA);
    expect(r.cerradas.map((s) => [s.sucursal, s.tiendas.map((t) => t.canal), s.parcial])).toEqual([
      ['Puerto Cancún', ['normal', 'turbo'], false],
      ['Essentia', ['turbo'], true],
    ]);
    expect(r.sinActivar.map((s) => s.sucursal)).toEqual(['Interlomas']);
    expect(r.fueraDeHorario).toBe(1);
  });

  it('una desactivada reciente sí es alerta; una cerrada de más de una semana también', () => {
    const r = sucursalesCerradas(
      datos([
        [513, 'normal', 'INACTIVE', 'No está listo para vender', 60],
        [552, 'normal', 'ON_HOLD', null, 20_000],
      ]),
      AHORA,
    );
    expect(r.cerradas).toHaveLength(2);
    expect(r.sinActivar).toHaveLength(0);
  });

  it('nombra los estados de Rappi sin enseñar su código', () => {
    expect(nombreEstado('ON_HOLD', null)).toBe('Cerrada');
    expect(nombreEstado('ON_HOLD', 'It is out of regular hours')).toBe('Fuera de horario');
    expect(motivoEstado('ON_HOLD', null)).toBe('Cerrada, sin motivo de Rappi');
    expect(motivoEstado('SUSPENDED', 'Suspendida por Rappi')).toBe('Suspendida por Rappi');
  });

  it('la alerta dice cuántas, cuáles y en qué canal', () => {
    const t = html([...ESSENTIA, ...CANCUN, ...INTERLOMAS]);
    expect(t).toContain('2 sucursales con tienda cerrada en Rappi');
    expect(t).toContain('Puerto Cancún');
    expect(t).toContain('Rappi y Turbo');
    expect(t).toContain('solo Turbo');
    expect(t).toContain('Interlomas (solo Turbo)');
    expect(t).not.toContain('ON_HOLD');
    expect(html(CANCUN)).toContain('1 sucursal cerrada en Rappi');
  });

  it('sin cierres lo dice en un renglón, pero no con una lectura vieja', () => {
    expect(html([NOCHE])).toContain('Ninguna sucursal cerrada en Rappi dentro de su horario');
    const vieja = html([NOCHE], 50);
    expect(vieja).toContain('Sin lectura reciente de Rappi');
    expect(vieja).not.toContain('Ninguna sucursal');
    expect(renderToStaticMarkup(<AlertaCerradas d={datos([])} ahora={AHORA} />)).toBe('');
  });
});

const CONEXION = 'Cerrado por problemas de conectividad';
const cierre = (c: number, desde: number, hasta: number | null, mas: Partial<CierreRpc> = {}): CierreRpc => ({
  tienda: `${c}normal`,
  company_id: c,
  canal: 'normal',
  estado: 'ON_HOLD',
  motivo: CONEXION,
  desde: hace(desde),
  hasta: hasta === null ? null : hace(hasta),
  minutos: desde - (hasta ?? 0),
  fuera_ahora: false,
  ...mas,
});

describe('La alarma dura hasta que la tienda enciende', () => {
  it('cerrada en su horario y ya «fuera de horario»: sigue en alarma, con su inicio y motivo reales, al final', () => {
    const d = datos([NOCHE, ...CANCUN], 3, [
      cierre(513, 200, null, { minutos: 140, fuera_ahora: true }),
      cierre(552, 43, null, { motivo: null }),
    ]);
    const r = sucursalesCerradas(d, AHORA);
    expect(r.cerradas.map((s) => [s.sucursal, s.fueraAhora])).toEqual([
      ['Puerto Cancún', false],
      ['Namóra', true],
    ]);
    expect(r.cerradas[1].tiendas[0]).toMatchObject({ motivo: CONEXION, desde: hace(200) });
    expect(r.fueraDeHorario).toBe(0);
    const t = renderToStaticMarkup(<AlertaCerradas d={d} ahora={AHORA} />);
    expect(t).toContain('Ya pasó su hora de cierre y no volvió a encender.');
    expect(t).toContain('hace 3 h 20 min');
  });

  it('el cierre normal de la noche no prende la alarma; al encender se quita', () => {
    expect(sucursalesCerradas(datos([NOCHE], 3, []), AHORA).cerradas).toHaveLength(0);
    const abierta = datos([[513, 'normal', 'ACTIVE', null, 5]], 3, [cierre(513, 90, 5)]);
    expect(sucursalesCerradas(abierta, AHORA).cerradas).toHaveLength(0);
    expect(abierta.cierres).toHaveLength(1);
  });

  it('sin historial (no se pudo leer) la alarma usa la foto de ahora', () => {
    const d = datos([NOCHE, ...CANCUN], 3, null);
    expect(d.cierres).toBeNull();
    expect(sucursalesCerradas(d, AHORA).cerradas.map((s) => s.sucursal)).toEqual(['Puerto Cancún']);
    expect(renderToStaticMarkup(<HistorialCierres cierres={d.cierres} ahora={AHORA} />)).toContain(
      'No se pudo leer el historial',
    );
  });
});

describe('Historial de apagados y encendidos', () => {
  const d = datos([...CANCUN, NOCHE, ...INTERLOMAS], 3, [
    cierre(513, 200, 110),
    cierre(552, 43, null),
    cierre(514, 1500, 1410), // ayer
    cierre(608, 36_480, null, { canal: 'turbo', estado: 'INACTIVE' }), // Turbo que nunca se activó
  ]);
  it('del día: primero la que sigue apagada; sin las de ayer ni las que nunca se activaron', () => {
    const t = renderToStaticMarkup(<HistorialCierres cierres={d.cierres} ahora={AHORA} />);
    const filas = t.slice(t.indexOf('<tbody'));
    expect(t).toContain('2 apagados: 1 ya encendió y 1 sigue apagado.');
    expect(filas.indexOf('Puerto Cancún')).toBeLessThan(filas.indexOf('Namóra'));
    expect(filas).toContain('1 h 30 min');
    expect(filas).toContain('Sigue apagada');
    expect(filas).not.toContain('Essentia');
    expect(filas).not.toContain('Interlomas');
  });
  it('un cierre que cruza la medianoche cuenta en los dos días', () => {
    const c = datos([], 3, [cierre(513, 1500, 60)]).cierres!;
    const dia = 86_400_000;
    const medianoche = Date.parse('2026-12-22T06:00:00Z');
    expect(cierresEntre(c, medianoche, medianoche + dia, AHORA)).toHaveLength(1);
    expect(cierresEntre(c, medianoche - dia, medianoche, AHORA)).toHaveLength(1);
    expect(cierresEntre(c, medianoche - 2 * dia, medianoche - dia, AHORA)).toHaveLength(0);
  });
});
