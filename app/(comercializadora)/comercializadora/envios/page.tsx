import { Encabezado } from '@/components/portal/piezas';
import { Envios } from '@/components/comercializadora/envios';
import { AvisoEntregasZoho } from '@/components/comercializadora/avisoEntregasZoho';
import { sesionComercializadora } from '@/lib/supabase/sesion';
import { puedeEditarCom } from '@/lib/portal/modulos';
import { com, leerTodoCom } from '@/lib/comercializadora/consultas';
import { agruparVentas, type MovVenta } from '@/lib/comercializadora/envios';
import {
  avisosEntregas,
  DIAS_AVISO_ENTREGAS,
  type FilaEntregaZoho,
} from '@/lib/comercializadora/entregasZoho';

export default async function EnviosPagina() {
  const { db, accesos } = await sesionComercializadora();
  const desde = new Date(Date.now() - DIAS_AVISO_ENTREGAS * 86_400_000).toISOString().slice(0, 10);
  const [filas, entregas] = await Promise.all([
    leerTodoCom<MovVenta>(
      db,
      'com_movimientos',
      'id,folio,sucursal,fecha,fecha_envio,sku,cantidad,estado',
      'id',
      (q) => q.eq('tipo', 'venta'),
    ),
    // Recepciones de sucursales que no quedaron en Zoho (migración 124). Sin la tabla, sin aviso.
    com(db)
      .from('com_zoho_entregas')
      .select('id,folio,fecha,estado,intentos,salesorder_number,motivo,error')
      .in('estado', ['pendiente', 'omitido', 'error'])
      .gte('fecha', desde)
      .order('id', { ascending: false })
      .limit(50),
  ]);
  const avisos = entregas.error ? [] : avisosEntregas((entregas.data ?? []) as FilaEntregaZoho[]);
  return (
    <>
      <Encabezado
        area="Comercializadora"
        titulo="Envíos"
        descripcion="Pedidos de sucursales pagados que salen del CEDIS. Al marcar enviado dejan de contar como comprometidos."
      />
      <AvisoEntregasZoho avisos={avisos} />
      <Envios grupos={agruparVentas(filas)} editable={puedeEditarCom(accesos)} />
    </>
  );
}
