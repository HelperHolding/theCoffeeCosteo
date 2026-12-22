# Abasto vs Venta (fase 1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Pantalla semanal `/comercializadora/abasto-vs-venta` que cruza los faltantes por stock de la semana con las órdenes de compra y asigna una causa a cada artículo que faltó.

**Architecture:** La Edge Function `zoho-reporte-semanal` ya pide el detalle de las OVs con incidencia; se aprovecha esa respuesta para leer sus líneas y se agrega la sección `faltantes` al `Reporte` (que ya tiene caché de 15 min). La página junta ese reporte con los datos de Compras que ya están en Supabase (`leerDatosCompras`) y llama a una función pura (`_shared/abasto/choque.ts`) que decide la OC que cubría cada SKU y su causa.

**Tech Stack:** Next.js 16 (App Router, Server Components), Supabase, Edge Functions en Deno, Zoho Books API, Vitest + Testing Library, `deno test`.

**Spec:** `docs/superpowers/specs/2026-12-21-abasto-vs-venta-design.md`

## Global Constraints

- Trabajar en el worktree `C:\Users\sebcm\Projects\thecoffee-fill`, rama `feat/abasto-vs-venta`. Nunca tocar el checkout principal `C:\Users\sebcm\Projects\thecoffee-costeos` (tiene trabajo sin commit de otra persona).
- Antes de escribir código de Next.js, leer la guía de la versión instalada en `node_modules/next/dist/docs/` (AGENTS.md: «This is NOT the Next.js you know»).
- Todo el texto de la interfaz, los comentarios y los mensajes de commit van en español.
- Archivos de `supabase/functions/_shared/**` no importan nada de Deno ni de Supabase salvo `zohoReporte.ts` (solo Edge); el portal los importa con ruta relativa y extensión `.ts`.
- Pruebas Deno: `cd supabase/functions && deno test --allow-read _shared/<carpeta>/`. Vitest: `npx vitest run <ruta>`. Tipos: `npx tsc --noEmit`.
- Falla conocida que también falla en `main`: `tests/migracion/paridad.test.ts`. No se arregla aquí.
- Sin migraciones. Redesplegar `zoho-reporte-semanal` y fusionar requieren el sí explícito del usuario.
- Commits terminan con `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`; la descripción del PR termina con `🤖 Generated with [Claude Code](https://claude.com/claude-code)`.
- Causas, en este orden (gana la primera que aplique): Proveedor atrasado → Se pidió tarde → Fuera del plan → No se pidió.
- Nunca se inventa la cantidad faltante: una OV sin diferencia en sus líneas va a «Sin detalle por artículo» con el texto de la incidencia.

## Review Focus

1. **Reposición en la misma OV:** si después del faltante se empaca lo que faltó en un segundo paquete de la misma OV, `quantity_packed` llega a lo pedido y la diferencia desaparece. Se decide en la Tarea 1 y, si pasa, la Tarea 2 lee los paquetes de la semana.
2. **Reporte en caché sin `faltantes`** (calculado antes del despliegue): la página debe mostrar «Actualiza el reporte…» en esa sección, no tronar. Prueba en la Tarea 6.
3. **Compras no carga** (Supabase falla): el resumen de ventas y surtido se sigue viendo y la sección de causas muestra el error. Prueba en la Tarea 6.
4. **OC totalmente recibida sin recepciones guardadas** (`com_compras_recepcion` vacía para esa OC): no debe contar como «pendiente para siempre». Prueba en la Tarea 3.
5. **SKU que no está en `com_catalogo`** (estatus desconocido) y **SKU sin lead time**: «Fuera del plan» y «Se pidió tarde» respectivamente, sin errores. Pruebas en la Tarea 3.

---

## Mapa de archivos

| Archivo | Qué hace |
|---|---|
| `supabase/functions/_shared/reporte/tipos.ts` (modificar) | Tipos `LineaOv` y `FaltanteOv` |
| `supabase/functions/_shared/reporte/surtido.ts` (modificar) | Exporta `universoSurtido` (lo usa `calcularSurtido` y los faltantes) |
| `supabase/functions/_shared/reporte/zohoReporte.ts` (modificar) | `aLineas` y la lectura de líneas en el mismo detalle de OV |
| `supabase/functions/_shared/reporte/faltantes.ts` (crear) | `calcularFaltantes`: OVs de stock de la semana con sus líneas cortas |
| `supabase/functions/_shared/reporte/reporte.ts` (modificar) | `Lectura.lineas` y `Reporte.faltantes` |
| `supabase/functions/_shared/abasto/choque.ts` (crear) | OC que cubría, causa, filas por SKU y conteo |
| `lib/comercializadora/abasto/datos.ts` (crear) | `leerEstatusSku` (estatus vigente por SKU) |
| `components/comercializadora/abasto/resumen.tsx` (crear) | Fila de indicadores |
| `components/comercializadora/abasto/choque.tsx` (crear) | Conteo por causa, tabla por SKU, «Sin detalle» |
| `app/(comercializadora)/comercializadora/abasto-vs-venta/page.tsx` (crear) | Página |
| `components/portal/navegacion.tsx` (modificar) | Enlace en el menú |

---

### Task 1: Validar en Zoho que la línea conserva el faltante (puerta de decisión)

Sin código de producto. Decide si se sigue el diseño o se vuelve a presentar.

**Files:** ninguno (se anota el resultado en la descripción del PR).

- [ ] **Step 1: Pedir los datos al usuario**

El portal no tiene credenciales de Zoho fuera de la Edge Function. Pedir al usuario que abra en Zoho Books (Ventas → Órdenes de venta) estas tres OVs y comparta, por cada línea del artículo que faltó: Cantidad, Empacado, Enviado, Facturado, y cuántos paquetes tiene la OV con sus fechas:

- COM-OV-04765 (Ciudad Juárez, «Faltan 800/1,000 vaso caliente 12 oz»)
- COM-OV-04779 (La Mexicana, mangas y vasos)
- COM-OV-04769 (Malecón Cancún, «Stevia (500 sobres)»)

- [ ] **Step 2: Decidir**

| Lo que se ve | Decisión |
|---|---|
| Cantidad = lo pedido y Empacado/Enviado = lo que salió (ej. 1,000 vs 200), un solo paquete | Seguir el plan tal cual |
| Hay un segundo paquete con la reposición y Empacado ya iguala a Cantidad | Seguir, pero en la Tarea 2 usar el paso 2b (líneas de paquetes hasta el domingo) en lugar de `quantity_packed` |
| Cantidad se editó a lo enviado (ej. 200) | Detener. Volver al usuario: el faltante tendría que salir del texto de la incidencia y el diseño cambia |

---

### Task 2: Leer las líneas de las OVs con faltante y calcular `faltantes` en el reporte

**Files:**
- Modify: `supabase/functions/_shared/reporte/tipos.ts`
- Modify: `supabase/functions/_shared/reporte/surtido.ts` (función `calcularSurtido`, líneas ~56–64)
- Modify: `supabase/functions/_shared/reporte/zohoReporte.ts` (bloque `descripciones` en `leerZoho`, líneas ~63–72)
- Create: `supabase/functions/_shared/reporte/faltantes.ts`
- Modify: `supabase/functions/_shared/reporte/reporte.ts`
- Test: `supabase/functions/_shared/reporte/faltantes_test.ts` (crear), `zohoReporte_test.ts`, `reporte_test.ts`, `paridad_test.ts`, `supabase/functions/zoho-reporte-semanal/servicio_test.ts`

**Interfaces:**
- Produces:
  - `type LineaOv = { sku: string; nombre: string; pedido: number; enviado: number; precio: number }`
  - `type FaltanteOv = { ov: string; sucursal: string; cliente: string; fecha: string; descripcion: string; lineas: LineaOv[] }` (`fecha` = fecha de surtido; `lineas` solo las que tienen `enviado < pedido`)
  - `universoSurtido(ovs: Ov[], paquetes: Paquete[], cfg: ConfigReporte, lunes: string): { ov: Ov; fecha: string }[]`
  - `aLineas(so: unknown): LineaOv[]`
  - `calcularFaltantes(ovs: Ov[], paquetes: Paquete[], lineas: Record<string, LineaOv[]>, descripciones: Record<string, string>, cfg: ConfigReporte, lunes: string): FaltanteOv[]`
  - `Lectura.lineas: Seccion<Record<string, LineaOv[]>>` (clave = `salesorder_id`)
  - `Reporte.faltantes?: Seccion<FaltanteOv[]>` (opcional: la caché vieja no lo trae)

- [ ] **Step 1: Tipos**

En `tipos.ts`, al final:

```ts
/** Línea de una OV leída del detalle de Zoho. enviado = max(empacado, enviado). */
export type LineaOv = { sku: string; nombre: string; pedido: number; enviado: number; precio: number };
/** OV con incidencia de stock que cuenta en la semana; lineas = solo las que salieron cortas. fecha = primer envío o, sin envío, fecha de la OV. */
export type FaltanteOv = { ov: string; sucursal: string; cliente: string; fecha: string; descripcion: string; lineas: LineaOv[] };
```

