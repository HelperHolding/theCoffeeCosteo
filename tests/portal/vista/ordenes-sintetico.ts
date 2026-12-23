/**
 * Órdenes SINTÉTICAS del Tablero de México para el arnés visual (sin datos reales): la forma cruda de la API del POS,
 * armada con las mismas funciones que la ruta (armarOrdenes y paginarOrdenes), más pedidos sintéticos del portal de Rappi
 * (ordenesRappi) en las sucursales con portal.
 */
import type { ConfigSucursal } from '../../../lib/sucursales/config';
import type { PedidoRappi } from '../../../lib/sucursales/rappi-portal';
import type { TiendaRappi } from '../../../lib/sucursales/rappi-tiendas';
import {
  armarOrdenes,
  ordenarOrdenes,
  ordenesRappi,
  paginarOrdenes,
  type RegistroPos,
  type RespuestaOrdenes,
} from '../../../lib/sucursales/ordenes';

const BEBIDAS: [string, string, number][] = [
  ['4MIL', 'Matcha Iced Latte', 86],
  ['LAT', 'Latte', 72],
  ['TRUEW', 'True White', 72],
  ['SORA', 'Sora Iced Latte (Signature)', 84],
  ['CHAI', 'Chai Iced Latte', 86],
  ['FRAP', 'Gelato Frappé Matcha', 94],
];
const EXTRAS: [string, string, number][] = [
  ['LVG', 'Oatmilk', 13],
  ['TRADICAPP', 'Regular - 440ml', 0],
  ['GRANDE', 'Large - 600ml', 10],
  ['SHOT2', 'Double shot (36ml)', 12],
];
const COMIDA: [string, string, number][] = [
  ['BRO13', 'Brownie', 75],
  ['CROI', 'Hazelnut Cream Croissant', 60],
];
const PAGOS: [string, string, boolean][] = [
  ['CARTAO', 'CONTACTLESS_EMV', false],
  ['CARTAO', 'CONTACTLESS_EMV', false],
  ['CARTAO', 'EMV', false],
  ['DINHEIRO', 'CONTINGENCY', false],
  ['CARTAO', 'CONTINGENCY', false],
  ['VIRTUAL_WALLET', 'WALLET', true],
  ['WALLET_BALANCE', 'WALLET', true],
];

