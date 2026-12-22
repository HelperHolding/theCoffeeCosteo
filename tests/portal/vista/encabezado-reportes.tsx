// Encabezado de los reportes semanales (Abasto vs Venta, Reporte semanal): navegación de semana, Actualizar y Descargar.
import { Encabezado } from '../../../components/portal/piezas';
import { NavSemana } from '../../../components/comercializadora/reporte-semanal/nav-semana';
import { ActualizarReporte } from '../../../components/comercializadora/reporte-semanal/actualizar';
import { Descargar } from '../../../components/comercializadora/descargar';

export function VistaEncabezadoReportes() {
  return (
    <main className="mx-auto max-w-6xl p-6">
      <Encabezado area="Comercializadora" titulo="Abasto vs Venta" descripcion="Lo que no se pudo surtir del 7 dic al 13 dic y qué pasó con su compra.">
        <NavSemana semana="2026-12-07" hoy="2026-12-21" />
        <ActualizarReporte semana="2026-12-07" />
        <Descargar base="/comercializadora/abasto-vs-venta/descargar?semana=2026-12-07" archivoPdf="abasto-vs-venta-2026-12-07.pdf" />
      </Encabezado>
      <div className="h-6" />
      <Encabezado area="Comercializadora" titulo="Reporte semanal" descripcion="Semana en curso: «siguiente» deshabilitado.">
        <NavSemana semana="2026-12-21" hoy="2026-12-22" />
        <ActualizarReporte semana="2026-12-21" />
        <Descargar base="/comercializadora/reporte-semanal/descargar?semana=2026-12-21" archivoPdf="reporte-ventas-2026-12-21.pdf" />
      </Encabezado>
    </main>
  );
}