- [ ] **Step 2: Prueba que falla de `faltantes`**

Crear `supabase/functions/_shared/reporte/faltantes_test.ts`:

```ts
import { assertEquals } from "@std/assert";
import { configReporteDef } from "./config.ts";
import { calcularFaltantes } from "./faltantes.ts";
import { aLineas } from "./zohoReporte.ts";
import type { Ov, Paquete } from "./tipos.ts";

const ov = (id: string, numero: string, fecha: string, incidencia: string): Ov => ({
  id, numero, fecha, cliente: "RICH COFFEE", sucursal: "Campanario ", tipoEnvio: "Ordinario", incidencia, resolucion: "En Proceso", estado: "invoiced", estadoEnvio: "shipped",
});
const paq = (ov: string, envio: string): Paquete => ({ ov, fecha: envio, envio });
const vaso = { sku: "INS-DES-001", nombre: "12 OZ KRAFT PAPER CUP", pedido: 5, enviado: 1, precio: 1200 };
const manga = { sku: "INS-DES-024", nombre: "MANGAS", pedido: 2, enviado: 2, precio: 400 };

Deno.test("aLineas: max(empacado, enviado), sin líneas sin SKU", () => {
  assertEquals(aLineas({ line_items: [
    { sku: "INS-DES-001", name: "12 OZ KRAFT PAPER CUP", quantity: 5, quantity_packed: 1, quantity_shipped: 0, rate: 1200 },
    { sku: "", name: "Envío", quantity: 1, rate: 300 },
  ] }), [vaso]);
  assertEquals(aLineas({}), []);
});

Deno.test("calcularFaltantes: solo OVs de stock de la semana, solo líneas cortas, fecha de surtido", () => {
  const ovs = [
    ov("1", "COM-OV-04772", "2026-11-10", "Sin Stock - Pedido Incompleto"), // enviada en la semana
    ov("2", "COM-OV-04875", "2026-11-12", "Pedido Incompleto"),             // pickeo: fuera
    ov("3", "COM-OV-04700", "2026-11-03", "Sin Stock - Pedido Incompleto"), // enviada la semana anterior: fuera
    ov("4", "COM-OV-04805", "2026-11-14", "Sin Stock - Pedido Incompleto"), // sin envío, fecha en la semana
  ];
  const paquetes = [paq("COM-OV-04772", "2026-11-11"), paq("COM-OV-04700", "2026-11-04")];
  const f = calcularFaltantes(ovs, paquetes, { "1": [vaso, manga], "4": [manga] }, { "1": "combo vaso 12 oz" }, configReporteDef(), "2026-11-09");
  assertEquals(f, [
    { ov: "COM-OV-04772", sucursal: "Campanario", cliente: "RICH COFFEE", fecha: "2026-11-11", descripcion: "combo vaso 12 oz", lineas: [vaso] },
    { ov: "COM-OV-04805", sucursal: "Campanario", cliente: "RICH COFFEE", fecha: "2026-11-14", descripcion: "", lineas: [] },
  ]);
});
```

Antes de correrla, confirmar en `config.ts` que `configReporteDef()` no excluye a «RICH COFFEE» en `excluir_ventas` (si lo excluye, usar otro cliente en el fixture).

- [ ] **Step 3: Verificar que falla**

Run: `cd supabase/functions && deno test --allow-read _shared/reporte/faltantes_test.ts`
Expected: FAIL (`faltantes.ts` y `aLineas` no existen).

- [ ] **Step 4: `universoSurtido` en `surtido.ts`**

Arriba de `calcularSurtido`, agregar y luego usarlo dentro de `calcularSurtido` en lugar del filtro `universo` actual (el resto de `calcularSurtido` queda igual, ahora sobre `universo.map((x) => x.ov)` y `pe`):

```ts
/**
 * OVs que cuentan en el surtido de la semana: primer envío (hasta el domingo) en la semana, o sin envío con incidencia y
 * fecha en la semana. fecha = ese primer envío o, sin envío, la fecha de la OV. La usan el surtido y los faltantes.
 */
export function universoSurtido(ovs: Ov[], paquetes: Paquete[], cfg: ConfigReporte, lunes: string): { ov: Ov; fecha: string }[] {
  const fin = finSemana(lunes);
  // Paquetes posteriores al domingo no cuentan: la semana se ve como estaba al cerrar.
  const pe = primerEnvio(paquetes.filter((p) => !p.envio || p.envio <= fin));
  const out: { ov: Ov; fecha: string }[] = [];
  for (const o of ovs) {
    if (!ovValida(o, cfg)) continue;
    const e = pe.get(o.numero);
    if (e ? enRango(e, lunes, fin) : enRango(o.fecha, lunes, fin) && !!origenIncidencia(o.incidencia)) out.push({ ov: o, fecha: e ?? o.fecha });
  }
  return out;
}
```

En `calcularSurtido` reemplazar:

```ts
  const fin = finSemana(lunes);
  // Paquetes posteriores al domingo no cuentan: la semana se ve como estaba al cerrar.
  const pe = primerEnvio(paquetes.filter((p) => !p.envio || p.envio <= fin));
  const universo = ovs.filter((o) => {
    if (!ovValida(o, cfg)) return false;
    const e = pe.get(o.numero);
    return e ? enRango(e, lunes, fin) : enRango(o.fecha, lunes, fin) && !!origenIncidencia(o.incidencia);
  });
```

por:

```ts
  const fin = finSemana(lunes);
  const pe = primerEnvio(paquetes.filter((p) => !p.envio || p.envio <= fin));
  const universo = universoSurtido(ovs, paquetes, cfg, lunes).map((x) => x.ov);
```

Run: `cd supabase/functions && deno test --allow-read _shared/reporte/surtido_test.ts _shared/reporte/paridad_test.ts`
Expected: PASS (refactor sin cambio de resultado).

- [ ] **Step 5: `aLineas` en `zohoReporte.ts`**

Debajo de `descripcionDe`, e importar `LineaOv` en la línea de tipos:

```ts
export const aLineas = (so: J): LineaOv[] =>
  ((so?.line_items ?? []) as J[])
    .map((l) => ({ sku: s(l?.sku), nombre: s(l?.name), pedido: n(l?.quantity), enviado: Math.max(n(l?.quantity_packed), n(l?.quantity_shipped)), precio: n(l?.rate) }))
    .filter((l) => l.sku);
```

- [ ] **Step 6: `faltantes.ts`**

```ts
// supabase/functions/_shared/reporte/faltantes.ts
// Faltante por artículo de la semana (spec 2026-12-21-abasto-vs-venta-design.md §2.1). Sin Deno ni Supabase.
import type { ConfigReporte } from "./config.ts";
import { origenIncidencia, universoSurtido } from "./surtido.ts";
import type { FaltanteOv, LineaOv, Ov, Paquete } from "./tipos.ts";

export function calcularFaltantes(
  ovs: Ov[], paquetes: Paquete[], lineas: Record<string, LineaOv[]>, descripciones: Record<string, string>, cfg: ConfigReporte, lunes: string,
): FaltanteOv[] {
  return universoSurtido(ovs, paquetes, cfg, lunes)
    .filter(({ ov }) => origenIncidencia(ov.incidencia) === "stock")
    .map(({ ov, fecha }) => ({
      ov: ov.numero, sucursal: ov.sucursal.trim(), cliente: ov.cliente, fecha, descripcion: descripciones[ov.id] ?? "",
      lineas: (lineas[ov.id] ?? []).filter((l) => l.enviado < l.pedido),
    }))
    .sort((a, b) => a.ov.localeCompare(b.ov));
}
```

Run: `cd supabase/functions && deno test --allow-read _shared/reporte/faltantes_test.ts`
Expected: PASS.

- [ ] **Step 7: Prueba que falla de la lectura en `leerZoho`**

En `zohoReporte_test.ts`, agregar:

```ts
Deno.test("leerZoho: un solo detalle por OV da descripción y líneas; suma las OVs de stock de la semana que no son de atención", async () => {
  const detalles: string[] = [];
  const fetchFn = (url: string | URL | Request) => {
    const u = new URL(String(url));
    if (u.pathname.endsWith("/token")) return Promise.resolve(new Response(JSON.stringify({ access_token: "t", expires_in: 3600 })));
    const j = (b: unknown) => Promise.resolve(new Response(JSON.stringify({ code: 0, ...b as object, page_context: { has_more_page: false } })));
    if (u.pathname.endsWith("/salesorders")) return j({ salesorders: [
      // De la semana anterior, enviada esta semana y ya resuelta: no es caso de atención, sí cuenta en el surtido.
      { salesorder_id: "7", salesorder_number: "COM-OV-04721", date: "2026-11-06", customer_name: "X", cf_tipo_de_incidencia: "Sin Stock - Pedido Incompleto", cf_resoluci_n: "Resuelto", status: "invoiced" },
    ] });
    if (u.pathname.endsWith("/packages")) return j({ packages: [{ salesorder_number: "COM-OV-04721", date: "2026-11-10", shipment_date: "2026-11-10" }] });
    if (u.pathname.includes("/salesorders/")) {
      detalles.push(u.pathname.split("/").pop()!);
      return j({ salesorder: { custom_fields: [{ api_name: "cf_descripci_n_incidencia", value: "Caja de manga" }],
        line_items: [{ sku: "INS-DES-024", name: "MANGAS", quantity: 2, quantity_packed: 1, rate: 400 }] } });
    }
    return j({ invoices: [] });
  };
  const z = new ZohoClient({ clientId: "c", clientSecret: "s", refreshToken: "r", orgId: "o", fetchFn: fetchFn as typeof fetch, sleep: () => Promise.resolve(), soloLectura: true });
  const l = await leerZoho(z, configReporteDef(), "2026-11-09");
  assertEquals(detalles, ["7"]);
  assertEquals(l.lineas, { ok: true, datos: { "7": [{ sku: "INS-DES-024", nombre: "MANGAS", pedido: 2, enviado: 1, precio: 400 }] } });
  assertEquals(l.descripciones, { ok: true, datos: { "7": "Caja de manga" } });
});
```

