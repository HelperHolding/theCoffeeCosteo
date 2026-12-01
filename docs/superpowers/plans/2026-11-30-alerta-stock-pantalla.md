# Alerta de bajo stock · fase 1 (cálculo y pantalla) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** La pantalla `/comercializadora/alerta-stock`: los SKUs de la Comercializadora en cuatro niveles (Agotado, Por agotarse, Pedir ya, Vigilar), con tarjetas, filtros y una tabla. El cálculo se hace con una función pura que reutilizará el correo de la fase 2.

**Architecture:** El cálculo parte de las **mismas filas de la pantalla de Inventario** (`filasInventario` de `lib/comercializadora/inventario.ts`): disponible, en camino sin borradores, llegada, mínimo, máximo, costo. También usa la **venta de los últimos 30 días** (`ventaDiaria30`, la que ya muestra Inventario). Así la alerta y la pantalla de Inventario nunca dicen cosas distintas. La página lee solo Supabase y el motor en caché, como Inventario.

**Tech Stack:** Next.js 16 App Router (leer `node_modules/next/dist/docs/` antes de escribir código de Next, como pide AGENTS.md), React 19, Tailwind 4, Supabase, Vitest + Testing Library (`npm test`).

**Spec:** `docs/superpowers/specs/2026-11-30-alerta-bajo-stock-design.md` (§1 cálculo, §2 pantalla, §4 errores, §5 pruebas). El §3 (correo) es la fase 2, con su propio plan.

## Decisiones de este plan contra el spec

Se escriben en el spec en la tarea 4:

1. **El cálculo vive en `lib/comercializadora/alertaStock.ts`**, no en `supabase/functions/_shared/stock/`. Sus entradas viven en el portal y necesitan el motor (que corre en el portal, no en una Edge Function): `filasInventario`, `llegadaEnCamino`, `saldoCedis` y `ventaDiaria30`. Por eso el correo de la fase 2 se armará en el portal, como ya se hace con los correos de OV sugerida (`lib/comercializadora/ovSugeridaServidor.ts`).
2. **Venta diaria = venta de los últimos 30 días** (`ventaDiaria30`), igual que la columna de Inventario. Si el motor no responde, o el SKU no tiene venta de 30 días, se usa la de `com_minmax.venta_diaria`. El spec decía al revés; así los días que alcanza coinciden con lo que la gente ve en Inventario.
3. **Lugar en el menú:** justo después de «Inventario», en la sección «Planear y pagar», que es donde está Inventario. El spec decía «Operación, junto a Inventario».

## Global Constraints

- **Niveles, en orden de gravedad** (cada SKU sale una sola vez, en el más grave):
  - **Agotado:** disponible ≤ 0.
  - **Por agotarse:** días que alcanza < 7.
  - **Pedir ya:** disponible + en camino ≤ mínimo.
  - **Vigilar:** disponible + en camino ≤ mínimo + 7 × venta diaria.
- **Quién entra en qué nivel:**
  - **Compra Recurrente:** los cuatro niveles.
  - **Hasta Agotar Existencias** y **café** (`INS-CAF-`): solo Agotado y Por agotarse.
  - **Fuera:** Inactivo, Compra Única, Prueba y venta diaria 0.
- **Definiciones:**
  - **En camino:** solo OCs emitidas; los borradores no cuentan.
  - **Pedir sugerido:** en todo SKU con disponible + en camino ≤ mínimo, `max(0, ⌈máximo − (disponible + en camino)⌉)`. Monto = pedir × costo.
  - **Categoría:** la familia de SKU (`categoriaSku`).
- **Pantalla:**
  - Ruta `/comercializadora/alerta-stock`, de lectura para Comercializadora.
  - Filtros en la URL: `?nivel=pedir&proveedor=…&categoria=CAF`.
  - Aviso si la última sincronización con Zoho tiene más de `cfg.auto.max_edad_sync_horas` (2) horas.
  - «Pedir ya» enlaza a `/comercializadora/esta-semana`.
- **Formato:** español de México, `pesos()` y `numero()` de `lib/comercializadora/formato.ts`, modo oscuro con los tokens `--color-*`, sin desborde a 375 px (`*:min-w-0` en grids, tablas con `overflow-x-auto`).

## Review Focus

1. **SKU Recurrente sin fila en `com_minmax`** (recién dado de alta): solo puede caer en Agotado o Por agotarse, nunca en Pedir ya ni Vigilar, y no truena por `minimo` null. Prueba en la tarea 1.
2. **Disponible negativo** (se facturó más de lo que había): sale Agotado con «faltan N por surtir» y días 0, nunca días negativos. Prueba en la tarea 1.
3. **Motor del plan caído** (`ventaDiaria30` no disponible): la alerta sigue con la venta de `com_minmax` y la pantalla avisa que los días usan la venta del plan. Pruebas en las tareas 1 y 3.
4. **OC con llegada después de agotarse:** la fecha sale en rojo; un SKU que llega antes, no. Prueba en la tarea 1.
5. **Filtro por un proveedor que ya no está en la alerta**, o una categoría inválida en la URL: la página no truena y muestra «Ningún SKU con estos filtros». Pruebas en las tareas 2 y 3.

---

## File Structure

| Archivo | Responsabilidad |
|---|---|
| `lib/comercializadora/alertaStock.ts` (crear) | Cálculo puro: `alertaStock`, tipos, constantes y orden. |
| `lib/comercializadora/alertaStockFiltros.ts` (crear) | URL ↔ filtros y aplicar filtros a las filas. |
| `lib/comercializadora/alertaStockDatos.ts` (crear) | Lectura de Supabase y del motor (servidor). |
| `components/comercializadora/alerta-stock.tsx` (crear) | Tarjetas, filtros (cliente) y tabla. |
| `app/(comercializadora)/comercializadora/alerta-stock/page.tsx` (crear) | La página. |
| `components/portal/navegacion.tsx` (modificar) | Enlace «Alerta de stock». |
| `docs/superpowers/specs/2026-11-30-alerta-bajo-stock-design.md` (modificar) | Las tres decisiones de arriba. |

---

### Task 1: Cálculo de la alerta

**Files:**
- Create: `lib/comercializadora/alertaStock.ts`
- Test: `tests/comercializadora/alerta-stock.test.ts`

