import { describe, expect, it } from 'vitest';
import {
  TIENDAS_FUERA,
  UMBRAL_FALTANTES_PCT,
  faltantesDe,
  sinDatos,
  textoFaltantes,
  tiendasDeLaCuenta,
  tiendasNuevas,
} from '../../servicios/rappi-portal/aviso.mjs';

// Qué va al correo del lector (docs/rappi-portal/02). El cierre del 2026-12-09 listaba 156 tienda-días que Rappi cuenta y
// no muestra (~7 % de lo leído, lo normal) y tres 204 de tiendas Turbo sin datos: el correo salía todos los días.
describe('Correo del lector de Rappi', () => {
  const tiendas = [
    {
      rappi_tienda_id: 'MX1930213018',
      por_dia: {
        '2026-12-03': { total_rows: 12, devueltos: 10 },
        '2026-12-04': { total_rows: 9, devueltos: 9 },
      },
    },
    { rappi_tienda_id: 'MX1930416799', por_dia: { '2026-12-02': { total_rows: 30, devueltos: 26 } } },
    { rappi_tienda_id: 'MX1930270777', por_dia: { '2026-12-05': { total_rows: 5, devueltos: 4 } } },
    { rappi_tienda_id: 'MX1930370852', por_dia: { '2026-12-02': { total_rows: 7, devueltos: 6 } } },
  ];

  it('resume lo que Rappi cuenta y no muestra, con los tres tienda-días mayores', () => {
    const f = faltantesDe(tiendas, 100);
    expect(f).toEqual({
      pedidos: 8,
      tienda_dias: 4,
      pct: 8,
      mayores: ['MX1930416799 2026-12-02: 4', 'MX1930213018 2026-12-03: 2', 'MX1930270777 2026-12-05: 1'],
    });
    expect(textoFaltantes(f)).toMatch(
      /^Rappi contó 8 pedidos que no muestra \(8 % de lo leído, en 4 tienda-días/,
    );
    expect(f.pct).toBeLessThan(UMBRAL_FALTANTES_PCT);
  });

  it('sin faltantes no hay texto; sin pedidos leídos el porcentaje es 0', () => {
    const f = faltantesDe(
      [{ rappi_tienda_id: 'MX1', por_dia: { '2026-12-01': { total_rows: 3, devueltos: 3 } } }],
      0,
    );
    expect(f).toMatchObject({ pedidos: 0, tienda_dias: 0, pct: 0, mayores: [] });
    expect(textoFaltantes(f)).toBe('');
    expect(faltantesDe(undefined, 10).pedidos).toBe(0);
  });

  it('el 204 de availability-monitoring es «sin datos», no falla; lo demás sí', () => {
    expect(
      sinDatos('/partners-indicators/indicators/store/availability-monitoring/1930370915?country=MX', 204),
    ).toBe(true);
    expect(
      sinDatos('/partners-indicators/indicators/store/availability-monitoring/1930370915?country=MX', 500),
    ).toBe(false);
    expect(sinDatos('/api/rest-aliados-state-ms/store-status-detail/retrieve?country=MX', 204)).toBe(false);
  });

  // Aperturas del 2026-12-17 (Plaza Sania y otras 7): avisar cuando Rappi ligue su tienda a nuestra cuenta de Partners.
  it('tiendas nuevas: las de la cuenta que el lector no lee, sin las copias ni las que no tienen sucursal', () => {
    const familia = [
      {
        brand_id: 'MX575472',
        brand_name: 'The Coffee',
        stores: [
          { id: 'MX1930213018', name: 'The Coffee Namóra', children: [] },
          { id: 'MX1930455612', name: 'The Coffee Ventura (copy)' },
          {
            id: 'MX1939999999',
            name: ' The Coffee Plaza Sania ',
            children: [{ id: 'MX1939999998', name: 'Hija' }],
          },
        ],
      },
      {
        brand_id: 'MX622404',
        brand_name: 'The Coffee - Turbo',
        stores: [{ id: 'MX1939999999', name: 'repetida' }],
      },
    ];
    const cuenta = tiendasDeLaCuenta(familia);
    expect(cuenta).toHaveLength(4);
    expect(tiendasNuevas(cuenta, ['MX1930213018'])).toEqual([
      { id: 'MX1939999999', nombre: 'The Coffee Plaza Sania', marca: 'The Coffee' },
      { id: 'MX1939999998', nombre: 'Hija', marca: 'The Coffee' },
    ]);
    expect(tiendasNuevas(cuenta, ['MX1930213018', 'MX1939999999', 'MX1939999998'])).toEqual([]);
    expect(Object.keys(TIENDAS_FUERA)).toHaveLength(5);
    expect(tiendasDeLaCuenta(null)).toEqual([]);
    expect(tiendasNuevas(undefined, [])).toEqual([]);
  });
});