Antes, revisar en `atencion.ts` la función `resuelto` para usar en el fixture un valor de `cf_resoluci_n` que de verdad cuente como resuelto (si no es «Resuelto», cambiarlo).

Run: `cd supabase/functions && deno test --allow-read _shared/reporte/zohoReporte_test.ts`
Expected: FAIL (`l.lineas` es `undefined`).

- [ ] **Step 8: Leer las líneas en `leerZoho`**

Reemplazar el bloque `const descripciones … : { ok: false, error: ovs.error };` por:

```ts
  // Un solo detalle por OV: la descripción de la incidencia (atención) y sus líneas (faltante por artículo). Se piden los
  // casos de atención más las OVs de stock que cuentan en el surtido de la semana y no son caso de atención.
  const detalles: Seccion<(readonly [string, string, LineaOv[] | null])[]> = ovs.ok
    ? await intentar(async () => {
      const casos = casosAtencion(ovs.datos, cfg, lunes);
      const ya = new Set(casos.map((o) => o.id));
      const stock = paquetes.ok
        ? universoSurtido(ovs.datos, paquetes.datos, cfg, lunes)
          .map((x) => x.ov).filter((o) => origenIncidencia(o.incidencia) === "stock" && !ya.has(o.id))
        : [];
      // Mejor esfuerzo: un detalle que falla deja la descripción vacía y la OV sin líneas, no tumba la sección.
      return await enLotes([...casos, ...stock], 4, async (o) => {
        try {
          const so = (await z.get<J>(`/salesorders/${o.id}`)).salesorder;
          return [o.id, descripcionDe(so), aLineas(so)] as const;
        } catch { return [o.id, "", null] as const; }
      }, pausa);
    })
    : { ok: false, error: ovs.error };
  const descripciones: Seccion<Record<string, string>> = detalles.ok
    ? { ok: true, datos: Object.fromEntries(detalles.datos.map(([id, d]) => [id, d])) } : detalles;
  const lineas: Seccion<Record<string, LineaOv[]>> = detalles.ok
    ? { ok: true, datos: Object.fromEntries(detalles.datos.filter(([, , l]) => l !== null).map(([id, , l]) => [id, l!])) } : detalles;
```

Agregar imports: `import { origenIncidencia, universoSurtido } from "./surtido.ts";` y `LineaOv` en el import de tipos. Cambiar el `return` a `{ facturas, paquetes, ovs, descripciones, lineas, notas, pendientes }`.

**Paso 2b (solo si la Tarea 1 encontró reposiciones en la misma OV):** en lugar de `aLineas(so)` para `enviado`, leer para esa OV los paquetes con `shipment_date <= finSemana(lunes)` (`/packages/{package_id}`, `line_items[].quantity` por `sku`) y usar esa suma como `enviado`. Esto requiere guardar `package_id` en `aPaquete`; agregar una prueba con dos paquetes (uno en la semana, la reposición después del domingo) que espere el faltante de la semana.

- [ ] **Step 9: `Lectura.lineas` y `Reporte.faltantes`**

En `reporte.ts`:

```ts
import { calcularFaltantes } from "./faltantes.ts";
import type { FaltanteOv, Factura, LineaOv, NotaCredito, Ov, Paquete, Seccion } from "./tipos.ts";

export type Lectura = {
  facturas: Seccion<Factura[]>; paquetes: Seccion<Paquete[]>; ovs: Seccion<Ov[]>;
  descripciones: Seccion<Record<string, string>>; lineas: Seccion<Record<string, LineaOv[]>>;
  notas: Seccion<NotaCredito[]>; pendientes: Seccion<Factura[]>;
};
```

En `Reporte` agregar `/** Opcional: un reporte en caché de antes de 2026-12-21 no lo trae. */ faltantes?: Seccion<FaltanteOv[]>;` y en `calcularReporte`:

```ts
    faltantes: con([l.ovs, l.paquetes, l.lineas], () =>
      calcularFaltantes(d(l.ovs), d(l.paquetes), d(l.lineas), l.descripciones.ok ? l.descripciones.datos : {}, cfg, lunes)),
```

Nota: `d()` regresa `[]` cuando la sección falló; para `lineas` eso nunca se usa porque `con` corta antes. Igual tipa `d(l.lineas)` como `Record`.

- [ ] **Step 10: Ajustar fixtures existentes**

Agregar `lineas: ok({})` (o `lineas: mal("e")` en el caso de «todo falla») a los objetos `Lectura` de:
- `supabase/functions/_shared/reporte/reporte_test.ts:6`
- `supabase/functions/_shared/reporte/paridad_test.ts:20`
- `supabase/functions/zoho-reporte-semanal/servicio_test.ts:24` y `:45`

Y en `reporte_test.ts` agregar:

```ts
Deno.test("calcularReporte: faltantes falla si fallan las líneas, sin tumbar surtido", () => {
  const r = calcularReporte({ ...base, lineas: { ok: false, error: "Zoho no respondió: x" } }, configReporteDef(), "2026-11-09", "2026-11-17", "2026-11-17T12:00:00Z", null);
  assertEquals(r.faltantes, { ok: false, error: "Zoho no respondió: x" });
  assertEquals(r.surtido.ok, true);
});
```

(Usar los mismos nombres de import que ya tenga `reporte_test.ts` para `configReporteDef` y `calcularReporte`.)

- [ ] **Step 11: Correr todo el módulo**

Run: `cd supabase/functions && deno test --allow-read _shared/reporte/ zoho-reporte-semanal/`
Expected: PASS.
Run: `npx tsc --noEmit`
Expected: sin errores (el portal importa `Reporte`).

- [ ] **Step 12: Commit**

```bash
git add supabase/functions/_shared/reporte supabase/functions/zoho-reporte-semanal
git commit -m "Reporte semanal: líneas de las OVs con faltante y sección faltantes

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Función pura de causas (`choque.ts`)

**Files:**
- Create: `supabase/functions/_shared/abasto/choque.ts`
- Test: `supabase/functions/_shared/abasto/choque_test.ts`

**Interfaces:**
- Consumes: `FaltanteOv`, `LineaOv` (Tarea 2); `DatosCompras`, `OcT`, `RecT`, `LineaAbierta`, `LeadTimeSku` de `_shared/compras/tablero.ts` (`LineaAbierta = { zoho_po_id; sku; nombre; pendiente }`, trae todas las líneas, con `pendiente` 0 si ya se recibió).
- Produces:
  - `type Causa = "atrasado" | "tarde" | "fuera" | "no_pedido"`
  - `ETIQUETA_CAUSA: Record<Causa, string>`, `ORDEN_CAUSA: Causa[]`
  - `type OcCubre = { folio: string; proveedor: string; emision: string; arribo: string | null; atraso: number }`
  - `type OvChoque = { ov: string; sucursal: string; cliente: string; fecha: string; pedido: number; enviado: number; monto: number; oc: OcCubre | null; causa: Causa }`
  - `type FilaChoque = { sku: string; nombre: string; ovs: OvChoque[]; sucursales: number; pedido: number; enviado: number; monto: number; oc: OcCubre | null; leadTime: LeadTimeSku | null; causa: Causa }`
  - `type Choque = { filas: FilaChoque[]; conteo: { causa: Causa; ovs: number; monto: number }[]; sinDetalle: FaltanteOv[] }`
  - `ocQueCubria(sku: string, fecha: string, c: ComprasChoque, lt: LeadTimeSku | null): OcCubre | null`
  - `armarChoque(faltantes: FaltanteOv[], c: ComprasChoque, estatus: Record<string, string | null>): Choque`
  - `type ComprasChoque = Pick<DatosCompras, "ocs" | "recepciones" | "lineas" | "leadTimes">`

- [ ] **Step 1: Prueba que falla**

```ts
// supabase/functions/_shared/abasto/choque_test.ts
import { assertEquals } from "@std/assert";
import { armarChoque, ocQueCubria, type ComprasChoque } from "./choque.ts";
import type { FaltanteOv } from "../reporte/tipos.ts";
import type { OcT } from "../compras/tablero.ts";