**Interfaces:**
- Consumes: `FilaInventario` de `lib/comercializadora/inventario.ts` (campos `sku`, `nombre`, `estatus`, `proveedor`, `disponible`, `camino`, `llegada`, `minimo`, `maximo`, `venta`, `costo`); `categoriaSku`, `Categoria` de `supabase/functions/_shared/compras/reglas.ts`; `masDias` de `lib/comercializadora/fechas.ts`.
- Produces:
  ```ts
  export type NivelAlerta = 'agotado' | 'porAgotarse' | 'pedir' | 'vigilar';
  export const NIVELES: NivelAlerta[]; // en orden de gravedad
  export const ETIQUETA_NIVEL: Record<NivelAlerta, string>; // 'Agotado' | 'Por agotarse' | 'Pedir ya' | 'Vigilar'
  export const DIAS_POR_AGOTARSE = 7;
  export const DIAS_VIGILAR = 7;
  export type FilaAlerta = {
    nivel: NivelAlerta; sku: string; nombre: string; estatus: string; proveedor: string; categoria: Categoria;
    disponible: number; faltante: number; ventaDiaria: number; dias: number;
    enCamino: number; llega: string | null; llegaTarde: boolean;
    minimo: number | null; maximo: number | null; bajoMinimo: boolean; pedir: number; monto: number; sinCosto: boolean;
  };
  export type AlertaStock = { filas: FilaAlerta[]; conteo: Record<NivelAlerta, number>; montoPedir: number };
  export function alertaStock(filas: FilaInventario[], venta30: Record<string, number> | null, hoy: string): AlertaStock;
  ```

- [ ] **Step 1: Write the failing test**

```ts
// tests/comercializadora/alerta-stock.test.ts
import { describe, expect, it } from 'vitest';
import { alertaStock } from '@/lib/comercializadora/alertaStock';
import type { FilaInventario } from '@/lib/comercializadora/inventario';

const fila = (o: Partial<FilaInventario>): FilaInventario => ({
  sku: 'INS-DES-001', nombre: 'Vaso', categoria: '', estatus: 'Compra Recurrente', proveedor: 'Prov A',
  fisico: 0, contable: null, fisicoZoho: null, comprometido: 0, disponible: 100, camino: 0, ocsCamino: '', borrador: 0, ocsBorrador: '',
  llegada: null, llegadaEstimada: false, llegadaAtrasada: false, llegadaMas: 0,
  minimo: 50, maximo: 200, minManual: false, maxManual: false, venta: 5, cobertura: null, estado: null, tresPl: 0, costo: 10,
  ...o,
});
const HOY = '2026-11-30';
const una = (o: Partial<FilaInventario>, venta30: Record<string, number> | null = null) => alertaStock([fila(o)], venta30, HOY).filas[0];

describe('alerta de bajo stock', () => {
  it('cada nivel con su regla (venta 5/día, mínimo 50)', () => {
    expect(una({ disponible: 0 })?.nivel).toBe('agotado');
    expect(una({ disponible: 30 })?.nivel).toBe('porAgotarse'); // 6 días
    expect(una({ disponible: 45 })?.nivel).toBe('pedir'); // 9 días, 45 ≤ 50
    expect(una({ disponible: 80 })?.nivel).toBe('vigilar'); // 80 ≤ 50 + 35
    expect(una({ disponible: 100 })).toBeUndefined(); // 100 > 85
  });
  it('lo en camino cuenta para Pedir ya y Vigilar, no para Agotado ni Por agotarse', () => {
    expect(una({ disponible: 45, camino: 100 })).toBeUndefined();
    expect(una({ disponible: 20, camino: 500 })?.nivel).toBe('porAgotarse');
  });
  it('el nivel más grave gana y el pedir sugerido sale en todo lo que está bajo su mínimo', () => {
    const f = una({ disponible: 15, camino: 10, maximo: 200, costo: 10 });
    expect([f?.nivel, f?.bajoMinimo, f?.pedir, f?.monto]).toEqual(['porAgotarse', true, 175, 1750]);
    const g = una({ disponible: -4, camino: 0 });
    expect([g?.nivel, g?.faltante, g?.dias, g?.pedir]).toEqual(['agotado', 4, 0, 204]);
  });
  it('Hasta Agotar Existencias y café: solo Agotado y Por agotarse, sin pedir', () => {
    expect(una({ estatus: 'Hasta Agotar Existencias', disponible: 45 })).toBeUndefined();
    const h = una({ estatus: 'Hasta Agotar Existencias', disponible: 10 });
    expect([h?.nivel, h?.pedir, h?.bajoMinimo]).toEqual(['porAgotarse', 0, false]);
    expect(una({ sku: 'INS-CAF-001', minimo: null, maximo: null, disponible: 45 })).toBeUndefined();
    expect(una({ sku: 'INS-CAF-001', minimo: null, maximo: null, disponible: 0 })?.nivel).toBe('agotado');
  });
  it('Recurrente sin mínimo: solo Agotado y Por agotarse; estatus fuera y venta 0 no entran', () => {
    expect(una({ minimo: null, maximo: null, disponible: 45 })).toBeUndefined();
    expect(una({ minimo: null, maximo: null, disponible: 10 })?.nivel).toBe('porAgotarse');
    for (const estatus of ['Inactivo', 'Compra Unica', 'Prueba', '']) expect(una({ estatus, disponible: 0 })).toBeUndefined();
    expect(una({ venta: 0, disponible: 0 })).toBeUndefined();
  });
  it('venta de 30 días primero; la del plan si el SKU no tiene venta de 30 días', () => {
    const f = una({ disponible: 30, venta: 5 }, { 'INS-DES-001': 1 });
    expect([f?.nivel, f?.ventaDiaria, f?.dias]).toEqual(['pedir', 1, 30]);
    expect(una({ disponible: 30, venta: 5 }, { OTRO: 9 })?.ventaDiaria).toBe(5);
  });
  it('llega tarde si la OC llega después del día en que se agota', () => {
    expect(una({ disponible: 20, camino: 10, llegada: '2026-12-10' })?.llegaTarde).toBe(true); // se agota en 4 días
    expect(una({ disponible: 20, camino: 10, llegada: '2026-12-02' })?.llegaTarde).toBe(false);
    expect(una({ disponible: 20, camino: 0, llegada: null })?.llegaTarde).toBe(false);
  });
  it('sin costo: monto 0 y marcado', () => {
    const f = una({ disponible: 45, costo: null });
    expect([f?.monto, f?.sinCosto]).toEqual([0, true]);
  });
  it('orden por nivel, luego días, luego nombre; conteo y monto total de lo bajo mínimo', () => {
    const a = alertaStock([
      fila({ sku: 'A', nombre: 'Zeta', disponible: 80 }),
      fila({ sku: 'B', nombre: 'Beta', disponible: 45 }),
      fila({ sku: 'C', nombre: 'Gama', disponible: 0 }),
      fila({ sku: 'D', nombre: 'Alfa', disponible: 20 }),
      fila({ sku: 'E', nombre: 'Delta', disponible: 10 }),
    ], null, HOY);
    expect(a.filas.map((f) => f.sku)).toEqual(['C', 'E', 'D', 'B', 'A']);
    expect(a.conteo).toEqual({ agotado: 1, porAgotarse: 2, pedir: 1, vigilar: 1 });
    expect(a.montoPedir).toBe((200 + 180 + 190 + 155) * 10);
  });
});
```

