// lib/comercializadora/exportar/reporteAbasto.ts
// Abasto vs Venta de una semana como HTML autocontenido (para HTML y PDF), con lo mismo que la pantalla.
import { numero, pesos } from '@/lib/comercializadora/formato';
import { fechaCorta } from '@/lib/comercializadora/fechas';
import type { DatosAbasto } from '@/lib/comercializadora/abasto/armar';
import { ETIQUETA_CAUSA, type Choque, type OcCubre } from '../../../supabase/functions/_shared/abasto/choque.ts';
import { finSemana } from '../../../supabase/functions/_shared/reporte/fechas.ts';
import { documento, esc, nombreArchivo, seccion, tabla } from './html';

export const archivoAbasto = (semana: string, ext: 'html' | 'pdf' | 'xlsx' | 'csv') => nombreArchivo(['abasto-vs-venta', semana], ext);

/** Cómo se calcula cada número; lo usan la pantalla y el archivo. */
export const PIE_ABASTO = 'Faltante = lo pedido menos lo que salió en los paquetes enviados hasta el domingo, en las OVs con incidencia «Sin stock» de la semana '
  + '(las reposiciones posteriores no cuentan). Venta no surtida sin IVA, al precio de la línea. OC que lo cubría: emitida antes del surtido y con ese '
  + 'artículo todavía pendiente ese día (pedido menos lo recibido hasta esa fecha). Causa, en este orden: proveedor atrasado (su llegada ya había pasado), '
  + 'se pidió tarde (llegaba después), fuera del plan (no es Compra Recurrente), no se pidió.';

// Solo símbolos que tiene Open Sans, la única fuente de Chromium en Vercel: nada de ▲ ▼ ≥ ≤ →.
const pct = (x: number | null | undefined) => (x == null ? '—' : `${(x * 100).toFixed(1)}%`);
const cuenta = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;
const tarjeta = (et: string, va: string, no: string, cumple: boolean | null = null) =>
  `<div class="tarjeta"><div class="et">${esc(et)}</div><div class="va ${cumple == null ? '' : cumple ? 'ok' : 'mal'}">${esc(va)}</div><div class="no">${esc(no)}</div></div>`;
const oc = (o: OcCubre | null) => (o
  ? `${o.folio} · ${o.proveedor} (${o.arribo ? `llegada ${fechaCorta(o.arribo)}` : 'sin fecha de llegada'}${o.atraso > 0 ? `, ${o.atraso} días de atraso` : ''})`
  : '—');

function resumen(a: DatosAbasto): string {
  const { venta, surtido: s, k } = a;
  return '<div class="tarjetas">'
    + tarjeta('Venta', venta == null ? '—' : pesos(venta), 'Con IVA, del Reporte semanal')
    + tarjeta('Compras recibidas', k ? pesos(k.compras) : '—', 'Con IVA, de Compras')
    + tarjeta('Compras / venta', pct(k?.ratio), 'Meta 45–55%', k?.semaforo ? k.semaforo === 'ok' : null)
    + tarjeta('Fill rate', pct(s?.fill.valor), s ? `Meta: ${s.fill.meta}% o más` : 'Sin datos de surtido', s?.fill.cumple ?? null)
    + tarjeta('Faltante por stock', pct(s?.stock.valor), s ? `${s.casos.stock} pedido(s) · meta: ${s.stock.meta}% o menos` : 'Sin datos de surtido', s?.stock.cumple ?? null)
    + tarjeta('Entregas a tiempo', pct(k?.entregas.pct), k ? `${k.entregas.aTiempo} a tiempo · ${k.entregas.tarde} tarde` : 'Sin datos de compras')
    + '</div>';
}

function choque(ch: Choque): string {
  if (!ch.filas.length && !ch.sinDetalle.length) return '<p>Sin faltantes por stock esta semana.</p>';
  const conteo = ch.conteo.length
    ? `<p>${ch.conteo.map((c) => esc(`${ETIQUETA_CAUSA[c.causa]}: ${cuenta(c.ovs, 'OV', 'OVs')} · ${pesos(c.monto)}`)).join(' &nbsp;·&nbsp; ')}</p>`
    : '';
  const filas = ch.filas.length
    ? tabla(
      ['Artículo', 'Pedidos', 'Pedido / enviado', 'Venta no surtida', 'OC que lo cubría', 'Lead time', 'Causa'],
      ch.filas.map((f) => [
        `${f.nombre} (${f.sku})`, `${cuenta(f.ovs.length, 'OV', 'OVs')} · ${cuenta(f.sucursales, 'sucursal', 'sucursales')}`,
        `${numero(f.pedido)} / ${numero(f.enviado)}`, pesos(f.monto), oc(f.oc),
        f.leadTime ? `${f.leadTime.dias} días${f.leadTime.omision ? ' (por omisión)' : ''}` : '—', ETIQUETA_CAUSA[f.causa],
      ]),
      { derecha: [2, 3] },
    )
    : '';
  const desglose = ch.filas.length
    ? '<h3>Desglose por OV</h3>' + tabla(
      ['Artículo', 'OV', 'Cliente', 'Surtido', 'Pedido / enviado', 'Venta no surtida', 'Causa'],
      ch.filas.flatMap((f) => f.ovs.map((o) => [f.sku, `${o.ov} · ${o.sucursal}`, o.cliente, fechaCorta(o.fecha), `${numero(o.pedido)} / ${numero(o.enviado)}`, pesos(o.monto), ETIQUETA_CAUSA[o.causa]])),
      { derecha: [4, 5] },
    )
    : '';
  const sin = ch.sinDetalle.length
    ? '<h3>Sin detalle por artículo</h3><p class="peq">Sin diferencia en los paquetes enviados en la semana, o detalle que no se pudo leer en Zoho. Se muestra la incidencia tal cual.</p><ul>'
      + ch.sinDetalle.map((f) => `<li>${esc(`${f.ov} · ${f.sucursal}${f.descripcion ? ` — ${f.descripcion}` : ''}${f.leido ? '' : ' · no se pudo leer el detalle en Zoho'}`)}</li>`).join('')
      + '</ul>'
    : '';
  return conteo + filas + desglose + sin;
}

export function htmlAbasto(a: DatosAbasto): string {
  const seccion02 = !a.choque
    ? '<p class="aviso">Actualiza el reporte para ver el faltante por artículo (este se calculó antes de que existiera).</p>'
    : !a.choque.ok ? `<p class="error">No se pudo leer esta sección: ${esc(a.choque.error)}</p>` : choque(a.choque.datos);
  return documento({
    titulo: 'Abasto vs Venta',
    subtitulo: `Lo que no se pudo surtir del ${fechaCorta(a.semana)} al ${fechaCorta(finSemana(a.semana))} y qué pasó con su compra.`,
    meta: [`Semana: ${fechaCorta(a.semana)} – ${fechaCorta(finSemana(a.semana))}`, ...(a.aviso ? [a.aviso] : [])],
    cuerpo: seccion('01', 'Resumen de la semana', resumen(a)) + seccion('02', 'Lo que faltó y por qué', seccion02),
    pie: PIE_ABASTO,
  });
}
