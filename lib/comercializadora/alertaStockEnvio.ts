// lib/comercializadora/alertaStockEnvio.ts
// Corrida del correo diario de la alerta de bajo stock (spec 2026-11-30 §3 y §6). La llama el cron de Vercel.
import 'server-only';
import { com } from '@/lib/comercializadora/consultas';
import { enviarCorreoInterno, type ResultadoCorreo } from '@/lib/comercializadora/correoServidor';
import { hoyCdmx } from '@/lib/comercializadora/fechas';
import { leerAlertaStock, type DatosAlerta } from './alertaStockDatos';
import type { NivelAlerta } from './alertaStock';
import { configAlertaStock, correoAlerta, destinatarios, type TipoCorreo } from './alertaStockCorreo';

export const PROCESO_ALERTA = 'com-alerta-stock';
export interface DepsAlerta {
  ahora: () => Date;
  config: () => Promise<unknown>;
  leer: () => Promise<DatosAlerta>;
  enviadoHoy: (hoy: string) => Promise<boolean>;
  fallaAnterior: () => Promise<boolean>;
  enviar: (para: string[], asunto: string, html: string) => Promise<ResultadoCorreo>;
  bitacora: (f: { inicio: string; fin: string; ok: boolean; resumen: unknown; error: string | null }) => Promise<void>;
}
export type CorreoEnviado = { tipo: TipoCorreo; para: number; asunto: string; resultado: ResultadoCorreo | 'simulado' };
export type ResumenAlerta = { omitida?: string; correos: CorreoEnviado[]; conteo: Record<NivelAlerta, number> | null };

const correosAuto = (cfg: unknown): string[] => {
  const x = (cfg as { auto?: { correos?: unknown } } | null)?.auto?.correos;
  return Array.isArray(x) ? x.filter((s): s is string => typeof s === 'string' && s.includes('@')) : [];
};

export async function correrAlertaStock(deps: DepsAlerta, o: { forzar?: boolean; simular?: boolean } = {}): Promise<ResumenAlerta> {
  const ahora = deps.ahora();
  const raw = await deps.config();
  const cfg = configAlertaStock(raw);
  if (!cfg.activo && !o.simular) return { omitida: 'El correo diario está apagado en Configuración.', correos: [], conteo: null };
  if (!o.forzar && !o.simular && (await deps.enviadoHoy(hoyCdmx(ahora)))) return { omitida: 'Ya se envió hoy.', correos: [], conteo: null };
  const inicio = ahora.toISOString();
  const cerrar = async (ok: boolean, resumen: unknown, error: string | null) => {
    if (o.simular) return;
    const anteriorFallo = !ok && (await deps.fallaAnterior().catch(() => false));
    await deps.bitacora({ inicio, fin: deps.ahora().toISOString(), ok, resumen, error }).catch((e) => console.error('[comercializadora] alerta-stock bitácora', e));
    const avisar = correosAuto(raw);
    if (anteriorFallo && avisar.length)
      await deps.enviar(avisar, '⚠ El correo de la alerta de stock falló 2 veces seguidas',
        `<p>El correo diario de la alerta de bajo stock falló dos veces seguidas.</p><p>Último error: ${String(error ?? 'el correo no se pudo enviar').replace(/[<&>]/g, '')}</p>`);
  };
  try {
    const d = await deps.leer();
    const para = destinatarios(cfg);
    const correos: CorreoEnviado[] = [];
    for (const tipo of ['compras', 'ventas'] as TipoCorreo[]) {
      if (!para[tipo].length) continue;
      const c = correoAlerta(d, tipo, ahora);
      if (!c) continue;
      const resultado = o.simular ? 'simulado' : await deps.enviar(para[tipo], c.asunto, c.html);
      correos.push({ tipo, para: para[tipo].length, asunto: c.asunto, resultado });
    }
    const ok = correos.every((c) => c.resultado !== 'fallo' && c.resultado !== 'no-configurado');
    const resumen: ResumenAlerta = { correos, conteo: d.alerta.conteo };
    await cerrar(ok, resumen, ok ? null : correos.some((c) => c.resultado === 'no-configurado') ? 'correo no configurado' : 'falló el envío');
    return resumen;
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await cerrar(false, null, msg);
    throw e;
  }
}

export function depsReales(db: unknown): DepsAlerta {
  const log = () => com(db).from('com_sync_log');
  return {
    ahora: () => new Date(),
    config: async () => {
      const r = await com(db).from('com_plan_config').select('config').eq('id', 1).maybeSingle();
      if (r.error) throw new Error('No se pudo leer la configuración.');
      return r.data?.config ?? {};
    },
    leer: () => leerAlertaStock(db),
    // CDMX es UTC−6 todo el año (sin horario de verano desde 2022): la medianoche local es 06:00 UTC.
    enviadoHoy: async (hoy) => {
      const r = await log().select('id').eq('proceso', PROCESO_ALERTA).eq('ok', true).gte('inicio', `${hoy}T06:00:00Z`).limit(1);
      return !r.error && (r.data?.length ?? 0) > 0;
    },
    fallaAnterior: async () => {
      const r = await log().select('ok').eq('proceso', PROCESO_ALERTA).not('fin', 'is', null).order('inicio', { ascending: false }).limit(1);
      return !r.error && r.data?.[0]?.ok === false;
    },
    enviar: (para, asunto, html) => enviarCorreoInterno(para, asunto, html, 'Alerta de stock'),
    bitacora: async (f) => {
      const r = await log().insert({ proceso: PROCESO_ALERTA, ...f });
      if (r.error) throw r.error;
    },
  };
}