const oc = (id: string, folio: string, emision: string, arribo: string | null, extra: Partial<OcT> = {}): OcT => ({
  zoho_po_id: id, folio, proveedor: "CESAR ALEJANDRO CHAVEZ", comprador: "Victor Palazuelos", emision, arribo,
  estado: "issued", received_status: "partially_received", monto_ins: 0, por_categoria: {}, es_registro: false, ...extra,
});
const base = (x: Partial<ComprasChoque> = {}): ComprasChoque => ({
  ocs: [oc("1266", "COM-OC-01266", "2026-10-01", "2026-10-15")],
  recepciones: [{ zoho_po_id: "1266", fecha: "2026-10-28", monto: 1, por_categoria: {} }],
  lineas: [{ zoho_po_id: "1266", sku: "INS-DES-001", nombre: "12 OZ KRAFT PAPER CUP", pendiente: 23 }],
  leadTimes: { "INS-DES-001": { dias: 60, omision: false }, "INS-DES-025": { dias: 15, omision: false } },
  ...x,
});
const falt = (ov: string, sucursal: string, fecha: string, sku: string, pedido: number, enviado: number, precio = 1000): FaltanteOv => ({
  ov, sucursal, cliente: "C", fecha, descripcion: "", lineas: [{ sku, nombre: sku, pedido, enviado, precio }],
});
const REC = { "INS-DES-001": "Compra Recurrente", "INS-DES-025": "Compra Recurrente", "EQ-DEL-003": "Prueba" };

Deno.test("ocQueCubria: pendiente al día del surtido; recibida después; recibida antes no; sin recepciones y sin pendiente no", () => {
  const c = base();
  assertEquals(ocQueCubria("INS-DES-001", "2026-11-11", c, null), { folio: "COM-OC-01266", proveedor: "CESAR ALEJANDRO CHAVEZ", emision: "2026-10-01", arribo: "2026-10-15", atraso: 27 });
  // Ya recibida completa: cubría solo si su primera recepción fue después del surtido.
  const recibida = base({ lineas: [{ zoho_po_id: "1266", sku: "INS-DES-001", nombre: "x", pendiente: 0 }] });
  assertEquals(ocQueCubria("INS-DES-001", "2026-10-20", recibida, null)?.folio, "COM-OC-01266");
  assertEquals(ocQueCubria("INS-DES-001", "2026-11-11", recibida, null), null);
  // Recibida completa pero sin recepciones guardadas: no queda «pendiente para siempre».
  assertEquals(ocQueCubria("INS-DES-001", "2026-11-11", { ...recibida, recepciones: [] }, null), null);
  // Emitida después del surtido, de registro, borrador o cerrada a mano con pendiente: no cubre.
  assertEquals(ocQueCubria("INS-DES-001", "2026-09-30", c, null), null);
  for (const x of [{ es_registro: true }, { estado: "draft" }, { estado: "closed" }] as Partial<OcT>[])
    assertEquals(ocQueCubria("INS-DES-001", "2026-11-11", base({ ocs: [oc("1266", "COM-OC-01266", "2026-10-01", "2026-10-15", x)] }), null), null);
});

Deno.test("ocQueCubria: varias OCs gana el arribo más próximo; sin arribo usa emisión + lead time", () => {
  const c = base({
    ocs: [oc("1266", "COM-OC-01266", "2026-10-01", "2026-10-15"), oc("1497", "COM-OC-01497", "2026-11-01", "2027-01-10"), oc("1500", "COM-OC-01500", "2026-11-05", null)],
    lineas: [
      { zoho_po_id: "1266", sku: "INS-DES-001", nombre: "x", pendiente: 23 },
      { zoho_po_id: "1497", sku: "INS-DES-001", nombre: "x", pendiente: 293 },
      { zoho_po_id: "1500", sku: "INS-DES-025", nombre: "y", pendiente: 10 },
    ],
  });
  assertEquals(ocQueCubria("INS-DES-001", "2026-11-11", c, null)?.folio, "COM-OC-01266");
  assertEquals(ocQueCubria("INS-DES-025", "2026-11-11", c, { dias: 15, omision: false }), { folio: "COM-OC-01500", proveedor: "CESAR ALEJANDRO CHAVEZ", emision: "2026-11-05", arribo: "2026-11-20", atraso: 0 });
});

Deno.test("armarChoque: las cuatro causas, filas por SKU, conteo y sin detalle (semana 9–15 nov)", () => {
  const c = base({ lineas: [...base().lineas, { zoho_po_id: "1266", sku: "INS-DES-025", nombre: "240 ML", pendiente: 0 }] });
  // OC emitida antes del surtido con arribo posterior: «se pidió tarde».
  c.ocs.push(oc("1600", "COM-OC-01600", "2026-11-08", "2026-11-25"));
  c.lineas.push({ zoho_po_id: "1600", sku: "INS-BEB-039", nombre: "STEVIA", pendiente: 5 });
  const sinDetalle: FaltanteOv = { ov: "COM-OV-04828", sucursal: "Satélite", cliente: "C", fecha: "2026-11-12", descripcion: "Caja de manga", lineas: [] };
  const ch = armarChoque([
    falt("COM-OV-04765", "Ciudad Juárez", "2026-11-11", "INS-DES-001", 5, 1),
    falt("COM-OV-04771", "Ávila Camacho", "2026-11-11", "INS-DES-001", 5, 1),
    falt("COM-OV-04790", "Galerías Metepec", "2026-11-12", "INS-DES-025", 5, 4),
    falt("COM-OV-04769", "Malecón Cancún", "2026-11-11", "INS-BEB-039", 1, 0, 300),
    falt("COM-OV-04758", "Costera Acapulco", "2026-11-10", "EQ-DEL-003", 1, 0, 800),
    falt("COM-OV-04900", "X", "2026-11-10", "SKU-NUEVO", 1, 0, 50),
    sinDetalle,
  ], c, { ...REC, "INS-BEB-039": "Compra Recurrente" });
  assertEquals(ch.filas.map((f) => [f.sku, f.causa, f.ovs.length, f.sucursales, f.pedido, f.enviado, f.monto]), [
    ["INS-DES-001", "atrasado", 2, 2, 10, 2, 8000],
    ["INS-DES-025", "no_pedido", 1, 1, 5, 4, 1000],
    ["EQ-DEL-003", "fuera", 1, 1, 1, 0, 800],
    ["INS-BEB-039", "tarde", 1, 1, 1, 0, 300],
    ["SKU-NUEVO", "fuera", 1, 1, 1, 0, 50],
  ]);
  assertEquals(ch.filas[0].oc?.folio, "COM-OC-01266");
  assertEquals(ch.filas[0].leadTime, { dias: 60, omision: false });
  assertEquals(ch.filas.find((f) => f.sku === "SKU-NUEVO")?.leadTime, null);
  assertEquals(ch.conteo, [
    { causa: "atrasado", ovs: 2, monto: 8000 }, { causa: "tarde", ovs: 1, monto: 300 },
    { causa: "fuera", ovs: 2, monto: 850 }, { causa: "no_pedido", ovs: 1, monto: 1000 },
  ]);
  assertEquals(ch.sinDetalle, [sinDetalle]);
});

Deno.test("armarChoque: un SKU con dos causas en la semana toma la de más venta no surtida", () => {
  const c = base();
  const ch = armarChoque([
    falt("A", "S1", "2026-11-11", "INS-DES-001", 2, 1),                 // atrasado, $1,000
    falt("B", "S2", "2026-09-20", "INS-DES-001", 5, 0),                 // antes de emitir la OC: no se pidió, $5,000
  ], c, REC);
  assertEquals(ch.filas[0].causa, "no_pedido");
  assertEquals(ch.filas[0].ovs.map((o) => o.causa), ["no_pedido", "atrasado"]);
});
```

- [ ] **Step 2: Verificar que falla**

Run: `cd supabase/functions && deno test --allow-read _shared/abasto/`
Expected: FAIL (`choque.ts` no existe).

- [ ] **Step 3: Implementación**

```ts
// supabase/functions/_shared/abasto/choque.ts
// Abasto vs Venta: qué OC cubría cada artículo que faltó y por qué faltó (spec 2026-12-21-abasto-vs-venta-design.md §3).
// Función pura, sin Deno ni Supabase: la importa la página (y en fases siguientes el correo).
import type { DatosCompras, LeadTimeSku, OcT } from "../compras/tablero.ts";
import { sumar } from "../reporte/fechas.ts";
import type { FaltanteOv } from "../reporte/tipos.ts";

