import 'server-only';
import { z } from 'zod';
import { CacheTtl } from './cache';
import { VERSION_DATOS, type ConfigSucursal } from './config';
import { hoyLocal, verificarIdentidad } from './datos';
import { dependenciasReales, leerPedidos, mensajeError, type Dependencias } from './proveedor';
import { PedidoApi } from './normalizar';
import {
  armarOrdenes,
  paginarOrdenes,
  type RegistroPos,
  type RespuestaOrdenes,
  type SucursalOrdenes,
} from './ordenes';
import { diasEntre } from './tiempo';

/**
 * Órdenes del Tablero de México: los pedidos crudos de la API de un día por sucursal, tal como los manda el POS (sin
 * prorratear el saldo de la app), para armar el formato del Excel de Finanzas. Un día por entrada de caché y por
 * sucursal (87 sucursales × 4 días), solo con los campos que se usan. Solo se llama después de autorizar al usuario.
 */
interface DiaCrudo {
  estado: 'completa' | 'parcial' | 'error';
  aviso: string | null;
  registros: RegistroPos[];
}

let deps: Dependencias = dependenciasReales;
const dias = new CacheTtl<DiaCrudo>(350);

/** Lo que manda la API por orden, validado (un registro inválido se excluye, nunca tumba la vista). */
const Registro = PedidoApi.extend({
  lookerStoreId: z.number().int().nullish(),
  percentageOfTransfer: z.number().nullish(),
});

/** Solo para pruebas. */
export function __reiniciarOrdenesParaPruebas(d: Dependencias = dependenciasReales) {
  deps = d;
  dias.limpiar();
}

/** Mismos TTL que las lecturas de Sucursales: hoy 45 s; ≤ 3 días 10 min; más viejo 6 h; parcial o error 15 s. */
function ttl(cfg: ConfigSucursal, fecha: string, d: DiaCrudo) {
  if (d.estado !== 'completa') return 15_000;
  const hoy = hoyLocal(cfg).fecha;
  if (fecha >= hoy) return 45_000;
  return diasEntre(fecha, hoy) <= 3 ? 600_000 : 21_600_000;
}

function leerDia(cfg: ConfigSucursal, fecha: string): Promise<DiaCrudo> {
  return dias.obtener(
    [VERSION_DATOS, 'ordenes', cfg.companyId, fecha].join('|'),
    async () => {
      const identidad = await verificarIdentidad(cfg);
      if (identidad) return { estado: 'error', aviso: mensajeError[identidad], registros: [] };
      const r = await leerPedidos(cfg.companyId, fecha, fecha, deps);
      if (r.paginas === 0 && r.errores.length)
        return { estado: 'error', aviso: mensajeError[r.errores[0].codigo], registros: [] };
      const registros: RegistroPos[] = [];
      let invalidos = 0;
      for (const x of r.registros) {
        const v = Registro.safeParse(x);
        // Solo las del día pedido (la API filtra por la fecha de createdAt) y de esta sucursal.
        if (!v.success || v.data.companyId !== cfg.companyId || !v.data.createdAt.startsWith(`${fecha}T`)) {
          if (!v.success) invalidos++;
          continue;
        }
        const d = v.data;
        // Sin el refundId de los pagos con tarjeta (UUID de transacción): solo el número de orden de Rappi.
        const refundId =
          d.paymentMethod === 'RAPPI' && typeof d.refundId === 'string' && /^\d{10}$/.test(d.refundId)
            ? d.refundId
            : null;
        registros.push({ ...d, refundId });
      }
      return {
        estado: r.completo && !invalidos ? 'completa' : 'parcial',
        aviso: invalidos
          ? `${invalidos} órdenes con datos inválidos se excluyeron.`
          : r.errores.length
            ? mensajeError[r.errores[0].codigo]
            : null,
        registros,
      };
    },
    (d) => ttl(cfg, fecha, d),
  );
}

export interface ConsultaOrdenes {
  fecha: string;
  /** HH:MM, hora del POS de cada tienda (createdAt, como el Excel de Finanzas). */
  desde: string;
  hasta: string;
  sucursal: number | null;
  forma: string | null;
  pagina: number;
  todo: boolean;
  /** Excel: órdenes hasta este id (el de la primera tanda). */
  hastaId?: number | null;
}

export async function construirOrdenes(
  sucursales: ConfigSucursal[],
  c: ConsultaOrdenes,
): Promise<RespuestaOrdenes> {
  const leidas = await Promise.all(
    sucursales.map(async (cfg) => ({ cfg, dia: await leerDia(cfg, c.fecha) })),
  );
  const datos: SucursalOrdenes[] = leidas.map(({ cfg, dia }) => ({
    companyId: cfg.companyId,
    nombre: cfg.nombre,
    ciudad: cfg.ciudad,
    registros: dia.registros,
  }));
  const desde = `${c.desde}:00`;
  const hasta = `${c.hasta}:59`;
  const todas = armarOrdenes(datos, (r) => {
    const h = r.createdAt.slice(11, 19);
    return h >= desde && h <= hasta;
  });
  return {
    fecha: c.fecha,
    desde: c.desde,
    hasta: c.hasta,
    ...paginarOrdenes(todas, c),
    lectura: {
      sucursales: sucursales.length,
      incompletas: leidas.filter((x) => x.dia.estado === 'parcial').map((x) => x.cfg.nombre),
      conError: leidas.filter((x) => x.dia.estado === 'error').map((x) => x.cfg.nombre),
    },
  };
}
