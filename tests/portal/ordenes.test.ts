import { beforeEach, describe, expect, it, vi } from 'vitest';

// Sesión del Tablero de México (accesoSucursales): módulo Sucursales y sus sucursales asignadas.
const sesion = vi.hoisted(() => ({ ok: true, companias: [612] as number[] }));
vi.mock('server-only', () => ({}));
vi.mock('../../lib/supabase/sesion', () => ({
  accesoSucursales: async () =>
    sesion.ok
      ? {
          ok: true,
          db: {},
          perfil: { user_id: 'u1', nombre: 'Carla', rol: 'admin' },
          companias: sesion.companias,
        }
      : { ok: false, status: 403, destino: '/', mensaje: 'No tienes acceso a Sucursales.' },
}));

import { GET } from '../../app/api/sucursales/ordenes/route';
import { __reiniciarParaPruebas } from '../../lib/sucursales/datos';
import { __reiniciarOrdenesParaPruebas } from '../../lib/sucursales/ordenes-servidor';
import {
  armarOrdenes,
  formaPagoFinanzas,
  paginarOrdenes,
  POR_PAGINA_ORDENES,
  POR_TANDA_EXCEL,
  type RegistroPos,
  type RespuestaOrdenes,
  type SucursalOrdenes,
} from '../../lib/sucursales/ordenes';
import { FUENTES, hojasOrdenes } from '../../components/sucursales/ordenes-excel';
import { apiFalsa, pedido } from './sucursales-fixtures';

const reg = (r: Partial<RegistroPos> & { id: number }): RegistroPos => ({
  companyId: 612,
  lookerStoreId: 477,
  createdAt: '2026-12-14T14:30:00.000Z',
  fromSmartphone: false,
  grossAmount: 0,
  netAmout: null,
  discount: 0,
  paymentMethod: 'CARTAO',
  paymentType: 'CONTACTLESS_EMV',
  percentageOfTransfer: 100,
  refundId: 'uuid',
  items: [],
  ...r,
});
const linea = (
  codigo: string,
  amount: number,
  discount = 0,
  customs: RegistroPos['items'][number]['itemsCustom'] = [],
) => ({
  defaultCode: codigo,
  productName: codigo,
  amount,
  discount,
  itemsCustom: customs,
});
const sucursal = (
  registros: RegistroPos[],
  companyId = 612,
  nombre = 'The Coffee Cd. Juárez',
): SucursalOrdenes => ({
  companyId,
  nombre,
  ciudad: 'Ciudad Juárez',
  registros: registros.map((r) => ({ ...r, companyId })),
});

