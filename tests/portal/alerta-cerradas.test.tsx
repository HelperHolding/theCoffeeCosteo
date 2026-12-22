import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AlertaCerradas } from '../../components/sucursales/alerta-cerradas';
import { motivoEstado, nombreEstado, sucursalesCerradas } from '../../lib/sucursales/cerradas';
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

function datos(fotos: Foto[], visto = 3) {
  const rpc: RpcServicioNacional = {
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
