# Encargo: vista del franquiciatario de Guadalajara (panel, «Mis sucursales» y comparativa)

> Prompt de ejecución para el chat «Módulo Franquiciatarios (fork)». Lo preparó el chat de planeación el 2026-12-11,
> con los hechos que ese mismo chat verificó en producción y en el código (main `ca77301`). No hay que aprobar el
> encargo: Carlos ya lo pidió. Las propuestas y las dudas se le consultan a él (§9).

## 1. Encargo y resultado

Portal The Coffee / Helper Holding (repo `HelperHolding/theCoffeeCosteo`), módulo Franquiciatarios. El franquiciatario
de Guadalajara tiene 11 sucursales y hoy solo ve tarjetas básicas. Carlos pide:

| ID | Qué pide Carlos | Resultado observable |
|---|---|---|
| R1 | **Panel de inicio** con todas sus sucursales de GDL, cada una con una vista previa de insights y sus datos más importantes | Al entrar ve las 11 en una cuadrícula. Cada tarjeta lleva venta, metas, alertas y estado de la operación. Al dar clic abre `/franquiciatarios/[companyId]`, que ya existe. |
| R2 | **«Mis sucursales»**, solo para el franquiciatario: rendimiento, qué no se está haciendo, qué falta y qué revisar | Dashboards con una lista priorizada de pendientes y hallazgos por sucursal, cada uno con su fuente y un enlace para atenderlo |
| R3 | **Comparativa** entre sus sucursales: top 5 en ventas, top 5 en tiempos, top 5 en checklist, la que mejor lleva inventario y más ideas | Rankings con criterio explícito, periodo seleccionable y lo que significa cada métrica |
| R4 | Sin los errores de antes | Ningún botón invisible en modo oscuro y ningún elemento encimado, ni con nombres largos ni a 375 px |
| R5 | Las dudas y propuestas se le consultan a Carlos | Preguntas juntas con `AskUserQuestion` (§9) |

## 2. Contrato

**Autorizado ahora:**
- Explorar, diseñar y construir en el worktree `C:\Users\carlo\Documents\AI\theCoffeeCosteo-franquiciatarios`, con
  una rama nueva desde `origin/main`.
- Abrir PRs y escribir pruebas.
- Escribir migraciones en archivo; la siguiente libre es la **124** (revisa antes los otros worktrees y los PRs
  abiertos).

**Requiere OK de Carlos:**
- La dirección visual (checkpoint de §6).
- Aplicar cualquier migración en producción: se aplican a mano, siempre con ensayo antes.
- El merge a `main`, que despliega a producción.
- Cambiar datos o accesos reales.

**Conservar:**
- `/franquiciatarios/[companyId]` y la operación de Essentia: checklist, conteos, caja, P&L, pedidos y equipo.
- Los permisos de gerente y barista.
- La RLS de las tablas `franq_*`, el Tablero Guadalajara y los módulos Sucursales y BI.
- En el checkout principal hay WIP de otras sesiones sin commitear: Prettier solo en tus archivos.

**Fuera de alcance:**
- Cambiar cómo se capturan checklist e inventario.
- Dar de alta usuarios para las otras 10 sucursales.
- Alertas por correo.
- Metas nuevas: se usan las de `bi_metas`.

**Cierre:** PR(s) mergeados con OK, migraciones en producción si hubo, verificación de §7 y el doc
`docs/franquiciatarios/0X-VISTA-FRANQUICIATARIO-GDL.md` con decisiones, capturas y pendientes.

## 3. Cómo trabajar en Claude Code

**Arranque**
- `git fetch`; crea la rama en tu worktree desde `origin/main`.
- Usa **Plan Mode** para la exploración y el plan, y `ExitPlanMode` con el plan, que incluye las preguntas de §9.
- Lleva la lista de tareas y escribe el doc de resultado mientras trabajas.

**Subagentes `Explore` en paralelo** (un solo mensaje, solo lectura):
1. **Lo que ya existe del franquiciatario:**
   - `app/(franquiciatarios)/franquiciatarios/page.tsx`;
   - `lib/franquiciatarios/mis-sucursales.ts` y `components/franquiciatarios/mis-sucursales.tsx`;
   - `sesionFranquiciatarios()`, `franq_es_gestor` y `franq_rol`;
   - `gruposFranquicia` en `components/portal/navegacion.tsx`;
   - el arnés `tests/portal/vista/franquiciatarios.tsx`.
   - **Ojo:** `leerMisSucursales` hoy llama a `leerDia` una vez por sucursal (N lecturas). Con 11 sucursales hay que
     cambiarlo por una lectura agregada.
