# Abasto vs Venta — diseño (fase 1)

**Fecha:** 2026-12-21
**Objetivo:** una pantalla semanal que responda si lo que no se pudo surtir a los clientes fue por algo de Compras, y por qué.
Hoy el Reporte semanal dice *qué* faltó (incidencias «Sin stock», en texto libre) y Gestión de Compras dice *cómo* se compró;
nadie ve las dos mitades juntas.

**Caso que lo motivó (semana 9–15 nov 2026):** 19 de 20 incidencias fueron por falta de stock, casi todas vaso 12 oz, vaso 8 oz,
mangas y stevia. Al 9 de noviembre, vaso 12 oz (INS-DES-001) y mangas (INS-DES-024) tenían inventario negativo y seguían
pendientes en COM-OC-01266, con arribo prometido el 15 de octubre; el vaso 8 oz (INS-DES-025) no tenía OC. Ninguno aparecía en el
Plan de compra.

**Decisiones tomadas:**
- Pantalla nueva; el Reporte semanal y Compras se quedan como están.
- Fase 1 = resumen + «Lo que faltó y por qué».

**Fuera de esta fase:** proveedores con los faltantes que causaron, riesgo de la próxima semana, causa «demanda arriba del plan»,
Excel, correo y escribir en Zoho.

## 0. Validación previa (antes de programar)

Revisar en Zoho el detalle de 3 OVs con incidencia «Sin stock» de la semana 9–15 nov (por ejemplo COM-OV-04765 Ciudad Juárez,
COM-OV-04779 La Mexicana, COM-OV-04769 Malecón Cancún) y confirmar que la línea del artículo que faltó conserva lo pedido
(`quantity`) y lo surtido menor (`quantity_packed` / `quantity_shipped`), contra lo que dice la incidencia («800 de 1,000»).

- **Si cuadra:** se sigue este diseño.
- **Si en la práctica editan `quantity` a lo enviado:** el faltante por línea no existe en Zoho y la §2 cambia a leer la descripción
  de la incidencia. Se vuelve a presentar el diseño antes de seguir.

## 1. Pantalla

- Ruta `/comercializadora/abasto-vs-venta`, solo lectura, con `sesionComercializadora()` (lee quien tiene Comercializadora).
- Menú: «Abasto vs Venta», después de «Compras» en el grupo de Comercializadora.
- Selector de semana (lunes a domingo) con la misma convención que el Reporte semanal: `?semana=AAAA-MM-DD`; por omisión, la
  semana pasada (`semanaPorDefecto`).
- Botón «Actualizar» que reusa el de Reporte semanal (`forzar`), porque los datos de Zoho vienen de la misma lectura.
- Cada sección falla sola (patrón `Seccion<T>`): si Compras no carga, el resumen de ventas y el faltante se siguen viendo.

### 1.1 Resumen (una fila de indicadores)

| Indicador | De dónde sale (mismo cálculo que hoy, para que cuadre entre pantallas) |
|---|---|
| Venta de la semana (con IVA) | `Reporte.ventas` |
| Compras recibidas (con IVA) | `TableroCompras.k.compras` con el periodo de esa semana |
| Compras / venta, meta 45–55% | `TableroCompras.k.ratio` y su semáforo |
| Fill rate, meta ≥98% | `Reporte.surtido.fill` |
| Faltante por stock, meta ≤1% | `Reporte.surtido.stock` |
| Entregas de proveedores a tiempo | `TableroCompras.k.entregas.pct` |

### 1.2 Lo que faltó y por qué

Una fila por SKU que faltó en la semana, ordenada por venta no surtida (mayor primero):

| Columna | Contenido |
|---|---|
| Artículo | Nombre y SKU |
| Pedidos | Nº de OVs y de sucursales afectadas; al desplegar, cada OV con sucursal, cliente, pedido / enviado |
| Pedido / enviado | Suma de piezas pedidas y enviadas en esas OVs |
| Venta no surtida | Σ (pedido − enviado) × precio de la línea, sin IVA |
| OC que lo cubría | Folio, proveedor, arribo prometido y días de atraso al día del surtido; «—» si no había |
| Lead time | `LeadTimeSku` (mismo orden que Qué pedir; marca «por omisión») |
| Causa | Ver §3 |

