# BI F3 · Rappi de Zoho

El BI toma el Rappi del portal de Rappi Partners desde que cada tienda lo tiene (casi todas desde el 2026-10-01). Antes
de esa fecha el POS no trae Rappi, así que el BI quedaba abajo de Zoho. Ejemplo: Ventura en abril de 2026 marcaba
$275,425 y 1,872 tickets contra $400,863 y 2,771 en Zoho. De los $125,438 de diferencia, $125,081 (899 pedidos) eran
Rappi; los $357 restantes son la comisión de tarjeta explicada abajo.

F3 carga ese Rappi desde «Looker Sucursales» de Zoho Analytics en `bi_lineas` con fuente `zoho_rappi`. La regla sin
doble conteo ya existía (docs/bi/01-BASE.md): en un día con `rappi_en_pos` el BI ignora el Rappi de Zoho.

## Piloto: Ventura (company 384 / Store ID 301), 2026-12-10

| Tramo del BI | Días | Pedidos Rappi | Filas de Zoho | Líneas del BI | Neto |
|---|---|---|---|---|---|
| 2025-10-27 … 2025-11-09 | 14 | 70 | 136 | 156 | $14,980.40 |
| 2026-04-01 … 2026-04-30 | 30 | 899 | 1,223 | 1,300 | $125,081.00 |
| 2026-08-03 … 2026-09-30 | 59 | 766 | 1,148 | 1,205 | $130,347.40 |

- **Cotejo:** los 103 días cuadran contra el total diario de Zoho en pedidos, neto (±$1) y productos.
- **Abril, BI contra Zoho:** 2,771 tickets y 4,646 productos, iguales. Venta neta $400,505.86 contra $400,863. Los
  −$357 (0.09 %) no son Rappi: en las ventas de mostrador con tarjeta y efectivo («Tablet» en Zoho) Zoho suma lo
  cobrado ($264,985.80) y el BI el neto de la API ($264,628.79; la comisión de la tarjeta sin contacto).
- **Clasificación:** todos los nombres de Rappi ya estaban en `bi_clasificacion_producto`. Ninguna línea quedó «Sin
  clasificar».

## Cómo se extrae

Zoho Analytics no tiene API conectada todavía (decisión D2 de docs/bi/04-PROPUESTA-MIGRACION.md). Para el piloto se
usó, con la sesión del usuario, una **Tabla de consulta nueva en vista previa sin guardar**, igual que en docs/bi/zoho.
En Zoho no se guarda ni se cambia nada.

La vista previa solo enseña 10 renglones. Por eso cada tramo sale en **una sola celda** con `GROUP_CONCAT`, y en la
misma consulta va `COUNT(*)` para comprobar que no se cortó:

```sql
SELECT COUNT(*) AS "n",
  GROUP_CONCAT(CONCAT(DATE(ls."Date"),'|',HOUR(ls."Date"),'|',ls."Order ID",'|',IFNULL(ls."Default Code",''),'|',
    IFNULL(ls."Product",''),'|',ls."Products",'|',ls."Net Amount (Local)",'|',ls."Payment Method")
    ORDER BY ls."Date", ls."Order ID" SEPARATOR '~') AS "filas"
FROM "Looker Sucursales" ls
WHERE ls."Store ID" = 301 AND ls."Place or Sale" = 'RAPPI'
  AND ls."Date" >= '2026-04-01' AND ls."Date" < '2026-05-01'
```

- **Formato de salida:** la celda trae las filas separadas por `~`. Antes de guardarla en el `.psv`, cada `~` se cambia
  por un salto de renglón, para quedar con una fila de Zoho por renglón: `fecha|hora|orden|codigo|producto|cantidad|neto|metodo`.
  En el piloto lo hizo el mismo script de la página antes de mandar el archivo.
  - Es lo que lee `lib/bi/rappi-zoho.ts`.
  - Una fila con cantidad n se parte en n líneas del BI, con el neto repartido y el redondeo en la última.
- **Tamaño:** una celda aguantó 17,854 renglones (463 KB), así que el tramo más grande (Rubén Darío, 4,391 filas) cabe
  en una sola consulta.
