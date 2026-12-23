import { beforeEach, describe, expect, it, vi } from 'vitest';

// Sesión del Tablero de México (accesoSucursales): módulo Sucursales y sus sucursales asignadas.
const sesion = vi.hoisted(() => ({
  ok: true,
  companias: [612] as number[],
  // Lo que devuelve sucursales_rappi_portal con la sesión del usuario (null = error de la RPC).
  rappi: { tiendas: [], pedidos: [] } as unknown,
  rpc: [] as { fn: string; args: Record<string, unknown> }[],
}));
vi.mock('server-only', () => ({}));
vi.mock('../../lib/supabase/sesion', () => ({
  accesoSucursales: async () =>
    sesion.ok
      ? {
          ok: true,
          db: {
            rpc: async (fn: string, args: Record<string, unknown>) => {
              sesion.rpc.push({ fn, args });
              return sesion.rappi === null
                ? { data: null, error: { message: 'x' } }
                : { data: sesion.rappi, error: null };
            },
          },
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
  ordenesRappi,
  paginarOrdenes,
  POR_PAGINA_ORDENES,
  POR_TANDA_EXCEL,
  type RegistroPos,
  type RespuestaOrdenes,
  type SucursalOrdenes,
} from '../../lib/sucursales/ordenes';
import { sucursalesConfiguradas } from '../../lib/sucursales/config';
import { FUENTES, hojasOrdenes } from '../../components/sucursales/ordenes-excel';
import { apiFalsa, pedido } from './sucursales-fixtures';
import type { PedidoRappi } from '../../lib/sucursales/rappi-portal';

const rappi = (p: Partial<PedidoRappi> & { id: string }): PedidoRappi => ({
  tienda: 'T1',
  creado: '2026-12-14 15:00:00',
  fecha: '2026-12-14',
  estado: 'finished',
  estado_nombre: 'Terminada',
  en_disputa: false,
  estado_disputa: null,
  metodo_pago: 'cc',
  bruto: 100,
  descuento_aliado: 30,
  descuento_venta: 20,
  estado_anterior: null,
  revisar: false,
  cambios: 0,
  productos: [
    {
      nombre: 'Producto de prueba',
      unidades: 1,
      precio: 100,
      opciones: [{ categoria: 'Extras', descripcion: 'Extra de prueba', precio: 10, unidades: 1 }],
    },
  ],
  ...p,
});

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
  lookerStoreId: 477,
  tiendasRappi: [
    { id: 'T1', canal: 'normal' },
    { id: 'T2', canal: 'turbo' },
  ],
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

  it('saldo de la app: voucher = cobrado − netAmout; lo que el POS cobra como RAPPI no se cuenta (viene del portal)', () => {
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
    expect(os.find((o) => o.id === 9)).toBeUndefined();
    expect(de(8)).toMatchObject({ fuente: 'POS', canal: null, descuentoRappiCent: 0 });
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
          lookerStoreId: 382,
          tiendasRappi: [],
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

describe('ordenesRappi: pedidos del portal de Rappi', () => {
  const s = {
    companyId: 612,
    lookerStoreId: 477,
    nombre: 'The Coffee Cd. Juárez',
    ciudad: 'Ciudad Juárez',
    zona: 'America/Mexico_City',
  };
  it('venta neta = bruto − descuento de la tienda; Pro Rewards aparte; canal Turbo; cancelados y otro día fuera', () => {
    const os = ordenesRappi(
      s,
      [
        { id: 'T1', canal: 'normal' },
        { id: 'T2', canal: 'turbo' },
      ],
      [
        rappi({ id: '1000000001' }),
        rappi({ id: '1000000002', tienda: 'T2', descuento_aliado: 0, descuento_venta: 0 }),
        rappi({ id: '1000000003', estado: 'canceled_by_user' }),
        rappi({ id: '1000000004', creado: '2026-12-13 23:00:00', fecha: '2026-12-13' }),
      ],
      '2026-12-14',
    );
    expect(os.map((o) => o.id)).toEqual([1000000001, 1000000002]);
    expect(os[0]).toMatchObject({
      fuente: 'Portal de Rappi',
      canal: 'Rappi',
      formaPago: 'RAPPI',
      origen: 'rappi',
      hora: '15:00:00',
      listaCent: 10000,
      descuentoCent: 2000,
      cobradoCent: 8000,
      porCobrarCent: 8000,
      voucherCent: 0,
      descuentoRappiCent: 1000,
      fuenteLista: 'portal de Rappi',
      numeroPedidoRappi: '1000000001',
      storeId: 477,
      idRappi: 'T1',
      productos: 1,
      personalizaciones: 1,
    });
    // Σ importe de las líneas = venta neta; lista de las líneas = bruto.
    expect(os[0].lineas.reduce((t, l) => t + l.importeCent, 0)).toBe(8000);
    expect(os[0].lineas.reduce((t, l) => t + (l.listaCent ?? 0), 0)).toBe(10000);
    expect(os[0].lineas[1]).toMatchObject({ tipo: 'personalización', de: os[0].lineas[0].nombre });
    expect(os[1]).toMatchObject({ canal: 'Rappi Turbo', idRappi: 'T2', cobradoCent: 10000 });
    expect(os[1].formaPago).toBe('RAPPI TURBO');
  });

  it('fuera de la hora del centro, la hora se pasa a la zona de la sucursal (puede cambiar de día)', () => {
    const tj = { ...s, zona: 'America/Tijuana' };
    const os = ordenesRappi(
      tj,
      [],
      [rappi({ id: '1000000005', creado: '2026-12-15 00:30:00', fecha: '2026-12-15' })],
      '2026-12-14',
    );
    expect(os).toHaveLength(1);
    expect(os[0]).toMatchObject({ fecha: '2026-12-14', hora: '22:30:00' });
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
    const f = paginarOrdenes(muchas, { sucursal: [477], forma: null, pagina: 9, todo: false });
    expect(f).toMatchObject({ total: 1, pagina: 1, paginas: 1 });
    expect(f.formas).toHaveLength(2);
    expect(
      paginarOrdenes(muchas, { sucursal: null, forma: ['CONTINGENCY - MONEY'], pagina: 1, todo: false })
        .total,
    ).toBe(1);
    // Varias a la vez: sucursales y formas de pago.
    expect(paginarOrdenes(muchas, { sucursal: [612, 477], forma: null, pagina: 1, todo: false }).total).toBe(
      61,
    );
    expect(
      paginarOrdenes(muchas, {
        sucursal: null,
        forma: ['CONTINGENCY - MONEY', 'TABLET - CARD'],
        pagina: 1,
        todo: false,
      }).total,
    ).toBe(61);
    expect(
      paginarOrdenes(muchas, { sucursal: [612], forma: ['CONTINGENCY - MONEY'], pagina: 1, todo: false })
        .total,
    ).toBe(0);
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

  it('el ancla del portal de Rappi es aparte (su número de pedido es otra serie)', () => {
    const s0 = {
      companyId: 612,
      lookerStoreId: 477,
      nombre: 'The Coffee Cd. Juárez',
      ciudad: 'Ciudad Juárez',
      zona: 'America/Mexico_City',
    };
    const todas = [
      ...armarOrdenes([
        sucursal([reg({ id: 50, items: [linea('A', 1)] }), reg({ id: 60, items: [linea('A', 1)] })]),
      ]),
      ...ordenesRappi(s0, [], [rappi({ id: '1000000001' }), rappi({ id: '1000000009' })], '2026-12-14'),
    ];
    const p = paginarOrdenes(todas, { sucursal: null, forma: null, pagina: 1, todo: true });
    expect(p).toMatchObject({ hastaId: 60, hastaRappi: 1000000009, total: 4 });
    const anclada = paginarOrdenes(todas, {
      sucursal: null,
      forma: null,
      pagina: 1,
      todo: true,
      hastaId: 50,
      hastaRappi: 1000000001,
    });
    expect(anclada.ordenes.map((o) => o.id).sort()).toEqual([1000000001, 50].sort());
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
      'ID de Rappi': 'T1',
      'Forma de pago': 'TABLET - CARD',
      'Total de lista (MXN)': 103,
      'Descuento (MXN)': 9,
      'Consumo (comer aquí / para llevar)': 'No viene en la API del POS',
      'Propina (MXN)': 'No viene en la API del POS',
      'Nombre del voucher': 'No viene en la API del POS',
    });
    // El número de tienda va en las tres hojas, también en Rappi.
    expect([hojas[1].filas[0]['Store ID'], hojas[2].filas[0]['Store ID']]).toEqual([477, 477]);
    expect(hojas[1].filas[0]['ID de Rappi']).toBe('T1');
    expect(hojas[2].filas[0]).toMatchObject({ 'ID de Rappi': 'T1', 'ID de Rappi Turbo': 'T2' });
    // Sin tienda en Rappi va vacío; si no se pudo leer, se dice (no parece que no tenga).
    const con = (tiendasRappi: SucursalOrdenes['tiendasRappi']) =>
      hojasOrdenes(armarOrdenes([{ ...sucursal([reg({ id: 2 })]), tiendasRappi }]))[0].filas[0]['ID de Rappi'];
    expect([con([]), con(null)]).toEqual([null, 'No se pudo leer']);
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
    Object.assign(sesion, { ok: true, companias: [612], rappi: { tiendas: [], pedidos: [] }, rpc: [] });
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
    expect((await llamar('?fecha=2026-10-21&sucursal=612,477')).status).toBe(404);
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

  it('Rappi del portal con la sesión del usuario (con caché); si falla, la sucursal sale incompleta', async () => {
    sesion.rappi = {
      tiendas: [{ id: 'T2', nombre: 'Turbo', canal: 'turbo' }],
      pedidos: [
        rappi({ id: '1000000077', tienda: 'T2', creado: '2026-10-21 15:00:00', fecha: '2026-10-21' }),
      ],
    };
    const d = (await (await llamar('?fecha=2026-10-21')).json()) as RespuestaOrdenes;
    expect(d.total).toBe(3);
    expect(d.formas).toContain('RAPPI TURBO');
    expect(d.ordenes.find((o) => o.fuente === 'Portal de Rappi')).toMatchObject({
      id: 1000000077,
      canal: 'Rappi Turbo',
      idRappi: 'T2',
      sucursal: expect.stringContaining('Juárez'),
    });
    // Los del POS llevan las tiendas de Rappi de su sucursal.
    expect(d.ordenes.find((o) => o.fuente === 'POS')).toMatchObject({
      idRappi: 'T2',
      tiendasRappi: [{ id: 'T2', canal: 'turbo' }],
    });
    expect(sesion.rpc).toHaveLength(1);
    expect(sesion.rpc[0]).toMatchObject({ fn: 'sucursales_rappi_portal', args: { p_company: 612 } });
    const soloTurbo = (await (
      await llamar('?fecha=2026-10-21&forma=RAPPI%20TURBO')
    ).json()) as RespuestaOrdenes;
    expect(soloTurbo.total).toBe(1);
    const varias = (await (
      await llamar('?fecha=2026-10-21&forma=RAPPI,RAPPI%20TURBO,CONTINGENCY%20-%20MONEY&sucursal=612')
    ).json()) as RespuestaOrdenes;
    expect(varias.total).toBe(2);
    expect(sesion.rpc).toHaveLength(1);

    __reiniciarOrdenesParaPruebas({
      fetch: fetchSpy,
      esperar: async () => {},
      ahora: () => AHORA,
      token: () => 'tk',
    });
    sesion.rappi = null;
    const e = (await (await llamar('?fecha=2026-10-21')).json()) as RespuestaOrdenes;
    expect(e.total).toBe(2);
    expect(e.ordenes[0]).toMatchObject({ idRappi: null, tiendasRappi: null });
    expect(e.lectura.incompletas).toEqual([expect.stringMatching(/Juárez \(Rappi\)$/)]);
  });

  it('solo=1 lee únicamente las sucursales elegidas; sin él, todas; y nunca una ajena', async () => {
    sesion.companias = [612, 477];
    const leidas = () =>
      new Set(
        fetchSpy.mock.calls.flatMap(([u]) => /\/order\/company\/(\d+)/.exec(String(u))?.[1] ?? []),
      );
    const d = (await (await llamar('?fecha=2026-10-21&sucursal=612&solo=1')).json()) as RespuestaOrdenes;
    expect(d.total).toBe(2);
    expect(d.lectura.sucursales).toBe(1);
    expect(leidas()).toEqual(new Set(['612']));
    expect(sesion.rpc.map((x) => x.args.p_company)).toEqual([612]);
    await llamar('?fecha=2026-10-21&sucursal=612');
    expect(leidas()).toEqual(new Set(['612', '477']));
    expect((await llamar('?fecha=2026-10-21&sucursal=513&solo=1')).status).toBe(404);
  });

  it('si el navegador corta la petición, las sucursales en espera ya no se leen y la consulta nueva sale completa', async () => {
    const ids = sucursalesConfiguradas.slice(0, 20).map((s) => s.companyId);
    sesion.companias = ids;
    const compuertas: (() => void)[] = [];
    let abierto = false;
    fetchSpy = vi.fn<typeof fetch>(async (u) => {
      if (String(u).includes('/company/list/all'))
        return Response.json(
          sucursalesConfiguradas.map((s) => ({ id: s.companyId, name: s.nombre, lookerStoreId: s.lookerStoreId })),
        );
      if (!abierto) await new Promise<void>((r) => compuertas.push(r));
      return Response.json({ currentPage: 1, totalItems: 0, totalPages: 0, data: [] });
    });
    const deps = { fetch: fetchSpy, esperar: async () => {}, ahora: () => AHORA, token: () => 'tk' };
    __reiniciarParaPruebas(deps);
    __reiniciarOrdenesParaPruebas(deps);
    const de = (fecha: string) =>
      fetchSpy.mock.calls.filter(([u]) => String(u).includes(`dateStart=${fecha}`)).length;
    const pedir = (q: string, signal?: AbortSignal) =>
      GET(new Request(`http://localhost/api/sucursales/ordenes?${q}`, { signal }));
    const corte = new AbortController();
    const abandonada = pedir('fecha=2026-10-21', corte.signal);
    // Otra persona pide una de esas mismas sucursales y no la corta: esa sí se lee.
    const ultima = ids[ids.length - 1];
    const otra = pedir(`fecha=2026-10-21&sucursal=${ultima}&solo=1`);
    await vi.waitFor(() => expect(compuertas.length).toBe(4));
    corte.abort();
    const nueva = pedir('fecha=2026-10-20');
    abierto = true;
    compuertas.forEach((f) => f());
    const d = (await (await nueva).json()) as RespuestaOrdenes;
    expect(d.lectura.conError).toEqual([]);
    expect(de('2026-10-20')).toBe(20);
    expect(((await (await otra).json()) as RespuestaOrdenes).lectura.conError).toEqual([]);
    await abandonada;
    // Las 6 que ya tenían lugar y la que esperaba la otra persona.
    expect(de('2026-10-21')).toBe(7);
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
