# Recepción en el portal → Zoho (paquete y envío entregados)

Fecha: 2026-12-11. Diseño aprobado por el usuario el mismo día.

## Problema

COM-OV-05195 (Essentia, pedido `#CMS3395`) se entregó el 8-dic, pero Zoho la mostró "pendiente de envío" hasta que el
11-dic alguien capturó a mano PKG-04070 y el envío OV4100 (PICK UP, entregado 8-dic). La recepción que registra la
sucursal en el portal debe dejar la OV entregada en Zoho sin captura manual.

## Hallazgos

- La sucursal recibe en Franquiciatarios → Recepciones (`recibirPedido` → `franq_recibir` → `franq_recepciones`). Los
  pedidos vienen del sitio viejo (`pedidos`), con `shopify_order_number = "#CMS3395"`. Al 11-dic no había ninguna
  recepción registrada en el portal.
- Las OVs de sucursales las crea Shopify en Zoho: `reference_number = "CMS3395"`, cliente `SUCURSALES THE COFFEE-<SUCURSAL>`,
  `cf_sucursal`. `GET /salesorders?reference_number=CMS3395` filtra exacto.
- Paquetes y envíos tienen numeración automática (PKG-, OV), sin campos obligatorios; "PICK UP" es un método de envío
  configurado y la notificación de envío manual está apagada.
- En las 6 semanas previas, 91 de 93 OVs de sucursales ya estaban surtidas a mano: casi siempre solo falta "entregado" o
  nada.

## Diseño

1. **Cola** `com_zoho_entregas` (una fila por recepción, por trigger en la misma transacción). Solo service role escribe;
   Comercializadora lee. `com_zoho_entregas_tomar(n)` aparta filas con `for update skip locked` para que la llamada al
   momento y el cron nunca procesen la misma.
2. **Edge Function `zoho-entregas`** (`x-com-secreto`): por fila, busca la OV (una sola, no anulada, cliente de
   sucursal), relee su detalle y planea lo que falta: paquete (cantidad − empacado − cancelado, sin servicios), envío
   `PICK UP` con los paquetes sin envío, y marcar entregados los envíos abiertos. Cada corrida relee Zoho, así que un
   reintento después de una falla a medias no duplica.
3. **Parcial:** la OV queda completa entregada; las diferencias quedan en el portal y en la nota.
4. **Fallas:** reintento con espera creciente (15 min … 12 h), 6 intentos; luego `error`, correo único y aviso en Envíos.
   Omisiones (sin CMS, recepción de más de 30 días, OV duplicada, de otro cliente o anulada) no se reintentan; las que
   piden revisión se avisan igual.
5. **Seguridad de arranque:** modo simulación por omisión (`config.zoho_entregas.modo`), job creado inactivo, token propio
   `ZOHO_ENTREGAS_REFRESH_TOKEN`.

## Por verificar en la prueba controlada

- Permisos exactos del token para `/packages` y `/shipmentorders` en Zoho Books.
- Que marcar entregado sin cuerpo deje la fecha de entrega correcta, y que crear el envío en Zoho no dispare un surtido o
  correo en Shopify.
