import { accesoSucursales } from '@/lib/supabase/sesion';
import { esExterno } from '@/lib/portal/roles';
import type { ClienteRpc } from '@/lib/sucursales/alcance';
import {
  construirAds,
  CUENTAS_ADS,
  esCuentaAds,
  lunesDe,
  semanaDe,
  semanaPorOmision,
  SEMANAS_TENDENCIA,
  type RpcAdsNacional,
} from '@/lib/sucursales/ads';
import { sucursalesConfiguradas } from '@/lib/sucursales/config';
import { json } from '@/lib/sucursales/rutas';
import { enZona, fechaValida, sumarDias } from '@/lib/sucursales/tiempo';

export const runtime = 'nodejs';

/**
 * Tablero de México · Ads (docs/rappi-portal/10): RappiAds de una semana de lunes a domingo (`?semana=` con el lunes;
 * sin él, la última cerrada) con la tendencia de las 12 semanas hasta ella; `?cuenta=normal|turbo` para una sola de las
 * dos cuentas (sin él, sumadas). Lo ve todo el que tiene el módulo
 * Sucursales (decisión de Carlos, 2026-12-08), menos los externos al grupo (2026-12-22, migración 138); la RPC lo vuelve a exigir y sin él devuelve null.
 */
export async function GET(req: Request) {
  const a = await accesoSucursales();
  if (!a.ok) return json({ error: a.mensaje }, a.status);
  if (esExterno(a.perfil.rol)) return json({ error: 'No tienes acceso al Tablero de México.' }, 403);
  const q = new URL(req.url).searchParams;
  const hoy = enZona(new Date(), 'America/Mexico_City').fecha;
  const pedida = q.get('semana');
  if (pedida !== null && (!fechaValida(pedida) || lunesDe(pedida) !== pedida))
    return json({ error: 'Semana inválida (usa el lunes, AAAA-MM-DD).' }, 400);
  if (pedida !== null && pedida > lunesDe(hoy)) return json({ error: 'La semana no puede ser futura.' }, 400);
  const semana = pedida ? semanaDe(pedida) : semanaPorOmision(hoy);
  // ?cuenta=normal|turbo: una sola cuenta de RappiAds; sin ella, las dos sumadas.
  const cuenta = q.get('cuenta');
  if (cuenta !== null && !esCuentaAds(cuenta))
    return json({ error: 'Cuenta inválida (normal o turbo).' }, 400);
  const r = await (a.db as unknown as ClienteRpc).rpc('sucursales_ads_nacional', {
    p_desde: semana.desde,
    p_hasta: semana.hasta,
    p_tendencia_desde: sumarDias(semana.desde, -7 * (SEMANAS_TENDENCIA - 1)),
    p_marcas: cuenta ? [CUENTAS_ADS[cuenta]] : null,
  });
  if (r.error) {
    console.error('[sucursales] ads nacional', r.error);
    return json({ error: 'No se pudo leer RappiAds.' }, 503);
  }
  if (!r.data) return json({ error: 'No tienes acceso al Tablero de México.' }, 403);
  return json(
    construirAds(
      r.data as RpcAdsNacional,
      semana,
      hoy,
      sucursalesConfiguradas.map((s) => ({ companyId: s.companyId, nombre: s.nombre, ciudad: s.ciudad })),
      cuenta ? 1 : 2,
    ),
  );
}
