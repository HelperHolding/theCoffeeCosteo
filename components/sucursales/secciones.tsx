'use client';
import { useState } from 'react';
import { Calculator, Gauge, Milk, ReceiptText } from 'lucide-react';
import { cn } from 'cn';
import type { SucursalInfo } from '@/lib/sucursales/contratos';
import { etiquetaOrigen, filtrosOrigen, type FiltroOrigen } from '@/lib/sucursales/metricas';
import { PESTANAS, VentasPos } from './ventas-pos';
import { DescargarExcel, ProveedorReporte } from '@/components/portal/reporte-excel';
import { SeccionCosteo } from './seccion-costeo';
import { SeccionConsumo } from './consumo';
import { SeccionServicio } from './nivel-servicio';
import { guardarPeriodoEnUrl, type Periodo } from './periodo';
import { BarraSecciones, type Seccion } from './barra-secciones';

export type IdSeccion = 'ventas' | 'costeo' | 'consumo' | 'servicio';
const SECCIONES: Seccion<IdSeccion>[] = [
  { id: 'ventas', nombre: 'Ventas', detalle: 'En vivo, tendencias, productos y pedidos', icono: ReceiptText },
  {
    id: 'costeo',
    nombre: 'Costeo',
    detalle: 'Costo actual de las recetas y margen teórico',
    icono: Calculator,
  },
  { id: 'consumo', nombre: 'Consumo', detalle: 'Insumos que piden las recetas de lo vendido', icono: Milk },
  {
    id: 'servicio',
    nombre: 'Nivel de servicio',
    detalle: 'Rappi: conectividad, reclamos y rechazos',
    icono: Gauge,
  },
];

/** Sin Rappi en la API no hay filtro de Rappi, y «todos» es Mostrador + App. */
export const opcionesOrigen = (rappi: boolean) => filtrosOrigen.filter((o) => rappi || o !== 'rappi');
export const nombreOrigen = (o: FiltroOrigen, rappi: boolean) =>
  o === 'todos' && !rappi ? 'Mostrador + App' : etiquetaOrigen[o];

const conParametro = (nombre: string, valor: string | null) => {
  const params = new URLSearchParams(window.location.search);
  if (valor === null) params.delete(nombre);
  else params.set(nombre, valor);
  const s = params.toString();
  window.history.replaceState(null, '', `${window.location.pathname}${s ? `?${s}` : ''}`);
};

/**
 * Una sucursal en cuatro secciones (docs/sucursales/13; Nivel de servicio en docs/rappi-portal/08): Ventas, Costeo (solo con permiso; lo decide el
 * servidor y la API lo vuelve a exigir), Consumo y Nivel de servicio (solo con tienda en el portal de Rappi). El origen
 * y el periodo son de la sucursal: se conservan al cambiar
 * de sección y viajan en la URL (?seccion, ?origen, ?periodo o ?desde/&hasta), así que un enlace abre lo mismo.
 */
