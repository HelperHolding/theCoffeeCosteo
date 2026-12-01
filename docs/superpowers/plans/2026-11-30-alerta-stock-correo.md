# Alerta de bajo stock · fase 2 (correo diario) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Un correo diario a las 07:00 CDMX (lunes a sábado) con la alerta de bajo stock. Compras recibe los cuatro niveles con el pedido sugerido; ventas, solo Agotado y Por agotarse. Se apaga y se prende, y sus destinatarios se editan, desde Configuración. Tiene una vista previa en el portal.

**Architecture:** Igual que el correo de la OV sugerida:
- Vercel Cron llama una ruta del portal (`/api/comercializadora/alerta-stock`) con `Authorization: Bearer CRON_SECRET`.
- La ruta lee Supabase con el cliente de servicio (`clienteServicio`), calcula la alerta con `leerAlertaStock` (fase 1) y envía con `enviarCorreoInterno`.
- La lógica de la corrida está en una función con dependencias inyectables (`correrAlertaStock(deps)`), para probarla sin red.
- El HTML del correo lo arma una función pura, que también usa la vista previa.

**Tech Stack:** Next.js 16 App Router (leer `node_modules/next/dist/docs/` antes de escribir código de Next, como pide AGENTS.md), route handlers, Vercel Cron (`vercel.json`), Supabase (cliente de servicio), Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-11-30-alerta-bajo-stock-design.md` §3 (correo) y §6 (decisiones de la fase 1: el correo se arma en el portal).

## Decisiones de este plan contra el spec

Se escriben en el spec en la tarea 5:

1. **Disparo:** Vercel Cron a una ruta del portal (`0 13 * * 1-6` UTC = 07:00 CDMX), no `pg_cron`/`com_invocar` a una Edge Function. La alerta necesita el motor del plan, que corre en el portal. Es el mismo camino que la OV sugerida (`vercel.json`, `app/api/comercializadora/ov-sugerida/route.ts`).
2. **Interruptor `alerta_stock.activo`, apagado por omisión.** Fusionar no manda correos. Se prende en Configuración después de revisar la vista previa: el usuario pidió aprobar el primer correo.
3. **Destinatarios iniciales:** mientras `com_plan_config.config.alerta_stock` no exista, las dos listas son las que dio el usuario el 30 nov: halim@helperholding.com, emarin@mx.thecoffee.jp, jbauer@mx.thecoffee.jp y gbuenfil@mx.thecoffee.jp. Están en ambas listas, así que reciben todo.
4. **Un solo correo por persona:** quien está en las dos listas recibe solo el correo de compras, que ya incluye lo de ventas.
5. **Una corrida buena por día:** si ya hay una corrida `ok` hoy (CDMX) en `com_sync_log` con el proceso `com-alerta-stock`, la siguiente se omite, salvo `?forzar=1`.
6. **Guardar la configuración:** la sección se guarda con su propia acción (`guardarAlertaStock`), como WhatsApp, porque `normalizarConfig` descarta las claves que no conoce. No dispara el recálculo de mínimos.

## Global Constraints

- **Horario:** 07:00 CDMX de lunes a sábado. `vercel.json`: `{ "path": "/api/comercializadora/alerta-stock", "schedule": "0 13 * * 1-6" }`.
- **Contenido por lista:**
  - Compras recibe los cuatro niveles (Agotado, Por agotarse, Pedir ya, Vigilar), con pedido sugerido y monto.
  - Ventas recibe solo Agotado y Por agotarse, sin pedido ni monto.
- **Cuándo no se manda:**
  - Si a una lista no le toca nada urgente, no se le manda correo. Urgente para compras: Agotado, Por agotarse o Pedir ya. Para ventas: Agotado o Por agotarse. Vigilar solo no dispara envío.
  - Una lista vacía no recibe nada.
- **Formato del correo:** HTML con estilos en línea, sin adjuntos, imágenes ni scripts. Arriba lleva un aviso si la última sincronización con Zoho tiene más de `max_edad_sync_horas` (2) horas, y lleva un enlace a `https://portal.thecoffeemexico.com/comercializadora/alerta-stock` (`URL_PORTAL` de `lib/mcp/config.ts`).
- **Asuntos:**
  - Compras: «Alerta de stock · N agotados · M por pedir».
  - Ventas: «Alerta de stock · N agotados · K por agotarse».
  - Singular con 1 («1 agotado»).
- **Solo lectura:** nunca escribe en Zoho. Escribe solo `com_sync_log` y, desde Configuración, `com_plan_config.config.alerta_stock` con su historial.
- **Ruta:** sin `CRON_SECRET` configurado nunca corre, y sin llave de servicio responde 503 (como OV).
- **Fallas:** si la corrida falla y la anterior también falló, se avisa a `config.auto.correos`.

## Review Focus

1. **Cron que corre dos veces el mismo día** (reintento de Vercel): la segunda corrida se omite y nadie recibe el correo dos veces. Prueba en la tarea 2.
2. **Correo no configurado** (`CORREO_URL` o `CORREO_LLAVE` faltan, por ejemplo en una vista previa de Vercel): la corrida queda registrada como no ok, no truena, y no cuenta como «ya se envió hoy». Prueba en la tarea 2.
3. **Nombres o proveedores de Zoho con `<`, `&` o comillas:** se escapan en el HTML del correo. Prueba en la tarea 1.
4. **Configuración guardada con listas vacías a propósito:** se respeta (nadie recibe) y no se vuelve a los destinatarios iniciales. Prueba en la tarea 1.
5. **Falla del motor o de Supabase a la mitad:** la corrida se registra con su error, la ruta responde 500 genérico y la falla consecutiva avisa una vez. Pruebas en las tareas 2 y 3.

---

## File Structure

| Archivo | Responsabilidad |
|---|---|
| `lib/comercializadora/alertaStockCorreo.ts` (crear) | Puro: configuración y destinatarios, y el HTML y asunto del correo. |
| `lib/comercializadora/alertaStockEnvio.ts` (crear) | La corrida (`correrAlertaStock`) y sus dependencias reales (servidor). |
| `app/api/comercializadora/alerta-stock/route.ts` (crear) | La ruta del cron. |
| `vercel.json` (modificar) | El horario. |
| `app/(comercializadora)/comercializadora/acciones.ts` (modificar) | `guardarAlertaStock`. |
| `components/comercializadora/alerta-stock-config.tsx` (crear) | Sección de Configuración. |
| `app/(comercializadora)/comercializadora/configuracion/page.tsx` (modificar) | Montar la sección. |
| `app/(comercializadora)/comercializadora/alerta-stock/correo/page.tsx` (crear) | Vista previa del correo de hoy. |

---

### Task 1: Configuración, destinatarios y HTML del correo

**Files:**
- Create: `lib/comercializadora/alertaStockCorreo.ts`
- Test: `tests/comercializadora/alerta-stock-correo.test.ts`

