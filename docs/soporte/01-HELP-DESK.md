# Help Desk (v1, sin agente)

Cualquier usuario activo del portal, interno o franquiciatario, reporta un **Problema** o una **Mejora**. Soporte lo atiende en un tablero y quien reporta ve la respuesta en el portal. Los avisos por correo los manda n8n desde la cuenta `notificaciones@`, la misma que usa Auth.

- Menú «Ayuda» (en todas las secciones y en Inicio): **Help Desk** (con contador) y **Reportar**. El botón «Reportar» del encabezado abre `/soporte/nuevo?desde=<pantalla actual>`, así que la sección (y la sucursal) se llenan solas.
- Clave de ticket: `HD-N`.
- Origen: el Help Desk v1 de DODO MX, adaptado (ver «Diferencias»).

## Quién es soporte

Una fila en `perfil_modulos` con `modulo = 'soporte'` y nivel `edicion` o `desarrollador`. **No** basta con `rol = 'admin'`: un admin de Costeo sin esa fila es un usuario normal en el Help Desk. Un token OAuth (MCP) nunca es soporte.

```sql
-- Alta de una persona en soporte (solo con OK de Carlos)
insert into perfil_modulos (user_id, modulo, nivel)
select p.user_id, 'soporte', 'edicion'
from perfiles p join auth.users u on u.id = p.user_id
where p.activo and lower(u.email) = lower('<correo>')
on conflict (user_id, modulo) do update set nivel = excluded.nivel;
```

Después, en **Help Desk › Ajustes**: responsable por defecto (Carlos), los correos que reciben avisos y los interruptores «Avisar por ticket nuevo» y «Avisar por comentario».

## Qué ve cada quien

| | Quien reporta | Soporte |
|---|---|---|
| Tickets | Solo los suyos («Mis tickets») | Todos: Tablero y Lista, con filtros (tipo, prioridad, sección, sucursal, marca, texto) |
| Prioridad | No | Sí (sale de «¿Te impide trabajar?»: Alta; Problema: Media; Mejora: Baja) |
| Notas internas | No | Sí |
| Cambiar estado, prioridad o responsable | No | Sí |
| Capturas | La suya | Todas |
| Ajustes y avisos fallidos | No | Sí |

Estados: Nuevo → En revisión → En progreso → Resuelto, y Descartado. Resuelto y Descartado piden un comentario de cierre, que quien reporta ve. En el tablero, Resuelto muestra los últimos 30 días; Descartado solo aparece en Lista.

Cada ticket guarda la **marca** (`thecoffee` para los roles `franquiciado` y `tienda`, `holding` para el resto) y la **sucursal**. Si quien reporta tiene una sola sucursal, se usa esa. Si tiene varias, se toma la de la ruta de origen, siempre que le pertenezca. Si no aplica ninguna, el ticket queda sin sucursal («Oficina»).

## Base de datos (migración 104)

`supabase/migrations/20261207000104_soporte.sql`:

- **Tablas:** `soporte_tickets`, `soporte_comentarios` (con `interna`), `soporte_historial` (por trigger), `soporte_lecturas`, `soporte_ajustes` (una fila) y `soporte_avisos` (outbox).
- **RLS:** solo SELECT. Toda escritura pasa por funciones `security definer` con `search_path = public, pg_temp`.
  - De la app: `crear_ticket`, `comentar_ticket`, `cambiar_ticket` (con `revision` optimista), `marcar_ticket_leido`, `contar_soporte`, `tickets_visibles`, `hilo_ticket`, `personas_soporte`, `guardar_ajustes_soporte` y `reintentar_aviso_soporte`.
  - De la cola, solo para `service_role`: `soporte_tomar_avisos` y `soporte_resultado_aviso`.
- **Bucket `soporte`:** privado, 4 MB, solo imágenes. Cada usuario sube a `<user_id>/<uuid>.<ext>`. Lee su dueña y soporte. Las capturas se ven con URL firmada de 10 minutos.
- **Pruebas:** `tests/db/soporte.test.ts` (PGlite).

## Avisos por correo (n8n)