export type Causa = "atrasado" | "tarde" | "fuera" | "no_pedido";
export const ORDEN_CAUSA: Causa[] = ["atrasado", "tarde", "fuera", "no_pedido"];
export const ETIQUETA_CAUSA: Record<Causa, string> = {
  atrasado: "Proveedor atrasado", tarde: "Se pidió tarde", fuera: "Fuera del plan", no_pedido: "No se pidió",
};
export type OcCubre = { folio: string; proveedor: string; emision: string; arribo: string | null; atraso: number };
export type OvChoque = { ov: string; sucursal: string; cliente: string; fecha: string; pedido: number; enviado: number; monto: number; oc: OcCubre | null; causa: Causa };
export type FilaChoque = {
  sku: string; nombre: string; ovs: OvChoque[]; sucursales: number; pedido: number; enviado: number; monto: number;
  oc: OcCubre | null; leadTime: LeadTimeSku | null; causa: Causa;
};
export type Choque = { filas: FilaChoque[]; conteo: { causa: Causa; ovs: number; monto: number }[]; sinDetalle: FaltanteOv[] };
export type ComprasChoque = Pick<DatosCompras, "ocs" | "recepciones" | "lineas" | "leadTimes">;

const RECURRENTE = "Compra Recurrente";
const dias = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 864e5);
const valida = (o: OcT) => o.estado !== "draft" && o.estado !== "cancelled" && !o.es_registro;

function primeras(c: ComprasChoque): Map<string, string> {
  const m = new Map<string, string>();
  for (const r of c.recepciones) { const ya = m.get(r.zoho_po_id); if (!ya || r.fecha < ya) m.set(r.zoho_po_id, r.fecha); }
  return m;
}

/**
 * OC que cubría el SKU el día del surtido: válida, emitida ese día o antes y todavía pendiente ese día (la línea sigue
 * pendiente y la OC no se cerró a mano, o su primera recepción fue después). Aproximación: la recepción se conoce por OC.
 * Si hay varias, la de arribo más próximo (sin arribo: emisión + lead time; sin ninguno, al final).
 */
export function ocQueCubria(sku: string, fecha: string, c: ComprasChoque, lt: LeadTimeSku | null, prim = primeras(c)): OcCubre | null {
  const ocs = new Map(c.ocs.filter(valida).map((o) => [o.zoho_po_id, o]));
  let mejor: OcCubre | null = null;
  for (const l of c.lineas) {
    if (l.sku !== sku) continue;
    const o = ocs.get(l.zoho_po_id);
    if (!o || !o.emision || o.emision > fecha) continue;
    const pr = prim.get(o.zoho_po_id);
    const pendiente = (l.pendiente > 0 && o.estado !== "closed") || (pr !== undefined && pr > fecha);
    if (!pendiente) continue;
    const arribo = o.arribo || (lt ? sumar(o.emision, lt.dias) : null);
    const cand: OcCubre = { folio: o.folio, proveedor: o.proveedor, emision: o.emision, arribo, atraso: arribo ? Math.max(0, dias(arribo, fecha)) : 0 };
    if (!mejor || (arribo && (!mejor.arribo || arribo < mejor.arribo))) mejor = cand;
  }
  return mejor;
}

function causaDe(oc: OcCubre | null, fecha: string, estatus: string | null | undefined): Causa {
  if (oc) return oc.arribo && oc.arribo < fecha ? "atrasado" : "tarde";
  return estatus === RECURRENTE ? "no_pedido" : "fuera";
}

export function armarChoque(faltantes: FaltanteOv[], c: ComprasChoque, estatus: Record<string, string | null>): Choque {
  const prim = primeras(c);
  const lts = c.leadTimes ?? {};
  const porSku = new Map<string, { nombre: string; ovs: OvChoque[] }>();
  for (const f of faltantes) {
    for (const l of f.lineas) {
      const lt = lts[l.sku] ?? null;
      const oc = ocQueCubria(l.sku, f.fecha, c, lt, prim);
      const fila: OvChoque = {
        ov: f.ov, sucursal: f.sucursal, cliente: f.cliente, fecha: f.fecha, pedido: l.pedido, enviado: l.enviado,
        monto: (l.pedido - l.enviado) * l.precio, oc, causa: causaDe(oc, f.fecha, estatus[l.sku]),
      };
      const g = porSku.get(l.sku) ?? { nombre: l.nombre || l.sku, ovs: [] };
      g.ovs.push(fila);
      porSku.set(l.sku, g);
    }
  }
  const filas: FilaChoque[] = [...porSku].map(([sku, g]) => {
    const ovs = [...g.ovs].sort((a, b) => b.monto - a.monto || a.ov.localeCompare(b.ov));
    const porCausa = new Map<Causa, number>();
    for (const o of ovs) porCausa.set(o.causa, (porCausa.get(o.causa) ?? 0) + o.monto);
    const causa = ORDEN_CAUSA.filter((x) => porCausa.has(x)).reduce((a, x) => (porCausa.get(x)! > porCausa.get(a)! ? x : a));
    const principal = ovs.find((o) => o.causa === causa)!;
    return {
      sku, nombre: g.nombre, ovs, sucursales: new Set(ovs.map((o) => o.sucursal)).size,
      pedido: ovs.reduce((a, o) => a + o.pedido, 0), enviado: ovs.reduce((a, o) => a + o.enviado, 0), monto: ovs.reduce((a, o) => a + o.monto, 0),
      oc: principal.oc, leadTime: lts[sku] ?? null, causa,
    };
  }).sort((a, b) => b.monto - a.monto || a.sku.localeCompare(b.sku));
  const conteo = ORDEN_CAUSA.map((causa) => {
    const os = filas.flatMap((f) => f.ovs).filter((o) => o.causa === causa);
    return { causa, ovs: new Set(os.map((o) => o.ov)).size, monto: os.reduce((a, o) => a + o.monto, 0) };
  }).filter((x) => x.ovs > 0);
  return { filas, conteo, sinDetalle: faltantes.filter((f) => f.lineas.length === 0) };
}
```

Nota sobre la prueba del Step 1 «dos causas»: la OV «A» ($1,000, atrasado) y «B» ($5,000, no se pidió) — el orden de `ovs` es por monto, por eso `["no_pedido", "atrasado"]`. En la de cuatro causas, `INS-DES-025` tiene `pendiente: 0` en la OC 1266 cuya primera recepción (28 oct) es anterior al surtido (12 nov), así que no cubre y queda «No se pidió». La OC 1600 de stevia, emitida el 8 nov con arribo 25 nov, da «Se pidió tarde» para el surtido del 11 nov.

- [ ] **Step 4: Verificar que pasa**

Run: `cd supabase/functions && deno test --allow-read _shared/abasto/`
Expected: PASS (4 pruebas). Si el orden de `filas` con montos iguales no coincide, revisar el desempate por SKU, no la prueba.

- [ ] **Step 5: Commit**

```bash
git add supabase/functions/_shared/abasto
git commit -m "Abasto vs Venta: OC que cubría cada faltante y su causa

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: Estatus por SKU

**Files:**
- Create: `lib/comercializadora/abasto/datos.ts`
- Test: `tests/comercializadora/abasto-datos.test.ts`

**Interfaces:**
- Consumes: `leerTodoCom` de `@/lib/comercializadora/consultas` (firma: `leerTodoCom<T>(db, tabla, columnas, orden, ajuste?)`).
- Produces: `leerEstatusSku(db: unknown): Promise<Record<string, string | null>>` (estatus vigente = `zoho_estatus || estatus`, mismo criterio que `lib/comercializadora/motor.ts:142`).

- [ ] **Step 1: Prueba que falla**

```ts
// tests/comercializadora/abasto-datos.test.ts
import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
const leer = vi.fn();
vi.mock('@/lib/comercializadora/consultas', () => ({ leerTodoCom: (...a: unknown[]) => leer(...a) }));

import { leerEstatusSku } from '@/lib/comercializadora/abasto/datos';

describe('leerEstatusSku', () => {
  it('estatus vigente: el de Zoho y, si no hay, el del catálogo', async () => {
    leer.mockResolvedValue([
      { sku: 'INS-DES-001', estatus: 'Compra Recurrente', zoho_estatus: null },
      { sku: 'EQ-DEL-003', estatus: 'Compra Recurrente', zoho_estatus: 'Prueba' },
      { sku: 'X', estatus: null, zoho_estatus: null },
    ]);
    expect(await leerEstatusSku({})).toEqual({ 'INS-DES-001': 'Compra Recurrente', 'EQ-DEL-003': 'Prueba', X: null });
    expect(leer).toHaveBeenCalledWith({}, 'com_catalogo', 'sku,estatus,zoho_estatus', 'sku');
  });
});
```

- [ ] **Step 2: Verificar que falla**

Run: `npx vitest run tests/comercializadora/abasto-datos.test.ts`
Expected: FAIL (no existe el módulo).

- [ ] **Step 3: Implementación**

```ts
// lib/comercializadora/abasto/datos.ts
import 'server-only';
import { leerTodoCom } from '@/lib/comercializadora/consultas';

/** Estatus vigente por SKU (Zoho, si no el del catálogo), como lo leen los motores. Para «Fuera del plan» en Abasto vs Venta. */
export async function leerEstatusSku(db: unknown): Promise<Record<string, string | null>> {
  const filas = await leerTodoCom<{ sku: string; estatus: string | null; zoho_estatus: string | null }>(db, 'com_catalogo', 'sku,estatus,zoho_estatus', 'sku');
  return Object.fromEntries(filas.map((f) => [f.sku, f.zoho_estatus || f.estatus || null]));
}
```