**Interfaces:**
- Consumes: `AlertaStock`, `FilaAlerta`, `NivelAlerta`, `NIVELES`, `ETIQUETA_NIVEL` de `lib/comercializadora/alertaStock.ts`; `DatosAlerta` de `lib/comercializadora/alertaStockDatos.ts` (solo el tipo); `esc` de `lib/comercializadora/exportar/html.ts`; `pesos`, `numero` de `formato.ts`; `fechaCorta` de `fechas.ts`; `URL_PORTAL` de `lib/mcp/config.ts`.
- Produces:
  ```ts
  export type TipoCorreo = 'compras' | 'ventas';
  export const DESTINATARIOS_INICIALES: string[];
  export type ConfigAlertaStock = { activo: boolean; compras: string[]; ventas: string[] };
  export function configAlertaStock(config: unknown): ConfigAlertaStock;
  export function destinatarios(c: ConfigAlertaStock): Record<TipoCorreo, string[]>; // ventas sin quien ya está en compras
  export type DatosCorreo = Pick<DatosAlerta, 'alerta' | 'ultimaSync' | 'maxEdadSyncHoras'>;
  export function correoAlerta(d: DatosCorreo, tipo: TipoCorreo, ahora: Date): { asunto: string; html: string } | null; // null: nada urgente
  ```

Antes de escribir el import de `DatosAlerta`, confirma que `alertaStockDatos.ts` empieza con `import 'server-only'`. Si es así, importa **solo el tipo** (`import type`), que no carga el módulo. Si Vitest se queja, define `DatosCorreo` a mano con esos tres campos y déjalo en el ledger.

- [ ] **Step 1: Write the failing test**

```ts
// tests/comercializadora/alerta-stock-correo.test.ts
import { describe, expect, it } from 'vitest';
import { configAlertaStock, correoAlerta, destinatarios, DESTINATARIOS_INICIALES } from '@/lib/comercializadora/alertaStockCorreo';
import type { FilaAlerta, NivelAlerta } from '@/lib/comercializadora/alertaStock';

const f = (o: Partial<FilaAlerta>): FilaAlerta => ({
  nivel: 'agotado', sku: 'INS-DES-001', nombre: 'Vaso 12 oz', estatus: 'Compra Recurrente', proveedor: 'Prov A', categoria: 'DES',
  disponible: 0, faltante: 0, ventaDiaria: 5, dias: 0, enCamino: 0, llega: null, llegaTarde: false, llegaAtrasada: false,
  minimo: 50, maximo: 200, bajoMinimo: true, pedir: 200, monto: 2000, sinCosto: false, ...o,
});
const datos = (filas: FilaAlerta[], ultimaSync: string | null = '2026-11-30T12:30:00Z') => {
  const conteo = Object.fromEntries((['agotado', 'porAgotarse', 'pedir', 'vigilar'] as NivelAlerta[]).map((n) => [n, filas.filter((x) => x.nivel === n).length])) as Record<NivelAlerta, number>;
  return { alerta: { filas, conteo, montoPedir: filas.filter((x) => x.bajoMinimo).reduce((a, x) => a + x.monto, 0) }, ultimaSync, maxEdadSyncHoras: 2 };
};
const AHORA = new Date('2026-11-30T13:00:00Z');

describe('configuración y destinatarios del correo', () => {
  it('sin configuración guardada: apagado y los destinatarios iniciales en las dos listas', () => {
    expect(configAlertaStock({})).toEqual({ activo: false, compras: DESTINATARIOS_INICIALES, ventas: DESTINATARIOS_INICIALES });
    expect(DESTINATARIOS_INICIALES).toEqual(['halim@helperholding.com', 'emarin@mx.thecoffee.jp', 'jbauer@mx.thecoffee.jp', 'gbuenfil@mx.thecoffee.jp']);
  });
  it('configuración guardada: se respeta, también vacía; correos inválidos fuera, minúsculas y sin repetir', () => {
    expect(configAlertaStock({ alerta_stock: { activo: true, compras: [], ventas: [] } })).toEqual({ activo: true, compras: [], ventas: [] });
    expect(configAlertaStock({ alerta_stock: { activo: 'si', compras: ['A@x.com', 'a@x.com', 'malo', 3], ventas: 'b@x.com' } }))
      .toEqual({ activo: false, compras: ['a@x.com'], ventas: [] });
  });
  it('quien está en las dos listas recibe solo el de compras', () => {
    expect(destinatarios({ activo: true, compras: ['a@x.com', 'b@x.com'], ventas: ['b@x.com', 'c@x.com'] }))
      .toEqual({ compras: ['a@x.com', 'b@x.com'], ventas: ['c@x.com'] });
  });
});

describe('correo de la alerta', () => {
  const filas = [
    f({ sku: 'A', nombre: 'Café <grano> & "molido"', proveedor: 'JOSÉ & HIJOS', nivel: 'agotado', faltante: 3 }),
    f({ sku: 'B', nivel: 'porAgotarse', dias: 3.4, enCamino: 10, llega: '2026-12-10', llegaTarde: true }),
    f({ sku: 'C', nivel: 'pedir', dias: 9, pedir: 155, monto: 1550 }),
    f({ sku: 'D', nivel: 'vigilar', dias: 16, bajoMinimo: false, pedir: 0, monto: 0 }),
  ];
  it('compras: cuatro niveles, pedir y monto, asunto con agotados y por pedir', () => {
    const c = correoAlerta(datos(filas), 'compras', AHORA)!;
    expect(c.asunto).toBe('Alerta de stock · 1 agotado · 1 por pedir');
    for (const t of ['Agotado', 'Por agotarse', 'Pedir ya', 'Vigilar', 'Pedir sugerido', '$1,550.00']) expect(c.html).toContain(t);
    expect(c.html).toContain('https://portal.thecoffeemexico.com/comercializadora/alerta-stock');
    expect(c.html).not.toMatch(/<script|<img|<link/);
  });
  it('ventas: solo Agotado y Por agotarse, sin pedir ni monto', () => {
    const v = correoAlerta(datos(filas), 'ventas', AHORA)!;
    expect(v.asunto).toBe('Alerta de stock · 1 agotado · 1 por agotarse');
    expect(v.html).not.toContain('Pedir sugerido');
    expect(v.html).not.toContain('Vigilar');
    expect(v.html).not.toContain('$1,550.00');
  });
  it('escapa el texto de Zoho y marca la llegada tardía', () => {
    const c = correoAlerta(datos(filas), 'compras', AHORA)!;
    expect(c.html).toContain('Café &lt;grano&gt; &amp; &quot;molido&quot;');
    expect(c.html).toContain('JOSÉ &amp; HIJOS');
    expect(c.html).not.toContain('<grano>');
    expect(c.html).toMatch(/color:#b3362b[^>]*>[^<]*10 dic/);
  });
  it('nada urgente para la lista: no hay correo (Vigilar solo no dispara)', () => {
    expect(correoAlerta(datos([filas[3]]), 'compras', AHORA)).toBeNull();
    expect(correoAlerta(datos([filas[2], filas[3]]), 'ventas', AHORA)).toBeNull();
    expect(correoAlerta(datos([filas[2]]), 'compras', AHORA)).not.toBeNull();
  });
  it('sincronización vieja o ausente: aviso arriba', () => {
    // Última sincronización 09:00 UTC y corrida 13:00 UTC: 4 h, más que el límite de 2 h.
    expect(correoAlerta(datos(filas, '2026-11-30T09:00:00Z'), 'ventas', AHORA)!.html).toContain('más de 4 h sin sincronizar con Zoho');
    expect(correoAlerta(datos(filas, null), 'ventas', AHORA)!.html).toContain('sin sincronizar con Zoho');
    expect(correoAlerta(datos(filas), 'ventas', AHORA)!.html).not.toContain('sin sincronizar con Zoho');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/comercializadora/alerta-stock-correo.test.ts`