1. Al crear un ticket o comentar se encola un aviso por destinatario.
   - Ticket nuevo: avisa a los correos de Ajustes.
   - Comentario de quien reporta: avisa a soporte.
   - Las respuestas de soporte no mandan correo: quien reporta las ve en el portal (contador de «Ayuda»).
   - Las notas internas no avisan.
2. n8n corre **cada minuto** y llama `POST /thecoffee/api/soporte/avisos`.
   - Recibe hasta 10 avisos, ya marcados «enviando» sin duplicar (`FOR UPDATE SKIP LOCKED`).
   - Cada aviso trae `{ id, para, asunto, html, texto }`, con el HTML escapado.
3. Manda cada correo por SMTP desde `Help Desk <notificaciones@mx.thecoffee.jp>`.
4. Reporta cada resultado en `POST /thecoffee/api/soporte/avisos/resultado` con `{ id, ok, error? }`.
   - Si falló, se reintenta a los 10 min.
   - Al 5.º intento queda «fallido» y aparece en Ajustes con «Reintentar».
   - Un aviso que queda «enviando» más de 10 min vuelve a la cola.

Ambos endpoints exigen `x-api-key` igual a `SOPORTE_API_KEY` (mínimo 32 caracteres, comparada en tiempo constante). Responden 401 si la llave no coincide y 503 si falta la variable o la llave de servicio de Supabase. `proxy.ts` no se tocó: no bloquea rutas y cada handler se autentica solo.

### Puesta en marcha (cada paso con OK de Carlos)

1. Merge del PR. La integración de Supabase aplica la migración 104.
2. `SOPORTE_API_KEY`: la genera Claude en un archivo local, sin imprimirla en el chat. Carlos la pone en:
   - **Vercel** → proyecto del portal → Settings → Environment Variables (Production) y redeploy.
   - **n8n** → Credentials → *Header Auth* llamada **«Portal Help Desk»**: Name `x-api-key`, Value = la llave.
3. **n8n** → Credentials → *SMTP* llamada **«SMTP notificaciones»**: Gmail (`smtp.gmail.com`, puerto 465, SSL), usuario `sucursalespropias@mx.thecoffee.jp` (la cuenta real; `notificaciones@` es su alias «Enviar como», por eso el From sale como notificaciones@) y una contraseña de aplicación de esa cuenta. La captura Carlos. Es la misma cuenta que el SMTP de Supabase Auth (`docs/crm/44-CORREO-AUTENTICACION.md`).
4. Importar el flujo `n8n/soporte-thecoffee.json`. Llega **inactivo**; se activa con OK. En producción (n8n.thecoffeemexico.com) es el flujo `xz9S5nfW96Z3sr8Y`, creado y activado el 2026-12-07; es aparte del «Help Desk dodo-money» y no comparte cola ni credenciales con él.
   - Si se cambia, se regenera con `node scripts/n8n/generar-soporte.cjs`.
   - No guarda las ejecuciones exitosas, para no dejar copias de los correos.
5. Alta de Carlos, Sebastián Cervera y Cacho Marín en soporte, y ajustes.
6. Prueba: un ticket interno y uno externo, Nuevo → En progreso → Resuelto con comentario, revisando los correos. Después se descartan.

## Diferencias con DODO v1

- Soporte se define por el módulo `soporte` y no por `admin`.
- Los tickets llevan marca y sucursal (`company_id`), con filtros.
- Las notas internas entran en la v1.
- El tablero usa dnd-kit con teclado y anuncios en español, además de «Mover a».
- El correo lleva la liga `https://portal.thecoffeemexico.com/thecoffee/soporte/N`.
- El flujo de n8n se entrega como JSON importable, porque no hay API de n8n desde aquí.

## Para la v2 (agente)

El esquema ya lo permite sin romper la v1:

- `soporte_comentarios.autor_id` puede volverse nullable para el agente.
- `soporte_avisos.evento` es un check de texto: se le suma `escalado`.
- `soporte_ajustes` admite más columnas, por ejemplo para encender o apagar el agente.

Fuera de la v1: resumen diario, SLA, encuestas y Jira.