Arriba de la tabla, un conteo por causa en OVs y en venta no surtida (por ejemplo «Proveedor atrasado: 15 OVs · $48,000»).
Las OVs con incidencia «Sin stock» que no traen diferencia en ninguna línea van en un bloque aparte «Sin detalle por artículo»,
con el texto de la incidencia. Nunca se inventa la cantidad.

## 2. Datos

### 2.1 Faltante por línea (Zoho, en la función `zoho-reporte-semanal`)

`leerZoho` ya pide `/salesorders/{id}` de los casos de atención para leer la descripción de la incidencia. Se aprovecha esa misma
respuesta (sin llamadas nuevas para esos casos):

- Universo: la unión de `casosAtencion` y las OVs que `calcularSurtido` cuenta como incidencia de stock en la semana (una OV
  de la semana anterior, enviada esta semana y ya resuelta, no está en `casosAtencion`). Se piden solo las que falten.
- Por cada línea: `sku`, `name`, `quantity`, `max(quantity_packed, quantity_shipped)`, `rate`. Se guarda en la lectura como
  `lineas: Seccion<Record<ovId, LineaOv[]>>`, junto a `descripciones`.
- `calcularReporte` agrega la sección `faltantes: Seccion<FaltanteOv[]>`: OVs con origen `stock` cuyo primer envío cae en la
  semana (mismo universo que `surtido.incidencias` de stock), con sus líneas donde enviado < pedido y la fecha de surtido
  (primer paquete; si no hay, la fecha de la OV).
- Un reporte en caché de antes de este cambio no trae `faltantes`: la pantalla muestra «Actualiza el reporte para ver el
  faltante por artículo» en esa sección.

### 2.2 Compras (Supabase, como hoy)

`leerDatosCompras` (OCs, recepciones, ventas, lead times) más:
- `com_zoho_oc_lineas` para los SKUs con faltante: `leerDatosCompras` ya las lee todas y solo deja las abiertas; se conservan `zoho_po_id`, `sku`, `cantidad`,
  `cantidad_recibida`, `fecha_entrega`.
- `com_catalogo.zoho_estatus` de esos SKUs.

## 3. Causa (función pura)

`supabase/functions/_shared/abasto/choque.ts`, sin Deno ni Supabase; la importa la página (y en fases siguientes el correo).

**OC que cubría un SKU en la fecha de surtido F:** línea de ese SKU en una OC válida (no `draft` ni `cancelled`, no
`es_registro`), emitida en F o antes, y todavía pendiente en F: la línea sigue con `cantidad_recibida < cantidad`, o su primera
recepción (`com_compras_recepcion` de esa OC) es posterior a F. Si hay varias, la de arribo más próximo.
*Aproximación:* la recepción se conoce por OC, no por línea.

Se asigna la primera que aplique, en este orden:

| Causa | Regla |
|---|---|
| Proveedor atrasado | Hay OC que cubría y su arribo prometido es anterior a F |
| Se pidió tarde | Hay OC que cubría y su arribo es F o posterior (sin arribo: emisión + lead time ≥ F) |
| Fuera del plan | Sin OC que cubría y `zoho_estatus` distinto de «Compra Recurrente» (prueba, hasta agotar…) |
| No se pidió | Sin OC que cubría y el SKU es de compra recurrente |

Un SKU con faltante en varias OVs de la semana puede tener causas distintas por fecha; la fila del SKU muestra la causa de más
venta no surtida y el desglose la de cada OV.

## 4. Pruebas

- **Deno** (`_shared/abasto/choque_test.ts`): las cuatro causas, OC parcialmente recibida, OC recibida después de F, OC de registro
  ignorada, varias OCs (gana el arribo más próximo), SKU con dos causas en la semana; un caso armado con la semana 9–15 nov
  (COM-OC-01266 → proveedor atrasado; INS-DES-025 → no se pidió o fuera del plan según su estatus).
- **Deno** (`_shared/reporte`): extracción de líneas del detalle de OV, `faltantes` solo con OVs de stock de la semana, OV sin
  diferencia → sin detalle.
- **Vitest:** página (sesión, semana por omisión, secciones que fallan solas, reporte en caché sin `faltantes`), tabla (orden,
  desglose, conteo por causa) y enlace en el menú.
- Revisión visual en el arnés con datos sintéticos.

## 5. Despliegue

- Sin migraciones.
- Requiere redesplegar `zoho-reporte-semanal` (pide consentimiento antes).
