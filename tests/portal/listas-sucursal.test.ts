import { describe, expect, it } from 'vitest';
import type { LineaNormal, Origen, PedidoNormal } from '../../lib/sucursales/normalizar';
import {
  armarPreciosReales,
  moda,
  precioRealTamano,
  preciosDelDia,
  type PrecioRealRpc,
} from '../../lib/sucursales/precios-reales';
import { armarListas } from '../../lib/costeo/listas-sucursal';
import { resumirDia } from '../../lib/sucursales/resumen';

const c = (nombre: string, importeCent = 0, descuentoPct = 0) => ({
  codigo: nombre,
  nombre,
  importeCent,
  descuentoPct,
});
const linea = (
  codigo: string,
  importeCent: number,
  customs = [] as ReturnType<typeof c>[],
  descuentoPct = 0,
) => ({ codigo, nombre: codigo, importeCent, descuentoPct, customs }) as LineaNormal;
let id = 1;
const pedido = (origen: Origen, lineas: LineaNormal[], extra: Partial<PedidoNormal> = {}): PedidoNormal => ({
  id: id++,
  fecha: '2026-12-08',
  segundo: 0,
  hora: '10:00',
  origen,
  ventaCent: lineas.reduce((s, l) => s + l.importeCent + l.customs.reduce((t, x) => t + x.importeCent, 0), 0),
  netoCent: null,
  descuentoCent: 0,
  metodo: 'CARTAO',
  tipo: 'CREDIT',
  lineas,
  numeroPedidoRappi: null,
  cuadra: true,
  ...extra,
});

describe('precios del día', () => {
  it('cuenta precio base y cargo de Large por código y origen; fuera descuentos, ajustes y sin código', () => {
    const ps = [
      pedido('mostrador', [
        linea('4TW', 7200, [c('Regular - 240ml')]),
        linea('4TW', 7200, [c('Large - 355ml', 1200)]),
      ]),
      pedido('mostrador', [linea('4TW', 7200, [c('Large - 355ml', 1200)])]),
      // Con descuento de línea: no cuenta.
      pedido('mostrador', [linea('4TW', 3600, [], 50)]),
      // Venta ajustada (saldo de la app): sus líneas vienen prorrateadas, no cuenta.
      pedido('app', [linea('4TW', 5000)], { brutoCent: 7200 }),
      pedido('app', [linea('4TW', 7200)]),
      pedido('rappi', [linea('4TW', 9000, [c('Large - 355ml', 1500)])], { brutoCent: 10500 }),
      // Sin código: no cuenta.
      pedido('mostrador', [{ ...linea('Algo', 5000), sinCodigo: true }]),
    ];
    expect(preciosDelDia(ps)).toEqual({
      '4TW': {
        mostrador: { b: { '7200': 3 }, l: { '1200': 2 } },
        app: { b: { '7200': 1 } },
        rappi: { b: { '9000': 1 }, l: { '1500': 1 } },
      },
    });
  });

  it('el resumen diario lleva los precios', () => {
    const fila = resumirDia({
      companyId: 1,
      fecha: '2026-12-08',
      leidoEn: new Date('2026-12-09T06:00:00Z'),
      corteSegundo: 86400,
      completa: true,
      pedidos: [pedido('mostrador', [linea('2AM', 5400)])],
    });
    expect(fila.precios).toEqual({ '2AM': { mostrador: { b: { '5400': 1 } } } });
  });

  it('moda: el más cobrado; en empate, el más alto', () => {
    expect(moda({ '6800': 2, '7200': 5 })).toEqual({ cent: 7200, lineas: 5, total: 7 });
    expect(moda({ '6800': 2, '7200': 2 })).toEqual({ cent: 7200, lineas: 2, total: 4 });
    expect(moda({})).toBeNull();
    expect(moda(null)).toBeNull();
  });
});