Expected: FAIL: `Cannot find package '@/lib/comercializadora/alertaStockCorreo'`.

- [ ] **Step 3: Write the implementation**

```ts
// lib/comercializadora/alertaStockCorreo.ts
// Correo diario de la alerta de bajo stock (spec 2026-11-30 §3): configuración, destinatarios y HTML. Puro.
import { esc } from './exportar/html';
import { numero, pesos } from './formato';
import { fechaCorta } from './fechas';
import { URL_PORTAL } from '@/lib/mcp/config';
import { ETIQUETA_NIVEL, NIVELES, type FilaAlerta, type NivelAlerta } from './alertaStock';
import type { DatosAlerta } from './alertaStockDatos';

export type TipoCorreo = 'compras' | 'ventas';
/** Los que dio el usuario el 30 nov 2026 (reciben todo); valen mientras no se guarde alerta_stock en Configuración. */
export const DESTINATARIOS_INICIALES = ['halim@helperholding.com', 'emarin@mx.thecoffee.jp', 'jbauer@mx.thecoffee.jp', 'gbuenfil@mx.thecoffee.jp'];
export type ConfigAlertaStock = { activo: boolean; compras: string[]; ventas: string[] };
export type DatosCorreo = Pick<DatosAlerta, 'alerta' | 'ultimaSync' | 'maxEdadSyncHoras'>;

const NIVELES_TIPO: Record<TipoCorreo, NivelAlerta[]> = { compras: NIVELES, ventas: ['agotado', 'porAgotarse'] };
const URGENTES: Record<TipoCorreo, NivelAlerta[]> = { compras: ['agotado', 'porAgotarse', 'pedir'], ventas: ['agotado', 'porAgotarse'] };
const CORREO = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;

const lista = (x: unknown): string[] =>
  Array.isArray(x) ? [...new Set(x.filter((s): s is string => typeof s === 'string' && CORREO.test(s.trim())).map((s) => s.trim().toLowerCase()))] : [];

/** config.alerta_stock de com_plan_config; sin la clave, apagado y los destinatarios iniciales. Una lista vacía guardada se respeta. */
export function configAlertaStock(config: unknown): ConfigAlertaStock {
  const a = (config as { alerta_stock?: unknown } | null | undefined)?.alerta_stock as { activo?: unknown; compras?: unknown; ventas?: unknown } | undefined;
  if (!a || typeof a !== 'object') return { activo: false, compras: [...DESTINATARIOS_INICIALES], ventas: [...DESTINATARIOS_INICIALES] };
  return { activo: a.activo === true, compras: lista(a.compras), ventas: lista(a.ventas) };
}

/** Un solo correo por persona: quien está en compras no recibe además el de ventas. */
export function destinatarios(c: ConfigAlertaStock): Record<TipoCorreo, string[]> {
  const compras = new Set(c.compras);
  return { compras: c.compras, ventas: c.ventas.filter((x) => !compras.has(x)) };
}

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;
const ROJO = '#b3362b';
const TONO: Record<NivelAlerta, string> = { agotado: ROJO, porAgotarse: '#96600f', pedir: '#8c5f36', vigilar: '#2b2926' };
const TD = 'padding:6px 8px;border-bottom:1px solid #e3ded4;vertical-align:top;';
const TH = 'padding:6px 8px;border-bottom:1px solid #cfc8ba;text-align:left;font-size:12px;color:#555;';

function tabla(filas: FilaAlerta[], conPedir: boolean): string {
  const enc = ['Artículo', 'Proveedor', 'Inventario', 'Días', 'En camino', ...(conPedir ? ['Pedir sugerido', 'Monto'] : [])];
  const cuerpo = filas.map((f) => {
    const camino = f.enCamino > 0
      ? `${numero(f.enCamino)}${f.llega ? ` · llega <span style="${f.llegaTarde || f.llegaAtrasada ? `color:${ROJO};font-weight:600;` : ''}">${esc(fechaCorta(f.llega))}${f.llegaAtrasada ? ' (atrasada)' : ''}</span>` : ''}`
      : '—';
    const inv = `${numero(Math.max(0, f.disponible))}${f.faltante > 0 ? `<br><span style="color:${ROJO};font-size:12px;">faltan ${numero(f.faltante)} por surtir</span>` : ''}`;
    const pedir = conPedir ? `<td style="${TD}text-align:right;">${f.pedir > 0 ? numero(f.pedir) : '—'}</td><td style="${TD}text-align:right;">${f.pedir > 0 ? (f.sinCosto ? 'sin costo' : pesos(f.monto)) : '—'}</td>` : '';
    return `<tr><td style="${TD}">${esc(f.nombre)}<br><span style="color:#777;font-size:12px;">${esc(f.sku)}</span></td><td style="${TD}">${esc(f.proveedor || '—')}</td>`
      + `<td style="${TD}text-align:right;">${inv}</td><td style="${TD}text-align:right;">${numero(Math.round(f.dias * 10) / 10)}</td><td style="${TD}">${camino}</td>${pedir}</tr>`;
  }).join('');
  return `<table style="border-collapse:collapse;width:100%;font-size:13px;"><thead><tr>${enc.map((h) => `<th style="${TH}">${h}</th>`).join('')}</tr></thead><tbody>${cuerpo}</tbody></table>`;
}

/** Asunto y HTML del correo de un tipo; null si a ese tipo no le toca nada urgente (Vigilar solo no dispara). */
export function correoAlerta(d: DatosCorreo, tipo: TipoCorreo, ahora: Date): { asunto: string; html: string } | null {
  const c = d.alerta.conteo;
  if (!URGENTES[tipo].some((n) => c[n] > 0)) return null;
  const asunto = tipo === 'compras'
    ? `Alerta de stock · ${plural(c.agotado, 'agotado', 'agotados')} · ${c.pedir} por pedir`
    : `Alerta de stock · ${plural(c.agotado, 'agotado', 'agotados')} · ${c.porAgotarse} por agotarse`;
  const horas = d.ultimaSync ? (ahora.getTime() - Date.parse(d.ultimaSync)) / 36e5 : null;
  const aviso = horas == null
    ? 'Las existencias están sin sincronizar con Zoho: revisa la pantalla antes de actuar.'
    : horas > d.maxEdadSyncHoras ? `Las existencias tienen más de ${Math.floor(horas)} h sin sincronizar con Zoho.` : '';
  const conPedir = tipo === 'compras';
  const secciones = NIVELES_TIPO[tipo].map((n) => {
    const filas = d.alerta.filas.filter((f) => f.nivel === n);
    if (!filas.length) return '';
    return `<h2 style="font-size:15px;margin:18px 0 6px;color:${TONO[n]};">${ETIQUETA_NIVEL[n]} (${filas.length})</h2>${tabla(filas, conPedir)}`;
  }).join('');
  const resumen = NIVELES_TIPO[tipo].map((n) => `${ETIQUETA_NIVEL[n]}: <b>${c[n]}</b>`).join(' · ')
    + (conPedir ? ` · Por pedir: <b>${pesos(d.alerta.montoPedir)}</b>` : '');
  const url = `${URL_PORTAL}/comercializadora/alerta-stock`;
  const html = `<div style="font-family:Segoe UI,Arial,sans-serif;color:#1b1b1b;max-width:760px;">`
    + `<h1 style="font-size:20px;margin:0 0 4px;">Alerta de stock</h1>`
    + `<p style="margin:0 0 10px;color:#555;">${resumen}</p>`
    + (aviso ? `<p style="background:#fbefd9;color:#96600f;padding:8px 10px;border-radius:6px;">${aviso}</p>` : '')
    + secciones
    + `<p style="margin-top:18px;"><a href="${url}">Ver la alerta en el portal</a></p>`
    + `<p style="font-size:11px;color:#777;">Inventario = contable de Zoho más 3PL. Agotado: inventario ≤ 0 · Por agotarse: menos de 7 días`
    + (conPedir ? ' · Pedir ya: inventario + en camino ≤ mínimo · Vigilar: a 7 días de venta del mínimo' : '')
    + `. En camino cuenta solo OCs emitidas.</p></div>`;
  return { asunto, html };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/comercializadora/alerta-stock-correo.test.ts`
