import 'server-only';
import {
  armarComparativa,
  armarHallazgos,
  armarPanel,
  armarRendimiento,
  periodoDe,
} from '@/lib/franquiciatarios/panel/calculos';
import { leerEntradaVista } from '@/lib/franquiciatarios/panel/servidor';
import type { ClavePeriodo, SucursalBase } from '@/lib/franquiciatarios/panel/tipos';
import type { ConfigSucursal } from '@/lib/sucursales/config';
import type { Db } from '@/lib/franquiciatarios/servidor';
import {
  ComparativaSucursales,
  FalloPanel,
  PanelSucursales,
  RendimientoSucursales,
} from '@/components/franquiciatarios/panel';

/** Partes con datos de la vista del franquiciatario: se leen dentro de <Suspense> para que el marco salga primero. */
interface Props {
  db: Db;
  sucursales: SucursalBase[];
  cfgs: ConfigSucursal[];
}

const FALLO = 'No se pudieron leer los datos de tus sucursales. Recarga la página en un momento.';

async function leer(p: Props, periodo?: ClavePeriodo) {
  try {
    return await leerEntradaVista(p.db, p.sucursales, p.cfgs, periodo);
  } catch (err) {
    console.error('[franquiciatarios/panel]', err instanceof Error ? err.message : err);
    return null;
  }
}

export async function DatosPanel(p: Props) {
  const e = await leer(p);
  if (!e) return <FalloPanel texto={FALLO} />;
  return <PanelSucursales panel={armarPanel(e)} hallazgos={armarHallazgos(e)} />;
}

export async function DatosRendimiento({ periodo, ...p }: Props & { periodo: ClavePeriodo }) {
  const e = await leer(p, periodo);
  if (!e) return <FalloPanel texto={FALLO} />;
  return <RendimientoSucursales datos={armarRendimiento(e, periodoDe(periodo, e.hoy))} />;
}

export async function DatosComparativa({ periodo, ...p }: Props & { periodo: ClavePeriodo }) {
  const e = await leer(p, periodo);
  if (!e) return <FalloPanel texto={FALLO} />;
  return <ComparativaSucursales datos={armarComparativa(e, periodoDe(periodo, e.hoy))} />;
}