2. **Fuentes de datos de las métricas de §5:**
   - ventas: `sucursales_resumen_dia`, `sucursales_costeo_mes_sucursal` y `sucursales_consumo_mes_sucursal`;
   - metas: `bi_metas` y `bi_metas_diarias`;
   - Rappi: `rappi_servicio_dia`, `rappi_reclamos`, `rappi_conectividad`, los apagados del menú y `rappi_ads_*`;
   - operación: `franq_respuestas`, `franq_checklists`, `franq_conteos`, `franq_mermas`, `franq_recepciones`,
     `franq_arqueos`, `franq_gastos` e `franq_incidencias`.
   - Por cada una: grano (día, sucursal, tienda), qué RPC o vista ya la expone y qué RLS tiene.
3. **Componentes reutilizables:**
   - las gráficas de Sucursales y BI;
   - el mapa del Tablero Guadalajara (MapLibre);
   - `nivel-servicio.tsx`;
   - los tokens y el modo oscuro de Helper Holding / The Coffee.
   - Además, **cómo se rompían antes los botones en modo oscuro** (busca colores fijos o clases sin variante oscura en
     `components/franquiciatarios`).

**Skills** (invócalas con `Skill` antes de su parte):
- `frontend-design` (con `references/oficio-de-interfaz.md`) y `dataviz`. Lee `dataviz` antes de la primera gráfica,
  ranking o tarjeta de KPI.
- `carga-rapida` (streaming con Suspense por bloque).
- `movimiento-web` (reduced-motion).
- `shadcn`.
- `supabase` y `supabase-postgres-best-practices` (RPC agregadas y RLS).
- `design:ux-copy` (textos de hallazgos y de «sin datos») y `design:accessibility-review`.
- `code-review` nivel `high` antes del PR.
- Next.js 16: lee `node_modules/next/dist/docs/`.

**Verificación visual**
- Arnés `?franquiciatarios&vista=…&rol=…` en el puerto 4190, con vistas nuevas `panel`, `mis-sucursales` y
  `comparativa`, y datos que incluyan:
  - Essentia completa;
  - 10 sucursales solo con ventas;
  - una sucursal sin venta del día;
  - nombres largos.
- Navegador integrado con `preview_start`, `resize_window` (375, 768, 1366 y 1920) y `colorScheme` claro y oscuro.

**Comandos y preguntas**
- `npm run typecheck`, `npm test`, `npm run build` y Prettier solo en tus archivos.
- Junta las preguntas al final del plan con `AskUserQuestion`.

## 4. Hechos verificados

- **Un solo franquiciatario** (user `60700b96…`) con rol franquiciatario en las 11 de GDL: 384, 457, 459, 477, 513,
  514, 515, 518, 532, 567 y 631. En `franq_miembros` hay además 1 gerente y 1 barista, los dos de Essentia (514).
- **Solo Essentia (514) opera en la plataforma:** checklist (2 rondas por turno), conteos, existencias, mermas,
  recepciones, compras, caja, P&L y equipo. Las otras 10 no capturan checklist ni inventario.
- **Las 11 tienen:**
  - venta POS + Rappi del portal diaria, con tickets, productos y costeo, en `sucursales_resumen_dia`, con precios por
    lista;
  - Nivel de servicio Rappi;
  - RappiAds;
  - metas BI del mes (`bi_metas`, con cron diario);
  - costeo mensual por sucursal; GDL toma como base los precios de Essentia.
- **Tiempos:**
  - El POS no trae tiempos, y `rappi_pedidos` tampoco: solo `creado_local`, sin hora de aceptado ni de listo.
  - Lo que hay es `rappi_servicio_dia`: `cocina_pedidos`, `cocina_demorada`, `rech_demora` y `espera_repartidor`
    (minutos), además de disponibilidad, rechazos y reclamos.
  - «Más efectivas en tiempos» = **menor % de pedidos con cocina demorada** (`cocina_demorada / cocina_pedidos`) y
    menor espera del repartidor y de rechazos por demora. Solo cuenta Rappi; dilo en la pantalla.

## 5. Diseño de la solución (propuesta; afínala en el plan)

### 5.1 Regla para las sucursales sin datos (D1)

- Separa **sin datos** de **cero**:
  - Una métrica de operación (checklist, inventario, mermas, caja) en una sucursal que **no usa la plataforma** se
    muestra como estado «No usa la plataforma todavía», con su propio estilo neutro. No es un 0 % ni un número.
  - En «Mis sucursales» ese estado es un **hallazgo** («10 sucursales sin checklist digital»), agrupado una sola vez y
    no repetido 10 veces.
- **Los rankings solo incluyen sucursales con datos en el periodo.** Cada ranking dice «N de 11 con datos». Si menos
  de 3 tienen datos, en lugar del top 5 se muestra la(s) que hay y el hallazgo.
