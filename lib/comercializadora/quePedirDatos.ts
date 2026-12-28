// lib/comercializadora/quePedirDatos.ts
// Lectura de Qué pedir, la misma para la pantalla y para el correo diario (pedido del usuario 2026-12-28).
import 'server-only';
import type { DatosCorreo } from './alertaStockCorreo';
import { leerCatalogoVigente } from './catalogoVigente';
import { com, edadHoras, leerTodoCom, ultimaProyeccion } from './consultas';
import { hoyCdmx } from './fechas';
import {
  enCamino,
  FILTRO_QUE_PEDIR,
  leadTimePorSku,
  llegadaEnCamino,
  ocsPorCerrar,
  type DatosQuePedir,
} from './quepedir';
import type { ArticuloCatalogo, CompraProyectada, LineaOcZoho, MinMax, ResumenProyeccion } from './tipos';

const COLUMNAS_CATALOGO =
  'sku,nombre,estatus,zoho_stock,zoho_disponible_venta,zoho_stock_fisico,zoho_sync_at,saldo_cedis,saldo_yulius,costo_unitario,zoho_vendor_id,zoho_vendor_name,zoho_lead_time,modelo_negocio';

/** Datos de Qué pedir de la proyección `resumen` (la última), y la configuración guardada. */
export async function leerQuePedir(
  db: unknown,
  resumen: ResumenProyeccion,
  hoy: string,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
): Promise<{ datos: DatosQuePedir; config: any }> {
  const [compras, minmax, catalogo, cfg, lineas, leadTimes] = await Promise.all([
    leerTodoCom<CompraProyectada>(
      db,
      'com_pago_proyectado',
      'id,sku,fecha_oc,cantidad,monto,adelanto_cierre,cierre_tarde,cierre_id,adelanto_minimo,bajo_minimo',
      'id',
      (q) => q.eq('calculado_at', resumen.calculado_at!).eq('tipo', 'proyectado'),
    ),
    leerTodoCom<MinMax>(db, 'com_minmax', 'sku,venta_diaria,lead_time,kits_min', 'sku'),
    // Estatus vigente de Zoho (2026-12-03): Qué pedir deja fuera los inactivos. Sin la migración, sin zoho_estatus.
    leerCatalogoVigente<ArticuloCatalogo>(db, COLUMNAS_CATALOGO),
    com(db).from('com_plan_config').select('config').eq('id', 1).maybeSingle(),
    leerTodoCom<LineaOcZoho & { zoho_po_id: string }>(
      db,
      'com_zoho_oc_lineas',
      'zoho_po_id,po_number,sku,status,cantidad,cantidad_recibida,cantidad_facturada,fecha_oc,fecha_entrega',
      'zoho_po_id',
      (q) => q.order('sku'),
    ),
    leerTodoCom<{ sku: string; dias: number | null }>(db, 'com_lead_times', 'sku,dias', 'sku'),
  ]);
  const config = cfg.data?.config ?? {};
  return {
    config,
    datos: {
      catalogo,
      minmax,
      compras,
      camino: enCamino(lineas, FILTRO_QUE_PEDIR),
      // OCs facturadas por completo que siguen abiertas en Zoho: no son en camino, se avisan aparte (2026-12-07).
      porCerrar: ocsPorCerrar(lineas),
      llegadas: llegadaEnCamino(
        lineas,
        leadTimePorSku(catalogo, leadTimes, Number(config.compra?.lt_default) || 7),
        hoy,
        FILTRO_QUE_PEDIR,
      ),
      yulius: config.inv?.yulius !== false,
      resumen,
    },
  };
}

/** Lo que lleva el correo diario: Qué pedir de hoy y la edad del último sync de Zoho. Sin proyección, lanza (la corrida queda fallida). */
export async function leerCorreoStock(db: unknown): Promise<DatosCorreo> {
  const hoy = hoyCdmx();
  const proy = await ultimaProyeccion(db);
  if (!proy) throw new Error('Todavía no hay proyección de compras.');
  const [{ datos, config }, sync] = await Promise.all([
    leerQuePedir(db, proy.resumen, hoy),
    com(db)
      .from('com_sync_log')
      .select('fin')
      .eq('proceso', 'zoho-sync')
      .eq('ok', true)
      .order('inicio', { ascending: false })
      .limit(1),
  ]);
  return {
    datos,
    hoy,
    edadHoras: edadHoras(proy.resumen.calculado_at!),
    ultimaSync: (sync.data?.[0]?.fin as string | undefined) ?? null,
    maxEdadSyncHoras: Number(config.auto?.max_edad_sync_horas) || 2,
  };
}