- **Control:** se pide aparte el total por día (pedidos, neto y productos) y se coteja contra lo que saldría al BI.
- **Columnas de Zoho:** todas las filas de Rappi vienen con «Status» = DELIVERED y «Payment Method» = RAPPI. No hay
  RAPPI TURBO en Zoho. «Default Code» suele venir vacío; entonces el código es el nombre, como en el POS.
- **Hora:** «Date» de Zoho está en **hora del centro** para todas las tiendas. Cotejado contra el portal en octubre de
  2026: Tijuana y Hermosillo salen una hora después de lo real y Cancún una antes; Ventura y Cd. Juárez coinciden. El
  cargador pasa cada fila a la zona de la tienda (`zona` de lib/sucursales/config.ts) con `aHorasTienda`, y la fecha
  puede cambiar cerca de medianoche. Por eso el cotejo contra el control se hace por día de Zoho, antes de convertir.
- **Hora 0 = sin hora:** del 2025-10 al 2026-09 no hay filas de la 1 a las 5 h, y las 2,231 de las 0 h (2,224
  órdenes, $300,111.50) son todas de Gelato Frappé Coffee. No son ventas de medianoche: la misma orden trae sus otros
  productos a su hora real. `aHorasTienda` les da la primera hora de su orden ese día. Si la orden no tiene otro
  producto, se quedan en su día de Zoho a las 0 h y no se corren de zona. Sin esto, en Tijuana y Hermosillo se iban
  al día anterior y partían 17 órdenes en dos días.
- **Filas sin producto:** 33 filas del 2025-10 al 2026-09 ($4,347.50) no traen código ni nombre. Zoho las cuenta, así
  que entran como «Sin nombre en Zoho» (quedan en «Sin clasificar»).
- **Neto vacío:** 3 filas de enero de 2026 (un pedido de Ciudad Granja) no traen neto. Se extraen con
  `IFNULL(…, 0)`: Zoho cuenta el ticket y sus productos.
- **Lo que Zoho no trae:**
  - Lo cobrado antes de comisión: en `zoho_rappi`, `importe_cent` = `importe_neto_cent` = «Net Amount (Local)».
  - El descuento: queda en 0.

## Cómo se guarda

```
npx.cmd tsx --conditions=react-server scripts/bi/rappi-zoho.ts --company 384 --archivo <psv> \
  --desde 2026-04-01 --hasta 2026-04-30           # vista previa: totales por día, no escribe
  ... --guardar                                   # escribe con bi_guardar_dia('zoho_rappi', …)
```

- Cada día del periodo se guarda, también los que no tienen Rappi (carga vacía). Así el BI sabe que ese día ya se
  revisó.
- Rechaza `--hasta` desde el primer pedido del portal de la tienda, porque desde ahí el Rappi viene del POS.
- Rechaza filas fuera del periodo, columnas de más o de menos, cantidades no enteras y métodos que no sean de Rappi.
- **Volver a correr es seguro:** `bi_guardar_dia` reemplaza el día completo, así que correrlo dos veces con el mismo
  archivo deja lo mismo (solo cambia la hora de lectura de la carga).

**Migración 151 (`bi_opciones`; antes 123, número que ya usa Sucursales):** el aviso «El Rappi de Zoho todavía no se carga» ya no cuenta un día que tenga su
carga `zoho_rappi`.
- La aplica la integración de Supabase al fusionar (docs/portal/MIGRACIONES-Y-DESPLIEGUE.md); no hay que pegarla a mano.
- **Mientras no se aplique**, el aviso sigue saliendo aunque el Rappi ya esté cargado. Las cifras ya se ven bien.

### Por lotes: `scripts/bi/rappi-zoho-lote.ts`

Varias tiendas a la vez. Lee un PSV con el Store ID delante de cada fila y el control diario de Zoho
(`storeId|fecha|pedidos|neto|productos`):

```
npx.cmd tsx --conditions=react-server scripts/bi/rappi-zoho-lote.ts --filas <psv> --control <psv> \
  --desde 2025-10-01 --hasta 2026-09-30 [--companias 545,613] [--guardar]
```

