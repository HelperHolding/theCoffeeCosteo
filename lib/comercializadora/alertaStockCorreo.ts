import { BASE } from '@/lib/ruta';
// lib/comercializadora/alertaStockCorreo.ts
// Correo diario de la alerta de bajo stock: configuración, destinatarios y HTML. Puro.
// Desde 2026-12-28 dice lo mismo que la pantalla Qué pedir (pedido del usuario): mismas filas, columnas, cantidades y
// totales, con sus mismas funciones; tests/comercializadora/que-pedir-correo-paridad.test.tsx compara los dos.
import { esc } from './exportar/html';
import { numero, pesos } from './formato';
import { fechaCorta } from './fechas';
import { esDeMarca, marcasPorSku, PARAM_MARCA } from './marca';
import {
  aLaVista,
  DIAS_QUE_PEDIR,
  filasQuePedir,
  kpisQuePedir,
  ordenQuePedir,
  renglonSinProveedor,
  textoSinProveedor,
  urgentesSinProveedor,
  type DatosQuePedir,
  type FilaQuePedir,
} from './quepedir';
import { URL_PORTAL } from '@/lib/mcp/config';

export type TipoCorreo = 'compras' | 'ventas';
/** Los que dio el usuario el 30 nov y el 28 dic 2026 (reciben todo); valen mientras no se guarde alerta_stock en Configuración. */
export const DESTINATARIOS_INICIALES = [
  'halim@helperholding.com',
  'emarin@mx.thecoffee.jp',
  'jbauer@mx.thecoffee.jp',
  'gbuenfil@mx.thecoffee.jp',
  'adelamora@mx.thecoffee.jp',
];
export type ConfigAlertaStock = { activo: boolean; compras: string[]; ventas: string[] };
/** Los datos de Qué pedir más la edad de la simulación y del último sync de Zoho. */
export type DatosCorreo = {
  datos: DatosQuePedir;
  hoy: string;
  edadHoras: number;
  ultimaSync: string | null;
  maxEdadSyncHoras: number;
};
/** El correo es de The Coffee: lo mismo que Qué pedir con esa marca elegida (DODO ya no salía desde el 2026-12-15). */
export const MARCA_CORREO = 'the-coffee';