describe('armarOrdenes: reglas del Excel de Finanzas (Orders Analysis, 14-dic)', () => {
  it('total de lista por línea con su % de descuento; descuento = lista − cobrado; IVA sobre lo cobrado', () => {
    // Latte 90 al 10 % (81) + leche 13 sin descuento: lista 103, cobrado 94.
    const [o] = armarOrdenes([
      sucursal([
        reg({
          id: 1,
          grossAmount: 94,
          netAmout: 94,
          discount: 9,
          items: [
            linea('LAT', 81, 10, [{ defaultCode: 'LVG', productName: 'Oatmilk', amount: 13, discount: 0 }]),
          ],
        }),
      ]),
    ]);
    expect(o).toMatchObject({
      listaCent: 10300,
      fuenteLista: 'lista',
      descuentoCent: 900,
      cobradoCent: 9400,
      voucherCent: 0,
      porCobrarCent: 9400,
      ingresoCent: 8103,
      ivaCent: 1297,
      productos: 1,
      personalizaciones: 1,
      formaPago: 'TABLET - CARD',
      storeId: 477,
      fecha: '2026-12-14',
      hora: '14:30:00',
    });
    expect(o.lineas.map((l) => [l.tipo, l.de, l.listaCent])).toEqual([
      ['producto', null, 9000],
      ['personalización', 'LAT', 1300],
    ]);
  });

  it('el discount del pedido no se usa como descuento cuando las líneas traen su %', () => {
    const [o] = armarOrdenes([
      sucursal([reg({ id: 2, grossAmount: 287, discount: 132.4, items: [linea('A', 287, 0)] })]),
    ]);
    expect(o.descuentoCent).toBe(0);
    expect(o.descuentoApiCent).toBe(13240);
  });

  it('cortesía al 100 % con discount del pedido: lista = cobrado + ese descuento', () => {
    const [o] = armarOrdenes([
      sucursal([reg({ id: 3, grossAmount: 0, discount: 218, items: [linea('A', 0, 100)] })]),
    ]);
    expect(o).toMatchObject({ listaCent: 21800, descuentoCent: 21800, fuenteLista: 'descuento del pedido' });
  });

  it('100 % sin discount del pedido: precio del mismo código ese día (la sucursal antes que las demás); sin precio, vacío', () => {
    const os = armarOrdenes([
      sucursal([
        reg({ id: 4, grossAmount: 0, items: [linea('A', 0, 100)] }),
        reg({ id: 5, grossAmount: 80, items: [linea('A', 80)] }),
      ]),
      sucursal([reg({ id: 6, grossAmount: 99, items: [linea('A', 99)] })], 477, 'The Coffee Ciudad Granja'),
      sucursal([reg({ id: 7, grossAmount: 0, items: [linea('Z', 0, 100)] })], 513, 'The Coffee Namóra'),
    ]);
    const de = (id: number) => os.find((o) => o.id === id)!;
    expect(de(4)).toMatchObject({ listaCent: 8000, fuenteLista: 'precio del día' });
    expect(de(7)).toMatchObject({ listaCent: null, descuentoCent: null, fuenteLista: 'sin precio' });
  });

  it('un precio del día menor que lo cobrado no deja descuento negativo', () => {
    const [o] = armarOrdenes([
      sucursal([reg({ id: 8, grossAmount: 50, items: [linea('A', 0, 100), linea('B', 50)] })]),
      sucursal([reg({ id: 9, grossAmount: 10, items: [linea('A', 10)] })], 477, 'The Coffee Ciudad Granja'),
    ]).filter((x) => x.id === 8);
    // A estimado en $10 + B $50 = $60 ≥ $50: se queda; si saliera menor, se toma lo cobrado.
    expect(o).toMatchObject({ fuenteLista: 'precio del día', listaCent: 6000, descuentoCent: 1000 });
    const [p] = armarOrdenes([
      sucursal([reg({ id: 10, grossAmount: 80, discount: 0, items: [linea('A', 0, 100)] })]),
      sucursal([reg({ id: 11, grossAmount: 10, items: [linea('A', 10)] })], 477, 'The Coffee Ciudad Granja'),
    ]).filter((x) => x.id === 10);
    expect(p).toMatchObject({ listaCent: 8000, descuentoCent: 0 });
  });

  it('saldo de la app: voucher = cobrado − netAmout; Rappi sin voucher; formas de pago con la etiqueta del POS', () => {
    const os = armarOrdenes([
      sucursal([
        reg({
          id: 8,
          grossAmount: 282.61,
          netAmout: 269.06,
          paymentMethod: 'VIRTUAL_WALLET',
          paymentType: 'WALLET',
          fromSmartphone: true,
          items: [linea('A', 282.61)],
        }),
        reg({
          id: 9,
          grossAmount: 108,
          netAmout: 89.6,
          paymentMethod: 'RAPPI',
          paymentType: 'CREDIT',
          refundId: '1234567890',
          items: [linea('A', 108)],
        }),
      ]),
    ]);
    const de = (id: number) => os.find((o) => o.id === id)!;
    expect(de(8)).toMatchObject({
      voucherCent: 1355,
      porCobrarCent: 26906,
      origen: 'app',
      formaPago: 'APP - CARD',
    });
    expect(de(9)).toMatchObject({
      voucherCent: 0,
      porCobrarCent: 8960,
      origen: 'rappi',
      numeroPedidoRappi: '1234567890',
    });
    expect(
      [
        ['CARTAO', 'EMV'],
        ['CARTAO', 'CONTINGENCY'],
        ['DINHEIRO', 'CONTINGENCY'],
        ['WALLET_BALANCE', 'WALLET'],
        ['CARTAO', 'WALLET'],
      ].map(([m, t]) => formaPagoFinanzas(m, t)),
    ).toEqual(['TABLET - CARD', 'CONTINGENCY - CARD', 'CONTINGENCY - MONEY', 'APP - WALLET', 'APP - CARD']);
  });

  it('filtro por horario y orden de la más reciente a la más antigua; ignora registros de otra sucursal', () => {
    const os = armarOrdenes(
      [
        sucursal([
          reg({ id: 10, createdAt: '2026-12-14T13:59:59.000Z' }),
          reg({ id: 11, createdAt: '2026-12-14T14:00:00.000Z' }),
          reg({ id: 12, createdAt: '2026-12-14T16:40:59.000Z' }),
        ]),
        {
          companyId: 477,
          nombre: 'Granja',
          ciudad: 'Guadalajara',
          registros: [reg({ id: 13, companyId: 612 })],
        },
      ],
      (r) => r.createdAt.slice(11, 19) >= '14:00:00' && r.createdAt.slice(11, 19) <= '16:40:59',
    );
    expect(os.map((o) => o.id)).toEqual([12, 11]);
  });
});

