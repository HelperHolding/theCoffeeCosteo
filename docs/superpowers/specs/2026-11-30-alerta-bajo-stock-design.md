# Alerta de bajo stock de SKUs — diseño

**Fecha:** 2026-11-30
**Objetivo:** un reporte diario de los SKUs de la Comercializadora con poco stock que sirva a dos públicos:
- **Compras:** qué hay que pedir ya, antes de que el proveedor no alcance a entregar.
- **Ventas:** qué está agotado o por agotarse, para avisar a los clientes o frenar pedidos.

**Entrega en dos fases:**
1. Cálculo y pantalla `/comercializadora/alerta-stock`, para validar los criterios con datos reales.
2. Correo diario automático con el mismo cálculo.

**Fuera de alcance:**
- Crear OCs desde la alerta (eso vive en «Esta semana» del plan de abastos).
- Editar umbrales desde la pantalla.
- Descarga en HTML o PDF.
- Escribir en Zoho.

## 1. Cálculo

Función pura en `supabase/functions/_shared/stock/alerta.ts`, sin Deno ni Supabase. La importan la pantalla (portal) y la función de correo (fase 2).

### Entradas (todas de Supabase)

| Dato | Fuente |
|---|---|
| SKU, nombre, estatus, proveedor preferido, costo | `com_catalogo` (`estatus`, `proveedor_preferido`, `costo_unitario`) |
| Disponible | Igual que la pantalla de Inventario: `saldoCedis` (`lib/comercializadora/quepedir.ts`: físico de Zoho, si no el contable, si no `saldo_cedis`) más `saldo_yulius` cuando el 3PL está activo (`cfg.inv.yulius`) |
| Mínimo, máximo, venta diaria | `com_minmax` (`minimo`, `maximo`, `venta_diaria`) |
| En camino | `com_zoho_oc_lineas`: `cantidad − cantidad_recibida` de líneas de OCs **emitidas** (sin `draft`, cerradas, canceladas ni anuladas), por SKU |
| Llegada | La `fecha_entrega` más próxima de esas líneas abiertas, por SKU |
| Venta diaria del café | `ventaDiaria30` (`lib/comercializadora/inventario.ts`): venta de los últimos 30 días entre 30, sin pedidos de apertura |
| Última sincronización | `com_sync_log`, proceso `zoho-sync`, última corrida buena |

**Borradores:** no cuentan como en camino. Un borrador no es un compromiso con el proveedor, y contarlo escondería SKUs que hay que pedir. Es el mismo criterio del plan de abastos. La pantalla de Inventario sí los suma, y la alerta lo explica en su pie.

### Qué SKUs se revisan

- **Compra Recurrente:** entra en los cuatro niveles.
- **Hasta Agotar Existencias:** solo Agotado y Por agotarse, porque ya no se reponen.
- **Café** (SKU `INS-CAF-`, cualquier estatus de los dos anteriores): solo Agotado y Por agotarse, con `ventaDiaria30`. No tiene mínimo ni máximo en `com_minmax`; sus compras viven en el plan de café.
- **Fuera:** Inactivo, Compra Única, Prueba y todo SKU con venta diaria 0 (sin venta en el periodo de cálculo).

### Niveles

Cada SKU cae en un solo nivel: el más grave que cumpla, en este orden.

| Nivel | Regla | Aplica a |
|---|---|---|
| **Agotado** | disponible ≤ 0 | Recurrente, Hasta Agotar, café |
| **Por agotarse** | disponible ÷ venta diaria < `DIAS_POR_AGOTARSE` (7) | Recurrente, Hasta Agotar, café |
| **Pedir ya** | disponible + en camino ≤ mínimo | Recurrente con mínimo |
| **Vigilar** | disponible + en camino ≤ mínimo + `DIAS_VIGILAR` (7) × venta diaria | Recurrente con mínimo |

- **Orden de gravedad:** Agotado, Por agotarse, Pedir ya, Vigilar. Lo que se agota (los dos primeros) va antes que lo que hay que pedir, para que ventas, que solo recibe esos dos niveles, vea todo lo que está por faltar, tenga o no OC.
- **Pedir ya** usa el mínimo de `com_minmax`, que ya es el punto de reorden: la demanda esperada durante el tiempo de entrega más los días de seguridad. Es el rojo de la pantalla de Inventario.
- **Vigilar** es el amarillo de Inventario.
- Un SKU Recurrente sin fila en `com_minmax` solo puede caer en Agotado o Por agotarse, y su venta diaria sale de `ventaDiaria30`.
- Los umbrales son constantes exportadas con esos valores. No se editan desde la pantalla.

### Salida por SKU