Expected: PASS (8 pruebas).

La prueba de llegada tardía busca `color:#b3362b` antes de «10 dic». Si `fechaCorta('2026-12-10')` no da «10 dic» (por ejemplo «10 dic.»), ajusta la regex de la prueba al formato real de `fechaCorta` y déjalo en el ledger.

- [ ] **Step 5: Commit**

```bash
git add lib/comercializadora/alertaStockCorreo.ts tests/comercializadora/alerta-stock-correo.test.ts
git commit -m "feat(alerta-stock): destinatarios y HTML del correo diario"
```

---

### Task 2: La corrida del correo

**Files:**
- Create: `lib/comercializadora/alertaStockEnvio.ts`
- Test: `tests/comercializadora/alerta-stock-envio.test.ts`

**Interfaces:**
- Consumes: tarea 1; `leerAlertaStock`, `DatosAlerta` (fase 1); `enviarCorreoInterno`, `ResultadoCorreo` de `lib/comercializadora/correoServidor.ts`; `com` de `consultas.ts`; `hoyCdmx` de `fechas.ts`.
- Produces:
  ```ts
  export const PROCESO_ALERTA = 'com-alerta-stock';
  export interface DepsAlerta {
    ahora: () => Date;
    config: () => Promise<unknown>;                       // com_plan_config.config tal cual
    leer: () => Promise<DatosAlerta>;
    enviadoHoy: (hoy: string) => Promise<boolean>;        // corrida ok de PROCESO_ALERTA desde la medianoche CDMX
    fallaAnterior: () => Promise<boolean>;                // la última corrida terminada falló
    enviar: (para: string[], asunto: string, html: string) => Promise<ResultadoCorreo>;
    bitacora: (f: { inicio: string; fin: string; ok: boolean; resumen: unknown; error: string | null }) => Promise<void>;
  }
  export type CorreoEnviado = { tipo: TipoCorreo; para: number; asunto: string; resultado: ResultadoCorreo | 'simulado' };
  export type ResumenAlerta = { omitida?: string; correos: CorreoEnviado[]; conteo: Record<NivelAlerta, number> | null };
  export async function correrAlertaStock(deps: DepsAlerta, o?: { forzar?: boolean; simular?: boolean }): Promise<ResumenAlerta>;
  export function depsReales(db: unknown): DepsAlerta;
  ```

**Reglas de la corrida:**
1. **Apagado:** si `alerta_stock.activo` no es `true` y no es simulación, devuelve `omitida: 'El correo diario está apagado en Configuración.'` sin leer nada ni escribir bitácora.
2. **Ya enviado hoy:** si no es `forzar` ni `simular` y `enviadoHoy(hoyCdmx(ahora))`, devuelve `omitida: 'Ya se envió hoy.'`.
3. **Envío:** lee la alerta. Por cada tipo (compras, luego ventas) con destinatarios y con correo (no null), envía, o `'simulado'` si es simulación.
4. **Bitácora:** `ok` = ningún resultado `'fallo'` ni `'no-configurado'`. Simulación no escribe bitácora.
5. **Racha:** si `!ok` y `fallaAnterior()` dio `true` antes de escribir esta corrida, manda un aviso a `config.auto.correos` (si hay): asunto «⚠ El correo de la alerta de stock falló 2 veces seguidas», con el error en el cuerpo.
6. **Excepción** (lectura, motor): bitácora con `ok: false` y el mensaje, la misma regla de racha, y se vuelve a lanzar.

- [ ] **Step 1: Write the failing test**