- [ ] **Step 4: Verificar que pasa**

Run: `npx vitest run tests/comercializadora/abasto-datos.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/comercializadora/abasto tests/comercializadora/abasto-datos.test.ts
git commit -m "Abasto vs Venta: estatus vigente por SKU

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: Componentes (resumen y tabla de causas)

**Files:**
- Create: `components/comercializadora/abasto/resumen.tsx`
- Create: `components/comercializadora/abasto/choque.tsx`
- Test: `tests/comercializadora/abasto-vista.test.tsx`

**Interfaces:**
- Consumes: `Choque`, `ETIQUETA_CAUSA` (Tarea 3); `Surtido`, `Indicador` de `_shared/reporte/surtido.ts`; `Indicadores` de `_shared/compras/tablero.ts`; `Tarjeta` de `@/components/portal/piezas`; `Meta`, `porcentaje` de `@/components/comercializadora/reporte-semanal/piezas`; `pesos`, `numero` de `@/lib/comercializadora/formato`; `fechaCorta` de `@/lib/comercializadora/fechas`.
- Produces:
  - `ResumenAbasto({ venta, surtido, k }: { venta: number | null; surtido: Surtido | null; k: Indicadores | null })`
  - `ChoqueVista({ ch }: { ch: Choque })`

- [ ] **Step 1: Prueba que falla**

```tsx
// tests/comercializadora/abasto-vista.test.tsx
import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { ResumenAbasto } from '@/components/comercializadora/abasto/resumen';
import { ChoqueVista } from '@/components/comercializadora/abasto/choque';
import type { Choque } from '../../supabase/functions/_shared/abasto/choque.ts';

const ind = (valor: number | null, meta: number, cumple: boolean | null) => ({ valor, meta, cumple });
const surtido = { fill: ind(0.683, 98, false), stock: ind(0.302, 1, false), casos: { stock: 19 }, conFaltante: 20, pedidos: 63 } as never;
const k = { venta: 1240470, compras: 590189, ratio: 0.4758, semaforo: 'ok', entregas: { aTiempo: 6, tarde: 4, sinFecha: 0, pct: 0.6 } } as never;

const ch: Choque = {
  filas: [{
    sku: 'INS-DES-001', nombre: '12 OZ KRAFT PAPER CUP', sucursales: 2, pedido: 10, enviado: 2, monto: 8000, causa: 'atrasado',
    leadTime: { dias: 60, omision: false },
    oc: { folio: 'COM-OC-01266', proveedor: 'CESAR ALEJANDRO CHAVEZ', emision: '2026-10-01', arribo: '2026-10-15', atraso: 27 },
    ovs: [
      { ov: 'COM-OV-04765', sucursal: 'Ciudad Juárez', cliente: 'Isaac García', fecha: '2026-11-11', pedido: 5, enviado: 1, monto: 4000, causa: 'atrasado', oc: null },
      { ov: 'COM-OV-04771', sucursal: 'Ávila Camacho', cliente: 'Virtuo', fecha: '2026-11-11', pedido: 5, enviado: 1, monto: 4000, causa: 'atrasado', oc: null },
    ],
  }],
  conteo: [{ causa: 'atrasado', ovs: 2, monto: 8000 }],
  sinDetalle: [{ ov: 'COM-OV-04828', sucursal: 'Satélite', cliente: 'C', fecha: '2026-11-12', descripcion: 'Caja de manga', lineas: [] }],
};

describe('Abasto vs Venta · vistas', () => {
  it('resumen: venta, compras/venta, fill rate, faltante por stock y entregas a tiempo', () => {
    render(<ResumenAbasto venta={1240470} surtido={surtido} k={k} />);
    for (const t of ['$1,240,470', '47.6%', '68.3%', '30.2%', '60.0%']) expect(screen.getByText(new RegExp(t.replace(/[$.]/g, '\\$&')))).toBeTruthy();
  });
  it('resumen: sin compras ni surtido muestra guiones, no truena', () => {
    render(<ResumenAbasto venta={null} surtido={null} k={null} />);
    expect(screen.getAllByText('—').length).toBeGreaterThanOrEqual(4);
  });
  it('tabla: conteo por causa, fila del SKU con OC y atraso, desglose de OVs y bloque sin detalle', () => {
    render(<ChoqueVista ch={ch} />);
    expect(screen.getByText(/Proveedor atrasado: 2 OVs · \$8,000/)).toBeTruthy();
    const fila = screen.getByRole('row', { name: /12 OZ KRAFT PAPER CUP/ });
    expect(within(fila).getByText(/COM-OC-01266/)).toBeTruthy();
    expect(within(fila).getByText(/27 días de atraso/)).toBeTruthy();
    expect(within(fila).getByText('60 días')).toBeTruthy();
    expect(screen.getByText(/COM-OV-04765 · Ciudad Juárez/)).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Sin detalle por artículo' })).toBeTruthy();
    expect(screen.getByText(/Caja de manga/)).toBeTruthy();
  });
  it('tabla vacía: mensaje claro', () => {
    render(<ChoqueVista ch={{ filas: [], conteo: [], sinDetalle: [] }} />);
    expect(screen.getByText('Sin faltantes por stock esta semana.')).toBeTruthy();
  });
});
```

Ajustar las cadenas de dinero al formato real de `pesos()` (revisar `lib/comercializadora/formato.ts`: si da decimales, usar `$8,000.00`).

- [ ] **Step 2: Verificar que falla**

Run: `npx vitest run tests/comercializadora/abasto-vista.test.tsx`
Expected: FAIL (componentes inexistentes).

- [ ] **Step 3: `resumen.tsx`**

```tsx
// components/comercializadora/abasto/resumen.tsx
import { Tarjeta } from '@/components/portal/piezas';
import { pesos } from '@/lib/comercializadora/formato';
import { Meta, porcentaje } from '@/components/comercializadora/reporte-semanal/piezas';
import type { Surtido } from '../../../supabase/functions/_shared/reporte/surtido.ts';
import type { Indicadores } from '../../../supabase/functions/_shared/compras/tablero.ts';

function Dato({ titulo, valor, cumple = null, nota }: { titulo: string; valor: string; cumple?: boolean | null; nota: string }) {
  return (
    <Tarjeta>
      <p className="text-xs uppercase tracking-wider text-muted-foreground">{titulo}</p>
      <p className="mt-1 font-display text-2xl font-black tabular">{valor}<Meta cumple={cumple} /></p>
      <p className="mt-1 text-xs text-muted-foreground">{nota}</p>
    </Tarjeta>
  );
}

/** Una fila de indicadores; cada número sale del mismo cálculo que el Reporte semanal o Compras, para que cuadren. */
export function ResumenAbasto({ venta, surtido, k }: { venta: number | null; surtido: Surtido | null; k: Indicadores | null }) {
  return (
    <div className="grid gap-3 *:min-w-0 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
      <Dato titulo="Venta" valor={venta == null ? '—' : pesos(venta)} nota="Con IVA, del Reporte semanal" />
      <Dato titulo="Compras recibidas" valor={k ? pesos(k.compras) : '—'} nota="Con IVA, de Compras" />
      <Dato titulo="Compras / venta" valor={porcentaje(k?.ratio ?? null)} cumple={k?.semaforo ? k.semaforo === 'ok' : null} nota="Meta 45–55%" />
      <Dato titulo="Fill rate" valor={porcentaje(surtido?.fill.valor ?? null)} cumple={surtido?.fill.cumple ?? null} nota={surtido ? `Meta ≥${surtido.fill.meta}%` : 'Sin datos de surtido'} />
      <Dato titulo="Faltante por stock" valor={porcentaje(surtido?.stock.valor ?? null)} cumple={surtido?.stock.cumple ?? null} nota={surtido ? `${surtido.casos.stock} pedido(s) · meta ≤${surtido.stock.meta}%` : 'Sin datos de surtido'} />
      <Dato titulo="Entregas a tiempo" valor={porcentaje(k?.entregas.pct ?? null)} nota={k ? `${k.entregas.aTiempo} a tiempo · ${k.entregas.tarde} tarde` : 'Sin datos de compras'} />
    </div>
  );
}
```

- [ ] **Step 4: `choque.tsx`**

```tsx
// components/comercializadora/abasto/choque.tsx
import { Tarjeta } from '@/components/portal/piezas';
import { numero, pesos } from '@/lib/comercializadora/formato';
import { fechaCorta } from '@/lib/comercializadora/fechas';
import { ETIQUETA_CAUSA, type Choque, type OcCubre } from '../../../supabase/functions/_shared/abasto/choque.ts';

function Oc({ oc }: { oc: OcCubre | null }) {
  if (!oc) return <span className="text-muted-foreground">—</span>;
  return (
    <span>
      {oc.folio} · {oc.proveedor}
      <span className="block text-xs text-muted-foreground">
        {oc.arribo ? `Llegada ${fechaCorta(oc.arribo)}` : 'Sin fecha de llegada'}{oc.atraso > 0 ? ` · ${oc.atraso} días de atraso` : ''}
      </span>
    </span>
  );
}

