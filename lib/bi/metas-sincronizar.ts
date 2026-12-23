import type { SupabaseClient } from '@supabase/supabase-js';
import { cruzarTiendas, leerCsv, leerMetas, normalizarNombre, type MetaMensual } from './metas';

/** Tablas de Zoho Analytics con las metas mensuales por sucursal: la de 2026 y, si Finanzas la crea, una por año. */
export const tablaMetas = (anio: number) => `Metas Mensuales ${anio} (Ventas Tickets TP)`;
const ANIO_BASE = 2026;
export const TABLA_METAS = tablaMetas(ANIO_BASE);

export interface MetaGuardada {
  company_id: number;
  mes: string;
  venta_cent: number;
  tickets: number;
  ticket_promedio_cent: number;
  fecha_apertura: string | null;
}

/** Mes en curso y el siguiente (día 1, AAAA-MM-DD), en hora de la Ciudad de México. */
export function mesesVigentes(hoy: Date): [string, string] {
  const [a, m] = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Mexico_City',
    year: 'numeric',
    month: '2-digit',
  })
    .format(hoy)
    .split('-')
    .map(Number);
  const sig = m === 12 ? [a + 1, 1] : [a, m + 1];
  const d1 = (y: number, mm: number) => `${y}-${String(mm).padStart(2, '0')}-01`;
  return [d1(a, m), d1(sig[0], sig[1])];
}

/** Metas de Zoho que faltan en la base o que cambiaron (venta, tickets, ticket promedio o apertura). */
export function metasPorGuardar(
  cruzadas: (MetaMensual & { companyId: number })[],
  existentes: MetaGuardada[],
): MetaGuardada[] {
  const hay = new Map(existentes.map((e) => [`${e.company_id}|${e.mes.slice(0, 10)}`, e]));
  return cruzadas
    .map((m) => ({
      company_id: m.companyId,
      mes: m.mes,
      venta_cent: m.ventaCent,
      tickets: m.tickets,
      ticket_promedio_cent: m.ticketPromedioCent,
      fecha_apertura: m.fechaApertura,
    }))
    .filter((n) => {
      const e = hay.get(`${n.company_id}|${n.mes}`);
      return (
        !e ||
        Number(e.venta_cent) !== n.venta_cent ||
        Number(e.tickets) !== n.tickets ||
        Number(e.ticket_promedio_cent) !== n.ticket_promedio_cent ||
        (e.fecha_apertura ?? null) !== n.fecha_apertura
      );
    });
}

export interface ResumenMetas {
  meses: string[];
  /** Sucursales con meta en Zoho (cruzadas con bi_tiendas) por mes. */
  enZoho: Record<string, number>;
  guardadas: number;
  /** Días de tienda con meta de cada mes repartido hoy. */
  repartidos: Record<string, number>;
  sinTienda: string[];
  avisos: string[];
}

/** Lunes de la semana del día 1: los factores por día de la semana salen de las 12 semanas antes (migración 74). */
export function anclaDe(mes: string): string {
  const d = new Date(`${mes}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}

const fechaCdmx = (hoy: Date) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City' }).format(hoy);
const clave = (m: MetaMensual) => `${normalizarNombre(m.sucursal)}|${m.mes}`;

/**
 * Carga automática de metas (cron diario). Solo el mes en curso y el siguiente; los meses anteriores nunca se tocan.
 * - Lee la tabla de Zoho de 2026 y, para meses de otro año, la de ese año («Metas Mensuales 2027 …») si existe; la del
 *   año manda. Solo se validan los renglones de los meses vigentes. Un export vacío es error y no escribe nada.
 * - Guarda las metas nuevas o cambiadas.
 * - Reparte por día el mes en curso TODOS los días (bi_recalcular_metas es idempotente: con la misma meta da lo
 *   mismo, y si un reparto anterior falló se repone) y el siguiente solo cuando su ventana de 12 semanas ya terminó
 *   (desde el lunes de la semana de su día 1), para no fijar factores con semanas sin venta.
 * - Si el mes en curso no tiene metas en Zoho, guarda lo demás y termina en error para que se note.
 */
export async function sincronizarMetas(
  db: SupabaseClient,
  exportar: (sql: string) => Promise<string>,
  hoy = new Date(),
): Promise<ResumenMetas> {
  const meses = mesesVigentes(hoy);
  const avisos: string[] = [];
  const base = leerCsv(await exportar(`select * from "${TABLA_METAS}"`));
  if (base.length === 0) throw new Error('El export de metas llegó vacío; no se guardó nada.');
  const porClave = new Map(leerMetas(base, meses).map((m) => [clave(m), m]));
  for (const anio of [...new Set(meses.map((m) => Number(m.slice(0, 4))))].filter((a) => a !== ANIO_BASE)) {
    try {
      for (const m of leerMetas(leerCsv(await exportar(`select * from "${tablaMetas(anio)}"`)), meses))
        porClave.set(clave(m), m);
    } catch {
      avisos.push(`Sin tabla «${tablaMetas(anio)}» en Zoho todavía.`);
    }
  }
  const tiendas = await db.from('bi_tiendas').select('company_id, nombre').order('company_id');
  if (tiendas.error) throw new Error('No se pudieron leer las tiendas del BI.');
  const { cruzadas, sinTienda } = cruzarTiendas(
    [...porClave.values()],
    (tiendas.data ?? []) as { company_id: number; nombre: string }[],
  );
  const existentes = await db
    .from('bi_metas')
    .select('company_id, mes, venta_cent, tickets, ticket_promedio_cent, fecha_apertura')
    .in('mes', meses);
  if (existentes.error) throw new Error('No se pudieron leer las metas guardadas.');
  const guardadas = (existentes.data ?? []) as MetaGuardada[];
  const filas = metasPorGuardar(cruzadas, guardadas);
  if (filas.length) {
    const ahora = new Date().toISOString();
    const r = await db.from('bi_metas').upsert(
      filas.map((f) => ({ ...f, actualizado_en: ahora })),
      { onConflict: 'company_id,mes' },
    );
    if (r.error) throw new Error('No se pudieron guardar las metas.');
  }
  const conMeta = new Set([...guardadas.map((g) => g.mes.slice(0, 10)), ...filas.map((f) => f.mes)]);
  const dia = fechaCdmx(hoy);
  const repartidos: Record<string, number> = {};
  for (const mes of meses) {
    if (!conMeta.has(mes) || dia < anclaDe(mes)) continue;
    const x = await db.rpc('bi_recalcular_metas', { p_mes: mes });
    if (x.error) throw new Error(`No se pudo repartir por día ${mes.slice(0, 7)}.`);
    repartidos[mes] = Number(x.data);
  }
  const enZoho: Record<string, number> = Object.fromEntries(meses.map((m) => [m, 0]));
  for (const c of cruzadas) enZoho[c.mes] += 1;
  if (!enZoho[meses[0]]) throw new Error(`Zoho no tiene metas de ${meses[0].slice(0, 7)}.`);
  return { meses, enZoho, guardadas: filas.length, repartidos, sinTienda, avisos };
}
