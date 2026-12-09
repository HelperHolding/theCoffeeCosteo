// lib/comercializadora/alertaStockDatos.ts
import 'server-only';
import { leerCatalogoVigente } from '@/lib/comercializadora/catalogoVigente';
import { com, leerTodoCom } from '@/lib/comercializadora/consultas';
import {
  filasInventario,
  ventaDiaria30,
  type ArticuloInventario,
  type MinMaxInventario,
} from '@/lib/comercializadora/inventario';
import { enCamino, FILTRO_QUE_PEDIR, leadTimePorSku, llegadaEnCamino } from '@/lib/comercializadora/quepedir';
import { memoMotor, motorPlan } from '@/lib/comercializadora/motor';
import { hoyCdmx } from '@/lib/comercializadora/fechas';
import type { LineaOcZoho } from '@/lib/comercializadora/tipos';
import { alertaStock, type AlertaStock } from './alertaStock';

export type DatosAlerta = {
  alerta: AlertaStock;
  ultimaSync: string | null;
  maxEdadSyncHoras: number;
  sinMinimos: boolean;
  ventaPlan: string | null;
  hoy: string;
};

/** Las mismas lecturas que la pantalla de Inventario (sin comprometido, kits ni autorizadores, que la alerta no usa). */
export async function leerAlertaStock(db: unknown): Promise<DatosAlerta> {
  const hoy = hoyCdmx();
  const motor = motorPlan(db as Parameters<typeof motorPlan>[0]);
  const [catalogo, minmax, lineas, sync, config, leadTimes] = await Promise.all([
    leerCatalogoVigente<ArticuloInventario & { created_at?: string | null }>(
      db,
      'sku,nombre,categoria,estatus,zoho_stock,zoho_disponible_venta,zoho_stock_fisico,zoho_sync_at,saldo_cedis,saldo_yulius,yulius_actualizado_at,costo_unitario,zoho_vendor_id,zoho_vendor_name,zoho_lead_time,created_at',
    ),
    leerTodoCom<MinMaxInventario>(
      db,
      'com_minmax',
      'sku,minimo,maximo,minimo_manual,maximo_manual,venta_diaria',
      'sku',
    ),
    leerTodoCom<LineaOcZoho & { zoho_po_id: string }>(
      db,
      'com_zoho_oc_lineas',
      'zoho_po_id,po_number,sku,status,cantidad,cantidad_recibida,cantidad_facturada,fecha_oc,fecha_entrega',
      'zoho_po_id',
      (q) => q.order('sku'),
    ),
    com(db)
      .from('com_sync_log')
      .select('fin')
      .eq('proceso', 'zoho-sync')
      .eq('ok', true)
      .order('inicio', { ascending: false })
      .limit(1),
    com(db).from('com_plan_config').select('config').eq('id', 1).maybeSingle(),
    leerTodoCom<{ sku: string; dias: number | null }>(db, 'com_lead_times', 'sku,dias', 'sku'),
  ]);
  const cfg = config.data?.config ?? {};
  const llegadas = llegadaEnCamino(
    lineas,
    leadTimePorSku(catalogo, leadTimes, Number(cfg.compra?.lt_default) || 7),
    hoy,
    { sinBorradores: true },
  );
  const filas = filasInventario({
    catalogo,
    minmax,
    ventas: [],
    lineas,
    llegadas,
    yulius: cfg.inv?.yulius !== false,
  });
  const m = await motor;
  const venta30 = m.ok
    ? memoMotor(m, 'venta30', () =>
        ventaDiaria30({
          cfg: m.cfg,
          hoy: m.R.hoy,
          catalogo: m.R.cat,
          mapa: m.R.map,
          pedidosApertura: m.R.pedAper,
          aperturas: m.R.aperturas,
          pedidos: m.R.pedidos,
        }),
      )
    : null;
  return {
    // Con contable, lo en camino sin facturadas ni borradores (FILTRO_QUE_PEDIR): las facturadas ya están en el contable.
    alerta: alertaStock(filas, venta30, hoy, {
      yulius: cfg.inv?.yulius !== false,
      caminoContable: enCamino(lineas, FILTRO_QUE_PEDIR),
      // Alta en el catálogo: un recurrente sin venta dado de alta hace poco sale en "Nuevos o sin venta" (2026-12-08).
      altas: Object.fromEntries(catalogo.map((c) => [c.sku, c.created_at ?? null])),
    }),
    ultimaSync: (sync.data?.[0]?.fin as string | undefined) ?? null,
    maxEdadSyncHoras: Number(cfg.auto?.max_edad_sync_horas) || 2,
    sinMinimos: minmax.length === 0,
    ventaPlan: m.ok ? null : m.error,
    hoy,
  };
}