function azar(semilla: number) {
  let s = semilla >>> 0;
  return () => (s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32;
}

function registros(cfg: ConfigSucursal, fecha: string): RegistroPos[] {
  const r = azar(cfg.companyId * 31 + Number(fecha.replaceAll('-', '')));
  const n = 18 + Math.floor(r() * 30);
  return Array.from({ length: n }, (_, i) => {
    const seg = 7 * 3600 + Math.floor(r() * 14 * 3600);
    const hora = [seg / 3600, (seg % 3600) / 60, seg % 60]
      .map((x) => String(Math.floor(x)).padStart(2, '0'))
      .join(':');
    const [metodo, tipo, app] = PAGOS[Math.floor(r() * PAGOS.length)];
    const desc = r() < 0.08 ? 10 : 0;
    const items = Array.from({ length: 1 + Math.floor(r() * 3) }, () => {
      const comida = r() < 0.25;
      const [codigo, nombre, precio] = (comida ? COMIDA : BEBIDAS)[
        Math.floor(r() * (comida ? COMIDA : BEBIDAS).length)
      ];
      return {
        defaultCode: codigo,
        productName: nombre,
        amount: Math.round(precio * (1 - desc / 100) * 100) / 100,
        discount: desc,
        itemsCustom: comida
          ? []
          : EXTRAS.filter(() => r() < 0.45).map(([c, nm, p]) => ({
              defaultCode: c,
              productName: nm,
              amount: p,
              discount: 0,
            })),
      };
    });
    const bruto = items.reduce(
      (s, it) => s + it.amount + it.itemsCustom.reduce((t, c) => t + c.amount, 0),
      0,
    );
    const gross = Math.round(bruto * 100) / 100;
    return {
      id: (cfg.companyId * 1000 + i) * 1_000_000 + Number(fecha.slice(2).replaceAll('-', '')),
      companyId: cfg.companyId,
      lookerStoreId: cfg.lookerStoreId,
      createdAt: `${fecha}T${hora}.000Z`,
      fromSmartphone: app,
      grossAmount: gross,
      netAmout: metodo === 'WALLET_BALANCE' ? Math.round(gross * 0.9 * 100) / 100 : gross,
      discount: 0,
      paymentMethod: metodo,
      paymentType: tipo,
      percentageOfTransfer: app ? 94.5 : 100,
      refundId: null,
      items,
    };
  });
}

/** Todas con tienda normal y una de cada tres también con Turbo (ID inventados). */
export const tiendasDe = (cfg: ConfigSucursal): TiendaRappi[] =>
  cfg.rappiPortal
    ? [
        { id: `MX19300${10_000 + cfg.companyId}`, canal: 'normal' },
        ...(cfg.companyId % 3 === 0
          ? [{ id: `MX19307${10_000 + cfg.companyId}`, canal: 'turbo' as const }]
          : []),
      ]
    : [];

function pedidosRappi(cfg: ConfigSucursal, fecha: string): PedidoRappi[] {
  const r = azar(cfg.companyId * 17 + Number(fecha.replaceAll('-', '')));
  return Array.from({ length: Math.floor(r() * 9) }, (_, i) => {
    const seg = 9 * 3600 + Math.floor(r() * 12 * 3600);
    const hora = [seg / 3600, (seg % 3600) / 60, seg % 60]
      .map((x) => String(Math.floor(x)).padStart(2, '0'))
      .join(':');
    const productos = Array.from({ length: 1 + Math.floor(r() * 2) }, () => {
      const [, nombre, precio] = BEBIDAS[Math.floor(r() * BEBIDAS.length)];
      const extra = r() < 0.4;
      return {
        nombre,
        unidades: 1,
        precio: precio + 18 + (extra ? 13 : 0),
        opciones: extra ? [{ categoria: 'Leche', descripcion: 'Oatmilk', precio: 13, unidades: 1 }] : [],
      };
    });
    const bruto = productos.reduce((t, x) => t + x.precio, 0);
    const [normal, turbo] = tiendasDe(cfg);
    const tienda = r() < 0.25 && turbo ? turbo.id : normal.id;
    const desc = r() < 0.3 ? Math.round(bruto * 0.2) : 0;
    return {
      id: String(1_000_000_000 + Number(fecha.slice(8)) * 10_000_000 + cfg.companyId * 1000 + i),
      tienda,
      creado: `${fecha} ${hora}`,
      fecha,
      estado: r() < 0.06 ? 'canceled_by_user' : 'finished',
      estado_nombre: 'Terminada',
      en_disputa: false,
      estado_disputa: null,
      metodo_pago: 'cc',
      bruto,
      descuento_aliado: desc,
      descuento_venta: desc,
      estado_anterior: null,
      revisar: false,
      cambios: 0,
      productos,
    };
  });
}

export function ordenesSinteticas(sucursales: ConfigSucursal[], q: URLSearchParams): RespuestaOrdenes {
  const fecha = q.get('fecha') ?? '2026-12-14';
  const desde = q.get('desde') ?? '00:00';
  const hasta = q.get('hasta') ?? '23:59';
  const todas = armarOrdenes(
    sucursales.map((cfg) => ({
      companyId: cfg.companyId,
      lookerStoreId: cfg.lookerStoreId,
      nombre: cfg.nombre,
      ciudad: cfg.ciudad,
      tiendasRappi: tiendasDe(cfg),
      registros: registros(cfg, fecha),
    })),
    (r) => r.createdAt.slice(11, 19) >= `${desde}:00` && r.createdAt.slice(11, 19) <= `${hasta}:59`,
  );
  const portal = sucursales
    .filter((cfg) => cfg.rappiPortal)
    .flatMap((cfg) => ordenesRappi(cfg, tiendasDe(cfg), pedidosRappi(cfg, fecha), fecha))
    .filter((o) => o.hora >= `${desde}:00` && o.hora <= `${hasta}:59`);
  todas.push(...portal);
  ordenarOrdenes(todas);
  const lista = (k: string) => {
    const v = (q.get(k) ?? '').split(',').filter(Boolean);
    return v.length ? v : null;
  };
  return {
    fecha,
    desde,
    hasta,
    ...paginarOrdenes(todas, {
      sucursal: lista('sucursal')?.map(Number) ?? null,
      forma: lista('forma'),
      pagina: Number(q.get('pagina') ?? '1'),
      todo: q.get('todo') === '1',
      hastaId: q.get('hastaId') ? Number(q.get('hastaId')) : null,
      hastaRappi: q.get('hastaRappi') ? Number(q.get('hastaRappi')) : null,
    }),
    lectura: { sucursales: sucursales.length, incompletas: [], conError: [] },
  };
}
