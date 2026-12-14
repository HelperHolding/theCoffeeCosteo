# Módulo RH: conectar los Sheets (F2)

Corte: 2026-12-12. El código de la F2 ya lee los Sheets por la API de Google en cuanto existe la variable `RH_GOOGLE_CREDENCIALES`. Mientras no exista, el tablero sigue mostrando los datos de prueba con su aviso.

## Cómo funciona

- **Solo lectura.** La plataforma usa una cuenta de servicio de Google con el permiso `spreadsheets.readonly`: no puede escribir ni borrar nada en los Sheets. El Sheet sigue siendo el único lugar donde se edita.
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
  - Llave inválida o borrada.

## Pasos (Carlos, una sola vez)

### 1. Crear la cuenta de servicio (Google Cloud)
1. Entra a <https://console.cloud.google.com/> con la cuenta de Google de la empresa. Crea un proyecto, por ejemplo **portal-rh**, o usa uno existente.
2. **APIs y servicios → Biblioteca →** «Google Sheets API» **→ Habilitar**.
3. **IAM y administración → Cuentas de servicio → Crear cuenta de servicio**:
   - Nombre: `rh-lector`.
   - No le des ningún rol: el acceso sale de compartirle los Sheets.
4. Entra a la cuenta creada **→ Claves → Agregar clave → Crear clave nueva → JSON**. Se descarga un archivo `.json`. Trátalo como una contraseña: no lo pegues en el chat ni lo subas a Drive o al repo.
   - Si Google dice que la creación de claves está deshabilitada, la organización tiene activa la política `iam.disableServiceAccountKeyCreation`. Un administrador de Google Workspace/Cloud tiene que permitirla para este proyecto.

### 2. Compartir los 2 Sheets
En cada libro, «DASHBOARD THE COFFEE RH» y «DASHBOARD DODO RH»:
1. Ve a **Compartir**.
2. Pega el correo de la cuenta de servicio. Termina en `@<proyecto>.iam.gserviceaccount.com`, aparece en la consola y en el campo `client_email` del JSON.
3. Dale permiso de **Lector** y quita la casilla de notificar.

### 3. Variables en Vercel
Proyecto **the-coffee-portal → Settings → Environment Variables**. Marca *Production* y *Preview* en las dos:

| Variable | Valor |
|---|---|
| `RH_GOOGLE_CREDENCIALES` | El **contenido completo** del archivo `.json`: ábrelo con el Bloc de notas, copia todo y pégalo. |
| `RH_REFRESCAR_SECRETO` | Una cadena aleatoria larga. Puedes generarla en PowerShell con: `-join ((48..57)+(65..90)+(97..122) \| Get-Random -Count 40 \| % {[char]$_})` |

Después, **Deployments → ⋯ → Redeploy** del despliegue de producción para que tome las variables. Ya con las variables puestas, **borra el `.json` de tu computadora**: si algún día hace falta otra llave, se crea una nueva en el paso 1.4.

Opcional: `RH_SHEET_THECOFFEE` y `RH_SHEET_DODO` cambian el libro que se lee, con el ID de la URL del Sheet, sin tocar código. Por omisión se leen los dos libros actuales.

### 4. Probar
Abre **RH** en el portal. Arriba debe decir **«En vivo desde Google Sheets · actualizado hace…»** y el aviso amarillo de datos de prueba debe desaparecer. Si aparece «no está compartido», revisa el paso 2 en ese libro.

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
