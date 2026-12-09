import { sesion } from '@/lib/supabase/sesion';
import { todas } from '@/lib/portal/consultas';
import { Encabezado } from '@/components/portal/piezas';
import { ListasSucursal } from '@/components/portal/listas-sucursal';
import { armarListas } from '@/lib/costeo/listas-sucursal';
import { armarPreciosReales, type PrecioRealRpc } from '@/lib/sucursales/precios-reales';
import { sucursalesConfiguradas } from '@/lib/sucursales/config';
import { sumarDias } from '@/lib/sucursales/tiempo';

/** Días hacia atrás en los que se busca el último precio cobrado de cada producto. */
const DIAS = 30;

export default async function ListasPage({ searchParams }: { searchParams: Promise<{ s?: string }> }) {
  const { db } = await sesion();
  const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City' }).format(new Date());
  const desde = sumarDias(hoy, -(DIAS - 1));
  const [resumen, enlaces, rpc] = await Promise.all([
    todas(db, 'v_resumen', 'producto_id,tamano_id,canal_id'),
    todas(db, 'producto_codigo_pos', 'codigo'),
    db.rpc('costeo_precios_reales', { p_desde: desde, p_hasta: hoy }),
  ]);
  if (rpc.error) throw new Error(`No se pudieron leer los precios del POS: ${rpc.error.message}`);
  const { sucursales, filas } = armarListas({
    resumen,
    enlaces,
    precios: armarPreciosReales((rpc.data ?? []) as unknown as PrecioRealRpc[]),
    sucursales: sucursalesConfiguradas.map((s) => ({
      companyId: s.companyId,
      nombre: s.nombre,
      ciudad: s.ciudad,
    })),
  });
  const pedida = Number((await searchParams).s);
  const elegida =
    sucursales.find((s) => s.companyId === pedida) ??
    [...sucursales].sort((a, b) => b.conPrecio - a.conPrecio)[0] ??
    null;
  return (
    <>
      <Encabezado
        area="Análisis"
        titulo="Listas por sucursal"
        descripcion={`Costo de Costeo contra el precio que de verdad cobra cada sucursal, según la API del POS (último día con venta en los últimos ${DIAS} días). No cambia ningún precio del portal.`}
      />
      <ListasSucursal
        sucursales={sucursales}
        elegida={elegida?.companyId ?? null}
        filas={elegida ? (filas.get(elegida.companyId) ?? []) : []}
        periodo={{ desde, hasta: hoy }}
      />
    </>
  );
}