export function SeccionesSucursal({
  sucursal,
  puedeCostear,
  seccionInicial,
  tabInicial,
  origenInicial,
  periodoInicial,
}: {
  sucursal: SucursalInfo;
  puedeCostear: boolean;
  seccionInicial: IdSeccion;
  tabInicial: string;
  origenInicial: FiltroOrigen;
  periodoInicial: Periodo;
}) {
  // Costeo solo con permiso; Nivel de servicio solo si la sucursal tiene tienda en el portal de Rappi
  // (docs/rappi-portal/08; la API responde 404 si no).
  const visibles = SECCIONES.filter(
    (s) => (s.id !== 'costeo' || puedeCostear) && (s.id !== 'servicio' || sucursal.rappiPortal),
  );
  const [seccion, setSeccion] = useState<IdSeccion>(
    visibles.some((s) => s.id === seccionInicial) ? seccionInicial : 'ventas',
  );
  const [tab, setTab] = useState(tabInicial);
  const origenes = opcionesOrigen(sucursal.rappi);
  const [origen, setOrigen] = useState<FiltroOrigen>(
    origenes.includes(origenInicial) ? origenInicial : 'todos',
  );
  const [periodo, setPeriodo] = useState<Periodo>(periodoInicial);

  const elegirSeccion = (s: IdSeccion) => {
    setSeccion(s);
    conParametro('seccion', s === 'ventas' ? null : s);
  };
  const elegirOrigen = (o: FiltroOrigen) => {
    setOrigen(o);
    conParametro('origen', o === 'todos' ? null : o);
  };
  const elegirPeriodo = (p: Periodo) => {
    setPeriodo(p);
    guardarPeriodoEnUrl(p);
  };
  // La pestaña Rappi y Nivel de servicio son solo de Rappi: el filtro de origen no aplica.
  const sinOrigen = (seccion === 'ventas' && tab === 'rappi') || seccion === 'servicio';

  const nombreSeccion = visibles.find((s) => s.id === seccion)?.nombre ?? 'Ventas';
  const nombrePestana = PESTANAS.find((p) => p.id === tab)?.nombre;
  const vista = seccion === 'ventas' && nombrePestana ? `${nombreSeccion}, ${nombrePestana}` : nombreSeccion;

  // El Excel lleva los datos de la sección (y pestaña) que se ve, con sus filtros y todo el detalle.
  return (
    <ProveedorReporte key={`${seccion}-${tab}`}>
      <div className="space-y-6">
        <BarraSecciones
          etiqueta="Secciones de la sucursal"
          secciones={visibles}
          activa={seccion}
          alElegir={elegirSeccion}
        />

        <DescargarExcel titulo={sucursal.nombre} vista={vista} className="-mt-2" />

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-surface px-4 py-3 shadow-card">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="rounded-full bg-ink px-2.5 py-1 font-semibold text-white">
              API The Coffee · {sucursal.moneda}
            </span>
            <span className="rounded-full border border-line px-2.5 py-1 text-ink-2">
              Hora local · {sucursal.zona}
            </span>
            <span className="rounded-full border border-line px-2.5 py-1 text-ink-2" title={sucursal.alcance}>
              {sucursal.rappi ? 'Incluye Rappi' : 'Sin Rappi en la API'}
            </span>
          </div>
          <fieldset className={cn('flex flex-wrap items-center gap-2', sinOrigen && 'hidden')}>
            <legend className="sr-only">Origen de los pedidos</legend>
            <span aria-hidden="true" className="text-xs font-medium text-muted-foreground">
              Origen
            </span>
            <div className="flex flex-wrap rounded-[10px] border border-line-strong bg-paper p-0.5">
              {origenes.map((o) => (
                <label
                  key={o}
                  className={cn(
                    'cursor-pointer rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-ink',
                    origen === o ? 'bg-ink text-white' : 'text-ink-2 hover:text-ink',
                  )}
                >
                  <input
                    type="radio"
                    name="origen"
                    value={o}
                    checked={origen === o}
                    onChange={() => elegirOrigen(o)}
                    className="sr-only"
                  />
                  {nombreOrigen(o, sucursal.rappi)}
                </label>
              ))}
            </div>
          </fieldset>
        </div>
        {/* El alcance habla de Ventas POS y del filtro de origen: en Nivel de servicio no aplica (lleva su propia fuente). */}
        {seccion !== 'servicio' && (
          <p className="placa px-3 py-2 text-xs text-muted-foreground">{sucursal.alcance}</p>
        )}

        {seccion === 'ventas' ? (
          <VentasPos
            sucursal={sucursal}
            tab={tab}
            alCambiarTab={setTab}
            origen={origen}
            periodo={periodo}
            alCambiarPeriodo={elegirPeriodo}
          />
        ) : seccion === 'costeo' ? (
          <SeccionCosteo
            key={`${sucursal.companyId}-${origen}`}
            sucursal={sucursal}
            origen={origen}
            periodo={periodo}
            alCambiarPeriodo={elegirPeriodo}
          />
        ) : seccion === 'servicio' ? (
          <SeccionServicio
            key={sucursal.companyId}
            sucursal={sucursal}
            periodo={periodo}
            alCambiarPeriodo={elegirPeriodo}
          />
        ) : (
          <SeccionConsumo
            key={`${sucursal.companyId}-${origen}`}
            sucursal={sucursal}
            origen={origen}
            periodo={periodo}
            alCambiarPeriodo={elegirPeriodo}
          />
        )}
      </div>
    </ProveedorReporte>
  );
}
