// lib/comercializadora/alertaStockEnvio.ts
// Corrida del correo diario de la alerta de bajo stock (spec 2026-11-30 §3 y §7). La llama el cron de Vercel.
import 'server-only';
import { com } from '@/lib/comercializadora/consultas';
import { enviarCorreoInterno, type ResultadoCorreo } from '@/lib/comercializadora/correoServidor';
import { hoyCdmx } from '@/lib/comercializadora/fechas';
import { esc } from '@/lib/comercializadora/exportar/html';
import { leerAlertaStock, type DatosAlerta } from './alertaStockDatos';
import type { NivelAlerta } from './alertaStock';
import { configAlertaStock, correoAlerta, destinatarios, type TipoCorreo } from './alertaStockCorreo';

export const PROCESO_ALERTA = 'com-alerta-stock';
/** Una corrida abierta (sin fin) más vieja que esto se da por muerta: maxDuration de la ruta (300 s) con margen. */
export const CORRIDA_VIVA_MS = 6 * 60_000;

/** Lo que dice la bitácora del día (CDMX): si ya hubo una corrida buena, si hay una abierta y a quién ya le llegó. */
export type EstadoHoy = { ok: boolean; enCurso: boolean; enviadosA: string[] };
export interface DepsAlerta {
  ahora: () => Date;
  config: () => Promise<unknown>;
  leer: () => Promise<DatosAlerta>;
  /** Lanza si no puede leer la bitácora: sin saber qué se envió hoy, no se envía (falla cerrada). */
  estadoHoy: (hoy: string) => Promise<EstadoHoy>;
  /** Abre la fila de la corrida (sin fin) antes de leer y enviar, para que una corrida simultánea la vea. */
  iniciar: (inicio: string) => Promise<number | null>;
  fallaAnterior: () => Promise<boolean>;
  enviar: (para: string[], asunto: string, html: string) => Promise<ResultadoCorreo>;
  /** Cierra la fila abierta (o inserta una completa si no se pudo abrir). */
  bitacora: (id: number | null, f: { inicio: string; fin: string; ok: boolean; resumen: unknown; error: string | null }) => Promise<void>;
}
export type CorreoEnviado = { tipo: TipoCorreo; para: number; asunto: string; resultado: ResultadoCorreo | 'simulado'; enviadosA: string[] };
export type ResumenAlerta = { omitida?: string; correos: CorreoEnviado[]; conteo: Record<NivelAlerta, number> | null };

const correosAuto = (cfg: unknown): string[] => {
  const x = (cfg as { auto?: { correos?: unknown } } | null)?.auto?.correos;
  return Array.isArray(x) ? x.filter((s): s is string => typeof s === 'string' && s.includes('@')) : [];
};

/**
 * - Apagado (alerta_stock.activo ≠ true): no hace nada, salvo simular.
 * - Una corrida buena hoy o una abierta: se omite, salvo forzar. Simular no mira ni escribe la bitácora.
 * - Envía y registra por destinatario: un reintento el mismo día solo manda a quien no lo recibió (salvo forzar).
 */
