import '@/components/sucursales/tablero-mexico.css';
import { redirect } from 'next/navigation';
import { esExterno } from '@/lib/portal/roles';
import { sesionSucursales } from '@/lib/supabase/sesion';
import { sucursalesAccesibles } from '@/lib/sucursales/acceso';
import { sucursalesConfiguradas } from '@/lib/sucursales/config';
import { Encabezado, Tarjeta, Vacio } from '@/components/portal/piezas';
import { VistasMexico } from '@/components/sucursales/vistas-mexico';

/**
 * Tablero de México (docs/sucursales/16): la venta y el consumo de todas las sucursales del usuario, sumados. Con
 * todas las configuradas es México; con menos, la suma es solo de las suyas y así lo dice. Es un tablero interno: un
 * externo (franquiciatario) no lo tiene en el menú y, si entra directo, va a su Directorio.
 */
export default async function TableroMexico({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const q = await searchParams;
  const { companias, perfil } = await sesionSucursales();
  if (esExterno(perfil.rol)) redirect('/sucursales');
  const lista = sucursalesAccesibles(companias);
  const todas = lista.length === sucursalesConfiguradas.length;
  return (
    <>
      <Encabezado
        area="Sucursales"
        titulo="Tablero de México"
        descripcion={
          todas
            ? `La venta (se actualiza cada 10 minutos), el consumo por mes, el nivel de servicio y los anuncios en Rappi de las ${lista.length} sucursales.`
            : `La venta (se actualiza cada 10 minutos), el consumo por mes y el nivel de servicio en Rappi de tus ${lista.length} sucursales, y los anuncios de RappiAds de toda la marca.`
        }
      />
      {lista.length === 0 ? (
        <Tarjeta>
          <Vacio titulo="Aún no tienes sucursales asignadas">
            Pide al administrador que te asigne una sucursal habilitada.
          </Vacio>
        </Tarjeta>
      ) : (
        <VistasMexico
          vistaInicial={
            q.vista === 'consumo' || q.vista === 'servicio' || q.vista === 'ads' || q.vista === 'ordenes'
              ? q.vista
              : 'ventas'
          }
          sucursales={lista.map(({ companyId, nombre }) => ({ companyId, nombre }))}
        />
      )}
    </>
  );
}