```ts
type NivelAlerta = "agotado" | "pedir" | "porAgotarse" | "vigilar";
type FilaAlerta = {
  nivel: NivelAlerta; sku: string; nombre: string; estatus: string; proveedor: string; categoria: Categoria;
  disponible: number; faltante: number;        // faltante = −disponible si es negativo (piezas por surtir), si no 0
  ventaDiaria: number; dias: number | null;    // días que alcanza = max(0, disponible) ÷ ventaDiaria
  enCamino: number; llega: string | null; llegaTarde: boolean;   // llegaTarde: llega después de agotarse (hoy + días)
  minimo: number | null; maximo: number | null;
  bajoMinimo: boolean; // Recurrente con mínimo y disponible + en camino ≤ mínimo, en cualquier nivel
  pedir: number;      // si bajoMinimo: max(0, máximo − (disponible + en camino)); si no, 0. Compras lo ve también en Agotado y Por agotarse
  monto: number;      // pedir × costo_unitario (0 sin costo)
};
type AlertaStock = { filas: FilaAlerta[]; conteo: Record<NivelAlerta, number>; montoPedir: number; generadoEn: string };
// montoPedir = suma de monto de todas las filas con bajoMinimo (no solo las del nivel «pedir»).
```

- `categoria` es la familia de SKU que ya usa el tablero de compras (`categoriaSku` de `_shared/compras/reglas.ts`).
- Orden: nivel (agotado, porAgotarse, pedir, vigilar), luego días que alcanza (menos primero; null al final), luego nombre.

## 2. Pantalla `/comercializadora/alerta-stock`

- **Menú:** Operación, junto a Inventario. Lectura de Comercializadora (`sesionComercializadora()`). La pantalla lee solo Supabase.
- **Tarjetas:** cuatro, con el conteo de cada nivel. «Pedir ya» muestra además el monto estimado de todo lo que está bajo su mínimo (`montoPedir`). Al hacer clic en una tarjeta se filtra la tabla por ese nivel.
- **Filtros en la URL:** `?nivel=pedir&proveedor=…&categoria=CAF`. Proveedor y categoría con los valores presentes en la alerta. Botón «Restablecer filtros».
- **Tabla única:**
  - Columnas: nivel, SKU y nombre, proveedor, disponible (con «faltan N por surtir» si es negativo), días que alcanza, en camino y llegada (en rojo si `llegaTarde`), pedir sugerido y monto.
  - En celular desplaza dentro de su caja.
- **Enlace:** «Pedir ya» enlaza a `/comercializadora/esta-semana`, donde se arma la OC.
- **Encabezado:** hora de la última sincronización con Zoho, con aviso si tiene más de 2 h (`cfg.auto.max_edad_sync_horas`).
- **Sin mínimos calculados** (`com_minmax` vacía): aviso «Los mínimos no se han calculado; solo se muestran Agotado y Por agotarse».
- **Sin SKUs en alerta:** mensaje «Ningún SKU en alerta».
- **Pie:** las reglas de cada nivel en una línea, y que los borradores no cuentan como en camino.
- Modo oscuro con los tokens `--color-*`; sin desborde horizontal a 375 px.

## 3. Correo diario (fase 2)

- **Función:** Edge Function nueva `com-alerta-stock`.
  - Solo lectura; autenticación `x-com-secreto` y `verify_jwt = false`.
  - Registra cada corrida en `com_sync_log` con `registrar()`.
- **Horario:** cron `com_invocar('com-alerta-stock')` a las **07:00 CDMX, lunes a sábado** (`0 13 * * 1-6` UTC). Corre después del recálculo de mínimos (06:30) y de la sincronización con Zoho (cada 30 min). Se crea inactivo y se activa tras una corrida a mano.
- **Destinatarios:** dos listas en `com_plan_config.config.alerta_stock`, `{ compras: string[], ventas: string[] }`.
  - Se validan con `validarCorreos` (`lib/comercializadora/config.ts`) y se editan en la Configuración de Comercializadora.
  - **Compras** recibe los cuatro niveles.
  - **Ventas** recibe solo Agotado y Por agotarse.
- **Cuándo no se envía:**
  - A una lista no se le manda correo si no tiene nada en sus niveles urgentes (Agotado y Por agotarse para ventas; además Pedir ya para compras). Vigilar solo no dispara envío.
  - Una lista vacía no recibe nada.
- **Contenido** (HTML con estilos en línea, sin adjuntos ni imágenes):
  - Asunto: «Alerta de stock · N agotados · M por pedir» (o la parte que aplique a ventas).
  - Resumen de conteos, una tabla por nivel con las mismas columnas que la pantalla (ventas sin pedir ni monto) y enlace a la pantalla.
  - Si la última sincronización tiene más de 2 h, un aviso arriba.
- **Envío:** con `enviarCorreo` (`_shared/correo.ts`), como los avisos existentes.
- **Fallas:** dos fallas seguidas de la función avisan a `cfg.auto.correos`, como `zoho-sync`.

## 4. Errores

- **SKU sin fila en `com_minmax`:** solo puede caer en Agotado o Por agotarse; nunca se descarta en silencio.
- **Venta diaria 0:** el SKU no entra (no hay demanda); nunca se divide entre cero.
- **Costo nulo:** monto 0 y la pantalla muestra «sin costo».
- **Lectura de Supabase que falla:**
  - La pantalla muestra el error.
  - La función de correo falla la corrida (cuenta para el aviso de racha) y no manda un correo vacío.

