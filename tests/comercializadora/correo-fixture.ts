import type { DatosCorreo } from '@/lib/comercializadora/alertaStockCorreo';
import type { DatosQuePedir } from '@/lib/comercializadora/quepedir';

export type ArticuloPrueba = {
  sku: string; nombre?: string; marca?: string | null; proveedor?: string | null; inventario?: number; fisico?: number | null;
  venta?: number; pedir?: number; camino?: number; llega?: string; atrasada?: boolean;
};
export const HOY = '2026-11-30';

/** Datos del correo (los de Qué pedir) a partir de unos cuantos artículos. */
export function datosCorreo(arts: ArticuloPrueba[], o: Partial<Omit<DatosCorreo, 'datos'>> = {}): DatosCorreo {
  const datos = {
    catalogo: arts.map((a) => ({
      sku: a.sku, nombre: a.nombre ?? `Artículo ${a.sku}`, estatus: 'Compra Recurrente', zoho_stock: a.inventario ?? 100,
      zoho_disponible_venta: a.inventario ?? 100, zoho_stock_fisico: a.fisico === undefined ? 100 : a.fisico, zoho_sync_at: '2026-11-30T12:00:00Z',
      saldo_cedis: 0, saldo_yulius: 0, costo_unitario: 10, zoho_vendor_id: a.proveedor === null ? null : 'v', zoho_vendor_name: a.proveedor === undefined ? 'Prov A' : a.proveedor,
      modelo_negocio: a.marca === undefined ? 'The Coffee' : a.marca,
    })),
    minmax: arts.map((a) => ({ sku: a.sku, venta_diaria: a.venta ?? 5, lead_time: 3, kits_min: 0 })),
    compras: arts.filter((a) => a.pedir).map((a) => ({ sku: a.sku, fecha_oc: HOY, cantidad: a.pedir!, monto: a.pedir! * 10 })),
    camino: Object.fromEntries(arts.filter((a) => a.camino).map((a) => [a.sku, a.camino!])),
    llegadas: Object.fromEntries(arts.filter((a) => a.llega).map((a) => [a.sku, { fecha: a.llega!, estimada: false, atrasada: !!a.atrasada, mas: 0 }])),
    yulius: true,
    resumen: {},
  } as DatosQuePedir;
  return { datos, hoy: HOY, edadHoras: 1, ultimaSync: '2026-11-30T12:30:00Z', maxEdadSyncHoras: 2, ...o };
}