Cuentas de la prueba de venta de 30 días: con venta 1/día, 30 piezas alcanzan 30 días (no está por agotarse) y 30 ≤ mínimo 50, así que el nivel es «pedir». Prueba de orden: C pide 200, E 190, D 180 y B 155; A no está bajo su mínimo.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/comercializadora/alerta-stock.test.ts`
Expected: FAIL: `Failed to resolve import "@/lib/comercializadora/alertaStock"`.

- [ ] **Step 3: Write the implementation**

```ts
// lib/comercializadora/alertaStock.ts
// Alerta de bajo stock (spec 2026-11-30 §1). Parte de las filas de Inventario para decir exactamente lo mismo que esa pantalla.
import { masDias } from './fechas';
import type { FilaInventario } from './inventario';
import { type Categoria, categoriaSku } from '../../supabase/functions/_shared/compras/reglas.ts';

export type NivelAlerta = 'agotado' | 'porAgotarse' | 'pedir' | 'vigilar';
export const NIVELES: NivelAlerta[] = ['agotado', 'porAgotarse', 'pedir', 'vigilar'];
export const ETIQUETA_NIVEL: Record<NivelAlerta, string> = { agotado: 'Agotado', porAgotarse: 'Por agotarse', pedir: 'Pedir ya', vigilar: 'Vigilar' };
export const DIAS_POR_AGOTARSE = 7;
export const DIAS_VIGILAR = 7;

export type FilaAlerta = {
  nivel: NivelAlerta; sku: string; nombre: string; estatus: string; proveedor: string; categoria: Categoria;
  disponible: number; faltante: number; ventaDiaria: number; dias: number;
  enCamino: number; llega: string | null; llegaTarde: boolean;
  minimo: number | null; maximo: number | null; bajoMinimo: boolean; pedir: number; monto: number; sinCosto: boolean;
};
export type AlertaStock = { filas: FilaAlerta[]; conteo: Record<NivelAlerta, number>; montoPedir: number };

const n = (x: unknown) => Number(x) || 0;
const RECURRENTE = 'Compra Recurrente';
const HASTA_AGOTAR = 'Hasta Agotar Existencias';

/**
 * Cada SKU en su nivel más grave (Agotado, Por agotarse, Pedir ya, Vigilar) o fuera.
 * - Recurrente: los cuatro niveles. Hasta Agotar y café (INS-CAF-): solo Agotado y Por agotarse.
 * - Venta diaria: la de 30 días (la columna de Inventario); si no hay, la del plan (com_minmax). Venta 0: fuera.
 * - En camino: f.camino, que ya viene sin borradores. Solo cuenta para Pedir ya y Vigilar.
 */
