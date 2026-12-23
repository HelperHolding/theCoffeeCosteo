# Módulo RH: plan maestro y prompt de la fase 1

Corte: 2026-12-11. La base es [01-ANALISIS-SHEETS.md](01-ANALISIS-SHEETS.md), que hay que leer primero.

## Estado

| Fase | Qué entrega | Depende de | Estado |
|---|---|---|---|
| F0 | Cuenta de servicio de Google con acceso de **lectura** a los 2 Sheets (y a “P.E. Sucursales”); variables en Vercel | acción de Carlos | **hecha** 2026-12-14, sin llave (Vercel OIDC, #301) |
| F1 | Módulo RH visible solo para 4 desarrolladores; cálculos puros con pruebas; tablero con KPIs y paneles 1–5 sobre datos de prueba (*fixture*) | nada | **en producción** (#299, migración 124 aplicada 2026-12-11) |
| F2 | Conexión en vivo: lectura de Sheets por API, caché de 60 s, botón Actualizar, aviso al editar (Apps Script → webhook) | F0 y F1 mergeada | **en producción** (#300, #301, #302; en vivo confirmado 2026-12-14), ver [03-CONEXION-SHEETS.md](03-CONEXION-SHEETS.md) |
| F3 | Paneles 6–10 (puesto/turno, nómina contra presupuesto, costo de rotación, calidad de captura, tabla de plantilla) y Dodo afinado | F2 | **PR abierto** (rama `feat/rh-f3`), ver «Resultado de la F3» |
| F4 | Foto diaria en Supabase (cron) para historia y tendencias de plantilla | F2 | borrador |

## Resultado de la F1 (2026-12-11)

- Rama `feat/rh-modulo`; migración `20261211000124_rh_modulo.sql` (**aplicada 2026-12-11** con `scripts/rh/aplicar-124.ts`): agrega `'rh'` al check y da `desarrollador` por `user_id` a Carlos Valencia, Halim Simon, Ernesto Marín y Sebastian Cervera Maltos. Son sus perfiles admin; no las cuentas de franquiciado «Halim» ni «Cacho Marin» (finanzas@).
- Código: `lib/rh/` (tipos, normalizar, calculos, fuente, fixtures) · `components/rh/` · `app/(rh)/rh/` · arnés `?vista-rh=thecoffee|dodo|formato`.
- Los fixtures quedaron en `lib/rh/fixtures.ts` (no en `tests/rh/fixtures/`), porque `fuente.ts` y el arnés también los usan. Los nombres son ficticios.
- Capturas en `docs/rh/capturas/`.
- Para la F2 solo cambia `lib/rh/fuente.ts` (misma interfaz `leerLibro`).

## Resultado de la F3 (2026-12-14)

- Cálculos nuevos en `lib/rh/calculos.ts` (con pruebas): `rotacionPorPuesto`, `nominaPorSucursal`, `costoRotacion`. Paneles en `components/rh/paneles-f3.tsx`.
- **6 · Rotación por puesto y turno:** bajas de los 12 meses ÷ activos de hoy del mismo puesto y turno; cuántas se fueron en sus primeros 90 días y mediana de días al irse.
- **7 · Nómina contra presupuesto:** activos × sueldo del puesto en Inputs contra «MANO DE OBRA DIRECTA» del P.E.; % de mano de obra = nómina ÷ «TOTAL VENTAS» del P.E. Dodo no tiene P.E.: se ve «Sin P.E.».
- **8 · Costo de la rotación** (estimado): por sucursal, día por día. Una baja abre vacante solo si la sucursal queda por debajo de su plantilla autorizada (de hoy); la siguiente alta de esa sucursal la cubre; si no llega, cuenta hasta hoy. Costo = días × sueldo del puesto ÷ 30.4. No distingue puesto: el reemplazo de un barista puede entrar como medio turno. Si ningún puesto tiene sueldo (Dodo hoy), no se muestra costo.
- **9 · Calidad de captura:** avisos por tipo con cómo corregirlos y enlace a la fila de «Contador base» (`#gid=…&range=A{fila}`) cuando el libro se lee del Sheet.
- **10 · Plantilla:** una fila por persona **sin nombre** (D9): fila, sucursal, puesto, turno, estatus, fechas y antigüedad; filtros por estatus y puesto, orden por columna.
- Lectura: la metadata trae el `sheetId` de «Contador base» para el enlace; del P.E. se lee también el renglón de ventas.
- Capturas: `docs/rh/capturas/f3-thecoffee.png`, `f3-dodo.png`, `f3-movil.png`.

## Decisiones

| ID | Decisión | Estado |
|---|---|---|
| D1 | El Sheet es la **única** fuente de edición; la plataforma solo lee | confirmado (Carlos) |
| D2 | Hay dos libros independientes, **The Coffee** y **Dodo Pizza**, con un selector en el módulo; si uno falla, el otro sigue | confirmado |
| D3 | Acceso solo para Carlos, Halim, Ernesto (Cacho) y Sebastián Cervera | confirmado |
| D4 | La plataforma **recalcula desde Contador base / Plantilla / Inputs / P.E.**; nunca lee celdas del Dashboard ni de Rotación | propuesta aceptada con el plan |
| D5 | Etiqueta del libro de The Coffee: “The Coffee (Helper Holding)” | **supuesto reversible**; Carlos no ha confirmado si es “corporativo” |
| D6 | Dodo toma solo las sucursales de su propia hoja Plantilla Autorizada (hoy solo La Calma); las filas de The Coffee que trae su Contador se ignoran | **supuesto reversible** |
| D7 | Columna “motivo de baja”: si aparece en el Sheet, se usa; si no, no hay panel de causas | pendiente (Carlos) |
| D8 | Cupones fuera del tablero | supuesto reversible |
| D9 | Los nombres y sueldos de las personas solo se ven del lado del servidor y solo para los 4; no se guardan en Supabase en F1–F3 | confirmado por alcance |

---

## Prompt de la fase 1 (copiar a Claude Code o Codex)

```markdown
# Módulo RH del portal: fase 1 (esqueleto, cálculos y tablero con datos de prueba)

## 1. Encargo
Crear el módulo **RH** del portal Helper Holding (repo HelperHolding/theCoffeeCosteo, Next.js + Supabase + Vercel).
El módulo muestra en tableros muy visuales la plantilla, la cobertura y la rotación de personal que hoy vive en 2 Google Sheets: «DASHBOARD THE COFFEE RH» y «DASHBOARD DODO RH».
En esta fase los datos salen de **fixtures anonimizados** con la misma forma que los Sheets. La conexión en vivo es la fase 2.
Antes de nada, lee completos `docs/rh/01-ANALISIS-SHEETS.md` (estructura de hojas, columnas, fórmulas y errores) y `docs/rh/02-PLAN-MODULO-RH.md` (decisiones D1–D9).

## 2. Contrato
- Ejecutor: Claude Code (o Codex).
- **Autorizado ahora:**
  - Crear el worktree y la rama `feat/rh-modulo`.
  - Implementar, correr las pruebas, el lint y el build.
  - Escribir la migración (sin aplicarla).
  - Hacer commit, push y **abrir el PR**.
- **No autorizado:**
  - Mergear el PR. Un merge a main despliega a producción.
  - Aplicar la migración a producción.
  - Tocar Vercel o los Sheets.
  - Crear cuentas de Google.
  - Leer los Sheets reales desde el código.
- **Conservar:**
  - Los demás módulos y su navegación.
  - El WIP ajeno del checkout principal: no formatear ni revertir en masa; toca solo rutas propias.
  - El diseño Helper Holding con modo claro/oscuro por variables (`docs/DESIGN-DIRECTION.md`).
- **Cierre:** PR abierto con evidencia (pruebas, build y capturas del arnés en claro, oscuro y móvil) y un reporte breve.

## 3. Requisitos (con su forma de aceptación)
- **R1 Acceso.**
  - Registra `rh` como módulo en `lib/portal/modulos.ts` (tipo `IdModulo`, `Accesos` y la entrada en `modulos`).
  - Agrega `'rh'` al check `perfil_modulos_modulo_check` en una migración nueva. Toma el **siguiente número libre**: revisa `supabase/migrations` en `origin/main` **y en los demás worktrees**; al corte, el siguiente es 124.
  - La migración también da acceso `desarrollador` a los 4 perfiles: Carlos, Halim, Ernesto Marín (Cacho) y Sebastián Cervera. Búscalos por nombre o correo en `perfiles`. Si alguno no existe, **no lo inventes**: déjalo comentado y repórtalo.
  - **Aceptación:**
    - Un usuario sin acceso a `rh` no ve el módulo y, si entra directo a `/rh`, recibe 404 o se le redirige. Hay una prueba de esto.
    - El layout de `/rh` valida el acceso del lado del servidor, no solo lo oculta en el menú.
- **R2 Fuente de datos detrás de una interfaz.**
  - Crea `lib/rh/fuente.ts`, que devuelve las filas crudas de las hojas `Contador base`, `Plantilla Autorizada`, `Inputs` y (si existe) `P.E.`. Recibe el libro (`'thecoffee' | 'dodo'`).
  - En F1, la implementación usa fixtures en `tests/rh/fixtures/` con la **forma real** de los Sheets:
    - Filas vacías separando sucursales.
    - Fechas como número serial de Sheets.
    - Espacios sobrantes ("BARISTA ", "HP FORUM ").
    - Columna H mal rotulada.
  - Los fixtures llevan **nombres ficticios** y conteos parecidos a los reales:
    - The Coffee: 12 sucursales, ~128 filas, 44 activas, 79 bajas.
    - Dodo: La Calma con 7 personas, más filas de The Coffee que deben ignorarse (D6).
  - **Ninguna persona real va en fixtures ni en el repo.**
- **R3 Normalización** (`lib/rh/normalizar.ts`).
  - Quita espacios y unifica mayúsculas en sucursal, puesto y estatus.
  - Convierte fechas seriales y de texto.
  - Salta filas separadoras.
  - Marca problemas de captura: baja sin fecha, activo con fecha de baja, baja antes del ingreso, puesto vacío o no reconocido, sucursal fuera de la plantilla.
  - Todo es puro y con pruebas.
- **R4 Cálculos puros** (`lib/rh/calculos.ts`), con pruebas para cada uno:
  - Activos.
  - Autorizados (Plantilla F).
  - Cobertura.
  - Vacantes y sobreplantilla por sucursal y total.
  - Bajas y altas por mes.
  - Rotación mensual: bajas del mes ÷ plantilla autorizada.
  - Rotación por trimestre y YTD, usando la plantilla **calculada**, no el 43/47 fijo del Sheet.
  - Antigüedad de los activos (mediana y tramos <1 m, 1–3 m, 3–6 m, 6–12 m, >12 m).
  - Antigüedad al irse.
  - Curva de permanencia: % que sigue activo a 30/60/90/180/365 días. Los activos cuentan como censurados.
  - Nómina contra presupuesto. Presupuesto = renglón «MANO DE OBRA DIRECTA» de P.E. por sucursal, buscado **por etiqueta, no por número de fila**. Si no hay P.E. (Dodo hoy), el panel muestra «Sin presupuesto», no un error.
  - **Aceptación:** sobre el fixture de The Coffee los resultados coinciden con los conteos esperados, que se escriben en la prueba. Además, hay casos borde con plantilla 0, sucursal sin personas y libro sin P.E.
- **R5 Tablero** (`app/(rh)/rh/…`, con route group propio como los demás módulos).
  - Selector de libro: The Coffee / Dodo Pizza, guardado en la URL.
  - Filtro de sucursal y periodo (mes o rango).
  - Franja de KPIs:
    - Activos/autorizados.
    - % de cobertura.
    - Vacantes.
    - Rotación del mes y YTD.
    - Antigüedad mediana.
    - Nómina contra presupuesto.
  - Paneles:
    1. Cobertura por sucursal: barras de activos contra autorizados, con color por estado completa / falta / sobra.
    2. Mapa de calor de rotación, sucursal × mes.
    3. Altas contra bajas por mes, con barras opuestas y una línea neta.
    4. Curva de permanencia.
    5. Antigüedad de los activos por tramos.
  - Cada panel tiene estado vacío y estado de error **independientes**: si P.E. falta, solo su KPI dice «Sin presupuesto».
  - Una nota «Datos de prueba» visible mientras la fuente sea el fixture.
- **R6 Arnés visual.** Sigue el patrón existente (por ejemplo `?vista-crm=` y `tests/portal/vista/`) y agrega `?vista-rh=` para ver el tablero sin sesión en desarrollo, con los dos libros.

## 4. Exploración (antes de escribir código; usa Plan Mode si está disponible)
1. `git fetch` y crea el worktree **desde `origin/main`**, no desde el main local (está atrasado). Instala las dependencias en el worktree.
2. Lee `AGENTS.md`: es un Next.js con cambios incompatibles. Antes de escribir rutas o layouts, consulta `node_modules/next/dist/docs/`.
3. Estudia cómo está armado un módulo reciente con acceso por `perfil_modulos`: BI o Franquiciatarios (layout, guardia de acceso, navegación, tarjeta en Inicio, pruebas de `tests/portal/modulos.test.ts`).
4. Ubica qué librería de gráficas usa hoy el portal y reutilízala; no agregues otra sin razón.
5. Presenta el plan (archivos, migración, componentes y pruebas) y luego implementa. No hace falta esperar la aprobación de Carlos para la fase 1, que ya está autorizada.

## 5. Diseño
- Carga y sigue las skills **dataviz** (colores de las series, mapa de calor secuencial, KPIs), **frontend-design** y **carga-rapida** (Suspense por panel).
- El color va **dentro** de gráficas y tablas, con etiquetas distintivas y respetando el tema claro/oscuro.
- Guía del layout:
  - KPIs arriba en una franja.
  - Una rejilla de 2 columnas en escritorio y 1 en móvil.
  - Cada panel lleva título, una frase con la lectura clave (por ejemplo, «La mitad de las bajas ocurre antes de 3 meses») y la gráfica.
- Montos en MXN sin decimales, porcentajes con 1 decimal y fechas en español.

## 6. Verificación
| Requisito | Comprobación | Evidencia |
|---|---|---|
| R1 | Prueba de acceso (con y sin `rh`) + build | salida de las pruebas |
| R2–R4 | Pruebas unitarias sobre los fixtures, con casos borde | conteos esperados contra obtenidos |
| R5 | Arnés en navegador: los dos libros, filtro, estados vacío/error, claro/oscuro, ancho móvil 375 px | capturas en el PR |
| Privacidad | `git grep` de nombres reales de los Sheets = 0; los fixtures solo llevan nombres ficticios | comando y salida en el reporte |
| No regresión | Pruebas existentes del portal, lint y `next build` | salidas |

## 7. Entrega
- PR `feat/rh-modulo` abierto, con descripción, capturas y la lista de perfiles a los que se dio acceso (y los que no se encontraron).
- La migración, con su número, sin aplicar.
- Una lista de lo que quedó para la F2: interfaz `fuente.ts` lista para conectar con la API de Sheets.

**Primera acción:** `git fetch origin` → crear el worktree `feat/rh-modulo` desde `origin/main` → leer los 2 documentos de `docs/rh/` y el módulo BI o Franquiciatarios como referencia.
```

---

## Borrador de la F2 (no autorizada hasta que F0 y F1 estén listas)

- **Lectura en vivo.**
  - `lib/rh/fuente.ts` pasa a usar la API de Google Sheets v4 (`values:batchGet`, en modo `UNFORMATTED_VALUE` y fechas `SERIAL_NUMBER`) con la cuenta de servicio.
  - Las credenciales van en variables de entorno de Vercel. Los ID de libro van en `RH_SHEET_THECOFFEE` y `RH_SHEET_DODO`.
  - Antes de elegir el cliente (REST con JWT contra la librería oficial), revisar la documentación oficial.
- **Caché y botón Actualizar.** Caché por libro con etiqueta y vida de 60 s; el botón «Actualizar ahora» revalida esa etiqueta.
- **Aviso al editar.**
  - Ruta `/api/rh/refrescar`, protegida con un secreto compartido, que revalida el libro indicado.
  - Script de Apps Script con disparador instalable `onEdit` → `UrlFetchApp`, documentado en `docs/rh/` para que Carlos lo pegue en cada Sheet.
- **Estados de la conexión:**
  - Sin acceso (el libro no está compartido con la cuenta).
  - Hoja renombrada o columna movida: se detecta por **encabezados**, no por letra de columna.
  - Cuota de la API excedida.
  - Indicador «Actualizado hace X».

## Acción humana de la F0 (Carlos)

Te dejo los pasos exactos cuando arranque la F2. En resumen:
1. Crear la cuenta de servicio.
2. Compartir los 3 libros con su correo como **Lector** (The Coffee RH, Dodo RH y P.E. Sucursales).
3. Pegar la llave en Vercel.

Nadie pega la llave en el chat.