## 5. Pruebas

- **Cálculo (Deno):**
  - Un caso por nivel y por estatus.
  - El nivel más grave gana: un SKU con 3 días y sin OC sale en Por agotarse (lo ve ventas) con su pedir sugerido (lo ve compras).
  - Café sin mínimo.
  - Recurrente sin `com_minmax`.
  - Borradores que no cuentan como en camino.
  - Venta 0 excluida.
  - Disponible negativo, que da faltante.
  - `llegaTarde`.
  - Pedir sugerido y monto.
  - Orden.
- **Pantalla (Vitest):** filtros en la URL, tarjetas con conteos, tabla con «faltan N por surtir» y llegada en rojo, mensajes sin mínimos y sin alertas.
- **Correo (Deno, fase 2):**
  - Ventas no ve Pedir ya ni Vigilar.
  - No se envía sin niveles urgentes.
  - Aviso de sincronización vieja.
  - Destinatarios por lista.
- **Navegador:** pantalla en escritorio, celular (375 px) y modo oscuro; comparar unos SKUs contra la pantalla de Inventario.

## 6. Decisiones de la fase 1 (2026-11-30)

- **Dónde vive el cálculo:** en `lib/comercializadora/alertaStock.ts`, no en `_shared/stock/`. Parte de las filas de la pantalla de Inventario (`filasInventario`), y sus entradas (venta de 30 días, llegada de lo en camino) usan el motor del plan, que corre en el portal. El correo de la fase 2 se arma en el portal (como los correos de OV sugerida), no como Edge Function Deno; se decide en su plan.
- **Inventario:** el **contable de Zoho** (`zoho_stock`), el mismo número principal de la pantalla de Inventario; el físico de Zoho solo es informativo allá. Sin sincronización con Zoho, el disponible de la plataforma (CEDIS + 3PL). Visto en datos reales: un SKU con contable 18 y físico −1 salía Agotado con el físico.
- **Venta diaria:** la de los últimos 30 días (`ventaDiaria30`), la misma columna de Inventario; si no hay, `com_minmax.venta_diaria`.
- **Llegada atrasada:** si la fecha de llegada de la OC ya pasó y sigue pendiente, la tabla la marca «(atrasada)» en rojo.
- **Menú:** «Alerta de stock» va en «Planear y pagar», justo después de Inventario.
- **Inventario con contable (revisión final):** inventario = contable de Zoho **más el 3PL** si está activo (`cfg.inv.yulius`), igual que Qué pedir y Esta semana, para que el pedir sugerido coincida con el de Esta semana. Con contable, **en camino deja fuera las OCs facturadas** (ya están en el contable; `FILTRO_QUE_PEDIR`); sin eso se contaban dos veces y SKUs bajo su mínimo no salían en Pedir ya (30 nov: Pedir ya pasó de 24 a 30 SKUs).

## 7. Decisiones de la fase 2 (2026-11-30)

- **Disparo:** Vercel Cron a la ruta del portal `/api/comercializadora/alerta-stock` (`0 13 * * 1-6` UTC = 07:00 CDMX), con `Authorization: Bearer CRON_SECRET`, como la OV sugerida. No es `pg_cron` ni Edge Function: la alerta necesita el motor del plan, que corre en el portal.
- **Interruptor `alerta_stock.activo`, apagado por omisión:** fusionar no manda correos. Se prende en Configuración después de revisar la vista previa (`/comercializadora/alerta-stock/correo`).
- **Destinatarios iniciales** (mientras no se guarde `alerta_stock`): halim@helperholding.com, emarin@mx.thecoffee.jp, jbauer@mx.thecoffee.jp y gbuenfil@mx.thecoffee.jp, en las dos listas (reciben todo).
- **Un solo correo por persona:** quien está en compras y ventas recibe solo el de compras.
- **Una corrida buena por día:** con una corrida `ok` de `com-alerta-stock` desde la medianoche CDMX, la siguiente se omite salvo `?forzar=1`. `?simular=1` arma los correos sin enviar ni registrar.
- **Configuración:** `config.alerta_stock = { activo, compras, ventas }` se guarda con su propia acción (`guardarAlertaStock`), como WhatsApp, porque `normalizarConfig` descarta claves que no conoce; no recalcula `com-minmax`.
- **Fallas:** cada corrida queda en `com_sync_log`; un correo no configurado o fallido deja la corrida en no ok. La segunda falla seguida avisa a `config.auto.correos`.
- **Contra duplicados (revisión final):** la corrida abre su fila en `com_sync_log` al empezar (sin `fin`); otra corrida que ve una abierta de menos de 6 min se omite («Hay otra corrida en curso»). Se envía y se registra por destinatario (`resumen.correos[].enviadosA`): un reintento el mismo día solo manda a quien no lo recibió. Si no se puede leer la bitácora del día, no se envía.