```ts
// tests/comercializadora/alerta-stock-envio.test.ts
import { describe, expect, it, vi } from 'vitest';
vi.mock('server-only', () => ({}));
import { correrAlertaStock, type DepsAlerta } from '@/lib/comercializadora/alertaStockEnvio';
import type { FilaAlerta } from '@/lib/comercializadora/alertaStock';

const fila = (o: Partial<FilaAlerta>): FilaAlerta => ({
  nivel: 'agotado', sku: 'A', nombre: 'Vaso', estatus: 'Compra Recurrente', proveedor: 'P', categoria: 'DES', disponible: 0, faltante: 0,
  ventaDiaria: 1, dias: 0, enCamino: 0, llega: null, llegaTarde: false, llegaAtrasada: false, minimo: 5, maximo: 10, bajoMinimo: true,
  pedir: 10, monto: 100, sinCosto: false, ...o,
});
const alerta = (filas: FilaAlerta[]) => ({
  alerta: { filas, conteo: { agotado: filas.filter((f) => f.nivel === 'agotado').length, porAgotarse: 0, pedir: filas.filter((f) => f.nivel === 'pedir').length, vigilar: 0 }, montoPedir: 100 },
  ultimaSync: '2026-11-30T12:50:00Z', maxEdadSyncHoras: 2, sinMinimos: false, ventaPlan: null, hoy: '2026-11-30',
});
function deps(o: Partial<DepsAlerta> & { cfg?: unknown } = {}) {
  const d = {
    ahora: () => new Date('2026-11-30T13:00:00Z'),
    config: vi.fn(async () => o.cfg ?? { alerta_stock: { activo: true, compras: ['c@x.com'], ventas: ['c@x.com', 'v@x.com'] }, auto: { correos: ['ti@x.com'] } }),
    leer: vi.fn(async () => alerta([fila({})])),
    enviadoHoy: vi.fn(async () => false),
    fallaAnterior: vi.fn(async () => false),
    enviar: vi.fn(async () => 'enviado' as const),
    bitacora: vi.fn(async () => {}),
    ...o,
  };
  return d as typeof d & DepsAlerta;
}

describe('corrida del correo de la alerta', () => {
  it('apagado: no lee, no envía, no escribe bitácora', async () => {
    const d = deps({ cfg: { alerta_stock: { activo: false, compras: ['c@x.com'], ventas: [] } } });
    expect((await correrAlertaStock(d)).omitida).toBe('El correo diario está apagado en Configuración.');
    expect(d.leer).not.toHaveBeenCalled();
    expect(d.bitacora).not.toHaveBeenCalled();
  });
  it('sin configuración guardada está apagado (los destinatarios iniciales no reciben hasta prenderlo)', async () => {
    const d = deps({ cfg: {} });
    expect((await correrAlertaStock(d)).omitida).toBe('El correo diario está apagado en Configuración.');
  });
  it('manda compras a su lista y ventas solo a quien no está en compras; registra ok', async () => {
    const d = deps();
    const r = await correrAlertaStock(d);
    expect(d.enviar).toHaveBeenCalledTimes(2);
    expect(d.enviar.mock.calls[0][0]).toEqual(['c@x.com']);
    expect(d.enviar.mock.calls[1][0]).toEqual(['v@x.com']);
    expect(r.correos.map((c) => [c.tipo, c.para, c.resultado])).toEqual([['compras', 1, 'enviado'], ['ventas', 1, 'enviado']]);
    expect(d.bitacora.mock.calls[0][0]).toMatchObject({ ok: true, error: null });
  });
  it('ya se envió hoy: se omite; forzar lo vuelve a mandar', async () => {
    const d = deps({ enviadoHoy: vi.fn(async () => true) });
    expect((await correrAlertaStock(d)).omitida).toBe('Ya se envió hoy.');
    expect(d.enviar).not.toHaveBeenCalled();
    await correrAlertaStock(d, { forzar: true });
    expect(d.enviar).toHaveBeenCalled();
  });
  it('simular: arma los correos aunque esté apagado, no envía ni escribe bitácora', async () => {
    const d = deps({ cfg: { alerta_stock: { activo: false, compras: ['c@x.com'], ventas: [] } } });
    const r = await correrAlertaStock(d, { simular: true });
    expect(r.correos.map((c) => c.resultado)).toEqual(['simulado']);
    expect(d.enviar).not.toHaveBeenCalled();
    expect(d.bitacora).not.toHaveBeenCalled();
  });
  it('nada urgente: no se envía, pero la corrida queda ok (no se repite en el día)', async () => {
    const d = deps({ leer: vi.fn(async () => alerta([])) });
    const r = await correrAlertaStock(d);
    expect(r.correos).toEqual([]);
    expect(d.bitacora.mock.calls[0][0]).toMatchObject({ ok: true });
  });
  it('correo no configurado: queda no ok, sin aviso si la anterior salió bien', async () => {
    const d = deps({ enviar: vi.fn(async () => 'no-configurado' as const) });
    await correrAlertaStock(d);
    expect(d.bitacora.mock.calls[0][0]).toMatchObject({ ok: false });
    expect(d.enviar).toHaveBeenCalledTimes(2); // los dos correos; ningún aviso
  });
  it('segunda falla seguida: avisa una vez a auto.correos', async () => {
    const enviar = vi.fn(async (para: string[]) => (para[0] === 'ti@x.com' ? 'enviado' as const : 'fallo' as const));
    const d = deps({ enviar, fallaAnterior: vi.fn(async () => true) });
    await correrAlertaStock(d);
    const aviso = enviar.mock.calls.find((c) => c[0][0] === 'ti@x.com');
    expect(aviso?.[1]).toBe('⚠ El correo de la alerta de stock falló 2 veces seguidas');
  });
  it('si la lectura truena: bitácora con el error y se relanza', async () => {
    const d = deps({ leer: vi.fn(async () => { throw new Error('motor caído'); }) });
    await expect(correrAlertaStock(d)).rejects.toThrow('motor caído');
    expect(d.bitacora.mock.calls[0][0]).toMatchObject({ ok: false, error: 'motor caído' });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/comercializadora/alerta-stock-envio.test.ts`
Expected: FAIL: `Cannot find package '@/lib/comercializadora/alertaStockEnvio'`.

- [ ] **Step 3: Write the implementation**

```ts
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
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/comercializadora/alerta-stock-envio.test.ts`
Expected: PASS (9 pruebas).

- [ ] **Step 5: Typecheck and commit**

Run: `npx tsc --noEmit -p .`
Expected: sin errores.

```bash
git add lib/comercializadora/alertaStockEnvio.ts tests/comercializadora/alerta-stock-envio.test.ts
git commit -m "feat(alerta-stock): corrida del correo diario con una vez por día y aviso de fallas"
```

---

### Task 3: La ruta del cron y el horario

**Files:**
- Create: `app/api/comercializadora/alerta-stock/route.ts`
- Modify: `vercel.json`
- Test: `tests/comercializadora/alerta-stock-ruta.test.ts`

**Interfaces:**
- Consumes: `correrAlertaStock`, `depsReales` (tarea 2); `autorizadoCron` de `lib/cron.ts`; `clienteServicio` de `lib/sucursales/corte-servidor.ts`.
- Produces: `GET /api/comercializadora/alerta-stock[?forzar=1][&simular=1]` → JSON `ResumenAlerta`; 401 sin `Bearer CRON_SECRET`; 503 sin llave de servicio; 500 genérico si la corrida truena.

- [ ] **Step 1: Write the failing test**

Abre `tests/portal/ov-sugerida-ruta.test.ts` y copia su forma: el mock de `server-only`, el de `@/lib/sucursales/corte-servidor` y `vi.stubEnv('CRON_SECRET', …)`.

```ts
// tests/comercializadora/alerta-stock-ruta.test.ts
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('server-only', () => ({}));
const m = vi.hoisted(() => ({ correr: vi.fn(), cliente: vi.fn(() => ({})) }));
vi.mock('@/lib/comercializadora/alertaStockEnvio', () => ({ correrAlertaStock: m.correr, depsReales: () => ({}) }));
vi.mock('@/lib/sucursales/corte-servidor', () => ({ clienteServicio: m.cliente }));
import { GET } from '@/app/api/comercializadora/alerta-stock/route';

const req = (q = '', auth = 'Bearer secreto-cron') => new Request(`http://x/api/comercializadora/alerta-stock${q}`, { headers: auth ? { Authorization: auth } : {} });