- **«Usa la plataforma»** = al menos un registro en `franq_respuestas` (o conteo) en los últimos 14 días. Define la
  regla en una función y pruébala.
- **Venta del día:** una sucursal sin lectura todavía muestra «sin lectura» (null), no $0. Una con lectura y sin
  venta muestra $0, con aviso.

### 5.2 Panel de inicio (R1)

- **Encabezado:** venta de hoy de las 11 contra el mismo día de la semana pasada, avance contra la meta del mes y
  número de alertas abiertas.
- **Tarjeta por sucursal:**
  - nombre (con recorte y tooltip si es largo) y zona;
  - venta de hoy y cambio;
  - avance de la meta del mes (barra);
  - mini tendencia de 14 días;
  - 1 a 3 insignias de lo más importante: checklist, Rappi apagado, reclamos, meta en riesgo, «sin plataforma».
  - Clic o Enter abre `/franquiciatarios/[companyId]`.
- **Orden:** primero las que tienen alertas; opción de ordenar por venta o por nombre.
- **Mapa:** opcional. Si se usa, es una versión compacta del mapa GDL con los mismos colores; se decide en el plan.

### 5.3 «Mis sucursales» (R2), solo franquiciatario y admin

- **Lista priorizada de qué revisar**, por severidad, cada hallazgo con su fuente, su sucursal y un enlace. Ejemplos:
  - checklist sin cerrar o con «No» abiertos (`franq_respuestas`);
  - conteo vencido o con diferencias grandes (`franq_conteos`);
  - merma sobre tolerancia (`franq_mermas` contra `franq_merma_tolerancias`);
  - arqueo con diferencia (`franq_arqueos`);
  - recepciones pendientes;
  - venta bajo la meta diaria varios días seguidos (`bi_metas_diarias`);
  - margen bajo (`sucursales_costeo_mes_sucursal`);
  - Rappi con disponibilidad baja, reclamos, apagados del menú o cocina demorada;
  - la sucursal no usa la plataforma (§5.1).
- **Dashboards del periodo** (7, 30 días o mes):
  - venta y meta por sucursal;
  - mezcla por origen;
  - margen;
  - salud Rappi;
  - cumplimiento de operación (solo de las que usan la plataforma).
- **Umbrales:** van en una sola constante documentada en el plan, como propuesta para Carlos.

### 5.4 Comparativa (R3), solo franquiciatario y admin

Periodo seleccionable (7 días, 30 días o mes). Cada ranking muestra su criterio, fuente y «N de 11 con datos».

| Ranking | Criterio | Fuente |
|---|---|---|
| Top 5 ventas | Venta neta del periodo (y por día abierto) | `sucursales_resumen_dia` |
| Top 5 tiempos | Menor % cocina demorada; desempate por espera del repartidor | `rappi_servicio_dia` |
| Top 5 checklist | % de puntos respondidos «Sí» y a tiempo | `franq_respuestas` |
| Mejor inventario | Menor diferencia de conteo en valor y conteos a tiempo | `franq_conteos` |
| Ideas extra (§9) | Las que Carlos apruebe | Ver §9 |

### 5.5 Datos y rendimiento

- **Una RPC agregada** (o pocas) por pantalla, que reciba el periodo y devuelva las 11 sucursales de una vez, sin
  N+1. Va como `security definer`, valida con `franq_es_gestor` o el rol franquiciatario que quien llama tiene esas
  sucursales y nunca devuelve otras.
- **Gerente y barista:** sin acceso a la RPC, ni a la ruta, ni al menú.
- **Carga:** streaming por bloque con Suspense, con esqueletos del mismo tamaño para que nada brinque.

### 5.6 Diseño

- Tokens del portal y variantes oscuras para todo botón, insignia y gráfica. Nada de colores fijos sin variante.
- Nombres largos con recorte y tooltip.
- Cuadrícula que pasa a 1 columna a 375 px.
- Colores categóricos validados con la herramienta de `dataviz` en ambos temas.

## 6. Fases

| Fase | Entrada | Acciones | Entregable | Criterio de salida | Autorizada |
|---|---|---|---|---|---|
| F0 Plan | Este documento | §3 en Plan Mode | Plan con fuentes por métrica, regla D1, umbrales y preguntas de §9 | Carlos contesta las preguntas | Sí |
| F1 Datos | F0 | RPC(s) agregadas, regla «usa la plataforma» y migración 124 si hace falta. Pruebas con PGlite: permisos y cálculos. | Commits | Pruebas en verde; gerente y barista negados | Sí (producción con OK) |
| F2 Panel de inicio | F1 | R1 en arnés y app | Capturas | **Checkpoint visual:** Carlos ve el panel en claro y oscuro (375 y 1366) antes de seguir | Sí |
| F3 «Mis sucursales» y Comparativa | F2 aprobado | R2 y R3 | Capturas | §7 visual completo | Sí |
| F4 Cierre | F3 | `code-review`, PR, ensayo y migración en producción, merge y verificación con el usuario real | Doc de resultado | §7 completo | Producción y merge con OK |

