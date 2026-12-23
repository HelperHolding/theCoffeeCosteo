import { describe, expect, it } from 'vitest';
import { aHorasTienda, aZonaTienda, leerFilasRappiZoho, lineasRappiZoho } from '../../lib/bi/rappi-zoho';

const PSV = [
  '2026-04-03|9|2390001111|PUMLAT|Pumpkin Latte|1|112.50|RAPPI',
  '2026-04-03|9|2390001111|ICELAT|Iced Latte|3|200.00|RAPPI',
  '',
  '2026-04-03|17|2390002222||Crea tu The Coffee|1|150|rappi turbo',
].join('\r\n');

describe('Rappi de Zoho (F3)', () => {
  it('lee el PSV: neto en centavos, método en mayúsculas, renglones vacíos fuera', () => {
    const f = leerFilasRappiZoho(PSV);
    expect(f).toHaveLength(3);
    expect(f[0]).toEqual({
      fecha: '2026-04-03',
      hora: 9,
      orden: '2390001111',
      codigo: 'PUMLAT',
      producto: 'Pumpkin Latte',
      cantidad: 1,
      netoCent: 11250,
      metodo: 'RAPPI',
    });
    expect(f[2].metodo).toBe('RAPPI TURBO');
  });

  it('una fila con cantidad n se parte en n líneas; el neto suma exacto y el redondeo va en la última', () => {
    const l = lineasRappiZoho(leerFilasRappiZoho(PSV));
    expect(l).toHaveLength(5);
    expect(l.filter((x) => x.pedido === '2390001111').map((x) => [x.linea, x.importe_neto_cent])).toEqual([
      [1, 11250],
      [2, 6666],
      [3, 6666],
      [4, 6668],
    ]);
    expect(l.reduce((a, x) => a + x.importe_neto_cent, 0)).toBe(46250);
    expect(l.every((x) => x.canal === 'rappi' && x.metodo_pago === 'RAPPI' && x.unidades === 1)).toBe(true);
    expect(l.every((x) => x.importe_cent === x.importe_neto_cent)).toBe(true);
  });

  it('Turbo usa el par del portal (RAPPI_TURBO) y sin código cae al nombre', () => {
    const turbo = lineasRappiZoho(leerFilasRappiZoho(PSV)).at(-1)!;
    expect(turbo).toMatchObject({
      tipo_pago: 'RAPPI_TURBO',
      codigo: 'Crea tu The Coffee',
      hora: 17,
      linea: 1,
    });
  });

  it('rechaza renglones mal formados con su número', () => {
    expect(() => leerFilasRappiZoho('2026-04-03|9|1|A|B|1|10')).toThrow(/Renglón 1: se esperaban 8/);
    expect(() => leerFilasRappiZoho('2026-04-03|9|1|A|B|1.5|10|RAPPI')).toThrow(/cantidad/);
    expect(() => leerFilasRappiZoho('2026-04-03|24|1|A|B|1|10|RAPPI')).toThrow(/hora/);
    expect(() => leerFilasRappiZoho('2026-04-03|9|1|A|B|1|10|TABLET - CARD')).toThrow(/no es de Rappi/);
    expect(() => leerFilasRappiZoho('2026-04-03||1|A|B|1|10|RAPPI')).toThrow(/hora/);
    expect(lineasRappiZoho(leerFilasRappiZoho('2026-04-03|9|1|||1|10|RAPPI'))[0]).toMatchObject({
      codigo: 'Sin nombre en Zoho',
      nombre: 'Sin nombre en Zoho',
      importe_neto_cent: 1000,
    });
    expect(() => leerFilasRappiZoho('2026-04-03|9|1|A|B|1||RAPPI')).toThrow(/neto/);
  });

  it('pasa la hora del centro de Zoho a la zona de la tienda (también la fecha cerca de medianoche)', () => {
    const [f] = leerFilasRappiZoho('2026-10-05|9|1|A|B|1|10|RAPPI');
    expect(aZonaTienda(f, 'America/Mexico_City')).toBe(f);
    expect(aZonaTienda(f, 'Etc/GMT+7')).toMatchObject({ fecha: '2026-10-05', hora: 8 });
    expect(aZonaTienda(f, 'America/Cancun')).toMatchObject({ fecha: '2026-10-05', hora: 10 });
    expect(aZonaTienda({ ...f, hora: 23 }, 'America/Cancun')).toMatchObject({ fecha: '2026-10-06', hora: 0 });
    expect(aZonaTienda({ ...f, hora: 0 }, 'America/Hermosillo')).toMatchObject({
      fecha: '2026-10-04',
      hora: 23,
    });
  });

  it('la hora 0 de Zoho es desconocida: toma la de la misma orden o se queda en su día', () => {
    const filas = leerFilasRappiZoho(
      [
        '2026-03-25|14|2427543250|LAT|Iced Latte|1|187|RAPPI',
        '2026-03-25|0|2427543250|SHCO|Gelato Frappé Coffee|1|117|RAPPI',
        '2026-03-25|0|2427549999|SHCO|Gelato Frappé Coffee|1|117|RAPPI',
        '2026-03-25|20|2427540000|LAT|Iced Latte|1|90|RAPPI',
      ].join('\n'),
    );
    // Tijuana: la orden con otros productos queda completa en su día a las 13 h; la de solo Gelato no cambia de día.
    expect(aHorasTienda(filas, 'Etc/GMT+7').map((f) => [f.orden, f.fecha, f.hora])).toEqual([
      ['2427543250', '2026-03-25', 13],
      ['2427543250', '2026-03-25', 13],
      ['2427549999', '2026-03-25', 0],
      ['2427540000', '2026-03-25', 19],
    ]);
    // Centro: misma regla, sin corrimiento de zona.
    expect(aHorasTienda(filas, 'America/Mexico_City').map((f) => f.hora)).toEqual([14, 14, 0, 20]);
  });
});
