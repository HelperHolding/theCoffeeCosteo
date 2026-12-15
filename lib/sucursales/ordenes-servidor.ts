import 'server-only';
import { z } from 'zod';
import type { servidor } from '../supabase/servidor';
import { CacheTtl, semaforo } from './cache';
import { VERSION_DATOS, type ConfigSucursal } from './config';
import { hoyLocal, verificarIdentidad } from './datos';
import { dependenciasReales, leerPedidos, mensajeError, type Dependencias } from './proveedor';
import { PedidoApi } from './normalizar';
import {
  armarOrdenes,
  ordenarOrdenes,
  ordenesRappi,
  paginarOrdenes,
  type Orden,
  type RegistroPos,
  type RespuestaOrdenes,
  type SucursalOrdenes,
} from './ordenes';
import type { RpcRappiPortal } from './rappi-portal';
import { mismaHoraQueRappi } from './rappi-pos';
import { diasEntre, sumarDias } from './tiempo';

type Db = Awaited<ReturnType<typeof servidor>>;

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

/** Rappi del portal de un día por sucursal, ya como órdenes (sin filtrar por horario). */
interface DiaRappi {
  estado: 'completa' | 'error';
  ordenes: Orden[];
}
const diasRappi = new CacheTtl<DiaRappi>(350);
// Un día sin caché pide el portal de ~76 sucursales: de 8 en 8 para no saturar la base.
const limitarRappi = semaforo(8);

/** Lo que manda la API por orden, validado (un registro inválido se excluye, nunca tumba la vista). */
const Registro = PedidoApi.extend({
  lookerStoreId: z.number().int().nullish(),
  percentageOfTransfer: z.number().nullish(),
});

/** Solo para pruebas. */
export function __reiniciarOrdenesParaPruebas(d: Dependencias = dependenciasReales) {
  deps = d;
  dias.limpiar();
  diasRappi.limpiar();
}

/** Mismos TTL que las lecturas de Sucursales: hoy 45 s; ≤ 3 días 10 min; más viejo 6 h; parcial o error 15 s. */
function ttl(cfg: ConfigSucursal, fecha: string, d: { estado: string }) {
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

/**
 * Pedidos del portal de Rappi de un día, leídos con la sesión del usuario (sucursales_rappi_portal revisa su acceso a la
 * sucursal, igual que Ventas). Fuera de la hora del centro se lee un día de más a cada lado y se filtra ya convertido.
 */
function leerRappi(db: Db, cfg: ConfigSucursal, fecha: string): Promise<DiaRappi> {
  return diasRappi.obtener(
    [VERSION_DATOS, 'ordenes-rappi', cfg.companyId, fecha].join('|'),
    async () => {
      const otraZona = !mismaHoraQueRappi(cfg.zona, fecha);
      const r = await limitarRappi(async () =>
        db.rpc('sucursales_rappi_portal', {
          p_company: cfg.companyId,
          p_desde: otraZona ? sumarDias(fecha, -1) : fecha,
          p_hasta: otraZona ? sumarDias(fecha, 1) : fecha,
        }),
      );
      if (r.error || !r.data) return { estado: 'error', ordenes: [] };
      const d = r.data as unknown as RpcRappiPortal;
      return { estado: 'completa', ordenes: ordenesRappi(cfg, d.tiendas ?? [], d.pedidos ?? [], fecha) };
    },
    (d) => ttl(cfg, fecha, d),
  );
}

export interface ConsultaOrdenes {
  fecha: string;
  /** HH:MM, hora del POS de cada tienda (createdAt, como el Excel de Finanzas). */
  desde: string;
  hasta: string;
  /** Sucursales elegidas (null = todas). */
  sucursal: number[] | null;
  /** Formas de pago elegidas (null = todas). */
  forma: string[] | null;
  pagina: number;
  todo: boolean;
  /** Excel: órdenes hasta este id (el de la primera tanda). */
  hastaId?: number | null;
  /** Excel: pedidos del portal de Rappi hasta este número (el de la primera tanda). */
  hastaRappi?: number | null;
}

export async function construirOrdenes(
  sucursales: ConfigSucursal[],
  c: ConsultaOrdenes,
  db: Db,
): Promise<RespuestaOrdenes> {
  const [leidas, rappi] = await Promise.all([
    Promise.all(sucursales.map(async (cfg) => ({ cfg, dia: await leerDia(cfg, c.fecha) }))),
    Promise.all(
      sucursales
        .filter((cfg) => cfg.rappiPortal)
        .map(async (cfg) => ({ cfg, dia: await leerRappi(db, cfg, c.fecha) })),
    ),
  ]);
  const datos: SucursalOrdenes[] = leidas.map(({ cfg, dia }) => ({
    companyId: cfg.companyId,
    nombre: cfg.nombre,
    ciudad: cfg.ciudad,
    registros: dia.registros,
  }));
  const desde = `${c.desde}:00`;
  const hasta = `${c.hasta}:59`;
  const pos = armarOrdenes(datos, (r) => {
    const h = r.createdAt.slice(11, 19);
    return h >= desde && h <= hasta;
  });
  const delPortal = rappi.flatMap((x) => x.dia.ordenes).filter((o) => o.hora >= desde && o.hora <= hasta);
  const todas = delPortal.length ? ordenarOrdenes([...pos, ...delPortal]) : pos;
  return {
    fecha: c.fecha,
    desde: c.desde,
    hasta: c.hasta,
    ...paginarOrdenes(todas, c),
    lectura: {
      sucursales: sucursales.length,
      incompletas: [
        ...leidas.filter((x) => x.dia.estado === 'parcial').map((x) => x.cfg.nombre),
        ...rappi.filter((x) => x.dia.estado === 'error').map((x) => `${x.cfg.nombre} (Rappi)`),
      ],
      conError: leidas.filter((x) => x.dia.estado === 'error').map((x) => x.cfg.nombre),
    },
  };
}