- **Cotejo primero:** cada tienda se coteja contra el control en todos sus días (pedidos y productos exactos, neto
  ±$1). Si un día no cuadra, esa tienda no se guarda.
- **Solo días completos:** guarda únicamente los días que el BI ya tiene del POS, sin Rappi en el POS y antes del
  portal. Los demás se saltan, porque el Rappi solo no es un día.
- **Extracción:** un mes de todas las tiendas cabe en una celda (hasta 29 mil filas y 1.9 MB). La consulta es la de
  arriba sin el filtro de tienda y con `ls."Store ID"` al frente.

## Carga de todas las tiendas, 2026-12-11

Primero se completó el POS del 2025-11 al 2026-09 con `corte.ts` (87 sucursales, sin fallas; febrero 8–28 y junio
8–14 se volvieron a cortar porque se había caído la red). Después se guardó el Rappi de Zoho con
`rappi-zoho-lote.ts`, del 2025-10-01 al 2026-09-30:

| | Días de tienda | Pedidos | Líneas | Neto |
|---|---|---|---|---|
| Guardado (`zoho_rappi`) | 29,108 (15,726 vacíos) | 129,854 | 202,605 | $21,377,572.00 |
| Saltado: octubre de 2025 sin POS en el BI | 557 | 1,925 | | ≈ $334,715 |

- **Cotejo diario antes de guardar:** 87 tiendas, ninguna rechazada.
- **Revisión después de guardar** (cuatro revisores independientes y un crítico):
  - Totales recalculados desde el archivo: cuadran en las 522 combinaciones de tienda y mes y en los 13,382 días con
    venta.
  - `bi_cargas.lineas` coincide con las líneas guardadas, y no falta ningún día pos sin Rappi anterior al portal.
  - Sin doble conteo: ningún día con `zoho_rappi` trae Rappi en el POS.
  - Ventura queda igual en los tres tramos del piloto.
  - Zona horaria confirmada pedido por pedido: Tijuana y Hermosillo −1 h; Bonampak y Puerto Cancún +1 h.
- **Hora 0 corregida** (ver «Cómo se extrae»): 17 órdenes de Tijuana y Hermosillo quedaban partidas en dos días. Se
  volvió a guardar y ya no queda ninguna. Quedan 1,223 líneas a las 0 h, de órdenes de solo Gelato sin otra hora.

**Rappi Turbo de julio a septiembre de 2026 (2026-12-29).** La primera carga solo trajo `Payment Method = RAPPI`. Se volvió a
extraer con `Place or Sale` en RAPPI y RAPPI TURBO, y se guardó con el mismo cargador (93 tiendas, 8,004 días, ninguna
rechazada): 52,292 pedidos y $9,508,859.60, contra 37,431 y $6,673,061.80 de antes. Turbo: $716,641 en julio, $1,085,669 en
agosto y $1,033,488 en septiembre. El mismo día se cargó el de octubre ($5,318) y diciembre de 2025
($129,684), en 5 sucursales. Con eso, de octubre de 2025 a septiembre de 2026 el Rappi del BI es igual al de Zoho.

**Lo que falta:**
- ~~Octubre de 2025~~: hecho el 2026-12-14. POS de las 87 sucursales sin fallas y Rappi de Zoho de 2,697 días de
  tienda (1,996 pedidos, 3,993 líneas, $349,603.50), igual al control de Zoho. Con eso el BI tiene POS y Rappi del
  2025-10-01 al 2026-09-30 completos: 31,755 cargas `zoho_rappi`.
- Del 2026-10 en adelante: los días anteriores al portal de cada tienda y las 9 tiendas sin portal (ver «Tiendas
  con Rappi y sin portal»). Sin ellos el aviso sigue saliendo.
- Paso 2 del plan: volver a cortar 681 y 795.

## Plan para las demás sucursales

> Los pasos 3 a 7 quedaron hechos con la carga del 2026-12-11 (arriba). El cruce y el anexo son del 2026-12-10, de
> antes de completar el POS.

