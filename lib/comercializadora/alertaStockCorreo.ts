import { BASE } from '@/lib/ruta';
// lib/comercializadora/alertaStockCorreo.ts
// Correo diario de la alerta de bajo stock (spec 2026-11-30 §3): configuración, destinatarios y HTML. Puro.
import { esc } from './exportar/html';
import { numero, pesos } from './formato';
import { fechaCorta } from './fechas';
import { URL_PORTAL } from '@/lib/mcp/config';
import { conTotales, ETIQUETA_NIVEL, NIVELES, type FilaAlerta, type NivelAlerta } from './alertaStock';
import type { DatosAlerta } from './alertaStockDatos';

export type TipoCorreo = 'compras' | 'ventas';
/** Los que dio el usuario el 30 nov 2026 (reciben todo); valen mientras no se guarde alerta_stock en Configuración. */
export const DESTINATARIOS_INICIALES = [
  'halim@helperholding.com',
  'emarin@mx.thecoffee.jp',
  'jbauer@mx.thecoffee.jp',
  'gbuenfil@mx.thecoffee.jp',
];
export type ConfigAlertaStock = { activo: boolean; compras: string[]; ventas: string[] };
export type DatosCorreo = Pick<DatosAlerta, 'alerta' | 'ultimaSync' | 'maxEdadSyncHoras'>;

const NIVELES_TIPO: Record<TipoCorreo, NivelAlerta[]> = {
  compras: NIVELES,
  ventas: ['agotado', 'porAgotarse'],
};
const URGENTES: Record<TipoCorreo, NivelAlerta[]> = {
  compras: ['agotado', 'porAgotarse', 'pedir'],
  ventas: ['agotado', 'porAgotarse'],
};
const CORREO = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;

const lista = (x: unknown): string[] =>
  Array.isArray(x)
    ? [
        ...new Set(
          x
            .filter((s): s is string => typeof s === 'string' && CORREO.test(s.trim()))
            .map((s) => s.trim().toLowerCase()),
        ),
      ]
    : [];

/** config.alerta_stock de com_plan_config; sin la clave, apagado y los destinatarios iniciales. Una lista vacía guardada se respeta. */
export function configAlertaStock(config: unknown): ConfigAlertaStock {
  const a = (config as { alerta_stock?: unknown } | null | undefined)?.alerta_stock as
    { activo?: unknown; compras?: unknown; ventas?: unknown } | undefined;
  if (!a || typeof a !== 'object')
    return { activo: false, compras: [...DESTINATARIOS_INICIALES], ventas: [...DESTINATARIOS_INICIALES] };
  return { activo: a.activo === true, compras: lista(a.compras), ventas: lista(a.ventas) };
}

/** Un solo correo por persona: quien está en compras no recibe además el de ventas. */
export function destinatarios(c: ConfigAlertaStock): Record<TipoCorreo, string[]> {
  const compras = new Set(c.compras);
  return { compras: c.compras, ventas: c.ventas.filter((x) => !compras.has(x)) };
}

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;
const ROJO = '#b3362b';
const TONO: Record<NivelAlerta, string> = {
  agotado: ROJO,
  porAgotarse: '#96600f',
  pedir: '#8c5f36',
  vigilar: '#2b2926',
  sinVenta: '#2b2926',
};
/** Columna Días: "sin venta" (y la fecha de alta si es nuevo) para lo que todavía no tiene historial. */
const diasCorreo = (f: FilaAlerta) =>
  f.ventaDiaria > 0
    ? numero(Math.round(f.dias * 10) / 10)
    : `sin venta${f.nuevo && f.alta ? `<br><span style="color:#777;font-size:12px;">alta ${esc(fechaCorta(f.alta))}</span>` : ''}`;
const proveedorCorreo = (f: FilaAlerta) =>
  f.proveedor ? esc(f.proveedor) : `<span style="color:${ROJO};font-size:12px;">sin proveedor en Zoho</span>`;
const TD = 'padding:6px 8px;border-bottom:1px solid #e3ded4;vertical-align:top;';
const TH = 'padding:6px 8px;border-bottom:1px solid #cfc8ba;text-align:left;font-size:12px;color:#555;';

