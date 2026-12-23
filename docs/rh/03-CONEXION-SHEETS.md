# Módulo RH: conectar los Sheets (F2)

Corte: 2026-12-14. El código de la F2 lee los Sheets por la API de Google en cuanto Vercel tiene las variables de conexión. Mientras no existan, el tablero sigue mostrando los datos de prueba con su aviso.

## Cómo funciona

- **Sin llave.** La organización mx.thecoffee.jp bloquea las llaves JSON de cuentas de servicio (`iam.disableServiceAccountKeyCreation`), así que el portal se identifica con **Workload Identity Federation**:
  1. Vercel entrega a cada función del proyecto `the-coffee-portal` un token OIDC firmado por el equipo `helperholding`.
  2. Google lo valida con el proveedor `vercel` y lo cambia por un token propio (STS).
  3. Con ese token se pide uno de la cuenta `rh-lector` con permiso `spreadsheets.readonly`.
     No hay ningún secreto de Google guardado en Vercel ni en el repo.
- **Solo lectura.** `rh-lector` no tiene roles en Google Cloud; su único acceso son los 2 libros compartidos como Lector. El Sheet sigue siendo el único lugar donde se edita.
- **Solo producción.** El permiso para usar `rh-lector` es solo para el entorno _production_ de Vercel, y las variables solo se ponen en _Production_. Los despliegues de _preview_ siguen con los datos de prueba.
- **Qué hojas lee.** Por libro: `Contador base`, `Plantilla Autorizada`, `Inputs` y, si existe, `P.E.`. Las encuentra por su nombre, sin importar mayúsculas ni espacios. Nunca lee `Dashboard RH` ni `Rotación`, porque tienen errores de fórmula (análisis, §3).
- **P.E.** Se lee la hoja `P.E.` que el libro ya importa con IMPORTRANGE. Por eso basta compartir **2 libros**; no hace falta compartir «P.E. Sucursales».
- **Qué tan en vivo.**
  - Cada lectura se guarda 60 s por libro.
  - El botón **Actualizar ahora** vuelve a leer el Sheet al momento.
  - Con el Apps Script (paso 5), cada edición avisa al portal y la siguiente visita ya trae el cambio. El aviso sale a lo más una vez cada 5 s; si hubo una ráfaga de ediciones, lo último se ve a más tardar en 60 s.
- **Privacidad.** Los nombres de las personas se leen en el servidor y se descartan antes de llegar al navegador. El tablero solo recibe sucursal, puesto, turno, estatus y fechas.
- **Si algo falla, solo ese libro muestra el aviso.** Los avisos posibles son:
  - Libro no compartido con la cuenta de servicio.
  - Hoja renombrada o borrada.
  - Columna renombrada en la fila de encabezados.
  - Cuota de Google.
  - OIDC apagado en Vercel, proveedor rechazado o falta el permiso sobre `rh-lector`.

## Lo que ya está hecho en Google Cloud (2026-12-14)

| Pieza              | Valor                                                                                                                                                                                                                                |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Proyecto           | `portal-rh-517715` (número `512718941535`), organización mx.thecoffee.jp                                                                                                                                                             |
| APIs habilitadas   | Google Sheets API, IAM Service Account Credentials API, Security Token Service API                                                                                                                                                   |
| Cuenta de servicio | `rh-lector@portal-rh-517715.iam.gserviceaccount.com`, sin roles y sin llaves                                                                                                                                                         |
| Pool de identidad  | `vercel`                                                                                                                                                                                                                             |
| Proveedor OIDC     | `vercel`, emisor `https://oidc.vercel.com/helperholding`, audiencia `https://vercel.com/helperholding`, `google.subject = assertion.sub`, condición `assertion.owner == 'helperholding' && assertion.project == 'the-coffee-portal'` |
| Permiso            | `Workload Identity User` sobre `rh-lector` para `principal://iam.googleapis.com/projects/512718941535/locations/global/workloadIdentityPools/vercel/subject/owner:helperholding:project:the-coffee-portal:environment:production`    |

## Pasos (Carlos, una sola vez)

### 1. Compartir los 2 Sheets

En cada libro, «DASHBOARD THE COFFEE RH» y «DASHBOARD DODO RH»:

1. Ve a **Compartir**.
2. Pega `rh-lector@portal-rh-517715.iam.gserviceaccount.com`.
3. Dale permiso de **Lector** y quita la casilla de notificar.

### 2. Activar OIDC en Vercel

Proyecto **the-coffee-portal → Settings → Security → Secure backend access with OIDC federation**: **Enabled**, modo **Team** (emisor `https://oidc.vercel.com/helperholding`) → **Save**.

### 3. Variables en Vercel

Proyecto **the-coffee-portal → Settings → Environment Variables**, entorno **Production**. Ninguna es secreta:

| Variable               | Valor                                                                                                                                                                        |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `RH_GOOGLE_CUENTA`     | `rh-lector@portal-rh-517715.iam.gserviceaccount.com`                                                                                                                         |
| `RH_GOOGLE_PROVEEDOR`  | `projects/512718941535/locations/global/workloadIdentityPools/vercel/providers/vercel`                                                                                       |
| `RH_REFRESCAR_SECRETO` | Una cadena aleatoria larga, para el aviso del Apps Script. Puedes generarla en PowerShell con: `-join ((48..57)+(65..90)+(97..122) \| Get-Random -Count 40 \| % {[char]$_})` |

Después, **Deployments → ⋯ → Redeploy** del despliegue de producción para que tome OIDC y las variables.

Opcional: `RH_SHEET_THECOFFEE` y `RH_SHEET_DODO` cambian el libro que se lee, con el ID de la URL del Sheet, sin tocar código. Por omisión se leen los dos libros actuales.

Si algún día la organización permite llaves JSON, `RH_GOOGLE_CREDENCIALES` (el JSON completo) tiene prioridad sobre la conexión sin llave.

### 4. Probar

Abre **RH** en el portal. Arriba debe decir **«En vivo desde Google Sheets · actualizado hace…»** y el aviso amarillo de datos de prueba debe desaparecer. Si aparece «no está compartido», revisa el paso 1 en ese libro. Si aparece un aviso de credenciales, revisa los pasos 2 y 3 y que se haya hecho el Redeploy.

### 5. Aviso al editar (Apps Script, opcional pero recomendado)

En **cada** libro:

1. Ve a **Extensiones → Apps Script**. Borra el contenido y pega [`apps-script-aviso.gs`](apps-script-aviso.gs).
2. En el libro de Dodo, cambia `const LIBRO = 'thecoffee'` por `'dodo'`.
3. **Configuración del proyecto** (engrane) **→ Propiedades de la secuencia de comandos → Agregar propiedad**: `RH_REFRESCAR_SECRETO` con **el mismo valor** que pusiste en Vercel.
4. En el selector de funciones elige **instalar → Ejecutar**. Google pide autorizar el script con tu cuenta; los permisos son «conectarse a un servicio externo» y «ver la hoja de cálculo».
5. Prueba: edita una celda del Sheet y recarga el tablero. El cambio aparece sin pulsar Actualizar.

## Qué falta después (F3 y F4)

- **F3:** paneles 6–10:
  - Puesto y turno.
  - Nómina contra presupuesto por sucursal.
  - Costo de la rotación.
  - Calidad de captura, con la lista de avisos por fila.
  - Tabla de plantilla.
- **F4:** foto diaria en Supabase para guardar la historia aunque se borren filas del Sheet.
