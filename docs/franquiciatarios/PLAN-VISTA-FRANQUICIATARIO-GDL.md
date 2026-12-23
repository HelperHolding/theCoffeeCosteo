# Plan: vista del franquiciatario de Guadalajara (F0)

Rama: `feat/franq-panel-gdl`, desde `origin/main` (ca77301). Encargo: `PROMPT-VISTA-FRANQUICIATARIO-GDL.md`.

## Decisiones de Carlos (2026-12-11)

- **Tiempos:** el top 5 se arma con datos de Rappi y la pantalla lo aclara. Cuenta el menor % de pedidos con cocina
  demorada; en empate gana la menor espera del repartidor.
- **Sin plataforma:** las sucursales que no capturan checklist ni inventario salen como un solo hallazgo agrupado («No
  usa la plataforma todavía»). Nunca se muestran como 0 % y quedan fuera de esos rankings.
- **Periodo por defecto:** el mes en curso, con la opción de 7 y 30 días.
- **Comparativas extra:** avance contra la meta del mes, margen bruto %, salud Rappi, y ticket con crecimiento y mezcla
  de canales.
- **Sin preguntar, con propuesta por defecto:**
  - «Meta en riesgo» = venta del mes debajo del 90 % de la meta acumulada a la fecha.
  - El admin ve estas vistas con «Ver como», que ya existe.

## Pantallas y rutas

| Ruta | Quién | Qué |
|---|---|---|
| `/franquiciatarios` | Todos los que tienen más de 1 sucursal. El gerente y el barista de 1 sola siguen yendo directo a la suya. | **Panel de inicio (R1).** Encabezado con la venta de hoy de las 11 contra el mismo día de la semana pasada, el avance contra la meta del mes y las alertas abiertas. Debajo, una cuadrícula de tarjetas, una por sucursal: venta de hoy y su cambio, barra de meta del mes, tendencia de 14 días y de 1 a 3 insignias. Al hacer clic, se abre `/franquiciatarios/[id]`. |
| `/franquiciatarios/mis-sucursales` | Franquiciatario y admin | **Rendimiento (R2).** Una lista priorizada de qué revisar (cada punto con su fuente y un enlace). Además, bloques del periodo: venta contra meta, mezcla de canales, margen, salud Rappi y operación. |
| `/franquiciatarios/comparativa` | Franquiciatario y admin | **Comparativa (R3).** Top 5 de ventas, de tiempos (Rappi), de checklist y de inventario, más los extras. Cada ranking dice su criterio, su fuente y «N de 11 con datos». |

- **Gerente y barista:** las dos rutas nuevas responden 404 y no aparecen en el menú.
- **Menú:** grupo nuevo «Mis sucursales» con Panel, Rendimiento y Comparativa. Sale en el panel y dentro de cada
  sucursal, siempre que el rol sea franquiciatario o admin.

## Datos (sin migración)

Se sigue el patrón que ya usan `mis-sucursales.ts` y `pyl-servidor.ts`:

1. `sesionFranquiciatarios()` autoriza los ids y exige el rol franquiciatario o admin.
2. Con la llave de servicio, cada fuente se lee en una sola consulta `.in('company_id', ids)` sobre las tablas
   cerradas.
3. El cálculo vive en funciones puras con pruebas (`lib/franquiciatarios/panel/*.ts`).

No hace falta una RPC nueva, así que no hay migración en producción.

**Reemplazo de `leerDia` × 11:** hoy son unas 7 consultas por sucursal. Se cambia por lecturas por conjunto
(checklists, respuestas y plantillas del día para todos los ids).

| Métrica | Fuente | Cálculo, igual que hoy en el portal |
|---|---|---|
| Venta, tickets y ticket promedio; mezcla de canales | `sucursales_resumen_dia.origenes` | Σ `venta_cent` y Σ `pedidos` sobre los orígenes; ticket = venta ÷ pedidos (igual que el Tablero) |
| Hoy contra la semana pasada | `sucursales_resumen_dia` (hoy y hoy − 7) | Con el corte del mismo tramo, como en `armarHoy` |
| Tendencia de 14 días | `sucursales_resumen_dia` | Venta diaria |
| Crecimiento | El periodo contra el periodo anterior de la misma duración | % |
| Meta del mes y avance | `bi_metas` y `bi_metas_diarias` | Avance = venta del mes ÷ meta del mes. Ritmo = venta a la fecha ÷ meta diaria acumulada a la fecha (como el P&L de Franquiciatarios). En riesgo si el ritmo es menor a 0.90. |
| Margen bruto % | `sucursales_costeo_mes_sucursal` (mes) | `margenCent ÷ ventaSinIvaCent`, con la suma de centavos primero |
| Tiempos (Rappi) | `rappi_servicio_dia` vía `rappi_tiendas` | % cocina demorada = Σ`cocina_demorada` ÷ Σ`cocina_pedidos`; desempata la espera del repartidor ponderada por finalizados |
| Salud Rappi | `rappi_servicio_dia`, `rappi_menu_productos` | Disponibilidad (promedio de los días con dato), reclamos ÷ cocina_pedidos, rechazos ÷ pedidos y productos apagados hoy |
| Checklist | `franq_checklists` y `franq_respuestas` | Avance como `armarDia` (por día) y % de «Sí» |
| Inventario y operación (solo los que usan la plataforma) | `franq_conteos`, `franq_mermas`, `franq_arqueos`, `franq_recepciones` | Conteos a tiempo, merma contra tolerancia y diferencia de caja |
| Usa la plataforma | `franq_respuestas` o `franq_conteos` | Algún registro en los últimos 14 días (función probada) |

**Sin lectura y cero:** una sucursal sin fila del día muestra «sin lectura». Con fila y sin venta muestra $0 con
aviso.

## Hallazgos de «Rendimiento» (orden por severidad)

1. **Alta:**
   - meta en riesgo (ritmo menor a 90 %);
   - Rappi apagado o con disponibilidad menor a 90 %;
   - checklist del día sin cerrar o con «No» abiertos.
2. **Media:**
   - cocina demorada mayor a 15 %;
   - reclamos mayores a 3 por cada 100;
   - productos apagados en el menú;
   - margen menor a 60 %;
   - venta bajo la meta diaria 3 días seguidos.
3. **Informativa:** «N sucursales no usan la plataforma todavía» (un solo hallazgo agrupado).

Los umbrales viven en una sola constante (`UMBRALES`), y Carlos los ajusta.

## Diseño

- Se usan `frontend-design`, `dataviz`, `carga-rapida` y `movimiento-web`.
- **Piezas del portal:** `Kpi`, `Barra`, `Pill`, `Tarjeta` y `Segmentos`.
- **Sparkline nuevo** en SVG, hecho con tokens.
- **Colores:** solo tokens. Nada de hex fijos; `Ranking` usa `AZUL` y `#fff`, así que no se reutiliza tal cual.
- **Carga:** streaming por bloque con `<Suspense>` y esqueletos del mismo tamaño.
- **Nombres largos:** recorte con tooltip.
- **375 px:** 1 columna y sin scroll horizontal.

## Fases

| Fase | Qué incluye | Cierre |
|---|---|---|
| F1 | Lecturas y cálculos puros, y pruebas de permisos y cálculos | — |
| F2 | Panel en el arnés (`?franquiciatarios&vista=panel`) y en la app | **Checkpoint visual con Carlos** (claro y oscuro, 375 y 1366) |
| F3 | Rendimiento y Comparativa | — |
| F4 | `code-review` y revisión adversarial, cuadre contra el Tablero GDL y Nivel de servicio, y PR | Merge con el OK de Carlos |