describe('precios reales', () => {
  const rpc: PrecioRealRpc[] = [
    { c: 1, k: '4TW', o: 'mostrador', t: 'b', f: '2026-12-08', h: { '7200': 9, '6800': 1 } },
    { c: 1, k: '4TW', o: 'mostrador', t: 'l', f: '2026-12-07', h: { '1200': 3 } },
    // La app vendió más reciente: gana la app (misma lista del POS).
    { c: 1, k: '4TW', o: 'app', t: 'b', f: '2026-12-09', h: { '7200': 1 } },
    { c: 1, k: '4TW', o: 'rappi', t: 'b', f: '2026-12-08', h: { '9000': 2 } },
    { c: 2, k: '4TW', o: 'mostrador', t: 'b', f: '2026-12-08', h: { '8600': 4 } },
    { c: 2, k: '4TW', o: 'mostrador', t: 'l', f: '2026-12-08', h: { '1200': 4 } },
    { c: 3, k: '4TW', o: 'mostrador', t: 'b', f: '2026-12-08', h: { '7200': 4 } },
    { c: 3, k: '4TW', o: 'mostrador', t: 'l', f: '2026-12-08', h: { '1200': 4 } },
    { c: 3, k: '4TW', o: 'desconocido', t: 'b', f: '2026-12-09', h: { '1': 4 } },
  ];
  const reales = armarPreciosReales(rpc);

  it('Mostrador y App son una sola lista; Rappi aparte; origen desconocido fuera', () => {
    const tw = reales.get(1)!.get('4TW')!;
    expect(tw.pos!.b).toEqual({ cent: 7200, fecha: '2026-12-09', lineas: 1, total: 1 });
    expect(tw.pos!.l!.cent).toBe(1200);
    expect(tw.rappi!.b!.cent).toBe(9000);
    expect(reales.get(3)!.get('4TW')!.pos!.b!.cent).toBe(7200);
  });

  it('Grande = base + Large; Chica y Único = base; sin Large no hay Grande', () => {
    const tw = reales.get(1)!.get('4TW')!;
    expect(precioRealTamano(tw.pos, 'Chica')!.cent).toBe(7200);
    expect(precioRealTamano(tw.pos, 'Grande')).toEqual({ cent: 8400, fecha: '2026-12-09', lineas: 1 });
    expect(precioRealTamano(tw.rappi, 'Grande')).toBeNull();
    expect(precioRealTamano(undefined, 'Único')).toBeNull();
  });

  it('listas: estándar = lo que cobran más sucursales; diferencias contra portal y estándar; margen con el real', () => {
    const TW = 'tw';
    const fila = (tamano: string, orden: number, canal: string, precio: number) => ({
      producto_id: TW,
      producto: 'True White',
      activo: true,
      categoria: 'Hot',
      tamano,
      tamano_id: `t-${tamano}`,
      tamano_orden: orden,
      canal,
      precio_canal: precio,
      costo: 20,
      costo_envase: 0,
      iva: 0.16,
    });
    const { sucursales, filas } = armarListas({
      resumen: [
        fila('Chica', 1, 'Mostrador', 68),
        fila('Grande', 2, 'Mostrador', 78),
        fila('Chica', 1, 'Rappi', 90),
        fila('Chica', 1, 'App propia', 68),
      ],
      enlaces: [{ codigo: '4TW', receta_id: TW }],
      precios: reales,
      sucursales: [
        { companyId: 1, nombre: 'Uno', ciudad: 'GDL' },
        { companyId: 2, nombre: 'Cancún', ciudad: 'Cancún' },
        { companyId: 3, nombre: 'Tres', ciudad: 'GDL' },
        { companyId: 4, nombre: 'Sin venta', ciudad: 'CDMX' },
      ],
    });
    const uno = filas.get(1)!;
    expect(uno.map((f) => f.tamano)).toEqual(['Chica', 'Grande']);
    expect(uno[0].canales.pos).toMatchObject({ portal: 68, real: 72, estandar: 72, lineas: 1 });
    expect(uno[0].canales.pos.margenReal).toBeCloseTo((72 / 1.16 - 20) / (72 / 1.16), 4);
    expect(uno[1].canales.pos).toMatchObject({ portal: 78, real: 84, estandar: 84 });
    expect(uno[0].canales.rappi).toMatchObject({ portal: 90, real: 90 });
    expect(filas.get(2)![0].canales.pos).toMatchObject({ real: 86, estandar: 72 });
    expect(filas.get(4)![0].canales.pos).toMatchObject({ real: null, margenReal: null, estandar: 72 });
    const por = new Map(sucursales.map((s) => [s.companyId, s]));
    expect(por.get(1)).toMatchObject({ conPrecio: 2, distintas: 0, factor: 1, distintasPortal: 2 });
    expect(por.get(2)).toMatchObject({ conPrecio: 2, distintas: 2 });
    expect(por.get(2)!.factor).toBeGreaterThan(1.15);
    expect(por.get(4)).toMatchObject({ conPrecio: 0, factor: null });
    expect(por.get(2)!.lista).toBe('A');

    // Con Cancún en la lista B: su precio teórico es el de la B y ya no difiere de su lista.
    const conB = armarListas({
      resumen: [
        fila('Chica', 1, 'Mostrador', 68),
        fila('Grande', 2, 'Mostrador', 78),
        fila('Chica', 1, 'Rappi', 90),
      ],
      enlaces: [{ codigo: '4TW', receta_id: TW }],
      precios: reales,
      sucursales: [
        { companyId: 1, nombre: 'Uno', ciudad: 'GDL' },
        { companyId: 2, nombre: 'Cancún', ciudad: 'Cancún' },
      ],
      listas: new Map([[2, 'B']]),
      preciosLista: new Map([
        [`${TW}:t-Chica:B:mostrador`, 86],
        [`${TW}:t-Grande:B:mostrador`, 98],
      ]),
    });
    const cancun = conB.filas.get(2)!;
    expect(cancun[0].canales.pos).toMatchObject({ portal: 86, real: 86 });
    expect(cancun[1].canales.pos).toMatchObject({ portal: 98, real: 98 });
    expect(cancun[0].canales.pos.margenLista).toBeCloseTo((86 / 1.16 - 20) / (86 / 1.16), 4);
    // Sin precio Rappi en la lista B: no se toma el de la A.
    expect(cancun[0].canales.rappi.portal).toBeNull();
    expect(conB.filas.get(1)![0].canales.rappi.portal).toBe(90);
    const porB = new Map(conB.sucursales.map((s) => [s.companyId, s]));
    expect(porB.get(2)).toMatchObject({ lista: 'B', distintasPortal: 0 });
    expect(porB.get(1)).toMatchObject({ lista: 'A', distintasPortal: 2 });
    // Sin precio en su lista: no se inventa (queda null).
    const sinPrecio = armarListas({
      resumen: [fila('Chica', 1, 'Mostrador', 68)],
      enlaces: [{ codigo: '4TW', receta_id: TW }],
      precios: reales,
      sucursales: [{ companyId: 2, nombre: 'Cancún', ciudad: 'Cancún' }],
      listas: new Map([[2, 'C']]),
      preciosLista: new Map(),
    });
    expect(sinPrecio.filas.get(2)![0].canales.pos).toMatchObject({ portal: null, margenLista: null });

    // Rappi en la lista B: su precio de Rappi B.
    const rappiB = armarListas({
      resumen: [fila('Chica', 1, 'Mostrador', 68), fila('Chica', 1, 'Rappi', 90)],
      enlaces: [{ codigo: '4TW', receta_id: TW }],
      precios: reales,
      sucursales: [{ companyId: 2, nombre: 'Cancún', ciudad: 'Cancún' }],
      listas: new Map([[2, 'B']]),
      preciosLista: new Map([
        [`${TW}:t-Chica:B:mostrador`, 86],
        [`${TW}:t-Chica:B:rappi`, 106],
      ]),
    });
    expect(rappiB.filas.get(2)![0].canales.pos.portal).toBe(86);
    expect(rappiB.filas.get(2)![0].canales.rappi.portal).toBe(106);
    expect(rappiB.filas.get(2)![0].canales.rappi.margenLista).toBeCloseTo(
      (106 / 1.16 - 20) / (106 / 1.16),
      4,
    );
  });
});