describe('ruta del correo de la alerta de stock', () => {
  beforeEach(() => { vi.stubEnv('CRON_SECRET', 'secreto-cron'); m.correr.mockReset(); m.cliente.mockReset(); m.cliente.mockReturnValue({}); });
  it('sin el secreto del cron: 401 y no corre', async () => {
    expect((await GET(req('', 'Bearer otro'))).status).toBe(401);
    vi.stubEnv('CRON_SECRET', '');
    expect((await GET(req())).status).toBe(401);
    expect(m.correr).not.toHaveBeenCalled();
  });
  it('sin llave de servicio: 503', async () => {
    m.cliente.mockReturnValue(null);
    expect((await GET(req())).status).toBe(503);
  });
  it('corre y pasa forzar y simular de la URL', async () => {
    m.correr.mockResolvedValue({ correos: [], conteo: null });
    const r = await GET(req('?forzar=1&simular=1'));
    expect(r.status).toBe(200);
    expect(m.correr.mock.calls[0][1]).toEqual({ forzar: true, simular: true });
  });
  it('si la corrida truena: 500 genérico, sin el detalle', async () => {
    m.correr.mockRejectedValue(new Error('detalle interno'));
    const r = await GET(req());
    expect(r.status).toBe(500);
    expect(await r.text()).not.toContain('detalle interno');
  });
  it('el cron de Vercel la llama a las 13:00 UTC (07:00 CDMX) de lunes a sábado', () => {
    const v = JSON.parse(readFileSync('vercel.json', 'utf8')) as { crons: { path: string; schedule: string }[] };
    expect(v.crons).toContainEqual({ path: '/api/comercializadora/alerta-stock', schedule: '0 13 * * 1-6' });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/comercializadora/alerta-stock-ruta.test.ts`
Expected: FAIL: no resuelve `@/app/api/comercializadora/alerta-stock/route`.

- [ ] **Step 3: Write the route and the schedule**

```ts
// app/api/comercializadora/alerta-stock/route.ts
import { correrAlertaStock, depsReales } from '@/lib/comercializadora/alertaStockEnvio';
import { autorizadoCron } from '@/lib/cron';
import { clienteServicio } from '@/lib/sucursales/corte-servidor';

export const runtime = 'nodejs';
// El motor del plan lee el histórico de pedidos (frío: decenas de segundos) más el envío por destinatario.
export const maxDuration = 300;

/**
 * Correo diario de la alerta de bajo stock (spec 2026-11-30 §3): Vercel Cron de lunes a sábado 13:00 UTC (07:00 CDMX)
 * con `Authorization: Bearer CRON_SECRET`. ?forzar=1 manda aunque ya se haya enviado hoy; ?simular=1 arma sin enviar.
 */
export async function GET(req: Request) {
  if (!autorizadoCron(req)) return Response.json({ error: 'No autorizado.' }, { status: 401 });
  const db = clienteServicio();
  if (!db) return Response.json({ error: 'Falta la llave de servicio de Supabase.' }, { status: 503 });
  try {
    const p = new URL(req.url).searchParams;
    return Response.json(await correrAlertaStock(depsReales(db), { forzar: p.get('forzar') === '1', simular: p.get('simular') === '1' }));
  } catch (e) {
    console.error('[comercializadora] alerta-stock', e instanceof Error ? e.message : e);
    return Response.json({ error: 'La alerta de stock no se pudo enviar.' }, { status: 500 });
  }
}
```

En `vercel.json`, agrega al arreglo `crons`:

```json
    { "path": "/api/comercializadora/alerta-stock", "schedule": "0 13 * * 1-6" }
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/comercializadora/alerta-stock-ruta.test.ts tests/portal/ov-sugerida-ruta.test.ts`
Expected: PASS. La de OV sigue en verde: su cron no cambió.

- [ ] **Step 5: Commit**

```bash
git add app/api/comercializadora/alerta-stock/route.ts vercel.json tests/comercializadora/alerta-stock-ruta.test.ts
git commit -m "feat(alerta-stock): ruta del cron, 07:00 CDMX de lunes a sábado"
```

---

### Task 4: Configuración y vista previa

**Files:**
- Modify: `app/(comercializadora)/comercializadora/acciones.ts` (acción `guardarAlertaStock`)
- Create: `components/comercializadora/alerta-stock-config.tsx`
- Modify: `app/(comercializadora)/comercializadora/configuracion/page.tsx`
- Create: `app/(comercializadora)/comercializadora/alerta-stock/correo/page.tsx`
- Test: `tests/comercializadora/alerta-stock-config.test.tsx`

**Interfaces:**
- Consumes: `configAlertaStock`, `correoAlerta`, `destinatarios`, `ConfigAlertaStock` (tarea 1); `leerAlertaStock` (fase 1); `validarCorreos` de `lib/comercializadora/config.ts`; `editorCom`, `fallo`, `SOLO_LECTURA`, `Resultado` de `acciones.ts`.
- Produces:
  ```ts
  // acciones.ts
  export async function guardarAlertaStock(activo: boolean, comprasTxt: string, ventasTxt: string): Promise<Resultado>;
  // componente (cliente)
  export function AlertaStockConfig(p: { config: ConfigAlertaStock; editable: boolean }): JSX.Element;
  ```

**Sección en Configuración**, con el mismo estilo que `WhatsappConfig` (`section.placa`):
- Título «Correo de la alerta de stock».
- Texto: «Todos los días a las 07:00, de lunes a sábado. Compras recibe los cuatro niveles con el pedido sugerido; ventas, solo Agotado y Por agotarse. Quien esté en las dos listas recibe un solo correo, el de compras.»
- Casilla «Enviar el correo diario».
- Dos `<textarea aria-label>`: «Correos de compras» y «Correos de ventas», separados por coma o renglón.
- Enlace «Ver cómo llega el correo de hoy» a `/comercializadora/alerta-stock/correo`.
- Botón «Guardar correo de la alerta» (solo editores), con el mensaje «Guardado.» o el error.

**Acción `guardarAlertaStock`:**
- Valida cada texto con `validarCorreos` (texto vacío = lista vacía, permitido). Error: «Correos de compras: …» o «Correos de ventas: …».
- Lee `com_plan_config`; sin cambios responde «No hay cambios que guardar».
- Escribe `config: { ...actual, alerta_stock: { activo, compras, ventas } }` con `version + 1`, condicionado a la versión.
- Agrega historial `{ ambito: 'config', clave: 'alerta_stock', valor_anterior, valor_nuevo }` y `revalidatePath('/comercializadora/configuracion')`.
- No llama a `com-minmax`.
- Es la misma forma que `guardarWhatsapp` (`acciones.ts`, cerca de la línea 521); cópiala.

**Vista previa `/comercializadora/alerta-stock/correo`:**
- Lectura de Comercializadora: `sesionComercializadora()`, `leerAlertaStock(db)` y `configAlertaStock` de la config guardada.
- Encabezado «Correo de la alerta de stock».
- Un aviso: «El envío diario está apagado: nadie lo recibe hasta prenderlo en Configuración.» si `!activo`; si no, «Se envía a las 07:00 de lunes a sábado.»
- Por cada tipo (compras, ventas):
  - Título y destinatarios (`destinatarios(cfg)[tipo].join(', ')` o «nadie»).
  - El asunto.
  - El correo en `<iframe title="Correo de {tipo}" srcDoc={html} sandbox="" className="h-[640px] w-full rounded-xl border border-line bg-white" />`.
  - Si `correoAlerta` da null: «Hoy no se mandaría: no hay nada urgente para esta lista.».

- [ ] **Step 1: Write the failing test**

Abre `tests/portal/com-whatsapp-config.test.tsx` y copia su forma de mockear `next/navigation` y la acción.

```tsx
// tests/comercializadora/alerta-stock-config.test.tsx
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

const guardar = vi.fn(async () => ({ ok: true as const }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('@/app/(comercializadora)/comercializadora/acciones', () => ({ guardarAlertaStock: (...a: unknown[]) => guardar(...(a as [])) }));

import { AlertaStockConfig } from '@/components/comercializadora/alerta-stock-config';

describe('configuración del correo de la alerta', () => {
  it('muestra el estado y las listas; guarda lo editado', async () => {
    render(<AlertaStockConfig config={{ activo: false, compras: ['a@x.com'], ventas: ['b@x.com', 'c@x.com'] }} editable />);
    expect((screen.getByRole('checkbox', { name: 'Enviar el correo diario' }) as HTMLInputElement).checked).toBe(false);
    expect((screen.getByLabelText('Correos de ventas') as HTMLTextAreaElement).value).toBe('b@x.com, c@x.com');
    expect(screen.getByRole('link', { name: 'Ver cómo llega el correo de hoy' }).getAttribute('href')).toBe('/comercializadora/alerta-stock/correo');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Enviar el correo diario' }));
    fireEvent.change(screen.getByLabelText('Correos de compras'), { target: { value: 'a@x.com, d@x.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar correo de la alerta' }));
    await waitFor(() => expect(guardar).toHaveBeenCalledWith(true, 'a@x.com, d@x.com', 'b@x.com, c@x.com'));
    expect(await screen.findByText('Guardado.')).toBeTruthy();
  });
  it('solo lectura: sin botón y con campos deshabilitados', () => {
    render(<AlertaStockConfig config={{ activo: true, compras: [], ventas: [] }} editable={false} />);
    expect(screen.queryByRole('button', { name: 'Guardar correo de la alerta' })).toBeNull();
    expect((screen.getByLabelText('Correos de compras') as HTMLTextAreaElement).disabled).toBe(true);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/comercializadora/alerta-stock-config.test.tsx`
Expected: FAIL: no resuelve `@/components/comercializadora/alerta-stock-config`.

- [ ] **Step 3: Write the component**

```tsx
// components/comercializadora/alerta-stock-config.tsx
'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { guardarAlertaStock } from '@/app/(comercializadora)/comercializadora/acciones';
import type { ConfigAlertaStock } from '@/lib/comercializadora/alertaStockCorreo';

export function AlertaStockConfig({ config, editable }: { config: ConfigAlertaStock; editable: boolean }) {
  const router = useRouter();
  const [activo, setActivo] = useState(config.activo);
  const [compras, setCompras] = useState(config.compras.join(', '));
  const [ventas, setVentas] = useState(config.ventas.join(', '));
  const [msg, setMsg] = useState<string | null>(null);
  const [pendiente, iniciar] = useTransition();
  const area = 'w-full rounded-[10px] border border-line bg-surface px-2 py-1.5 text-sm text-ink';
  return (
    <section className="placa mt-4 space-y-3 px-4 py-3 text-sm">
      <h2 className="font-semibold">Correo de la alerta de stock</h2>
      <p className="text-muted-foreground">
        Todos los días a las 07:00, de lunes a sábado. Compras recibe los cuatro niveles con el pedido sugerido; ventas, solo Agotado y
        Por agotarse. Quien esté en las dos listas recibe un solo correo, el de compras.
      </p>
      <label className="flex items-center gap-2">
        <input type="checkbox" checked={activo} disabled={!editable} onChange={(e) => setActivo(e.target.checked)} />
        Enviar el correo diario
      </label>
      <label className="grid gap-1">Correos de compras
        <textarea aria-label="Correos de compras" className={area} rows={2} disabled={!editable} value={compras} onChange={(e) => setCompras(e.target.value)} />
      </label>
      <label className="grid gap-1">Correos de ventas
        <textarea aria-label="Correos de ventas" className={area} rows={2} disabled={!editable} value={ventas} onChange={(e) => setVentas(e.target.value)} />
      </label>
      <p><Link href="/comercializadora/alerta-stock/correo" className="font-semibold underline">Ver cómo llega el correo de hoy</Link></p>
      {editable && (
        <button type="button" className="h-10 rounded-[10px] bg-ink px-4 text-sm font-semibold text-white" disabled={pendiente}
          onClick={() => iniciar(async () => {
            const r = await guardarAlertaStock(activo, compras, ventas);
            setMsg('error' in r ? r.error : 'Guardado.');
            if (!('error' in r)) router.refresh();
          })}>
          Guardar correo de la alerta
        </button>
      )}
      {msg && <p role="status">{msg}</p>}
    </section>
  );
}
```

- [ ] **Step 4: Write the action, mount the section, write the preview page**

En `acciones.ts`, junto a `guardarWhatsapp`, siguiendo su forma (importa `configAlertaStock` de `@/lib/comercializadora/alertaStockCorreo`; `validarCorreos` ya está importado de `config.ts`, y si no, agrégalo):

```ts
/** Correo de la alerta de stock (spec 2026-11-30 §3): solo escribe config.alerta_stock; no recalcula com-minmax. */
export async function guardarAlertaStock(activo: boolean, comprasTxt: string, ventasTxt: string): Promise<Resultado> {
  try {
    const s = await editorCom();
    if (!s) return { error: SOLO_LECTURA };
    const lista = (txt: string, nombre: string): string[] | { error: string } => {
      if (!String(txt ?? '').trim()) return [];
      const v = validarCorreos(txt);
      return 'error' in v ? { error: `${nombre}: ${v.error}` } : v.correos;
    };
    const compras = lista(comprasTxt, 'Correos de compras');
    if (!Array.isArray(compras)) return compras;
    const ventas = lista(ventasTxt, 'Correos de ventas');
    if (!Array.isArray(ventas)) return ventas;
    const actual = await com(s.db).from('com_plan_config').select('config,version').eq('id', 1).maybeSingle();
    if (actual.error) return fallo(actual.error);
    if (!actual.data) return { error: 'No hay configuración guardada todavía' };
    const antes = configAlertaStock(actual.data.config);
    const despues = { activo: activo === true, compras, ventas };
    if (JSON.stringify(antes) === JSON.stringify(despues)) return { error: 'No hay cambios que guardar' };
    const version = Number(actual.data.version);
    const r = await com(s.db)
      .from('com_plan_config')
      .update({ config: { ...(actual.data.config ?? {}), alerta_stock: despues }, version: version + 1 })
      .eq('id', 1)
      .eq('version', version)
      .select('id');
    if (r.error) return fallo(r.error);
    if (!r.data?.length) return { error: 'Otra persona guardó la configuración. Recarga y vuelve a intentarlo.' };
    await com(s.db)
      .from('com_plan_config_historial')
      .insert({ ambito: 'config', clave: 'alerta_stock', valor_anterior: antes, valor_nuevo: despues });
    revalidatePath('/comercializadora/configuracion');
    return { ok: true };
  } catch (e) {
    return fallo(e);
  }
}
```

Confirma que `validarCorreos` devuelve `{ error: string }` con un mensaje legible. Si su texto ya trae un prefijo, no dupliques «Correos de …».

En `configuracion/page.tsx`, después de `<WhatsappConfig … />`:

```tsx
      <AlertaStockConfig config={configAlertaStock(cfg.data.config)} editable={puedeEditarCom(accesos)} />
```

con sus imports (`AlertaStockConfig` de `@/components/comercializadora/alerta-stock-config` y `configAlertaStock` de `@/lib/comercializadora/alertaStockCorreo`).

```tsx
// app/(comercializadora)/comercializadora/alerta-stock/correo/page.tsx
import Link from 'next/link';
import { Encabezado } from '@/components/portal/piezas';
import { sesionComercializadora } from '@/lib/supabase/sesion';
import { com } from '@/lib/comercializadora/consultas';
import { leerAlertaStock } from '@/lib/comercializadora/alertaStockDatos';
import { configAlertaStock, correoAlerta, destinatarios, type TipoCorreo } from '@/lib/comercializadora/alertaStockCorreo';

const TITULO: Record<TipoCorreo, string> = { compras: 'Compras (los cuatro niveles)', ventas: 'Ventas (Agotado y Por agotarse)' };

export default async function CorreoAlertaPagina() {
  const { db } = await sesionComercializadora();
  const [d, cfgR] = await Promise.all([leerAlertaStock(db), com(db).from('com_plan_config').select('config').eq('id', 1).maybeSingle()]);
  const cfg = configAlertaStock(cfgR.data?.config);
  const para = destinatarios(cfg);
  const ahora = new Date();
  return (
    <>
      <Encabezado area="Comercializadora" titulo="Correo de la alerta de stock"
        descripcion="Así llegaría hoy el correo diario de la alerta, con los datos de este momento.">
        <Link href="/comercializadora/configuracion" className="text-sm font-semibold underline">Destinatarios y envío en Configuración</Link>
      </Encabezado>
      <p role="status" className="mb-4 rounded-lg bg-warn-soft px-3 py-2 text-sm text-warn">
        {cfg.activo ? 'Se envía a las 07:00 de lunes a sábado.' : 'El envío diario está apagado: nadie lo recibe hasta prenderlo en Configuración.'}
      </p>
      {(['compras', 'ventas'] as TipoCorreo[]).map((tipo) => {
        const c = correoAlerta(d, tipo, ahora);
        return (
          <section key={tipo} className="mb-6">
            <h2 className="font-semibold">{TITULO[tipo]}</h2>
            <p className="mb-2 text-sm text-ink-2">Para: {para[tipo].length ? para[tipo].join(', ') : 'nadie'}</p>
            {c ? (
              <>
                <p className="mb-2 text-sm">Asunto: <b>{c.asunto}</b></p>
                <iframe title={`Correo de ${tipo}`} srcDoc={c.html} sandbox="" className="h-[640px] w-full rounded-xl border border-line bg-white" />
              </>
            ) : (
              <p className="text-sm text-ink-2">Hoy no se mandaría: no hay nada urgente para esta lista.</p>
            )}
          </section>
        );
      })}
    </>
  );
}
```

Si `cfgR.error`, la vista previa usa `configAlertaStock(undefined)` (apagado y destinatarios iniciales). Es aceptable para una vista previa: lo que se envía de verdad lo decide la corrida, que sí falla si no puede leer la configuración.

- [ ] **Step 5: Run tests, typecheck, commit**

Run: `npx vitest run tests/comercializadora tests/portal/com-config.test.ts tests/portal/com-whatsapp-config.test.tsx` y `npx tsc --noEmit -p .`
Expected: PASS y sin errores de tipos.

```bash
git add "app/(comercializadora)/comercializadora/acciones.ts" components/comercializadora/alerta-stock-config.tsx "app/(comercializadora)/comercializadora/configuracion/page.tsx" "app/(comercializadora)/comercializadora/alerta-stock/correo/page.tsx" tests/comercializadora/alerta-stock-config.test.tsx
git commit -m "feat(alerta-stock): correo en Configuración (prender, destinatarios) y vista previa"
```

---

### Task 5: Verificación y spec

**Files:**
- Modify: `docs/superpowers/specs/2026-11-30-alerta-bajo-stock-design.md`

- [ ] **Step 1: Portal local**

El worktree necesita `npm ci` y el `.env.local` del checkout principal: cópialo y nunca pegues su contenido. Agrega en `.claude/launch.json` del checkout principal una configuración `portal-correo` (`npm --prefix` al worktree, puerto 3003) y levántala con `preview_start`.

- [ ] **Step 2: Vista previa y Configuración, sin guardar**

Revisa:
- `/comercializadora/alerta-stock/correo` muestra «El envío diario está apagado…» y los dos correos con su asunto y sus destinatarios (los cuatro iniciales en compras y nadie en ventas, porque los cuatro ya están en compras).
- Los números coinciden con `/comercializadora/alerta-stock`.
- `/comercializadora/configuracion` muestra la sección con la casilla apagada y las dos listas.
- No hay errores en la consola.

**No guardes la configuración desde local:** escribe en la base de producción. Prender el envío es del usuario.

- [ ] **Step 3: La ruta en modo simulación**

Con un script de Node en el scratchpad que lea `CRON_SECRET` de `.env.local` **sin imprimirlo**, llama `GET http://localhost:3003/api/comercializadora/alerta-stock?simular=1`. Debe responder 200 con `correos` (resultados `simulado`) y el `conteo`. **Nunca llames la ruta sin `simular=1` en local:** si `.env.local` tiene `CORREO_URL` y `CORREO_LLAVE`, mandaría correos reales. Aunque, con el envío apagado, sin `simular` respondería «apagado».

- [ ] **Step 4: Spec y suite**

Agrega al spec un apartado «§7. Decisiones de la fase 2 (2026-11-30)» con las seis decisiones del principio de este plan.

Run: `npx vitest run --exclude tests/migracion/paridad.test.ts`
Expected: todo en verde, salvo pruebas que ya fallaban en main: anótalas en el ledger con su nombre.

```bash
git add docs/superpowers/specs/2026-11-30-alerta-bajo-stock-design.md
git commit -m "docs(alerta-stock): decisiones de la fase 2 en el spec"
```

**Después de fusionar** (lo hace el usuario):
- Vercel registra el cron.
- El usuario revisa la vista previa en producción y prende «Enviar el correo diario» en Configuración.
- El primer correo sale el siguiente día hábil a las 07:00.
- Para probarlo antes, se puede llamar la ruta con `?forzar=1` y el `CRON_SECRET`, pero solo con la aprobación explícita del usuario, porque manda correos reales a los cuatro destinatarios.
