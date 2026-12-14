/**
 * Órdenes SINTÉTICAS del Tablero de México para el arnés visual (sin datos reales): la forma cruda de la API del POS,
 * armada con las mismas funciones que la ruta (armarOrdenes y paginarOrdenes).
 */
import type { ConfigSucursal } from '../../../lib/sucursales/config';
import {
  armarOrdenes,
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
      id: cfg.companyId * 100_000 + i,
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

export function ordenesSinteticas(sucursales: ConfigSucursal[], q: URLSearchParams): RespuestaOrdenes {
  const fecha = q.get('fecha') ?? '2026-12-14';
  const desde = q.get('desde') ?? '00:00';
  const hasta = q.get('hasta') ?? '23:59';
  const todas = armarOrdenes(
    sucursales.map((cfg) => ({
      companyId: cfg.companyId,
      nombre: cfg.nombre,
      ciudad: cfg.ciudad,
      registros: registros(cfg, fecha),
    })),
    (r) => r.createdAt.slice(11, 19) >= `${desde}:00` && r.createdAt.slice(11, 19) <= `${hasta}:59`,
  );
  const s = q.get('sucursal');
  return {
    fecha,
    desde,
    hasta,
    ...paginarOrdenes(todas, {
      sucursal: s ? Number(s) : null,
      forma: q.get('forma') || null,
      pagina: Number(q.get('pagina') ?? '1'),
      todo: q.get('todo') === '1',
    }),
    lectura: { sucursales: sucursales.length, incompletas: [], conError: [] },
  };
}