/** Secciones del correo: las filas de Qué pedir por urgencia. Cada fila cae en la primera que le toca. */
export type NivelCorreo = 'agotado' | 'porAgotarse' | 'pedir' | 'enCamino';
const NIVELES: NivelCorreo[] = ['agotado', 'porAgotarse', 'pedir', 'enCamino'];
const ETIQUETA: Record<NivelCorreo, string> = {
  agotado: 'Agotado',
  porAgotarse: 'Por agotarse',
  pedir: 'Pedir',
  enCamino: 'En camino',
};
const NIVELES_TIPO: Record<TipoCorreo, NivelCorreo[]> = {
  compras: NIVELES,
  ventas: ['agotado', 'porAgotarse'],
};
const URGENTES: Record<TipoCorreo, NivelCorreo[]> = {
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

const nivelDe = (f: FilaQuePedir): NivelCorreo =>
  f.inventario <= 0
    ? 'agotado'
    : f.dias != null && f.dias < DIAS_QUE_PEDIR
      ? 'porAgotarse'
      : f.pedir
        ? 'pedir'
        : 'enCamino';

/** Filas y totales de Qué pedir como abre la pantalla: 7 días, The Coffee y «Solo lo que hay que pedir». */
function quePedirCorreo(d: DatosCorreo) {
  const marcaDe = marcasPorSku(d.datos.catalogo);
  const base = filasQuePedir(d.datos, DIAS_QUE_PEDIR, d.hoy).filter((f) =>
    esDeMarca(marcaDe[f.sku], MARCA_CORREO),
  );
  const filas = base.filter(aLaVista).sort(ordenQuePedir);
  const conteo = Object.fromEntries(
    NIVELES.map((x) => [x, filas.filter((f) => nivelDe(f) === x).length]),
  ) as Record<NivelCorreo, number>;
  return {
    filas,
    conteo,
    kpis: kpisQuePedir(base, DIAS_QUE_PEDIR),
    sinProveedor: urgentesSinProveedor(base, DIAS_QUE_PEDIR),
  };
}

/** Cuántas filas lleva cada sección (para la bitácora de la corrida). */
export const conteoCorreo = (d: DatosCorreo): Record<NivelCorreo, number> => quePedirCorreo(d).conteo;

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;
const ROJO = '#b3362b';
const TONO: Record<NivelCorreo, string> = {
  agotado: ROJO,
  porAgotarse: '#96600f',
  pedir: '#8c5f36',
  enCamino: '#2b2926',
};
const TD = 'padding:6px 8px;border-bottom:1px solid #e3ded4;vertical-align:top;';
const TDN = `${TD}text-align:right;`;
const TH = 'padding:6px 8px;border-bottom:1px solid #cfc8ba;text-align:left;font-size:12px;color:#555;';
/** Segundo renglón de una celda, como en la pantalla. */
const nota = (t: string, rojo = false) =>
  `<br><span style="font-size:12px;color:${rojo ? ROJO : '#777'};">${esc(t)}</span>`;

/** Cuándo llega lo más próximo en camino, con el mismo texto que la pantalla. */
function llegada(f: FilaQuePedir): string {
  if (!f.llegada || !(f.camino > 0)) return '';
  const { fecha, estimada, atrasada } = f.llegada;
  return `${atrasada ? 'atrasada desde' : 'llega'} ${fechaCorta(fecha)}${estimada ? ' (estimada)' : ''}`;
}

function estado(f: FilaQuePedir): string {
  const notas = [
    f.adelanto ? 'Adelanto por cierre' : '',
    f.tarde ? 'Cierre: ya no llega' : '',
    f.adMin ? 'Adelantado por mínimo' : '',
    f.bajo ? 'No llega al mínimo' : '',
    f.nota ?? '',
  ].filter(Boolean);
  const cuando = llegada(f);
  const texto =
    f.estado === 'pedir'
      ? '<b>Pedir</b>'
      : `En camino${nota(`${numero(f.camino)} en camino${cuando ? ` · ${cuando}` : ''}`, f.llegada?.atrasada)}`;
  return texto + notas.map((t) => nota(t)).join('');
}

/** Las columnas de Qué pedir; el de ventas va sin cantidad ni monto. */
function tabla(filas: FilaQuePedir[], conPedir: boolean): string {
  const enc = [
    'SKU',
    'Proveedor',
    'Inventario',
    'Físico (Informativo)',
    'En camino',
    'Días de inventario',
    'Lead time',
    '¿Pedir?',
    ...(conPedir ? ['Cantidad', 'Monto'] : []),
  ];
  const cuerpo = filas
    .map((f) => {
      const cuando = llegada(f);
      const celdas: [string, string][] = [
        [TD, `${esc(f.nombre)}${nota(f.sku)}`],
        [TD, esc(f.vendorNombre)],
        [
          TDN,
          numero(f.inventario) +
            (f.negativo != null ? nota(`Zoho ${numero(f.negativo)} · revisar`, true) : ''),
        ],
        [TDN, numero(f.fisico)],
        [TDN, numero(f.camino) + (cuando ? nota(cuando, f.llegada?.atrasada) : '')],
        [
          TDN,
          (f.dias == null ? 'Sin venta' : numero(f.dias)) +
            (f.kitsAperturas > 0 ? nota(`+ ${numero(f.kitsAperturas)} p/ aperturas`) : ''),
        ],
        [TDN, f.leadTime == null ? '—' : `${numero(f.leadTime)} días`],
        [TD, estado(f)],
      ];
      if (conPedir) celdas.push([TDN, f.pedir ? numero(f.cant) : '—'], [TDN, f.pedir ? pesos(f.monto) : '—']);
      return `<tr>${celdas.map(([css, html]) => `<td style="${css}">${html}</td>`).join('')}</tr>`;
    })
    .join('');
  return `<table style="border-collapse:collapse;width:100%;font-size:13px;"><thead><tr>${enc.map((h) => `<th style="${TH}">${h}</th>`).join('')}</tr></thead><tbody>${cuerpo}</tbody></table>`;
}

/** El aviso de Qué pedir: lo urgente que no trae compra porque no tiene proveedor en Zoho. */
function avisoSinProveedor(filas: FilaQuePedir[]): string {
  if (!filas.length) return '';
  const { titulo, detalle } = textoSinProveedor(filas.length, DIAS_QUE_PEDIR);
  return (
    `<div data-sin-proveedor style="background:#fbefd9;color:#96600f;padding:8px 10px;border-radius:6px;margin:0 0 10px;">` +
    `<p style="margin:0;"><b>${esc(titulo)}</b>${esc(detalle)}</p>` +
    `<ul style="margin:6px 0 0;padding-left:20px;">${filas.map((f) => `<li>${esc(renglonSinProveedor(f))}</li>`).join('')}</ul></div>`
  );
}

/** Asunto y HTML del correo de un tipo; null si a ese tipo no le toca nada urgente (lo que solo viene en camino no dispara). */
export function correoAlerta(
  d: DatosCorreo,
  tipo: TipoCorreo,
  ahora: Date,
): { asunto: string; html: string } | null {
  const { filas, conteo: c, kpis, sinProveedor } = quePedirCorreo(d);
  if (!sinProveedor.length && !URGENTES[tipo].some((n) => c[n] > 0)) return null;
  const conPedir = tipo === 'compras';
  const asunto =
    `Alerta de stock · ${plural(c.agotado, 'agotado', 'agotados')} · ` +
    (conPedir ? `${kpis.articulos} por pedir` : `${c.porAgotarse} por agotarse`) +
    (sinProveedor.length ? ` · ${sinProveedor.length} sin proveedor` : '');
  const horas = d.ultimaSync ? (ahora.getTime() - Date.parse(d.ultimaSync)) / 36e5 : null;
  const avisos = [
    horas == null
      ? 'Las existencias están sin sincronizar con Zoho: revisa la pantalla antes de actuar.'
      : horas > d.maxEdadSyncHoras
        ? `Las existencias tienen más de ${Math.floor(horas)} h sin sincronizar con Zoho.`
        : '',
    conPedir && d.edadHoras > 36
      ? 'La simulación se calculó hace más de 36 horas: las cantidades pueden no estar al día.'
      : '',
  ].filter(Boolean);
  const secciones = NIVELES_TIPO[tipo]
    .map((n) => {
      const suyas = filas.filter((f) => nivelDe(f) === n);
      if (!suyas.length) return '';
      return `<h2 style="font-size:15px;margin:18px 0 6px;color:${TONO[n]};">${ETIQUETA[n]} (${suyas.length})</h2>${tabla(suyas, conPedir)}`;
    })
    .join('');
  const dato = (k: string, v: string | number) => `${k}: <b>${v}</b>`;
  // Compras: las mismas cuatro tarjetas de Qué pedir.
  const resumen = (
    conPedir
      ? [
          dato('Artículos a pedir', kpis.articulos),
          dato('Monto a comprar (sin IVA)', pesos(kpis.monto)),
          dato('Proveedores con pedido', kpis.proveedores),
          dato(`Con menos de ${DIAS_QUE_PEDIR} días`, kpis.cortos),
        ]
      : NIVELES_TIPO.ventas.map((n) => dato(ETIQUETA[n], c[n]))
  ).join(' · ');
  const url = `${URL_PORTAL}${BASE}/comercializadora?${PARAM_MARCA}=${MARCA_CORREO}`;
  const html =
    `<div style="font-family:Segoe UI,Arial,sans-serif;color:#1b1b1b;max-width:960px;">` +
    `<h1 style="font-size:20px;margin:0 0 4px;">Alerta de stock</h1>` +
    `<p data-resumen style="margin:0 0 10px;color:#555;">${resumen}</p>` +
    avisos
      .map((t) => `<p style="background:#fbefd9;color:#96600f;padding:8px 10px;border-radius:6px;">${t}</p>`)
      .join('') +
    avisoSinProveedor(sinProveedor) +
    secciones +
    `<p style="margin:24px 0 0;"><a href="${url}" target="_blank" rel="noopener" style="display:inline-block;padding:10px 18px;background:#1b1b1b;color:#ffffff;text-decoration:none;border-radius:8px;font-size:14px;font-weight:600;">Abrir Qué pedir</a></p>` +
    `<p style="margin-top:14px;font-size:10px;color:#999;">Lo mismo que Qué pedir a ${DIAS_QUE_PEDIR} días para The Coffee, al momento del envío. Solo artículos activos, sin kits.</p></div>`;
  return { asunto, html };
}