Cruce del 2026-12-10 entre `bi_cargas` y el Rappi de Zoho por tienda y día:

| | Días de tienda | Pedidos Rappi | Filas de Zoho | Neto |
|---|---|---|---|---|
| Pendiente de cargar (sin portal y sin `zoho_rappi`) | 5,676 | 21,406 | 29,672 | $3,201,795 |
| … de esos, con Rappi en Zoho | 1,970 | 21,406 | 29,672 | $3,201,795 |
| … sin Rappi en Zoho (se guardan vacíos) | 3,706 | 0 | 0 | $0 |

El detalle por tienda está en el anexo.

### Pasos

1. **Migración 151:** la aplica la integración de Supabase al fusionar; comprobar que quedó registrada.
   - **Ojo al comprobarla:** el aviso cuenta todas las tiendas que el usuario puede ver, no solo las del filtro
     (`bi_opciones` no recibe la tienda). Con un usuario que ve todas, sigue saliendo mientras falte cualquier tienda.
   - Para comprobar Ventura sola: que `bi_cargas` no tenga días `pos` de 384 sin `rappi_en_pos` y sin su
     `zoho_rappi`, o abrir el BI con un usuario que solo vea Ventura.
2. **Volver a cortar dos tiendas con `corte.ts`**, no cargarlas de Zoho:
   - Guadalupe Zacatecas (681): 7 días, del 2026-11-08 al 2026-11-15.
   - San Felipe (795): 6 días, del 2026-11-21 al 2026-11-26.
   - Ya tenían portal de Rappi, pero su corte del POS se hizo antes de ligar la tienda y quedó con `rappi_en_pos = false`.
   - Siempre con `--companias`; sin él, `corte.ts` vuelve a cortar y escribe esos días de **todas** las tiendas:
     - `npx.cmd tsx --conditions=react-server scripts/sucursales/corte.ts --desde 2026-11-08 --hasta 2026-11-15 --companias 681`
     - `npx.cmd tsx --conditions=react-server scripts/sucursales/corte.ts --desde 2026-11-21 --hasta 2026-11-26 --companias 795`
3. **Lote 1: los tramos largos.**
   - Rubén Darío (532): 339 días, 4,391 filas.
   - Bonampak (583): 339 días, 2,072 filas.
   - Cd. Juárez (612): 339 días, 857 filas.
   - Polanco (545) y Tijuana (613): 103 días cada una, 1,396 y 1,148 filas.
   - Son las tiendas del cotejo de docs/bi/02-CARGA.md, así que hay contra qué comparar.
   - **Rubén Darío también tuvo Rappi por el POS** (RAPPI · CREDIT). Antes de guardarla, comprobar que ningún día
     queda contado dos veces. Ningún día anterior a su portal tiene `rappi_en_pos`, pero se revisa con el cotejo diario.
4. **Lote 2: abril de 2026 de las tiendas con Rappi en Zoho.** Son 43 tiendas y 19,776 filas; Patio Universidad
   agrega el 2026-10-01. Va una consulta por tienda, de la que tiene más filas a la que tiene menos.
5. **Lote 3: días sin Rappi en Zoho**, guardados vacíos.
   - Tiendas sin Rappi en Zoho: Aeropuerto Chiapas, Mayab, Roma Sur, Tepatitlán, Tulum, Valarte, Parque las Antenas y
     San Juan de los Lagos.
   - Días anteriores al primer Rappi de las tiendas que empezaron Rappi junto con el portal (p. ej. Garza Sada, Torre
     Visú, Uruguay 20).
   - **Sin esto el aviso nunca se apaga**, aunque no falte nada.
6. **Hora en tiendas fuera de la zona centro** (Tijuana, Cancún, Cd. Juárez, Hermosillo): en Ventura la hora de Zoho
   coincide con la del BI. En el lote 1, cotejar también por hora el Rappi de Tijuana contra el portal de octubre antes
   de guardar; si Zoho trae otra zona, corregirla en el cargador.
7. **Cotejo por lote.** BI contra Zoho por tienda y día, con pedidos y productos exactos, y neto ±$1 en el Rappi. Lo que
   no cuadre se documenta aquí con su causa antes del lote siguiente.

