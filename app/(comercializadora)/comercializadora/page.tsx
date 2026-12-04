import { Encabezado, Vacio } from '@/components/portal/piezas';
import { QuePedir } from '@/components/comercializadora/que-pedir';
import { sesionComercializadora } from '@/lib/supabase/sesion';
import {
  cierresVigentes,
  com,
  edadHoras,
  leerTodoCom,
  ultimaProyeccion,
} from '@/lib/comercializadora/consultas';
import { enCamino, FILTRO_QUE_PEDIR, leadTimePorSku, llegadaEnCamino } from '@/lib/comercializadora/quepedir';
import { hoyCdmx } from '@/lib/comercializadora/fechas';
import type { ArticuloCatalogo, CompraProyectada, LineaOcZoho, MinMax } from '@/lib/comercializadora/tipos';

const COLUMNAS_CATALOGO =
  'sku,nombre,estatus,zoho_stock,zoho_stock_fisico,zoho_sync_at,saldo_cedis,saldo_yulius,costo_unitario,zoho_vendor_id,zoho_vendor_name,zoho_lead_time';

export default async function QuePedirPagina() {
  const { db } = await sesionComercializadora();
  const hoy = hoyCdmx();
  const proy = await ultimaProyeccion(db);
  const encabezado = (
    <Encabezado
      area="Comercializadora"
      titulo="Qué pedir"
      descripcion="Compras que propone la simulación diaria para cada artículo."
    />
  );
  if (!proy)
    return (
      <>
        {encabezado}
        <Vacio titulo="Todavía no hay proyección">
          Se calcula todos los días a las 06:30 (hora de Ciudad de México).
        </Vacio>
      </>
    );
  const calc = proy.resumen.calculado_at!;
  const [compras, minmax, catalogo, config, lineas, avisos, leadTimes] = await Promise.all([
    leerTodoCom<CompraProyectada>(
      db,
      'com_pago_proyectado',
      'id,sku,fecha_oc,cantidad,monto,adelanto_cierre,cierre_tarde,cierre_id,adelanto_minimo,bajo_minimo',
      'id',
      (q) => q.eq('calculado_at', calc).eq('tipo', 'proyectado'),
    ),
    leerTodoCom<MinMax>(db, 'com_minmax', 'sku,venta_diaria,lead_time,kits_min', 'sku'),
    // zoho_estatus: inactivos en Zoho fuera (2026-12-03). Sin la migración aplicada se lee sin esa columna.
    leerTodoCom<ArticuloCatalogo>(db, 'com_catalogo', `${COLUMNAS_CATALOGO},zoho_estatus`, 'sku').catch(() =>
      leerTodoCom<ArticuloCatalogo>(db, 'com_catalogo', COLUMNAS_CATALOGO, 'sku'),
    ),
    com(db).from('com_plan_config').select('config').eq('id', 1).maybeSingle(),
    leerTodoCom<LineaOcZoho & { zoho_po_id: string }>(
      db,
      'com_zoho_oc_lineas',
      'zoho_po_id,sku,status,cantidad,cantidad_recibida,fecha_oc,fecha_entrega',
      'zoho_po_id',
      (q) => q.order('sku'),
    ),
    cierresVigentes(db, hoy, proy.resumen),
    leerTodoCom<{ sku: string; dias: number | null }>(db, 'com_lead_times', 'sku,dias', 'sku'),
  ]);
  return (
    <>
      {encabezado}
      <QuePedir
        datos={{
          catalogo,
          minmax,
          compras,
          camino: enCamino(lineas, FILTRO_QUE_PEDIR),
          llegadas: llegadaEnCamino(
            lineas,
            leadTimePorSku(catalogo, leadTimes, Number(config.data?.config?.compra?.lt_default) || 7),
            hoy,
            FILTRO_QUE_PEDIR,
          ),
          yulius: config.data?.config?.inv?.yulius !== false,
          resumen: proy.resumen,
        }}
        hoy={hoy}
        edadHoras={edadHoras(calc)}
        avisos={avisos}
      />
    </>
  );
}