function tabla(filas: FilaAlerta[], conPedir: boolean): string {
  const enc = [
    'Artículo',
    'Proveedor',
    'Físico',
    'Contable disponible',
    'Días',
    'En camino',
    ...(conPedir ? ['Pedir sugerido', 'Monto'] : []),
  ];
  const cuerpo = filas
    .map((f) => {
      const camino =
        f.enCamino > 0
          ? `${numero(f.enCamino)}${f.llega ? ` · llega <span style="${f.llegaTarde || f.llegaAtrasada ? `color:${ROJO};font-weight:600;` : ''}">${esc(fechaCorta(f.llega))}${f.llegaAtrasada ? ' (atrasada)' : ''}</span>` : ''}`
          : '—';
      const inv = `${numero(Math.max(0, f.disponible))}${f.faltante > 0 ? `<br><span style="color:${ROJO};font-size:12px;">faltan ${numero(f.faltante)} por surtir</span>` : ''}`;
      const fisico =
        f.fisico == null ? '—' : f.fisico <= 0 ? `<span style="color:${ROJO};font-weight:600;">${numero(f.fisico)}</span>` : numero(f.fisico);
      const pedir = conPedir
        ? `<td style="${TD}text-align:right;">${f.pedir > 0 ? numero(f.pedir) : '—'}</td><td style="${TD}text-align:right;">${f.pedir > 0 ? (f.sinCosto ? 'sin costo' : pesos(f.monto)) : '—'}</td>`
        : '';
      return (
        `<tr><td style="${TD}">${esc(f.nombre)}<br><span style="color:#777;font-size:12px;">${esc(f.sku)}</span></td><td style="${TD}">${proveedorCorreo(f)}</td>` +
        `<td style="${TD}text-align:right;">${fisico}</td><td style="${TD}text-align:right;">${inv}</td><td style="${TD}text-align:right;">${diasCorreo(f)}</td><td style="${TD}">${camino}</td>${pedir}</tr>`
      );
    })
    .join('');
  return `<table style="border-collapse:collapse;width:100%;font-size:13px;"><thead><tr>${enc.map((h) => `<th style="${TH}">${h}</th>`).join('')}</tr></thead><tbody>${cuerpo}</tbody></table>`;
}

/** Artículos de DODO Pizza: no salen en el correo (pedido del usuario 2026-12-15); en la pantalla sí. */
const esDodo = (f: FilaAlerta) => f.sku.startsWith('DOD-');

/** Asunto y HTML del correo de un tipo; null si a ese tipo no le toca nada urgente (Vigilar solo no dispara). */
export function correoAlerta(
  d: DatosCorreo,
  tipo: TipoCorreo,
  ahora: Date,
): { asunto: string; html: string } | null {
  const alerta = conTotales(d.alerta.filas.filter((f) => !esDodo(f)));
  const c = alerta.conteo;
  if (!URGENTES[tipo].some((n) => c[n] > 0)) return null;
  const asunto =
    tipo === 'compras'
      ? `Alerta de stock · ${plural(c.agotado, 'agotado', 'agotados')} · ${c.pedir} por pedir`
      : `Alerta de stock · ${plural(c.agotado, 'agotado', 'agotados')} · ${c.porAgotarse} por agotarse`;
  const horas = d.ultimaSync ? (ahora.getTime() - Date.parse(d.ultimaSync)) / 36e5 : null;
  const aviso =
    horas == null
      ? 'Las existencias están sin sincronizar con Zoho: revisa la pantalla antes de actuar.'
      : horas > d.maxEdadSyncHoras
        ? `Las existencias tienen más de ${Math.floor(horas)} h sin sincronizar con Zoho.`
        : '';
  const conPedir = tipo === 'compras';
  const secciones = NIVELES_TIPO[tipo]
    .map((n) => {
      const filas = alerta.filas.filter((f) => f.nivel === n);
      if (!filas.length) return '';
      return `<h2 style="font-size:15px;margin:18px 0 6px;color:${TONO[n]};">${ETIQUETA_NIVEL[n]} (${filas.length})</h2>${tabla(filas, conPedir)}`;
    })
    .join('');
  const resumen =
    NIVELES_TIPO[tipo].map((n) => `${ETIQUETA_NIVEL[n]}: <b>${c[n]}</b>`).join(' · ') +
    (conPedir ? ` · Por pedir: <b>${pesos(alerta.montoPedir)}</b>` : '');
  const url = `${URL_PORTAL}${BASE}/comercializadora/alerta-stock`;
  const html =
    `<div style="font-family:Segoe UI,Arial,sans-serif;color:#1b1b1b;max-width:760px;">` +
    `<h1 style="font-size:20px;margin:0 0 4px;">Alerta de stock</h1>` +
    `<p style="margin:0 0 10px;color:#555;">${resumen}</p>` +
    (aviso
      ? `<p style="background:#fbefd9;color:#96600f;padding:8px 10px;border-radius:6px;">${aviso}</p>`
      : '') +
    secciones +
    `<p style="margin-top:18px;"><a href="${url}">Ver la alerta en el portal</a></p>` +
    `<p style="font-size:11px;color:#777;">Físico = lo recibido menos lo enviado en Zoho; es informativo. Contable disponible = contable de Zoho menos lo comprometido en órdenes de venta, más 3PL si está activo; con este se calculan los días y el nivel. Agotado: contable disponible ≤ 0 · Por agotarse: menos de 7 días` +
    (conPedir
      ? ' · Pedir ya: contable disponible + en camino ≤ mínimo · Vigilar: a 7 días de venta del mínimo · Nuevos o sin venta: compra recurrente sin historial de venta, dado de alta en los últimos 30 días o agotado'
      : '') +
    `. En camino cuenta solo OCs emitidas. No incluye artículos de DODO.</p></div>`;
  return { asunto, html };
}