describe('paginarOrdenes', () => {
  const muchas = armarOrdenes([
    sucursal(
      Array.from({ length: 60 }, (_, i) => reg({ id: 100 + i, grossAmount: 10, items: [linea('A', 10)] })),
    ),
    sucursal(
      [
        reg({
          id: 300,
          grossAmount: 5,
          paymentMethod: 'DINHEIRO',
          paymentType: 'CONTINGENCY',
          items: [linea('B', 5)],
        }),
      ],
      477,
      'The Coffee Ciudad Granja',
    ),
  ]);
  it('opciones de filtro con todo el horario; página de 50; resumen de lo filtrado', () => {
    const p = paginarOrdenes(muchas, { sucursal: null, forma: null, pagina: 2, todo: false });
    expect(p).toMatchObject({ total: 61, pagina: 2, paginas: 2, porPagina: POR_PAGINA_ORDENES });
    expect(p.ordenes).toHaveLength(11);
    expect(p.sucursales.map((s) => s.nombre)).toEqual(['The Coffee Cd. Juárez', 'The Coffee Ciudad Granja']);
    expect(p.formas).toEqual(['CONTINGENCY - MONEY', 'TABLET - CARD']);
    expect(p.resumen.cobradoCent).toBe(60 * 1000 + 500);
    const f = paginarOrdenes(muchas, { sucursal: 477, forma: null, pagina: 9, todo: false });
    expect(f).toMatchObject({ total: 1, pagina: 1, paginas: 1 });
    expect(f.formas).toHaveLength(2);
    expect(
      paginarOrdenes(muchas, { sucursal: null, forma: 'CONTINGENCY - MONEY', pagina: 1, todo: false }).total,
    ).toBe(1);
    expect(
      paginarOrdenes(muchas, { sucursal: null, forma: null, pagina: 1, todo: true }).ordenes,
    ).toHaveLength(61);
  });

  it('Excel en tandas de 1,000 (límite de respuesta de Vercel): la última trae el resto', () => {
    const miles = armarOrdenes([
      sucursal(Array.from({ length: 2005 }, (_, i) => reg({ id: 5000 + i, items: [linea('A', 1)] }))),
    ]);
    const t = (pagina: number) => paginarOrdenes(miles, { sucursal: null, forma: null, pagina, todo: true });
    expect(t(1)).toMatchObject({ total: 2005, paginas: 3, porPagina: POR_TANDA_EXCEL });
    expect([1, 2, 3].map((p) => t(p).ordenes.length)).toEqual([1000, 1000, 5]);
    expect(new Set([1, 2, 3].flatMap((p) => t(p).ordenes.map((o) => o.id))).size).toBe(2005);
  });

  it('tandas ancladas: una orden nueva entre tandas no duplica ni recorre las siguientes', () => {
    const antes = armarOrdenes([
      sucursal(Array.from({ length: 1500 }, (_, i) => reg({ id: 5000 + i, items: [linea('A', 1)] }))),
    ]);
    const primera = paginarOrdenes(antes, { sucursal: null, forma: null, pagina: 1, todo: true });
    expect(primera.hastaId).toBe(6499);
    const despues = armarOrdenes([
      sucursal(
        Array.from({ length: 1503 }, (_, i) =>
          reg({
            id: 5000 + i,
            createdAt: `2026-12-14T14:${i >= 1500 ? '59' : '30'}:00.000Z`,
            items: [linea('A', 1)],
          }),
        ),
      ),
    ]);
    const segunda = paginarOrdenes(despues, {
      sucursal: null,
      forma: null,
      pagina: 2,
      todo: true,
      hastaId: primera.hastaId,
    });
    const ids = [...primera.ordenes, ...segunda.ordenes].map((o) => o.id);
    expect(ids).toHaveLength(1500);
    expect(new Set(ids).size).toBe(1500);
  });
});

describe('Excel de Órdenes', () => {
  it('hojas Órdenes, productos, por sucursal y columnas; lo que la API no manda queda marcado', () => {
    const os = armarOrdenes([
      sucursal([
        reg({
          id: 1,
          grossAmount: 94,
          items: [
            linea('LAT', 81, 10, [{ defaultCode: 'LVG', productName: 'Oatmilk', amount: 13, discount: 0 }]),
          ],
        }),
      ]),
    ]);
    const hojas = hojasOrdenes(os);
    expect(hojas.map((h) => h.nombre)).toEqual([
      'Órdenes',
      'Órdenes: productos',
      'Por sucursal',
      'Columnas y fuente',
    ]);
    expect(hojas[0].filas[0]).toMatchObject({
      Orden: 1,
      'Store ID': 477,
      'Forma de pago': 'TABLET - CARD',
      'Total de lista (MXN)': 103,
      'Descuento (MXN)': 9,
      'Consumo (comer aquí / para llevar)': 'No viene en la API del POS',
      'Propina (MXN)': 'No viene en la API del POS',
      'Nombre del voucher': 'No viene en la API del POS',
    });
    expect(hojas[1].filas.map((f) => [f.Tipo, f.Nombre])).toEqual([
      ['Producto', 'LAT'],
      ['Personalización de LAT', 'Oatmilk'],
    ]);
    expect(hojas[3].filas).toHaveLength(FUENTES.length);
    expect(JSON.stringify(hojas)).not.toMatch(/uuid|Finanzas: /);
  });
});

