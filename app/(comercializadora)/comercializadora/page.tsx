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
import {
  enCamino,
  FILTRO_QUE_PEDIR,
  leadTimePorSku,
  llegadaEnCamino,
  ocsPorCerrar,
} from '@/lib/comercializadora/quepedir';
import { hoyCdmx } from '@/lib/comercializadora/fechas';
import { leerCatalogoVigente } from '@/lib/comercializadora/catalogoVigente';
import { marcaValida, opcionesMarca } from '@/lib/comercializadora/marca';
import { leerMarcaPedida } from '@/lib/comercializadora/marcaServidor';
import type { ArticuloCatalogo, CompraProyectada, LineaOcZoho, MinMax } from '@/lib/comercializadora/tipos';

const COLUMNAS_CATALOGO =
  'sku,nombre,estatus,zoho_stock,zoho_disponible_venta,zoho_stock_fisico,zoho_sync_at,saldo_cedis,saldo_yulius,costo_unitario,zoho_vendor_id,zoho_vendor_name,zoho_lead_time,modelo_negocio';

export default async function QuePedirPagina({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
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
  const [compras, minmax, catalogo, config, lineas, avisos, leadTimes, pedida] = await Promise.all([
    leerTodoCom<CompraProyectada>(
      db,
      'com_pago_proyectado',
      'id,sku,fecha_oc,cantidad,monto,adelanto_cierre,cierre_tarde,cierre_id,adelanto_minimo,bajo_minimo',
      'id',
      (q) => q.eq('calculado_at', calc).eq('tipo', 'proyectado'),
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
    cierresVigentes(db, hoy, proy.resumen),
    leerTodoCom<{ sku: string; dias: number | null }>(db, 'com_lead_times', 'sku,dias', 'sku'),
    leerMarcaPedida(searchParams),
  ]);
  const marcas = opcionesMarca(catalogo);
  return (
    <>
      {encabezado}
      {proy.resumen.kitsSinComposicion?.length ? (
        <p role="status" className="mb-4 rounded-lg bg-warn-soft px-3 py-2 text-sm text-warn">
          Kits sin componentes capturados: {proy.resumen.kitsSinComposicion.join(', ')}. Su venta no cuenta en
          lo que hay que comprar de cada componente.
        </p>
      ) : null}
      <QuePedir
        datos={{
          catalogo,
          minmax,
          compras,
          camino: enCamino(lineas, FILTRO_QUE_PEDIR),
          // OCs facturadas por completo que siguen abiertas en Zoho: no son en camino, se avisan aparte (2026-12-07).
          porCerrar: ocsPorCerrar(lineas),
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
        marcas={marcas}
        marca={marcaValida(pedida, marcas)}
      />
    </>
  );
}