export function alertaStock(filas: FilaInventario[], venta30: Record<string, number> | null, hoy: string): AlertaStock {
  const out: FilaAlerta[] = [];
  for (const f of filas) {
    const recurrente = f.estatus === RECURRENTE;
    if (!recurrente && f.estatus !== HASTA_AGOTAR) continue;
    const ventaDiaria = n(venta30?.[f.sku]) > 0 ? n(venta30?.[f.sku]) : n(f.venta);
    if (!(ventaDiaria > 0)) continue;
    const cafe = f.sku.startsWith('INS-CAF-');
    const conMinimo = recurrente && !cafe && f.minimo != null;
    const disponible = n(f.disponible);
    const enCamino = n(f.camino);
    const posicion = disponible + enCamino;
    const minimo = conMinimo ? n(f.minimo) : null;
    const bajoMinimo = minimo != null && posicion <= minimo;
    const dias = Math.max(0, disponible) / ventaDiaria;
    const nivel: NivelAlerta | null =
      disponible <= 0 ? 'agotado'
        : dias < DIAS_POR_AGOTARSE ? 'porAgotarse'
        : bajoMinimo ? 'pedir'
        : minimo != null && posicion <= minimo + DIAS_VIGILAR * ventaDiaria ? 'vigilar'
        : null;
    if (!nivel) continue;
    const maximo = conMinimo && f.maximo != null ? n(f.maximo) : null;
    const pedir = bajoMinimo && maximo != null ? Math.max(0, Math.ceil(maximo - posicion)) : 0;
    const costo = n(f.costo);
    const llega = f.llegada ?? null;
    out.push({
      nivel, sku: f.sku, nombre: f.nombre, estatus: f.estatus, proveedor: f.proveedor, categoria: categoriaSku(f.sku),
      disponible, faltante: disponible < 0 ? -disponible : 0, ventaDiaria, dias,
      enCamino, llega, llegaTarde: !!llega && llega > masDias(hoy, Math.floor(dias)),
      minimo, maximo, bajoMinimo, pedir, monto: pedir * costo, sinCosto: !(costo > 0),
    });
  }
  const rango = (x: NivelAlerta) => NIVELES.indexOf(x);
  out.sort((a, b) => rango(a.nivel) - rango(b.nivel) || a.dias - b.dias || a.nombre.localeCompare(b.nombre, 'es'));
  const conteo = Object.fromEntries(NIVELES.map((x) => [x, out.filter((f) => f.nivel === x).length])) as Record<NivelAlerta, number>;
  return { filas: out, conteo, montoPedir: out.filter((f) => f.bajoMinimo).reduce((a, f) => a + f.monto, 0) };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/comercializadora/alerta-stock.test.ts`
Expected: PASS (9 pruebas).

- [ ] **Step 5: Commit**

```bash
git add lib/comercializadora/alertaStock.ts tests/comercializadora/alerta-stock.test.ts
git commit -m "feat(alerta-stock): cálculo de los cuatro niveles sobre las filas de Inventario"
```

---

### Task 2: Filtros y lectura de datos

**Files:**
- Create: `lib/comercializadora/alertaStockFiltros.ts`
- Create: `lib/comercializadora/alertaStockDatos.ts`
- Test: `tests/comercializadora/alerta-stock-filtros.test.ts`

**Interfaces:**
- Consumes: `AlertaStock`, `FilaAlerta`, `NivelAlerta`, `NIVELES`, `alertaStock` (tarea 1); `ETIQUETA_CAT`, `Cat` de `supabase/functions/_shared/compras/tablero.ts`; `filasInventario`, `ventaDiaria30`, `ArticuloInventario`, `MinMaxInventario` de `inventario.ts`; `llegadaEnCamino`, `leadTimePorSku` de `quepedir.ts`; `memoMotor`, `motorPlan` de `motor.ts`; `leerTodoCom`, `com` de `consultas.ts`; `hoyCdmx`.
- Produces:
  ```ts
  // alertaStockFiltros.ts
  export type FiltrosAlerta = { nivel: NivelAlerta | null; proveedor: string | null; categoria: Cat | null };
  export function filtrosAlertaDeUrl(sp: Record<string, string | string[] | undefined>): FiltrosAlerta;
  export function hrefAlerta(f: FiltrosAlerta, cambio?: Partial<FiltrosAlerta>): string; // '/comercializadora/alerta-stock?…'
  export function filtrarAlerta(filas: FilaAlerta[], f: FiltrosAlerta): FilaAlerta[];
  export function opcionesAlerta(filas: FilaAlerta[]): { proveedores: string[]; categorias: Cat[] };
  // alertaStockDatos.ts (server-only)
  export type DatosAlerta = { alerta: AlertaStock; ultimaSync: string | null; maxEdadSyncHoras: number; sinMinimos: boolean; ventaPlan: string | null; hoy: string };
  export async function leerAlertaStock(db: unknown): Promise<DatosAlerta>; // ventaPlan: el error del motor si se usó la venta del plan
  ```

- [ ] **Step 1: Write the failing test**

```ts
// tests/comercializadora/alerta-stock-filtros.test.ts
import { describe, expect, it } from 'vitest';
import { filtrarAlerta, filtrosAlertaDeUrl, hrefAlerta, opcionesAlerta } from '@/lib/comercializadora/alertaStockFiltros';
import type { FilaAlerta } from '@/lib/comercializadora/alertaStock';

const f = (o: Partial<FilaAlerta>): FilaAlerta => ({
  nivel: 'pedir', sku: 'INS-DES-001', nombre: 'Vaso', estatus: 'Compra Recurrente', proveedor: 'Prov A', categoria: 'DES',
  disponible: 1, faltante: 0, ventaDiaria: 1, dias: 1, enCamino: 0, llega: null, llegaTarde: false,
  minimo: 5, maximo: 10, bajoMinimo: true, pedir: 9, monto: 90, sinCosto: false, ...o,
});

describe('filtros de la alerta de stock', () => {
  it('lee la URL; nivel o categoría inválidos se ignoran', () => {
    expect(filtrosAlertaDeUrl({ nivel: 'pedir', proveedor: 'JOSÉ & HIJOS', categoria: 'CAF' }))
      .toEqual({ nivel: 'pedir', proveedor: 'JOSÉ & HIJOS', categoria: 'CAF' });
    expect(filtrosAlertaDeUrl({ nivel: 'x', categoria: 'ZZZ', proveedor: '' })).toEqual({ nivel: null, proveedor: null, categoria: null });
  });
  it('arma el enlace codificado y quita lo vacío', () => {
    const base = { nivel: null, proveedor: 'JOSÉ & HIJOS', categoria: null };
    expect(hrefAlerta(base)).toBe('/comercializadora/alerta-stock?proveedor=JOS%C3%89+%26+HIJOS');
    expect(hrefAlerta(base, { proveedor: null, nivel: 'agotado' })).toBe('/comercializadora/alerta-stock?nivel=agotado');
    expect(hrefAlerta({ nivel: null, proveedor: null, categoria: null })).toBe('/comercializadora/alerta-stock');
  });
  it('filtra por nivel, proveedor y categoría; un proveedor que no está deja la lista vacía', () => {
    const xs = [f({ sku: 'A' }), f({ sku: 'B', nivel: 'agotado', proveedor: 'Prov B', categoria: 'CAF' })];
    expect(filtrarAlerta(xs, { nivel: 'agotado', proveedor: null, categoria: null }).map((x) => x.sku)).toEqual(['B']);
    expect(filtrarAlerta(xs, { nivel: null, proveedor: 'Prov A', categoria: null }).map((x) => x.sku)).toEqual(['A']);
    expect(filtrarAlerta(xs, { nivel: null, proveedor: null, categoria: 'CAF' }).map((x) => x.sku)).toEqual(['B']);
    expect(filtrarAlerta(xs, { nivel: null, proveedor: 'No existe', categoria: null })).toEqual([]);
  });
  it('opciones: proveedores y categorías presentes, ordenados, sin «otros»', () => {
    const xs = [f({ proveedor: 'Zeta', categoria: 'DES' }), f({ proveedor: 'Alfa', categoria: 'otros' }), f({ proveedor: 'Alfa', categoria: 'CAF' })];
    expect(opcionesAlerta(xs)).toEqual({ proveedores: ['Alfa', 'Zeta'], categorias: ['CAF', 'DES'] });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/comercializadora/alerta-stock-filtros.test.ts`
Expected: FAIL: `Failed to resolve import "@/lib/comercializadora/alertaStockFiltros"`.

- [ ] **Step 3: Write the implementation**

```ts
// lib/comercializadora/alertaStockFiltros.ts
import { type Cat, ETIQUETA_CAT } from '../../supabase/functions/_shared/compras/tablero.ts';
import { NIVELES, type FilaAlerta, type NivelAlerta } from './alertaStock';

export type FiltrosAlerta = { nivel: NivelAlerta | null; proveedor: string | null; categoria: Cat | null };
const RUTA = '/comercializadora/alerta-stock';
const uno = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)?.trim() || null;

export function filtrosAlertaDeUrl(sp: Record<string, string | string[] | undefined>): FiltrosAlerta {
  const nivel = uno(sp.nivel), cat = uno(sp.categoria);
  return {
    nivel: nivel && (NIVELES as string[]).includes(nivel) ? (nivel as NivelAlerta) : null,
    proveedor: uno(sp.proveedor),
    categoria: cat && cat in ETIQUETA_CAT ? (cat as Cat) : null,
  };
}

export function hrefAlerta(f: FiltrosAlerta, cambio: Partial<FiltrosAlerta> = {}): string {
  const x = { ...f, ...cambio };
  const q = new URLSearchParams();
  if (x.nivel) q.set('nivel', x.nivel);
  if (x.proveedor) q.set('proveedor', x.proveedor);
  if (x.categoria) q.set('categoria', x.categoria);
  const s = q.toString();
  return s ? `${RUTA}?${s}` : RUTA;
}

export const filtrarAlerta = (filas: FilaAlerta[], f: FiltrosAlerta) =>
  filas.filter((x) => (!f.nivel || x.nivel === f.nivel) && (!f.proveedor || x.proveedor === f.proveedor) && (!f.categoria || x.categoria === f.categoria));

export function opcionesAlerta(filas: FilaAlerta[]): { proveedores: string[]; categorias: Cat[] } {
  const prov = [...new Set(filas.map((x) => x.proveedor).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'));
  const cats = (Object.keys(ETIQUETA_CAT) as Cat[]).filter((c) => filas.some((x) => x.categoria === c));
  return { proveedores: prov, categorias: cats };
}
```

```ts
// lib/comercializadora/alertaStockDatos.ts
import 'server-only';
import { com, leerTodoCom } from '@/lib/comercializadora/consultas';
import { filasInventario, ventaDiaria30, type ArticuloInventario, type MinMaxInventario } from '@/lib/comercializadora/inventario';
import { leadTimePorSku, llegadaEnCamino } from '@/lib/comercializadora/quepedir';
import { memoMotor, motorPlan } from '@/lib/comercializadora/motor';
import { hoyCdmx } from '@/lib/comercializadora/fechas';
import type { LineaOcZoho } from '@/lib/comercializadora/tipos';
import { alertaStock, type AlertaStock } from './alertaStock';

export type DatosAlerta = { alerta: AlertaStock; ultimaSync: string | null; maxEdadSyncHoras: number; sinMinimos: boolean; ventaPlan: string | null; hoy: string };

/** Las mismas lecturas que la pantalla de Inventario (sin comprometido, kits ni autorizadores, que la alerta no usa). */
export async function leerAlertaStock(db: unknown): Promise<DatosAlerta> {
  const hoy = hoyCdmx();
  const motor = motorPlan(db as Parameters<typeof motorPlan>[0]);
  const [catalogo, minmax, lineas, sync, config, leadTimes] = await Promise.all([
    leerTodoCom<ArticuloInventario>(db, 'com_catalogo',
      'sku,nombre,categoria,estatus,zoho_stock,zoho_stock_fisico,zoho_sync_at,saldo_cedis,saldo_yulius,yulius_actualizado_at,costo_unitario,zoho_vendor_id,zoho_vendor_name,zoho_lead_time', 'sku'),
    leerTodoCom<MinMaxInventario>(db, 'com_minmax', 'sku,minimo,maximo,minimo_manual,maximo_manual,venta_diaria', 'sku'),
    leerTodoCom<LineaOcZoho & { zoho_po_id: string }>(db, 'com_zoho_oc_lineas',
      'zoho_po_id,po_number,sku,status,cantidad,cantidad_recibida,fecha_oc,fecha_entrega', 'zoho_po_id', (q) => q.order('sku')),
    com(db).from('com_sync_log').select('fin').eq('proceso', 'zoho-sync').eq('ok', true).order('inicio', { ascending: false }).limit(1),
    com(db).from('com_plan_config').select('config').eq('id', 1).maybeSingle(),
    leerTodoCom<{ sku: string; dias: number | null }>(db, 'com_lead_times', 'sku,dias', 'sku'),
  ]);
  const cfg = config.data?.config ?? {};
  const llegadas = llegadaEnCamino(lineas, leadTimePorSku(catalogo, leadTimes, Number(cfg.compra?.lt_default) || 7), hoy, { sinBorradores: true });
  const filas = filasInventario({ catalogo, minmax, ventas: [], lineas, llegadas, yulius: cfg.inv?.yulius !== false });
  const m = await motor;
  const venta30 = m.ok
    ? memoMotor(m, 'venta30', () => ventaDiaria30({ cfg: m.cfg, hoy: m.R.hoy, catalogo: m.R.cat, mapa: m.R.map, pedidosApertura: m.R.pedAper, aperturas: m.R.aperturas, pedidos: m.R.pedidos }))
    : null;
  return {
    alerta: alertaStock(filas, venta30, hoy),
    ultimaSync: (sync.data?.[0]?.fin as string | undefined) ?? null,
    maxEdadSyncHoras: Number(cfg.auto?.max_edad_sync_horas) || 2,
    sinMinimos: minmax.length === 0,
    ventaPlan: m.ok ? null : m.error,
    hoy,
  };
}
```

Antes de escribir `alertaStockDatos.ts`, abre `app/(comercializadora)/comercializadora/inventario/page.tsx:21-98` y confirma que las columnas, `llegadaEnCamino`, `leadTimePorSku`, `memoMotor` y `ventaDiaria30` se llaman exactamente así. Esa página es la fuente: si algo difiere, manda la página, y lo dejas en el ledger como `Ruling:`.

`filasInventario` recibe `ventas: []`: el comprometido no entra en la alerta (el disponible no lo resta, igual que en Inventario).

- [ ] **Step 4: Run test to verify it passes, typecheck**

Run: `npx vitest run tests/comercializadora/alerta-stock-filtros.test.ts` y `npx tsc --noEmit -p .`
Expected: PASS (4 pruebas) y sin errores de tipos.

- [ ] **Step 5: Commit**

```bash
git add lib/comercializadora/alertaStockFiltros.ts lib/comercializadora/alertaStockDatos.ts tests/comercializadora/alerta-stock-filtros.test.ts
git commit -m "feat(alerta-stock): filtros en la URL y lectura de datos como Inventario"
```

---

### Task 3: La pantalla y el menú

**Files:**
- Create: `components/comercializadora/alerta-stock.tsx`
- Create: `app/(comercializadora)/comercializadora/alerta-stock/page.tsx`
- Modify: `components/portal/navegacion.tsx:226` (después de Inventario)
- Test: `tests/comercializadora/alerta-stock-vista.test.tsx`

**Interfaces:**
- Consumes: tareas 1 y 2; `Encabezado` de `components/portal/piezas.tsx`; `pesos`, `numero`; `fechaCorta`; `edadHoras` no (es `server-only`): la edad se calcula en la página.
- Produces:
  ```tsx
  export function TarjetasAlerta(p: { conteo: Record<NivelAlerta, number>; montoPedir: number; filtros: FiltrosAlerta }): JSX.Element;
  export function FiltrosAlertaVista(p: { filtros: FiltrosAlerta; opciones: { proveedores: string[]; categorias: Cat[] } }): JSX.Element; // cliente
  export function TablaAlerta(p: { filas: FilaAlerta[] }): JSX.Element;
  ```

**Contenido:**
- **Encabezado:** «Alerta de stock», con la descripción «SKUs agotados, por agotarse o que hay que pedir, con las existencias de Zoho y la venta de los últimos 30 días.» y la hora de la última sincronización.
- **Avisos** (`role="status"`, `bg-warn-soft`):
  - Sincronización de más de `maxEdadSyncHoras`: «Las existencias tienen más de N h sin sincronizar con Zoho.»
  - `sinMinimos`: «Los mínimos no se han calculado; solo se muestran Agotado y Por agotarse.»
  - `ventaPlan`: «No se pudo leer la venta de 30 días ({error}); los días usan la venta del plan.»
- **Tarjetas:** cuatro enlaces (`hrefAlerta(filtros, { nivel })`), con `aria-current` si es el nivel filtrado. Muestran etiqueta, conteo y una nota:
  - Agotado: «Sin piezas en CEDIS ni 3PL».
  - Por agotarse: «Alcanza para menos de 7 días».
  - Pedir ya: «Bajo el mínimo · {pesos(montoPedir)} por pedir».
  - Vigilar: «A 7 días de venta del mínimo».
  - Color: Agotado `text-bad`, Por agotarse `text-warn`, Pedir ya `text-crema-strong`, Vigilar `text-ink-2`.
- **Filtros** (cliente): `<select aria-label>` de nivel, proveedor y categoría, con `router.push(hrefAlerta(…))`, y el enlace «Restablecer filtros».
- **Tabla** (`overflow-x-auto`, `min-w-[52rem]`):
  - Columnas: Nivel, Artículo (nombre y SKU), Proveedor, Disponible («faltan N por surtir» en `text-bad` si `faltante`), Días que alcanza (un decimal), En camino («{n} · llega {fecha}», la fecha en `text-bad` si `llegaTarde`), Pedir sugerido («—» si 0) y Monto («sin costo» si `sinCosto && pedir`).
  - Sin filas: «Ningún SKU con estos filtros» (o «Ningún SKU en alerta» si no hay filtros).
- **Enlace:** si hay filas con `bajoMinimo`, sale «Armar las OCs en Esta semana →» a `/comercializadora/esta-semana`.
- **Pie:** «Agotado: disponible ≤ 0 · Por agotarse: menos de 7 días · Pedir ya: disponible + en camino ≤ mínimo · Vigilar: a 7 días de venta del mínimo. En camino cuenta solo OCs emitidas (no borradores). Hasta Agotar Existencias y café solo aparecen si se agotan o están por agotarse.»

- [ ] **Step 1: Write the failing test**

```tsx
// tests/comercializadora/alerta-stock-vista.test.tsx
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';

const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));

import { FiltrosAlertaVista, TablaAlerta, TarjetasAlerta } from '@/components/comercializadora/alerta-stock';
import type { FilaAlerta } from '@/lib/comercializadora/alertaStock';

const fila = (o: Partial<FilaAlerta>): FilaAlerta => ({
  nivel: 'agotado', sku: 'INS-DES-001', nombre: 'Vaso 12 oz', estatus: 'Compra Recurrente', proveedor: 'Prov A', categoria: 'DES',
  disponible: -4, faltante: 4, ventaDiaria: 5, dias: 0, enCamino: 10, llega: '2026-12-10', llegaTarde: true,
  minimo: 50, maximo: 200, bajoMinimo: true, pedir: 194, monto: 1940, sinCosto: false, ...o,
});
const sinFiltros = { nivel: null, proveedor: null, categoria: null };

describe('pantalla de la alerta de stock', () => {
  it('tarjetas con conteos, monto por pedir y enlace que filtra por nivel', () => {
    render(<TarjetasAlerta conteo={{ agotado: 3, porAgotarse: 2, pedir: 5, vigilar: 1 }} montoPedir={12345.5} filtros={sinFiltros} />);
    const pedir = screen.getByRole('link', { name: /Pedir ya/ });
    expect(pedir.getAttribute('href')).toBe('/comercializadora/alerta-stock?nivel=pedir');
    expect(pedir.textContent).toContain('5');
    expect(pedir.textContent).toContain('$12,345.50');
  });
  it('la tabla marca lo que falta surtir y la llegada tardía', () => {
    render(<TablaAlerta filas={[fila({})]} />);
    expect(screen.getByText('faltan 4 por surtir')).toBeTruthy();
    expect(document.querySelector('td span.text-bad')?.textContent).toBeTruthy();
    expect(screen.getByText('Agotado')).toBeTruthy();
    expect(screen.getByText('$1,940.00')).toBeTruthy();
  });
  it('sin filas: mensaje claro', () => {
    render(<TablaAlerta filas={[]} />);
    expect(screen.getByText('Ningún SKU con estos filtros')).toBeTruthy();
  });
  it('cambiar el nivel lleva a la URL con el filtro', () => {
    render(<FiltrosAlertaVista filtros={sinFiltros} opciones={{ proveedores: ['Prov A'], categorias: ['DES'] }} />);
    fireEvent.change(screen.getByLabelText('Nivel'), { target: { value: 'porAgotarse' } });
    expect(push).toHaveBeenCalledWith('/comercializadora/alerta-stock?nivel=porAgotarse');
    expect(screen.getByRole('link', { name: 'Restablecer filtros' }).getAttribute('href')).toBe('/comercializadora/alerta-stock');
  });
});
```

`TablaAlerta` siempre dice «Ningún SKU con estos filtros» cuando no hay filas. La página decide si en su lugar muestra «Ningún SKU en alerta» (sin filtros y sin filas en la alerta completa).

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/comercializadora/alerta-stock-vista.test.tsx`
Expected: FAIL: `Failed to resolve import "@/components/comercializadora/alerta-stock"`.

- [ ] **Step 3: Write the components**

```tsx
// components/comercializadora/alerta-stock.tsx
'use client';
import Link from 'next/link';
import { useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { pesos, numero } from '@/lib/comercializadora/formato';
import { fechaCorta } from '@/lib/comercializadora/fechas';
import { ETIQUETA_NIVEL, NIVELES, type FilaAlerta, type NivelAlerta } from '@/lib/comercializadora/alertaStock';
import { hrefAlerta, type FiltrosAlerta } from '@/lib/comercializadora/alertaStockFiltros';
import { ETIQUETA_CAT, type Cat } from '../../supabase/functions/_shared/compras/tablero.ts';

const TONO: Record<NivelAlerta, string> = { agotado: 'text-bad', porAgotarse: 'text-warn', pedir: 'text-crema-strong', vigilar: 'text-ink-2' };

export function TarjetasAlerta({ conteo, montoPedir, filtros }: { conteo: Record<NivelAlerta, number>; montoPedir: number; filtros: FiltrosAlerta }) {
  const nota: Record<NivelAlerta, string> = {
    agotado: 'Sin piezas en CEDIS ni 3PL',
    porAgotarse: 'Alcanza para menos de 7 días',
    pedir: `Bajo el mínimo · ${pesos(montoPedir)} por pedir`,
    vigilar: 'A 7 días de venta del mínimo',
  };
  return (
    <div className="mb-4 grid gap-3 *:min-w-0 sm:grid-cols-2 xl:grid-cols-4">
      {NIVELES.map((x) => (
        <Link key={x} href={hrefAlerta(filtros, { nivel: filtros.nivel === x ? null : x })} aria-current={filtros.nivel === x ? 'page' : undefined}
          className={`rounded-2xl border bg-surface p-4 shadow-card ${filtros.nivel === x ? 'border-ink' : 'border-line'}`}>
          <p className="text-sm font-medium text-ink-2">{ETIQUETA_NIVEL[x]}</p>
          <p className={`mt-1 font-display text-3xl font-black tabular ${TONO[x]}`}>{conteo[x]}</p>
          <p className="mt-1 text-xs text-muted-foreground">{nota[x]}</p>
        </Link>
      ))}
    </div>
  );
}

export function FiltrosAlertaVista({ filtros, opciones }: { filtros: FiltrosAlerta; opciones: { proveedores: string[]; categorias: Cat[] } }) {
  const router = useRouter();
  const [pendiente, iniciar] = useTransition();
  const ir = (cambio: Partial<FiltrosAlerta>) => iniciar(() => router.push(hrefAlerta(filtros, cambio)));
  const clase = 'rounded-[10px] border border-line bg-surface px-2 py-1.5 text-sm text-ink';
  return (
    <div className="mb-4 grid items-end gap-3 *:min-w-0 sm:grid-cols-2 lg:grid-cols-4">
      <label className="grid gap-1 text-xs text-muted-foreground">Nivel
        <select aria-label="Nivel" className={clase} disabled={pendiente} value={filtros.nivel ?? ''} onChange={(e) => ir({ nivel: (e.target.value || null) as NivelAlerta | null })}>
          <option value="">Todos</option>
          {NIVELES.map((x) => <option key={x} value={x}>{ETIQUETA_NIVEL[x]}</option>)}
        </select>
      </label>
      <label className="grid gap-1 text-xs text-muted-foreground">Proveedor
        <select aria-label="Proveedor" className={clase} disabled={pendiente} value={filtros.proveedor ?? ''} onChange={(e) => ir({ proveedor: e.target.value || null })}>
          <option value="">Todos</option>
          {filtros.proveedor && !opciones.proveedores.includes(filtros.proveedor) && <option value={filtros.proveedor}>{filtros.proveedor}</option>}
          {opciones.proveedores.map((p) => <option key={p} value={p}>{p}</option>)}
        </select>
      </label>
      <label className="grid gap-1 text-xs text-muted-foreground">Categoría
        <select aria-label="Categoría" className={clase} disabled={pendiente} value={filtros.categoria ?? ''} onChange={(e) => ir({ categoria: (e.target.value || null) as Cat | null })}>
          <option value="">Todas</option>
          {opciones.categorias.map((c) => <option key={c} value={c}>{ETIQUETA_CAT[c]}</option>)}
        </select>
      </label>
      <Link href="/comercializadora/alerta-stock" className="pb-2 text-sm font-semibold underline">Restablecer filtros</Link>
    </div>
  );
}

export function TablaAlerta({ filas }: { filas: FilaAlerta[] }) {
  if (filas.length === 0) return <p className="mb-6 rounded-2xl border border-line bg-surface p-4 text-sm text-ink-2">Ningún SKU con estos filtros</p>;
  return (
    <div className="mb-6 overflow-x-auto rounded-2xl border border-line">
      <table className="w-full min-w-[52rem] text-sm tabular">
        <thead className="bg-surface-2 text-left text-xs text-ink-2"><tr>
          {['Nivel', 'Artículo', 'Proveedor', 'Disponible', 'Días que alcanza', 'En camino', 'Pedir sugerido', 'Monto'].map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}
        </tr></thead>
        <tbody>{filas.map((f) => (
          <tr key={f.sku} className="border-t border-line align-top">
            <td className={`px-3 py-2 font-semibold ${TONO[f.nivel]}`}>{ETIQUETA_NIVEL[f.nivel]}</td>
            <td className="px-3 py-2">{f.nombre}<div className="text-xs text-muted-foreground">{f.sku}</div></td>
            <td className="px-3 py-2">{f.proveedor || '—'}</td>
            <td className="px-3 py-2 text-right">{numero(Math.max(0, f.disponible))}{f.faltante > 0 && <div className="text-xs text-bad">faltan {numero(f.faltante)} por surtir</div>}</td>
            <td className="px-3 py-2 text-right">{numero(Math.round(f.dias * 10) / 10)}</td>
            <td className="px-3 py-2">{f.enCamino > 0 ? <>{numero(f.enCamino)}{f.llega && <> · llega <span className={f.llegaTarde ? 'font-semibold text-bad' : ''}>{fechaCorta(f.llega)}</span></>}</> : '—'}</td>
            <td className="px-3 py-2 text-right">{f.pedir > 0 ? numero(f.pedir) : '—'}</td>
            <td className="px-3 py-2 text-right">{f.pedir > 0 ? (f.sinCosto ? 'sin costo' : pesos(f.monto)) : '—'}</td>
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}
```

`TarjetasAlerta` y `TablaAlerta` no usan estado. Viven en el mismo archivo `'use client'` que los filtros, y la página (servidor) las renderiza igual. Si prefieres separarlas en un archivo de servidor, déjalo en el ledger.

- [ ] **Step 4: Write the page and the menu link**

```tsx
// app/(comercializadora)/comercializadora/alerta-stock/page.tsx
import Link from 'next/link';
import { Encabezado } from '@/components/portal/piezas';
import { sesionComercializadora } from '@/lib/supabase/sesion';
import { leerAlertaStock } from '@/lib/comercializadora/alertaStockDatos';
import { filtrarAlerta, filtrosAlertaDeUrl, opcionesAlerta } from '@/lib/comercializadora/alertaStockFiltros';
import { FiltrosAlertaVista, TablaAlerta, TarjetasAlerta } from '@/components/comercializadora/alerta-stock';

type Sp = Record<string, string | string[] | undefined>;

export default async function AlertaStockPagina({ searchParams }: { searchParams: Promise<Sp> }) {
  const { db } = await sesionComercializadora();
  const d = await leerAlertaStock(db);
  const filtros = filtrosAlertaDeUrl(await searchParams);
  const filas = filtrarAlerta(d.alerta.filas, filtros);
  const horas = d.ultimaSync ? (Date.now() - Date.parse(d.ultimaSync)) / 36e5 : null;
  const hora = d.ultimaSync ? new Date(d.ultimaSync).toLocaleString('es-MX', { timeZone: 'America/Mexico_City', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : null;
  const aviso = (t: string) => <p role="status" className="mb-3 rounded-lg bg-warn-soft px-3 py-2 text-sm text-warn">{t}</p>;
  const sinFiltros = !filtros.nivel && !filtros.proveedor && !filtros.categoria;
  return (
    <>
      <Encabezado area="Comercializadora" titulo="Alerta de stock"
        descripcion="SKUs agotados, por agotarse o que hay que pedir, con las existencias de Zoho y la venta de los últimos 30 días.">
        <span className="text-sm text-ink-2">{hora ? `Sincronizado con Zoho: ${hora}` : 'Sin sincronización con Zoho'}</span>
      </Encabezado>
      {horas != null && horas > d.maxEdadSyncHoras && aviso(`Las existencias tienen más de ${Math.floor(horas)} h sin sincronizar con Zoho.`)}
      {d.sinMinimos && aviso('Los mínimos no se han calculado; solo se muestran Agotado y Por agotarse.')}
      {d.ventaPlan && aviso(`No se pudo leer la venta de 30 días (${d.ventaPlan}); los días usan la venta del plan.`)}
      <TarjetasAlerta conteo={d.alerta.conteo} montoPedir={d.alerta.montoPedir} filtros={filtros} />
      <FiltrosAlertaVista filtros={filtros} opciones={opcionesAlerta(d.alerta.filas)} />
      {sinFiltros && d.alerta.filas.length === 0
        ? <p className="mb-6 rounded-2xl border border-line bg-surface p-4 text-sm text-ink-2">Ningún SKU en alerta.</p>
        : <TablaAlerta filas={filas} />}
      {filas.some((f) => f.bajoMinimo) && (
        <p className="mb-6 text-sm"><Link href="/comercializadora/esta-semana" className="font-semibold underline">Armar las OCs en Esta semana →</Link></p>
      )}
      <p className="mt-8 border-t border-line pt-4 text-center text-xs text-muted-foreground">
        Agotado: disponible ≤ 0 · Por agotarse: menos de 7 días · Pedir ya: disponible + en camino ≤ mínimo · Vigilar: a 7 días de venta del mínimo.
        En camino cuenta solo OCs emitidas (no borradores). Hasta Agotar Existencias y café solo aparecen si se agotan o están por agotarse.
      </p>
    </>
  );
}
```

En `components/portal/navegacion.tsx`, después de `{ href: '/comercializadora/inventario', nombre: 'Inventario', icono: Boxes },`:

```tsx
      { href: '/comercializadora/alerta-stock', nombre: 'Alerta de stock', icono: TriangleAlert },
```

Agrega `TriangleAlert` al import de `lucide-react` del archivo. Si esta versión de lucide no lo exporta, usa `AlertTriangle` y déjalo en el ledger.

Antes de escribir la página, revisa en `node_modules/next/dist/docs/` que `searchParams` como `Promise` siga siendo así; `inventario/page.tsx` y `compras/page.tsx` ya lo usan.

- [ ] **Step 5: Run tests, typecheck**

Run: `npx vitest run tests/comercializadora` y `npx tsc --noEmit -p .`
Expected: PASS y sin errores. Si una prueba existente cuenta los enlaces del menú, actualízala.

- [ ] **Step 6: Commit**

```bash
git add components/comercializadora/alerta-stock.tsx "app/(comercializadora)/comercializadora/alerta-stock/page.tsx" components/portal/navegacion.tsx tests/comercializadora/alerta-stock-vista.test.tsx
git commit -m "feat(alerta-stock): pantalla con tarjetas, filtros y tabla"
```

---

### Task 4: Verificación en el navegador y spec

**Files:**
- Modify: `docs/superpowers/specs/2026-11-30-alerta-bajo-stock-design.md`

- [ ] **Step 1: Levantar el portal del worktree**

El worktree necesita `node_modules` (`npm ci`) y un `.env.local`. Copia el del checkout principal; es un archivo ignorado por git, y nunca se pega su contenido en el chat. Agrega en `.claude/launch.json` del checkout principal una configuración `portal-stock` (`npm --prefix` al worktree, puerto 3002) y levántala con `preview_start`.

- [ ] **Step 2: Revisar con datos reales**

Abre `/comercializadora/alerta-stock` y revisa:
- Las cuatro tarjetas tienen números, y la consola no tiene errores.
- Tres SKUs, uno de Agotado, uno de Pedir ya y uno de Por agotarse, cuadran contra `/comercializadora/inventario`: disponible, en camino, mínimo y semáforo (el rojo de Inventario cuenta también borradores, así que un SKU con borrador puede ser rojo allá y no salir aquí; anótalo).
- Una tarjeta filtra la tabla. Los selects cambian la URL.
- `?proveedor=NoExiste` muestra «Ningún SKU con estos filtros».
- A 375 px no hay desborde (`document.documentElement.scrollWidth <= innerWidth`), y en modo oscuro todo se lee.

- [ ] **Step 3: Escribir las decisiones en el spec y commit**

En el spec:
- §1, primera línea: el cálculo vive en `lib/comercializadora/alertaStock.ts` y parte de las filas de Inventario (`filasInventario`), porque sus entradas (venta de 30 días y motor) viven en el portal.
- §1, tabla de entradas: venta diaria = venta de 30 días (`ventaDiaria30`), con `com_minmax.venta_diaria` de respaldo.
- §2: el menú va en «Planear y pagar», después de Inventario.
- §3: la función de correo se arma en el portal (route handler o tarea del portal, como los correos de OV sugerida), no como Edge Function Deno; se decide en el plan de la fase 2.

Run: `npx vitest run --exclude tests/migracion/paridad.test.ts`
Expected: todo en verde.

```bash
git add docs/superpowers/specs/2026-11-30-alerta-bajo-stock-design.md
git commit -m "docs(alerta-stock): decisiones de la fase 1 en el spec"
```