export async function correrAlertaStock(deps: DepsAlerta, o: { forzar?: boolean; simular?: boolean } = {}): Promise<ResumenAlerta> {
  const ahora = deps.ahora();
  const raw = await deps.config();
  const cfg = configAlertaStock(raw);
  if (!cfg.activo && !o.simular) return { omitida: 'El correo diario está apagado en Configuración.', correos: [], conteo: null };
  let previos: EstadoHoy = { ok: false, enCurso: false, enviadosA: [] };
  if (!o.simular) {
    previos = await deps.estadoHoy(hoyCdmx(ahora));
    if (!o.forzar && previos.ok) return { omitida: 'Ya se envió hoy.', correos: [], conteo: null };
    if (!o.forzar && previos.enCurso) return { omitida: 'Hay otra corrida en curso.', correos: [], conteo: null };
  }
  const yaRecibieron = new Set(o.forzar ? [] : previos.enviadosA);
  const inicio = ahora.toISOString();
  const id = o.simular ? null : await deps.iniciar(inicio).catch(() => null);
  const cerrar = async (ok: boolean, resumen: unknown, error: string | null) => {
    if (o.simular) return;
    const anteriorFallo = !ok && (await deps.fallaAnterior().catch(() => false));
    await deps.bitacora(id, { inicio, fin: deps.ahora().toISOString(), ok, resumen, error }).catch((e) => console.error('[comercializadora] alerta-stock bitácora', e));
    const avisar = correosAuto(raw);
    if (anteriorFallo && avisar.length)
      await deps.enviar(avisar, '⚠ El correo de la alerta de stock falló 2 veces seguidas',
        `<p>El correo diario de la alerta de bajo stock falló dos veces seguidas.</p><p>Último error: ${esc(error ?? 'el correo no se pudo enviar')}</p>`);
  };
  try {
    const d = await deps.leer();
    const para = destinatarios(cfg);
    const correos: CorreoEnviado[] = [];
    for (const tipo of ['compras', 'ventas'] as TipoCorreo[]) {
      const faltan = para[tipo].filter((x) => !yaRecibieron.has(x));
      if (!faltan.length) continue;
      const c = correoAlerta(d, tipo, ahora);
      if (!c) continue;
      if (o.simular) {
        correos.push({ tipo, para: faltan.length, asunto: c.asunto, resultado: 'simulado', enviadosA: [] });
        continue;
      }
      const resultados: ResultadoCorreo[] = [];
      const enviadosA: string[] = [];
      for (const to of faltan) {
        const r = await deps.enviar([to], c.asunto, c.html);
        resultados.push(r);
        if (r === 'enviado') enviadosA.push(to);
      }
      const resultado: ResultadoCorreo = resultados.includes('no-configurado') ? 'no-configurado' : resultados.includes('fallo') ? 'fallo' : 'enviado';
      correos.push({ tipo, para: faltan.length, asunto: c.asunto, resultado, enviadosA });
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

type FilaLog = { ok: boolean | null; fin: string | null; inicio: string; resumen: { correos?: { enviadosA?: unknown }[] } | null };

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
    estadoHoy: async (hoy) => {
      const r = await log().select('ok,fin,inicio,resumen').eq('proceso', PROCESO_ALERTA).gte('inicio', `${hoy}T06:00:00Z`);
      if (r.error) throw new Error('No se pudo leer la bitácora del correo de hoy.');
      const filas = (r.data ?? []) as FilaLog[];
      const ahora = Date.now();
      return {
        ok: filas.some((f) => f.ok === true),
        enCurso: filas.some((f) => f.fin == null && ahora - Date.parse(f.inicio) < CORRIDA_VIVA_MS),
        enviadosA: filas.flatMap((f) => f.resumen?.correos ?? []).flatMap((c) => (Array.isArray(c.enviadosA) ? c.enviadosA.map(String) : [])),
      };
    },
    iniciar: async (inicio) => {
      const r = await log().insert({ proceso: PROCESO_ALERTA, inicio }).select('id').single();
      if (r.error) {
        console.error('[comercializadora] alerta-stock abrir bitácora', r.error);
        return null;
      }
      return Number(r.data?.id) || null;
    },
    fallaAnterior: async () => {
      const r = await log().select('ok').eq('proceso', PROCESO_ALERTA).not('fin', 'is', null).order('inicio', { ascending: false }).limit(1);
      return !r.error && r.data?.[0]?.ok === false;
    },
    enviar: (para, asunto, html) => enviarCorreoInterno(para, asunto, html, 'Alerta de stock'),
    bitacora: async (id, f) => {
      const r = id != null
        ? await log().update({ fin: f.fin, ok: f.ok, resumen: f.resumen, error: f.error }).eq('id', id)
        : await log().insert({ proceso: PROCESO_ALERTA, ...f });
      if (r.error) throw r.error;
    },
  };
}
