# Vista del franquiciatario (Guadalajara) — resultado

Fecha: 2026-12-11. Rama `feat/franq-panel-gdl`. Plan: [PLAN-VISTA-FRANQUICIATARIO-GDL.md](PLAN-VISTA-FRANQUICIATARIO-GDL.md).

## Qué hay

Menú «Mis sucursales» (solo franquiciatario o admin con 2+ sucursales; gerente y baristas → 404 y sin menú):

| Ruta | Qué muestra |
|---|---|
| `/franquiciatarios` (Panel) | Venta de hoy vs. semana pasada al mismo tramo, mes vs. meta con marca de ritmo, «Qué atender» y una tarjeta por sucursal (hoy, 14 días, barra del mes, hasta 3 avisos). La tarjeta entra a `/franquiciatarios/[companyId]`. |
| `/franquiciatarios/mis-sucursales` (Rendimiento) | Periodo (mes en curso / 7 / 30 días cerrados): totales, «Qué revisar» por urgencia y tabla por sucursal (venta, cambio, ticket, canales, meta, margen, cocina y reclamos Rappi, checklist y conteo). |
| `/franquiciatarios/comparativa` | Top 5: ventas, tiempos (solo Rappi), checklist, inventario, avance de meta, margen, salud Rappi, ticket y crecimiento; cada uno con criterio, fuente y «N de 11 con datos». |

Gerente con varias sucursales conserva la lista anterior. El admin ve las sucursales con un franquiciatario activo
(hoy las 11 de GDL), no todo el país.

## Reglas

- Venta y pedidos: Σ orígenes de `sucursales_resumen_dia` (POS + Rappi neto), igual que el Tablero. Hoy: `armarHoy`.
- Meta: `bi_metas` y `bi_metas_diarias`; «meta en riesgo» = venta a ayer < 90 % de la meta acumulada a ayer.
- Rappi: `sumar()` de Nivel de servicio; disponibilidad llega en % (0–100); espera 0.00 = sin dato.
- Apagados del menú: los que están en ≥ 80 % de las tiendas son de marca (un solo aviso), no de la sucursal.
- Checklist: avance promedio por día de operación (4:00 a 4:00); día sin checklist = 0. Conteo: días con conteo.
- «Usa la plataforma»: checklist o conteo en los últimos 14 días. Las que no, un solo hallazgo y fuera de los rankings
  de operación (nunca 0 %).
- Umbrales en `UMBRALES` (`lib/franquiciatarios/panel/tipos.ts`): ritmo 90 %, disponibilidad 90 %, cocina 15 %,
  reclamos 3/100, margen 60 %, 3 días bajo meta. Reclamos a 3/100 marca 8 de 11 (pendiente: ¿subir a 5/100?).

## Verificación

- Sin migración. Lecturas: una por fuente para todas las sucursales (servicio filtrado por ids autorizados; checklist
  y conteos con la sesión del usuario).
- Cuadre contra la base (1–10 dic): venta por sucursal idéntica al centavo en las 11; cocina demorada y disponibilidad
  Rappi idénticas a Nivel de servicio (Essentia 2.15 % / 91.67 %, Rubén Darío 38.97 %, Gran Plaza 37.5 %).
- `tests/portal/franquiciatarios-panel.test.ts` (13), tsc, build; arnés `?franq-panel=panel|rendimiento|comparativa`
  con datos reales (claro/noche, 375 y 1366 px).
- Revisión adversarial (4 enfoques, 2 verificadores por hallazgo): corregidos avance del total con sucursales sin
  meta, «ayer» por día de operación, espera en 0, margen nulo, trabajo repetido en el checklist, errores silenciosos,
  menú del admin y dos detalles visuales.

## Versión 2 (2026-12-11): carga rápida y tableros visuales

Pedido de Carlos: tardaba en abrir; más visual (Comparativa «extremadamente visual»); tarjetas más grandes, en
bloques de 2, con más del checklist y una tendencia que diga algo.

### Carga

- Antes ~3.6 s en frío. Lo lento: `sucursales_menu_nacional_base` (~3 s, arma todo el menú nacional) y Rappi en
  serie detrás de `rappi_tiendas`.
- Ahora ~1.0–1.5 s en frío y ~0 ms al pasar entre Panel, Rendimiento y Comparativa o cambiar de periodo:
  - el menú sale directo de `rappi_menu_productos` (solo los apagados, más una consulta de 1 renglón por sucursal
    para saber qué menús se leyeron: el denominador del 80 % «de marca»);
  - Rappi en una sola consulta con `rappi_tiendas!inner`, solo las columnas que usa `sumar()` y solo el periodo
    actual;
  - el costeo trae solo `resumen->todos->completo`;
  - caché en memoria (`CacheTtl`) por sucursales + día: ventas 2 min (10 s si el menú falló), operación 1 min (clave
    con el día de operación, que cambia a las 4:00). Una ventana fija de lectura cubre los tres periodos, así todas las
    páginas comparten la entrada.
- Sin migración.

### Pantallas

- Panel: tarjetas en 2 columnas. Cada una: venta de hoy, mes contra meta con ritmo, venta diaria de 14 días en
  columnas con eje, fechas, meta del día marcada, cifra del último y del mejor día, promedio y días en meta; canales del
  mes con %, pedidos y ticket; checklist de hoy por fase (apertura, durante, medio turno, cierre: hechos/total, «No»,
  rondas atrasadas, incidencias), últimos 7 días y conteo de ayer; Rappi de 7 días con medidores contra su umbral.
- Rendimiento: venta diaria del grupo contra la meta (solo si todas la tienen ese día), de dónde viene la venta,
  venta por sucursal apilada por canal con la meta, mapa de calor de meta día por día, checklist, conteo, cocina
  demorada y reclamos (barras con umbral; las que no tienen el dato, listadas abajo), qué revisar y la tabla completa.
- Comparativa: podio con puntaje general (0–100, promedio del lugar en cada ranking con 2+ sucursales; empates = mismo
  lugar), puntaje de todas, venta contra crecimiento en cuadrantes (con lista), matriz de lugar en cada ranking y los
  rankings completos (top 5 y «Ver las 11»).
- Gráficas en HTML/CSS (`components/franquiciatarios/panel-graficas.tsx`), tokens del tema claro y noche, detalle en el
  `title` de cada marca.

### Verificación

- 18 pruebas del panel (nuevas: datos de la tarjeta, semana del checklist, diario, puntaje general, empates, menú de
  marca); `tests/portal` completo; tsc; build.
- Arnés con datos reales de GDL en claro/noche a 375 y 1366 px, sin desbordes.
- Revisión adversarial (3 enfoques, cada hallazgo con un verificador): 12 confirmados y corregidos.