### Tiendas con Rappi y sin portal

Vía San Ángel Puebla (797) tiene Rappi en Zoho desde el 2026-12-05 y no está dada de alta en el portal. Mientras no se
dé de alta en `rappi_tiendas`, su Rappi solo existe en Zoho. Dos opciones:
- darla de alta en el portal (camino b de la propuesta), o
- cargar su Rappi de Zoho a diario.

Lo mismo pasará con cada apertura nueva hasta que entre al portal.

### Qué conviene automatizar antes del lote 2

- **Extracción sin navegador:** con una credencial de la API de Zoho Analytics (D2, alcance de solo lectura), un script
  hace la misma consulta por tienda y tramo, sin pasar por la sesión de nadie. Con eso los lotes 2 y 3 son una sola
  corrida.
- **Lote en `scripts/bi/rappi-zoho.ts`:** aceptar varias tiendas y tramos de un archivo, con el cotejo diario integrado.
  Así un lote no avanza si un día no cuadra.

## Anexo: pendiente por tienda (2026-12-10)

Solo días del BI sin portal de Rappi y sin `zoho_rappi`. «Días» son los días por cargar (con o sin Rappi). Ordenado
por filas de Zoho.

| Tienda | company / Store ID | Portal desde | Días | Días con Rappi | Pedidos | Filas | Neto | Nota |
|---|---|---|---|---|---|---|---|---|
| Ruben Dario | 532 / 455 | 2026-10-01 | 339 | 325 | 3,002 | 4,391 | $473,574 |  |
| Bonampak | 583 / 498 | 2026-10-01 | 339 | 224 | 1,376 | 2,072 | $236,547 |  |
| Polanco | 545 / 432 | 2026-10-01 | 103 | 94 | 905 | 1,396 | $164,800 |  |
| Los Arcos | 509 / 401 | 2026-10-01 | 30 | 30 | 899 | 1,172 | $117,386 |  |
| Tijuana | 613 / 482 | 2026-10-01 | 103 | 86 | 807 | 1,148 | $134,895 |  |
| Forum Tlaquepaque | 631 / 542 | 2026-10-01 | 30 | 30 | 900 | 1,104 | $108,660 |  |
| Chapultepec 67 | 515 / 408 | 2026-10-01 | 30 | 30 | 762 | 1,019 | $110,591 |  |
| Namora | 513 / 394 | 2026-10-01 | 30 | 30 | 741 | 1,008 | $104,859 |  |
| Essentia | 514 / 397 | 2026-10-01 | 30 | 30 | 753 | 948 | $99,175 |  |
| Durango | 632 / 547 | 2026-10-01 | 30 | 30 | 761 | 869 | $85,068 |  |
| Cd. Juárez | 612 / 477 | 2026-10-01 | 339 | 155 | 515 | 857 | $102,428 |  |
| Portales Norte | 506 / 387 | 2026-10-01 | 30 | 29 | 588 | 805 | $83,583 |  |
| Satelite | 606 / 478 | 2026-10-01 | 30 | 30 | 570 | 802 | $87,132 |  |
| Insurgentes | 611 / 490 | 2026-10-01 | 30 | 28 | 547 | 746 | $80,250 |  |
| Ciudad Granja | 477 / 382 | 2026-10-01 | 30 | 30 | 512 | 707 | $78,620 |  |
| Gran Plaza | 567 / 475 | 2026-10-01 | 30 | 29 | 508 | 684 | $69,280 |  |
| Colima | 553 / 468 | 2026-10-01 | 30 | 30 | 522 | 669 | $71,004 |  |
| La del Valle | 549 / 404 | 2026-10-01 | 30 | 30 | 467 | 667 | $73,678 |  |
| Hamburgo | 507 / 402 | 2026-10-01 | 30 | 30 | 488 | 653 | $70,178 |  |
| Distrito Independencia | 558 / 451 | 2026-10-01 | 30 | 30 | 515 | 602 | $59,060 |  |
| Ottawa | 518 / 428 | 2026-10-01 | 30 | 30 | 432 | 577 | $61,907 |  |
| Río Nazas | 550 / 424 | 2026-10-01 | 30 | 29 | 408 | 561 | $58,768 |  |
| Pasaje Parián | 460 / 354 | 2026-10-01 | 30 | 30 | 381 | 533 | $56,139 |  |
| Galerías Metepec | 520 / 420 | 2026-10-01 | 30 | 30 | 410 | 515 | $52,633 |  |
| Puerto Vallarta | 478 / 373 | 2026-10-01 | 30 | 30 | 403 | 512 | $52,885 |  |
| Colosio Aguascalientes | 551 / 433 | 2026-10-01 | 30 | 29 | 352 | 458 | $43,532 |  |
| Interlomas | 608 / 473 | 2026-10-01 | 30 | 30 | 292 | 432 | $47,966 |  |
| Legacy | 459 / 351 | 2026-10-01 | 30 | 30 | 295 | 401 | $48,398 |  |
| Plaza Carso | 546 / 453 | 2026-10-01 | 30 | 28 | 220 | 347 | $36,848 |  |
| Calle 47 Mérida | 601 / 452 | 2026-10-01 | 30 | 28 | 234 | 323 | $33,208 |  |
| Reforma | 670 / 556 | 2026-10-01 | 30 | 26 | 216 | 319 | $36,914 |  |
| Patio Universidad | 626 / 540 | 2026-10-02 | 31 | 29 | 229 | 317 | $33,238 |  |
| Aleden | 457 / 355 | 2026-10-01 | 30 | 29 | 216 | 306 | $36,057 |  |
| Tecnológico | 610 / 476 | 2026-10-01 | 30 | 29 | 220 | 294 | $31,136 |  |
| Samara | 625 / 539 | 2026-10-01 | 30 | 27 | 192 | 274 | $30,524 |  |
| Paseo MS | 615 / 525 | 2026-10-01 | 30 | 27 | 99 | 178 | $20,922 |  |
| Campanario | 547 / 438 | 2026-10-01 | 30 | 26 | 124 | 164 | $19,534 |  |
| The Arthouse Merida | 655 / 566 | 2026-10-01 | 30 | 13 | 91 | 143 | $16,582 |  |
| Santa Fe | 607 / 472 | 2026-10-01 | 30 | 26 | 104 | 140 | $15,641 |  |
| Pachuca | 616 / 529 | 2026-10-01 | 30 | 22 | 70 | 121 | $12,125 |  |
| Puerta Polanco | 642 / 555 | 2026-10-01 | 30 | 20 | 69 | 112 | $10,287 |  |
| Avándaro | 463 / 347 | 2026-10-01 | 30 | 19 | 46 | 87 | $11,644 |  |
| Zacatecas | 593 / 474 | 2026-10-01 | 30 | 13 | 59 | 74 | $6,908 |  |
| Puerto Vallarta Centro | 582 / 505 | 2026-10-01 | 30 | 15 | 33 | 56 | $5,981 |  |
| La Mexicana | 519 / 411 | 2026-10-01 | 30 | 9 | 21 | 35 | $3,605 |  |
| Vía San Ángel Puebla | 797 / 708 | — | 38 | 5 | 15 | 32 | $3,146 |  |
| Puerto Cancún | 552 / 466 | 2026-10-01 | 30 | 4 | 21 | 21 | $2,253 |  |
| Malecón Cancún | 644 / 557 | 2026-10-01 | 30 | 6 | 14 | 18 | $1,807 |  |
| Trendy San Luis | 718 / 574 | 2026-10-01 | 30 | 1 | 2 | 3 | $439 |  |
| Puerto Paraíso | 690 / 602 | 2026-11-22 | 391 | 0 | 0 | 0 | $0 |  |
| San Felipe | 795 / 702 | 2026-11-21 | 390 | 0 | 0 | 0 | $0 | Volver a cortar 6 días con portal |
| Plaza Toscana | 777 / 680 | 2026-11-19 | 388 | 0 | 0 | 0 | $0 |  |
| Guadalupe Zacatecas | 681 / 594 | 2026-11-08 | 377 | 0 | 0 | 0 | $0 | Volver a cortar 7 días con portal |
| Aeropuerto Chiapas | 781 / 496 | — | 101 | 0 | 0 | 0 | $0 |  |
| Mayab | 627 / 538 | — | 101 | 0 | 0 | 0 | $0 |  |
| Roma Sur | 469 / 363 | — | 101 | 0 | 0 | 0 | $0 |  |
| Tepatitlán | 508 / 399 | — | 101 | 0 | 0 | 0 | $0 |  |
| Tulum | 462 / 360 | — | 101 | 0 | 0 | 0 | $0 |  |
| Valarte | 584 / 504 | — | 101 | 0 | 0 | 0 | $0 |  |
| Durango Centro | 715 / 625 | 2026-12-07 | 97 | 0 | 0 | 0 | $0 |  |
| Garza Sada | 674 / 587 | 2026-10-23 | 52 | 0 | 0 | 0 | $0 |  |
| Uruguay 20 CDMX | 735 / 651 | 2026-10-22 | 51 | 0 | 0 | 0 | $0 |  |
| Costera Acapulco | 790 / 698 | 2026-12-01 | 41 | 0 | 0 | 0 | $0 |  |
| Torre Visú | 614 / 527 | 2026-10-11 | 40 | 0 | 0 | 0 | $0 |  |
| Parque las Antenas | 800 / 711 | — | 38 | 0 | 0 | 0 | $0 |  |
| San Juan de los Lagos | 778 / 685 | — | 38 | 0 | 0 | 0 | $0 |  |
| Uptown Juriquilla | 734 / 650 | 2026-10-09 | 38 | 0 | 0 | 0 | $0 |  |
| San Miguel de Allende | 466 / 379 | 2026-10-04 | 33 | 0 | 0 | 0 | $0 |  |
| Avila Camacho Veracruz | 705 / 612 | 2026-10-03 | 32 | 0 | 0 | 0 | $0 |  |
| Plaza Cantabria | 717 / 632 | 2026-10-03 | 32 | 0 | 0 | 0 | $0 |  |
| Andamar | 590 / 501 | 2026-10-01 | 30 | 0 | 0 | 0 | $0 |  |
| Constitución Colima | 721 / 638 | 2026-10-01 | 30 | 0 | 0 | 0 | $0 |  |
| Covalia | 763 / 619 | 2026-10-01 | 30 | 0 | 0 | 0 | $0 |  |
| Hermosillo | 664 / 561 | 2026-10-01 | 30 | 0 | 0 | 0 | $0 |  |
| Marina Vallarta | 771 / 675 | 2026-10-01 | 30 | 0 | 0 | 0 | $0 |  |
| Nuevo Leon CDMX | 719 / 634 | 2026-10-01 | 30 | 0 | 0 | 0 | $0 |  |
| Oaxaca | 645 / 558 | 2026-10-01 | 30 | 0 | 0 | 0 | $0 |  |
| Patio Santa Fe | 643 / 554 | 2026-10-01 | 30 | 0 | 0 | 0 | $0 |  |
| Patio Toluca | 646 / 560 | 2026-10-01 | 30 | 0 | 0 | 0 | $0 |  |
| Plaza Cumbres | 716 / 629 | 2026-10-01 | 30 | 0 | 0 | 0 | $0 |  |
| Plaza Norte | 733 / 649 | 2026-10-01 | 30 | 0 | 0 | 0 | $0 |  |
| Puebla Centro Histórico | 761 / 617 | 2026-10-01 | 30 | 0 | 0 | 0 | $0 |  |
| Puente Churubusco CDMX | 770 / 676 | 2026-10-01 | 30 | 0 | 0 | 0 | $0 |  |
| Scala Huayacan | 679 / 593 | 2026-10-01 | 30 | 0 | 0 | 0 | $0 |  |
| Tampico 33 CDMX | 754 / 662 | 2026-10-01 | 30 | 0 | 0 | 0 | $0 |  |
| Townsquare Metepec | 743 / 618 | 2026-10-01 | 30 | 0 | 0 | 0 | $0 |  |