## 7. Verificación

| Requisito o riesgo | Comprobación | Evidencia |
|---|---|---|
| Permisos | Franquiciatario ve las 3 vistas. Gerente y barista no ven el menú, la URL da 404 o redirige y la RPC niega. Una sucursal fuera de su asignación nunca aparece. | Pruebas en PGlite y recorrido con «Ver como» o arnés |
| D1 sin datos | Las 10 sin plataforma salen como «no usa la plataforma» (nunca 0 %) y no entran a los rankings de operación. «N de 11» correcto. | Pruebas de la regla y capturas |
| Cuadre | Venta del periodo por sucursal = Tablero Guadalajara y página de Sucursales en 2 periodos | Tabla de cuadre |
| Tiempos | El ranking de tiempos coincide con Nivel de servicio de cada sucursal | Comparación |
| Rendimiento | Una sola consulta (o pocas) por bloque, sin N+1 (cuenta las llamadas). Tiempo a contenido con las 11, antes y después. | Registro y números |
| R4 diseño | 375, 768, 1366 y 1920, claro y oscuro, con nombres largos. Ningún botón con contraste menor a AA (`design:accessibility-review`), sin encimados ni scroll horizontal. | Hoja de capturas |
| No regresión | `/franquiciatarios/[companyId]`, Essentia y las vistas de gerente y barista igual. `typecheck`, `test` y `build`. | Salidas |

## 8. Entrega

PR con capturas (antes y después), decisiones de Carlos, tabla de fuentes por métrica, cuadre, pendientes y el doc de
resultado. Actualiza la memoria del proyecto.

## 9. Preguntas para Carlos e ideas extra (llévalas al plan con `AskUserQuestion`)

**Preguntas:**
1. **Tiempos:** solo hay datos de Rappi (cocina demorada, espera del repartidor, rechazos por demora). ¿Sirve así el
   «top 5 en tiempos», aclarando que es Rappi?
2. **Sin plataforma:** ¿las 10 sucursales que no capturan checklist e inventario deben salir como hallazgo («no usa la
   plataforma») o esconderse de esas métricas?
3. **Umbrales de alerta:** ¿con qué se considera «meta en riesgo» (propuesta: debajo del 90 % del ritmo del mes), qué
   diferencia de arqueo y qué merma? Propón valores y que él ajuste.
4. **Periodo por defecto** de «Mis sucursales» y la comparativa: ¿7 días, 30 días o el mes en curso?
5. **Admin:** ¿también ve estas vistas con «Ver como» o con un selector de franquiciatario?

**Ideas extra de comparativas** (propón las 4 o 5 más útiles; cada una con su fuente):
- **Avance contra la meta del mes**: % de la meta al ritmo actual (`bi_metas`, `bi_metas_diarias`).
- **Ticket promedio** y su cambio (`sucursales_resumen_dia`).
- **Margen bruto %** por sucursal (`sucursales_costeo_mes_sucursal`).
- **Crecimiento contra el periodo anterior** (`sucursales_resumen_dia`).
- **Salud Rappi**: disponibilidad %, reclamos por cada 100 pedidos y minutos apagada (`rappi_servicio_dia`,
  `rappi_reclamos`, `rappi_conectividad`).
- **Apagados del menú Rappi**: productos apagados por día (tablas de menú Rappi).
- **Retorno de RappiAds**: venta atribuida entre la inversión (`rappi_ads_desempeno`, `rappi_ads_inversiones`).
- **Mezcla de canales**: % Mostrador, App y Rappi (`sucursales_resumen_dia.origenes`).
- **Producto estrella y producto que más cae** por sucursal (`sucursales_resumen_dia`).
- **Solo para las que usan la plataforma:** merma % contra venta (`franq_mermas`), diferencias de caja (`franq_arqueos`)
  y puntualidad de recepciones (`franq_recepciones`).

**Primera acción:** en tu worktree, crea la rama desde `origin/main`, entra a Plan Mode y lanza los tres subagentes de
§3 en un solo mensaje. Presenta el plan con la tabla de fuentes por métrica, la regla D1, los umbrales propuestos y las
preguntas de §9 al final. No construyas hasta que Carlos conteste.