export function ChoqueVista({ ch }: { ch: Choque }) {
  if (!ch.filas.length && !ch.sinDetalle.length) return <p className="text-sm text-muted-foreground">Sin faltantes por stock esta semana.</p>;
  return (
    <div className="grid gap-4 *:min-w-0">
      {ch.conteo.length > 0 && (
        <ul className="flex flex-wrap gap-2 text-sm">
          {ch.conteo.map((c) => (
            <li key={c.causa} className="rounded-full bg-muted px-3 py-1">{ETIQUETA_CAUSA[c.causa]}: {c.ovs} OVs · {pesos(c.monto)}</li>
          ))}
        </ul>
      )}
      {ch.filas.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs uppercase tracking-wider text-muted-foreground">
              <tr><th className="p-2">Artículo</th><th className="p-2">Pedidos</th><th className="p-2 text-right">Pedido / enviado</th><th className="p-2 text-right">Venta no surtida</th><th className="p-2">OC que lo cubría</th><th className="p-2">Lead time</th><th className="p-2">Causa</th></tr>
            </thead>
            <tbody>
              {ch.filas.map((f) => (
                <tr key={f.sku} className="border-t border-line align-top">
                  <td className="p-2">{f.nombre}<span className="block text-xs text-muted-foreground">{f.sku}</span></td>
                  <td className="p-2">
                    <details>
                      <summary className="cursor-pointer">{f.ovs.length} OVs · {f.sucursales} sucursales</summary>
                      <ul className="mt-1 space-y-0.5 text-xs">
                        {f.ovs.map((o) => <li key={o.ov}>{o.ov} · {o.sucursal} · {numero(o.enviado)} de {numero(o.pedido)} · {ETIQUETA_CAUSA[o.causa]}</li>)}
                      </ul>
                    </details>
                  </td>
                  <td className="p-2 text-right tabular">{numero(f.pedido)} / {numero(f.enviado)}</td>
                  <td className="p-2 text-right tabular">{pesos(f.monto)}</td>
                  <td className="p-2"><Oc oc={f.oc} /></td>
                  <td className="p-2">{f.leadTime ? `${f.leadTime.dias} días` : '—'}{f.leadTime?.omision && <span className="block text-xs text-muted-foreground">por omisión</span>}</td>
                  <td className="p-2 font-semibold">{ETIQUETA_CAUSA[f.causa]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {ch.sinDetalle.length > 0 && (
        <Tarjeta>
          <h3 className="text-sm font-semibold">Sin detalle por artículo</h3>
          <p className="text-xs text-muted-foreground">Zoho no trae diferencia entre lo pedido y lo enviado en estas OVs; se muestra la incidencia tal cual.</p>
          <ul className="mt-2 space-y-1 text-sm">
            {ch.sinDetalle.map((f) => <li key={f.ov}>{f.ov} · {f.sucursal}{f.descripcion ? ` — ${f.descripcion}` : ''}</li>)}
          </ul>
        </Tarjeta>
      )}
    </div>
  );
}
```

El nombre accesible de la fila (`getByRole('row', { name: /12 OZ/ })`) sale del texto de sus celdas; si Testing Library no lo resuelve, usar `screen.getByText('12 OZ KRAFT PAPER CUP').closest('tr')` en la prueba.

- [ ] **Step 5: Verificar que pasa**

Run: `npx vitest run tests/comercializadora/abasto-vista.test.tsx`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add components/comercializadora/abasto tests/comercializadora/abasto-vista.test.tsx
git commit -m "Abasto vs Venta: resumen y tabla de lo que faltó y por qué

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6: Página y menú

**Files:**
- Create: `app/(comercializadora)/comercializadora/abasto-vs-venta/page.tsx`
- Modify: `components/portal/navegacion.tsx:243-244` (después de «Compras»)
- Test: `tests/comercializadora/abasto-pagina.test.tsx`

**Interfaces:**
- Consumes: `sesionComercializadora` (`@/lib/supabase/sesion`), `hoyCdmx` y `fechaCorta` (`@/lib/comercializadora/fechas`), `leerReporteSemanal`, `semanaDeUrl` (`@/lib/comercializadora/reporteSemanal`), `leerDatosCompras` (`@/lib/comercializadora/compras/datos`), `leerEstatusSku` (Tarea 4), `indicadores`, `periodoDe` (`_shared/compras/tablero.ts`), `armarChoque` (Tarea 3), `finSemana`, `sumar` (`_shared/reporte/fechas.ts`), `ActualizarReporte`, `SeccionTitulo`, `ErrorSeccion`, `Encabezado`, `ResumenAbasto`, `ChoqueVista`.
- Produces: la ruta y el enlace de menú `{ href: '/comercializadora/abasto-vs-venta', nombre: 'Abasto vs Venta', icono: Scale }`.

- [ ] **Step 1: Prueba que falla**

```tsx
// tests/comercializadora/abasto-pagina.test.tsx
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

vi.mock('server-only', () => ({}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
const sesion = vi.fn(); const reporte = vi.fn(); const compras = vi.fn(); const estatus = vi.fn();
vi.mock('@/lib/supabase/sesion', () => ({ sesionComercializadora: (...a: unknown[]) => sesion(...a) }));
vi.mock('@/lib/comercializadora/fechas', async (o) => ({ ...(await o<object>()), hoyCdmx: () => '2026-11-18' }));
vi.mock('@/lib/comercializadora/reporteSemanal', async (o) => ({ ...(await o<object>()), leerReporteSemanal: (...a: unknown[]) => reporte(...a) }));
vi.mock('@/lib/comercializadora/compras/datos', () => ({ leerDatosCompras: (...a: unknown[]) => compras(...a) }));
vi.mock('@/lib/comercializadora/abasto/datos', () => ({ leerEstatusSku: (...a: unknown[]) => estatus(...a) }));

import AbastoPagina from '@/app/(comercializadora)/comercializadora/abasto-vs-venta/page';

const ok = <T,>(datos: T) => ({ ok: true as const, datos });
const ind = (valor: number, meta: number, cumple: boolean) => ({ valor, meta, cumple });
const rep = (extra: object = {}) => ({
  ok: true, cache: false, aviso: null,
  reporte: {
    lunes: '2026-11-09', ventas: ok({ total: 1240470 }),
    surtido: ok({ fill: ind(0.683, 98, false), stock: ind(0.302, 1, false), casos: { stock: 1 } }),
    faltantes: ok([{ ov: 'COM-OV-04765', sucursal: 'Ciudad Juárez', cliente: 'C', fecha: '2026-11-11', descripcion: '',
      lineas: [{ sku: 'INS-DES-025', nombre: '240 ML KRAFT', pedido: 5, enviado: 4, precio: 1000 }] }]),
    ...extra,
  },
});
const datosCompras = { ocs: [], recepciones: [], ventas: [{ semana: '2026-11-09', venta_total_ci: 1000, por_categoria_ci: {} }], lineas: [], leadTimes: {} };

beforeEach(() => {
  sesion.mockResolvedValue({ db: {} });
  reporte.mockResolvedValue(rep());
  compras.mockResolvedValue({ datos: datosCompras, ultimaSync: null });
  estatus.mockResolvedValue({ 'INS-DES-025': 'Compra Recurrente' });
});

describe('página Abasto vs Venta', () => {
  it('semana pasada por omisión; arma la tabla con causa', async () => {
    render(await AbastoPagina({ searchParams: Promise.resolve({}) }));
    expect(reporte).toHaveBeenCalledWith('2026-11-09', false);
    expect(screen.getByRole('heading', { name: 'Abasto vs Venta' })).toBeTruthy();
    expect(screen.getByText('240 ML KRAFT')).toBeTruthy();
    expect(screen.getAllByText('No se pidió').length).toBeGreaterThan(0);
  });
  it('forzar=1 se pasa al reporte', async () => {
    await AbastoPagina({ searchParams: Promise.resolve({ semana: '2026-11-02', forzar: '1' }) });
    expect(reporte).toHaveBeenCalledWith('2026-11-02', true);
  });
  it('reporte en caché sin faltantes: pide actualizar, el resumen se ve', async () => {
    reporte.mockResolvedValue(rep({ faltantes: undefined }));
    render(await AbastoPagina({ searchParams: Promise.resolve({}) }));
    expect(screen.getByText(/Actualiza el reporte para ver el faltante por artículo/)).toBeTruthy();
    expect(screen.getByText('68.3%')).toBeTruthy();
  });
  it('Compras no carga: error en la sección de causas, el resumen de ventas sigue', async () => {
    compras.mockRejectedValue(new Error('No se pudo leer com_compras_oc'));
    render(await AbastoPagina({ searchParams: Promise.resolve({}) }));
    expect(screen.getByText(/No se pudo leer com_compras_oc/)).toBeTruthy();
    expect(screen.getByText('68.3%')).toBeTruthy();
  });
  it('el reporte falla: aviso y nada más', async () => {
    reporte.mockResolvedValue({ ok: false, error: 'Zoho no respondió' });
    render(await AbastoPagina({ searchParams: Promise.resolve({}) }));
    expect(screen.getByRole('alert').textContent).toContain('Zoho no respondió');
  });
});

describe('menú', () => {
  it('Abasto vs Venta va después de Compras', async () => {
    const fuente = (await import('node:fs')).readFileSync('components/portal/navegacion.tsx', 'utf8');
    expect(fuente.indexOf("'/comercializadora/abasto-vs-venta'")).toBeGreaterThan(fuente.indexOf("'/comercializadora/compras'"));
  });
});
```

(Si ya existe una prueba de navegación que renderiza el menú, usar ese patrón en lugar de leer la fuente: buscar con `grep -rn "gruposComercializadora\|Reporte semanal" tests/portal`.)

- [ ] **Step 2: Verificar que falla**

Run: `npx vitest run tests/comercializadora/abasto-pagina.test.tsx`
Expected: FAIL (la página no existe).

- [ ] **Step 3: Página**

```tsx
// app/(comercializadora)/comercializadora/abasto-vs-venta/page.tsx
import Link from 'next/link';
import { Encabezado } from '@/components/portal/piezas';
import { sesionComercializadora } from '@/lib/supabase/sesion';
import { fechaCorta, hoyCdmx } from '@/lib/comercializadora/fechas';
import { leerReporteSemanal, semanaDeUrl } from '@/lib/comercializadora/reporteSemanal';
import { leerDatosCompras } from '@/lib/comercializadora/compras/datos';
import { leerEstatusSku } from '@/lib/comercializadora/abasto/datos';
import { finSemana, sumar } from '../../../../supabase/functions/_shared/reporte/fechas.ts';
import { indicadores, periodoDe } from '../../../../supabase/functions/_shared/compras/tablero.ts';
import { armarChoque } from '../../../../supabase/functions/_shared/abasto/choque.ts';
import { ActualizarReporte } from '@/components/comercializadora/reporte-semanal/actualizar';
import { ErrorSeccion, SeccionTitulo } from '@/components/comercializadora/reporte-semanal/piezas';
import { ResumenAbasto } from '@/components/comercializadora/abasto/resumen';
import { ChoqueVista } from '@/components/comercializadora/abasto/choque';

// Lectura en vivo de Zoho por la función del Reporte semanal (hasta 150 s; con caché de 15 min).
export const maxDuration = 300;

export default async function AbastoPagina({ searchParams }: { searchParams: Promise<{ semana?: string; forzar?: string }> }) {
  const { db } = await sesionComercializadora();
  const hoy = hoyCdmx();
  const sp = await searchParams;
  const semana = semanaDeUrl(sp.semana, hoy);
  const [r, compras, estatus] = await Promise.all([
    leerReporteSemanal(semana, sp.forzar === '1'),
    leerDatosCompras(db).then((x) => ({ ok: true as const, datos: x.datos }), (e) => ({ ok: false as const, error: String((e as Error)?.message ?? e) })),
    leerEstatusSku(db).catch(() => ({}) as Record<string, string | null>),
  ]);
  const siguiente = sumar(semana, 7);
  const encabezado = (
    <Encabezado area="Comercializadora" titulo="Abasto vs Venta"
      descripcion={`Lo que no se pudo surtir del ${fechaCorta(semana)} al ${fechaCorta(finSemana(semana))} y qué pasó con su compra.`}>
      <nav aria-label="Semana" className="flex items-center gap-3 text-sm">
        <Link href={`?semana=${sumar(semana, -7)}`} className="underline">‹ Anterior</Link>
        {siguiente <= hoy && <Link href={`?semana=${siguiente}`} className="underline">Siguiente ›</Link>}
      </nav>
      <ActualizarReporte semana={semana} />
    </Encabezado>
  );
  if (!r.ok) return (<>{encabezado}<p role="alert" className="rounded-lg bg-bad-soft px-3 py-2 text-sm text-bad">{r.error}</p></>);
  const x = r.reporte;
  const k = compras.ok ? indicadores(compras.datos, { periodo: semana, categoria: null, proveedor: null, comprador: null }, periodoDe(semana, hoy)) : null;
  return (
    <>
      {encabezado}
      {r.aviso && <p role="status" className="mb-3 rounded-lg bg-warn-soft px-3 py-2 text-sm text-warn">{r.aviso}</p>}
      <SeccionTitulo num="01">Resumen de la semana</SeccionTitulo>
      <ResumenAbasto venta={x.ventas.ok ? x.ventas.datos.total : null} surtido={x.surtido.ok ? x.surtido.datos : null} k={k} />
      <SeccionTitulo num="02">Lo que faltó y por qué</SeccionTitulo>
      {!x.faltantes ? (
        <p role="status" className="rounded-lg bg-warn-soft px-3 py-2 text-sm text-warn">Actualiza el reporte para ver el faltante por artículo (este se calculó antes de que existiera).</p>
      ) : !x.faltantes.ok ? <ErrorSeccion error={x.faltantes.error} />
        : !compras.ok ? <ErrorSeccion error={compras.error} />
        : <ChoqueVista ch={armarChoque(x.faltantes.datos, compras.datos, estatus)} />}
      <p className="mt-8 border-t border-line pt-4 text-center text-xs text-muted-foreground">
        Faltante = lo pedido menos lo empacado o enviado en las OVs con incidencia «Sin stock» de la semana. Venta no surtida sin IVA, al precio de la línea.
        OC que lo cubría: emitida antes del surtido y todavía pendiente ese día (la recepción se conoce por OC, no por línea). Causa, en este orden:
        proveedor atrasado (su llegada ya había pasado), se pidió tarde (llegaba después), fuera del plan (no es Compra Recurrente), no se pidió.
      </p>
    </>
  );
}
```

Confirmar que `fechaCorta` está en `@/lib/comercializadora/fechas` (la importa `components/comercializadora/reporte-semanal/surtido.tsx`); si `finSemana`/`sumar` se importan de otro lado en `reporte-semanal/page.tsx`, usar esa misma ruta.

- [ ] **Step 4: Menú**

En `components/portal/navegacion.tsx`, importar `Scale` de `lucide-react` junto a los demás íconos y, después de la línea de Compras:

```tsx
      { href: '/comercializadora/abasto-vs-venta', nombre: 'Abasto vs Venta', icono: Scale },
```

- [ ] **Step 5: Verificar que pasa**

Run: `npx vitest run tests/comercializadora/abasto-pagina.test.tsx`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add "app/(comercializadora)/comercializadora/abasto-vs-venta" components/portal/navegacion.tsx tests/comercializadora/abasto-pagina.test.tsx
git commit -m "Abasto vs Venta: página y enlace en el menú

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 7: Verificación completa, revisión visual y PR

**Files:** temporales en el arnés (`tests/portal/vista/`), se revierten antes del commit.

- [ ] **Step 1: Pruebas y tipos**

Run: `cd supabase/functions && deno test --allow-read _shared/ zoho-reporte-semanal/`
Expected: PASS.
Run: `npx vitest run tests/comercializadora tests/portal`
Expected: PASS.
Run: `npx tsc --noEmit`
Expected: sin errores.
Run: `npx vitest run` (completo)
Expected: solo falla `tests/migracion/paridad.test.ts` (conocida).

- [ ] **Step 2: Revisión visual en el arnés**

Agregar temporalmente al arnés (`tests/portal/vista/main.tsx`, con un parámetro `?abasto`) una vista que renderice `ResumenAbasto` y `ChoqueVista` con el `ch` de la prueba de la Tarea 5 más dos filas extra (una «Fuera del plan» con lead time «por omisión», otra «Se pidió tarde» sin arribo). Levantarlo con `preview_start` (configuración «vista-forecast» del `.claude/launch.json`, puerto 4176), revisar a 1440 px y a 768 px que la tabla haga scroll horizontal y no se encime, abrir un `<details>` y tomar captura. Revertir: `git checkout -- tests/portal/vista/main.tsx` y borrar el archivo temporal.

- [ ] **Step 3: PR**

```bash
git push -u origin feat/abasto-vs-venta
gh pr create --base main --head feat/abasto-vs-venta --title "Comercializadora: Abasto vs Venta (fase 1)" --body "<resumen, resultado de la validación de la Tarea 1, pruebas corridas, pasos después de fusionar>

🤖 Generated with [Claude Code](https://claude.com/claude-code)"
```

Después: `mcp__ccd_pr__get_status` / `bind_pr`.

- [ ] **Step 4: Después de fusionar (con el sí del usuario)**

1. Redesplegar la función: `npx supabase functions deploy zoho-reporte-semanal --project-ref jpqkmnfjwzniptszjuli` (desde el checkout con `main` actualizado; pedir consentimiento antes).
2. En producción, abrir `/comercializadora/abasto-vs-venta?semana=2026-11-09`, pulsar «Actualizar» y comparar con el caso del spec (vaso 12 oz y mangas → «Proveedor atrasado» con COM-OC-01266).