describe('ruta /api/sucursales/ordenes', () => {
  const AHORA = Date.UTC(2026, 9, 22, 18, 0, 0);
  let fetchSpy: ReturnType<typeof vi.fn<typeof fetch>>;
  const llamar = (q = '') => GET(new Request(`http://localhost/api/sucursales/ordenes${q}`));
  beforeEach(() => {
    Object.assign(sesion, { ok: true, companias: [612] });
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(AHORA);
    const api = apiFalsa({
      '2026-10-21': [
        pedido('2026-10-21', '09:00:00'),
        pedido('2026-10-21', '14:30:00', {
          paymentMethod: 'DINHEIRO',
          paymentType: 'CONTINGENCY',
          refundId: '',
        }),
      ],
    });
    fetchSpy = vi.fn<typeof fetch>(api.fetch);
    const deps = { fetch: fetchSpy, esperar: async () => {}, ahora: () => AHORA, token: () => 'tk' };
    __reiniciarParaPruebas(deps);
    __reiniciarOrdenesParaPruebas(deps);
  });

  it('sin acceso a Sucursales: 403 sin leer la API', async () => {
    sesion.ok = false;
    expect((await llamar('?fecha=2026-10-21')).status).toBe(403);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('solo las sucursales del usuario; otra sucursal o un tablero de ciudad: 404 sin leer la API', async () => {
    expect((await llamar('?fecha=2026-10-21&sucursal=477')).status).toBe(404);
    expect((await llamar('?fecha=2026-10-21&ciudad=guadalajara')).status).toBe(404);
    sesion.companias = [];
    expect((await llamar('?fecha=2026-10-21')).status).toBe(404);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it.each([
    ['?fecha=2026-10-32', 400],
    ['?fecha=2026-10-23', 400],
    ['?fecha=2026-10-21&desde=14:00&hasta=13:00', 400],
    ['?fecha=2026-10-21&desde=25:00', 400],
    ['?fecha=2026-10-21&forma=<x>', 400],
    ['?fecha=2026-10-21&pagina=0', 400],
    ['?fecha=2026-10-21&hastaId=x', 400],
    ['?fecha=2026-10-21&forma=Sin%20dato', 200],
  ])('%s → %i', async (q, status) => {
    expect((await llamar(q)).status).toBe(status);
  });

  it('día y horario: órdenes con detalle, opciones y lectura; caché sin volver a la API; sin refundId de tarjeta', async () => {
    const r = await llamar('?fecha=2026-10-21&desde=14:00&hasta=16:40');
    expect(r.status).toBe(200);
    expect(r.headers.get('cache-control')).toBe('private, no-store');
    const d = (await r.json()) as RespuestaOrdenes;
    expect(d).toMatchObject({ fecha: '2026-10-21', desde: '14:00', hasta: '16:40', total: 1 });
    expect(d.lectura).toEqual({ sucursales: 1, incompletas: [], conError: [] });
    expect(d.ordenes[0]).toMatchObject({
      hora: '14:30:00',
      formaPago: 'CONTINGENCY - MONEY',
      productos: 2,
      personalizaciones: 2,
    });
    expect(d.sucursales).toEqual([{ companyId: 612, nombre: expect.stringContaining('Juárez') }]);
    const llamadas = fetchSpy.mock.calls.length;
    const todo = (await (await llamar('?fecha=2026-10-21&todo=1')).json()) as RespuestaOrdenes;
    expect(todo.ordenes).toHaveLength(2);
    expect(fetchSpy.mock.calls.length).toBe(llamadas);
    expect(JSON.stringify(todo)).not.toContain('uuid-sintetico');
  });

  it('un registro inválido de la API se excluye y marca la sucursal como incompleta, sin tumbar la vista', async () => {
    const api = apiFalsa({
      '2026-10-21': [
        pedido('2026-10-21', '09:00:00'),
        { ...pedido('2026-10-21', '10:00:00'), items: null } as unknown as ReturnType<typeof pedido>,
      ],
    });
    const deps = { fetch: api.fetch, esperar: async () => {}, ahora: () => AHORA, token: () => 'tk' };
    __reiniciarParaPruebas(deps);
    __reiniciarOrdenesParaPruebas(deps);
    const r = await llamar('?fecha=2026-10-21');
    expect(r.status).toBe(200);
    const d = (await r.json()) as RespuestaOrdenes;
    expect(d.total).toBe(1);
    expect(d.lectura.incompletas).toEqual([expect.stringContaining('Juárez')]);
  });
});
