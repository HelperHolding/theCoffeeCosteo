# 15 · Integración nacional: todas las sucursales de la API

Fecha: 2026-11-03. Carlo pidió integrar todas las sucursales de la API The Coffee (Brasil) con su Rappi, de 10 en 10 y
con la misma información que ya tiene una sucursal. Al terminar, se agrega un tablero global de México en Sucursales.

**Reparto entre chats:**

- **«Módulo Sucursales» (este):** da de alta cada lote del POS en `lib/sucursales/config.ts` y propone los accesos.
- **«n8n thecoffee»:** agrega el Rappi de cada lote:
  - tiendas normal y Turbo;
  - alta en `rappi_tiendas`;
  - lector e historial;
  - al final, `rappiPortal` en la configuración.

Cada escritura en producción y cada merge llevan el OK de Carlo.

## Inventario (2026-11-03, solo lectura)

Medido con `scripts/sucursales/inventario-api.ts`. Para cada sucursal de la API trae su tienda del CRM (por número
Jestor), su actividad y sus accesos.

- `/company/list/all` tiene **125** sucursales (eran 119 el 22 de octubre).
- **79** vendieron del 27 de octubre al 2 de noviembre. **13** ya están en el portal. **Faltan 66.**
- **46** no tienen pedidos en esa semana:
  - dos son de prueba: «Station TTG (Solo empleados)» y «The Coffee DEV Mexico»;
  - las demás están por abrir o no operan;
  - 37 de ellas no tienen tienda en el CRM.

  Se revisan cuando empiecen a vender.

- Solo Rubén Darío recibe Rappi por la API del POS.

## Lotes

Agrupados por zona y por qué tan lista está su información. Los lotes 1 a 4 están en hora del centro.

| Lote | Sucursales (company_id)                                                                                                                                                                                                                          | Pedidos en la semana | Venta en la semana |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------: | -----------------: |
| 1    | Ciudad de México (I): La Mexicana (519), Plaza Carso (546), Polanco (545), Roma Sur (469), Reforma (670), Pasaje Parián (460), Patio Universidad (626), Santa Fe (607), Hamburgo (507), Plaza Samara (625)                                       |                6,161 |           $837,678 |
| 2    | Ciudad de México (II) y Toluca: Puerta Polanco (642), Interlomas (608), Satélite (606), Portales Norte (506), Río Nazas (550), Insurgentes (611), La del Valle (549), Tecnológico (610), Patio Santa Fe (643), Patio Toluca (646)                |                3,274 |           $448,467 |
| 3    | Centro y Bajío: Galerías Metepec (520), Townsquare (743), Avándaro (463), Colosio Pachuca (616), Centro Histórico Puebla (761), Los Arcos (509), UpTown Juriquilla (734), San Miguel de Allende Canal 16 (466), Torre Visu (614), Paseo MS (615) |                3,350 |           $556,036 |
| 4    | Centro-norte y occidente: Colosio Aguascalientes (551), Garza Sada (674), Zacatecas (593), Trendy San Luis (718), Covalia (763), Tepatitlán (508), Constitución (721), Colima (553), Centro Puerto Vallarta (582), Versalles (478)               |                3,234 |           $515,978 |
| 5    | Golfo, sur y norte: Fluvial (584), Ávila Camacho Veracruz (705), Andamar (590), Oaxaca (645), Aeropuerto Chiapas (781), Durango (632), Distrito Independencia (558), Tijuana (613), Andenes Hermosillo (664)                                     |                3,346 |           $546,339 |
| 6    | Sureste: Puerto Cancún (552), Scala Huayacan (679), Malecón Cancún (644), Tulum (462), Mayab (627), Calle 47 (601), Arthouse Mérida (655)                                                                                                        |                2,830 |           $416,402 |
| 7    | Sin tienda en el CRM: Plaza Cantabria (717), Plaza Norte (733), El Campanario (547), Tampico 33 (754), Nuevo León (719), Durango Centro (715), Marina Vallarta (771), Uruguay 20 (735), Plaza Cumbres (716), Puente Churubusco (770)             |                3,449 |           $555,598 |

- **Zonas horarias distintas:**
  - lote 5: Tijuana (`America/Tijuana`, con horario de verano de EE. UU.), Hermosillo (`America/Hermosillo`), Torreón y
    Durango (`America/Monterrey`);
  - lote 6: Cancún y Tulum (`America/Cancun`), Mérida (`America/Merida`).

  Cada zona se confirma con el horario de sus pedidos.

- **Lote 7:** su `lookerStoreId` no está en ninguna tienda del CRM. La identidad se confirma con Carlo, o se agregan
  al CRM, antes de darlas de alta.
- **Por revisar antes del lote 2:** el CRM pone a Patio Toluca y a Tecnológico en «Ciudad de México».

## Pasos por lote

1. **Validación, en solo lectura,** con `scripts/sucursales/validar-sucursal.ts` y un día cerrado:
   - identidad: API = CRM;
   - venta = suma por productos;
   - horario posible en su zona.
2. **Alta en `config.ts`** (PR; merge con OK de Carlo). Entra con el POS (Mostrador y App). Sin accesos, nadie la ve.
3. **Accesos** (`perfil_sucursales`), con el OK de Carlo sobre quién la ve.
4. **Rappi**, por el chat «n8n thecoffee»: tiendas, alta, lector, historial y `rappiPortal`.
5. **Verificación en producción:** Directorio, Ventas, Costeo, Consumo y Rappi.

## Lote 1: validación con el 2 de noviembre

Todas en `America/Mexico_City`, `local-etiquetada-z`. Ninguna recibe Rappi por el POS.

| Sucursal          | company_id | Jestor | CRM                     | Pedidos |      Venta | Venta = productos | Horario |
| ----------------- | ---------: | -----: | ----------------------- | ------: | ---------: | ----------------- | ------- |
| La Mexicana       |        519 |    411 | La Mexicana - 411       |     205 | $34,292.90 | exacta            | 7–20 h  |
| Plaza Carso       |        546 |    453 | Plaza Carso - 453       |      67 |  $8,155.40 | exacta            | 7–19 h  |
| Polanco           |        545 |    432 | Polanco - 432           |      72 | $10,129.12 | 2 ¢ de redondeo   | 7–20 h  |
| Roma Sur          |        469 |    363 | Roma Sur - 363          |      93 | $11,605.00 | exacta            | 7–20 h  |
| Reforma           |        670 |    556 | Reforma - 556           |      61 | $10,040.50 | exacta            | 6–20 h  |
| Pasaje Parián     |        460 |    354 | Pasaje Parián- 354      |     126 | $19,468.10 | exacta            | 7–20 h  |
| Patio Universidad |        626 |    540 | Patio Universidad - 540 |      86 | $12,928.01 | 1 ¢ de redondeo   | 7–20 h  |
| Santa Fe          |        607 |    472 | Santa Fe - 472          |      83 | $11,918.00 | exacta            | 7–20 h  |
| Hamburgo          |        507 |    402 | Hamburgo - 402          |      89 | $11,575.00 | exacta            | 7–20 h  |
| Plaza Samara      |        625 |    539 | Samara - 539            |      48 |  $6,218.50 | exacta            | 7–20 h  |

El redondeo de 1–2 ¢ es del proveedor, como en Chapu 67 (doc 13).

## Tablero global de México (propuesta)

Un tablero de ventas como el de cada sucursal, pero con todas sumadas. Muestra:

- **Hoy:** venta, pedidos y ticket contra el mismo día de la semana pasada a la misma hora, y la mezcla Mostrador, App
  y Rappi;
- **Sucursales:** las que más y menos venden, agrupadas por ciudad;
- **Tendencia** por semana;
- **Productos** más vendidos.

Cada usuario ve la suma de las sucursales a las que tiene acceso. Con todas, es México.

**Por qué necesita un resumen guardado.** Medido hoy a las 17:00: leer solo «hoy» de las 79 sucursales activas tarda
**16.5 s** (3,341 pedidos, 4 lecturas a la vez, como el portal). Sumar el mismo día de la semana pasada y 12 semanas
de tendencia desde la API tardaría minutos en cada carga.

**Propuesta:**

- **Una tabla de resumen:** por sucursal, día, hora y origen (pedidos, venta, unidades), más los productos por día.
  Solo totales, nunca pedidos ni datos de clientes.
- **Un corte cada 10 minutos** de «hoy» y el cierre de los últimos días en la madrugada. Usa las mismas reglas que la
  página de cada sucursal (POS y Rappi del portal).
- **El tablero lee solo esa tabla:** carga al instante y dice cuándo fue el último corte.

Lleva migración (respaldo, ensayo con ROLLBACK y OK de Carlo) y un disparador cada 10 minutos.

## Lote 2: validación con el 2 de noviembre

Todas en `America/Mexico_City`, `local-etiquetada-z`; ninguna recibe Rappi por el POS. Interlomas y Satélite van en la
zona metropolitana de la Ciudad de México. Tecnológico (Metepec) y Patio Toluca van en «Toluca», aunque el CRM las pone
en «Ciudad de México».

| Sucursal       | company_id | Jestor | Pedidos |      Venta | Venta = productos | Horario |
| -------------- | ---------: | -----: | ------: | ---------: | ----------------- | ------- |
| Puerta Polanco |        642 |    555 |      64 |  $6,996.00 | exacta            | 7–16 h  |
| Interlomas     |        608 |    473 |      73 |  $8,695.80 | exacta            | 7–20 h  |
| Satélite       |        606 |    478 |      61 | $11,499.00 | exacta            | 7–19 h  |
| Portales Norte |        506 |    387 |      43 |  $8,317.50 | exacta            | 9–21 h  |
| Río Nazas      |        550 |    424 |      54 |  $8,385.00 | exacta            | 7–19 h  |
| Insurgentes    |        611 |    490 |      35 |  $4,731.40 | exacta            | 8–20 h  |
| La del Valle   |        549 |    404 |      44 |  $6,846.60 | exacta            | 8–20 h  |
| Tecnológico    |        610 |    476 |      30 |  $4,209.01 | 1 ¢ de redondeo   | 9–20 h  |
| Patio Santa Fe |        643 |    554 |      14 |  $2,679.00 | exacta            | 8–20 h  |
| Patio Toluca   |        646 |    560 |      19 |  $2,264.70 | exacta            | 8–19 h  |

Puerta Polanco cierra a distinta hora según el día (16 h el 2-nov, 17 h el 30-oct, 20 h el 28-oct); su horario es
siempre posible en la Ciudad de México.

## Lotes 3 a 6: validación con el 2 de noviembre

Las 36 sucursales pasaron la validación (identidad API = CRM, venta = productos, horario en su zona). Detalle por
sucursal en los comentarios de `lib/sucursales/config.ts`.

- **Redondeo del proveedor** (1 ¢ por pedido con descuento):
  - Los Arcos, Centro Puerto Vallarta, Ávila Camacho, Andamar y Scala Huayacan, con 1 ¢;
  - Puerto Cancún, con 3 ¢.
- **Horarios propios:**
  - Aeropuerto Chiapas abre a las 4 h;
  - Andamar abre a las 10 h (plaza);
  - Tulum, Mayab y Andenes Hermosillo vendieron poco el 2 de noviembre. El 28 y el 30 de octubre vendieron normal:
    Tulum de 7 a 18 h, Mayab de 6 a 20 h y Hermosillo de 8 a 20 h. Mayab no abrió el domingo 1.
- **Ciudades:**
  - Andamar está en Boca del Río aunque el CRM diga «Córdoba», así que va en «Veracruz» con Ávila Camacho;
  - Galerías Metepec y Townsquare van en «Toluca».
- **Zonas, comprobadas con el último pedido del 3 de noviembre contra la hora local:**
  - Cancún y Tulum: `America/Cancun`;
  - Mérida: `America/Merida`;
  - Durango y Torreón: `America/Monterrey`;
  - Hermosillo: `America/Hermosillo`.

## Cd. Juárez y Tijuana: el POS no cambió de horario el 1 de noviembre

EE. UU. dejó el horario de verano el domingo 1 de noviembre. Ciudad Juárez y Tijuana lo siguen, pero el POS no:

| Sucursal         | Hora local el 3-nov | Último pedido del 3-nov | Apertura antes del 1-nov | Apertura desde el 1-nov |
| ---------------- | ------------------- | ----------------------- | ------------------------ | ----------------------- |
| Cd. Juárez (612) | 17:05               | 17:25                   | 7:36–8:01                | 8:35–8:45               |
| Tijuana (613)    | 16:04               | 16:47                   | 8:46–9:45                | 9:13–9:24               |

Los tickets quedan en la hora de verano todo el año: UTC−6 en Juárez y UTC−7 en Tijuana. Por eso las dos se
configuran con ese desfase fijo (`Etc/GMT+6` y `Etc/GMT+7`), que coincide con sus pedidos en cualquier temporada.

- **En verano**, el día y la hora del portal son los locales.
- **En invierno**, van una hora adelante de la hora local, igual que los tickets: por ejemplo, «hoy» cambia a las 23 h
  locales.

Antes de esto, Cd. Juárez estaba en `America/Ciudad_Juarez`: desde el 1 de noviembre su «ahora» quedaba una hora
atrás de sus pedidos. Falta confirmarlo con el proveedor.

## Lote 7: identidad y validación

En el CRM las 10 sí existen, pero con el campo «número Jestor» vacío. El número viene en el nombre («Plaza Cantabria -
632») y coincide con el `lookerStoreId` de la API en 9 de ellas.

- **El Campanario (547):** la API dice 438 y el CRM «El Campanario - 348», también en su campo. Parecen dígitos
  invertidos, y ninguna otra sucursal de la API usa 348. Se usa el de la API; falta corregir el CRM.
- **Validadas con el 2 de noviembre**; Plaza Norte con 1 ¢ de redondeo.
- **Zonas:**
  - Plaza Cantabria es de Ciudad Juárez y va con UTC−6 fijo, como 612. El 3 de noviembre su último pedido fue a las
    18:00 cuando en Juárez eran las 17:10;
  - Plaza Cumbres, de la ciudad de Chihuahua, coincide con `America/Chihuahua`;
  - Durango Centro va con `America/Monterrey`.

Con el lote 7 quedan configuradas las **79 sucursales** que vendieron entre el 27 de octubre y el 2 de noviembre.

**Pendiente en el CRM:** llenar el número Jestor de esas 10 tiendas y corregir el de El Campanario. Es un cambio de datos
del CRM, con OK de Carlo.

## Lote 8: las 4 que Zoho ya cuenta (2026-11-20)

El cotejo del 19 de noviembre contra Zoho dio −$54,163 y −335 tickets en el portal. Esa diferencia era de 4
sucursales que Zoho ya cuenta y el portal no tenía configuradas.

De las 48 sucursales de `/company/list/all` sin configurar, solo estas 4 vendieron del 13 al 19 de noviembre. San Juan
de los Lagos (778) tuvo 10 pedidos y Vía San Ángel Puebla (797) uno; se revisan cuando vendan en forma.

| Sucursal (company_id / Jestor) | Ciudad | Zona | 19-nov (API) | Zoho 19-nov |
| --- | --- | --- | --- | --- |
| Guadalupe Zacatecas (681 / 594) | Zacatecas | hora del centro | 89 pedidos · $14,873.00 | 90 · $14,985 |
| Plaza Toscana (777 / 680) | Querétaro | hora del centro | 101 · $16,219.00 | 103 · $16,630 |
| Puerto Paraíso (690 / 602) | Los Cabos | `America/Mazatlan` | 89 · $14,504.50 | 89 · $14,504 |
| San Felipe (795 / 702) | Chihuahua | `America/Chihuahua` | 53 · $8,058.40 | 53 · $8,044 |

- **Validación** con `scripts/sucursales/validar-sucursal.ts` y el 19 de noviembre: las 4 son APTAS. La venta es igual
  a la suma por productos (0 ¢ de diferencia) y el horario es posible en su zona.
- **Puerto Paraíso:** el último pedido del 20 de noviembre fue a las 10:31, cuando eran las 10:37 en Mazatlán.
- **Ciudad de Plaza Toscana:** la confirmó Sebastián.
- **Rappi:** entran solo con el POS; su Rappi del portal va en el paso 4.
- **Diferencias pequeñas con Zoho** en Toscana y Guadalupe (1 a 2 tickets): probablemente es el Rappi que Zoho importa.

**Después del merge, en el SQL Editor:**

1. Accesos para quien hoy ve las 79 sucursales (vista nacional). Primero la vista previa; luego el `insert`:

   ```sql
   with nacionales as (
     select user_id from public.perfil_sucursales group by user_id having count(*) >= 79
   )
   select p.nombre, p.rol, u.email
   from nacionales n join public.perfiles p using (user_id) join auth.users u on u.id = n.user_id;
   ```

   ```sql
   with nacionales as (
     select user_id from public.perfil_sucursales group by user_id having count(*) >= 79
   )
   insert into public.perfil_sucursales (user_id, company_id)
   select n.user_id, c.company_id
   from nacionales n cross join (values (681), (777), (690), (795)) c(company_id)
   on conflict do nothing;
   ```

2. **BI:** el siguiente corte da de alta las 4 en `bi_tiendas` como «Franquicia», sin franquiciatario ni apertura
   (`asegurarTiendasBi`). Zoho también las lista en Franquicia. Falta llenar el franquiciatario y la fecha de apertura,
   que usan los filtros «Franquiciatario» y «Años Operando».

3. **Historial del BI** desde el 27 de octubre de 2025. El script escribe con la conexión de la base:

   ```
   npx.cmd tsx --conditions=react-server scripts/sucursales/corte.ts --companias 681,777,690,795 --desde 2025-10-27 --hasta <ayer>
   ```

## Alta: Costera Acapulco (2026-11-26)

Mathias avisó que la tienda nueva ya aparece en Looker. En la API The Coffee ya existe y vende desde el 25 de
noviembre.

| Sucursal (company_id / Jestor) | Ciudad | Zona | 25-nov (API) | 26-nov hasta las 15:57 |
| --- | --- | --- | --- | --- |
| Costera Acapulco (790 / 698) | Acapulco | hora del centro | 2 pedidos · $164.15 (app) | 2 · $359.55 (mostrador y app) |

- **Identidad:**
  - API: «The Coffee Costera Acapulco», con lookerStoreId 698.
  - CRM: «Costera Acapulco - 698», en Av. Costera Miguel Alemán 1506, Magallanes. El número viene en el nombre y el
    campo Jestor está vacío, como en el lote 7.
- **Validación** con `scripts/sucursales/validar-sucursal.ts` y el 25 de noviembre:
  - venta = suma por productos (0 ¢);
  - horario posible en hora del centro: Guerrero no cambia de hora y no hubo pedidos después de la hora actual.
  - El validador avisa «primer pedido a las 11h (atípico)» porque son sus primeros días y casi no vende todavía. No es
    un problema de horario.
- **Tablero:** Acapulco ya estaba en el mapa (Guerrero).
- **Rappi:** no tiene tienda en `rappi_tiendas`. Entra solo con el POS; su Rappi del portal se prende cuando su tienda
  aparezca en la cuenta del portal.

**Después del merge, en el SQL Editor:**

1. Accesos para quien hoy ve las 83 sucursales (9 usuarios, la vista nacional). Primero la vista previa; luego el
   `insert`:

   ```sql
   with nacionales as (
     select user_id from public.perfil_sucursales group by user_id having count(*) >= 83
   )
   select p.nombre, p.rol, u.email
   from nacionales n join public.perfiles p using (user_id) join auth.users u on u.id = n.user_id;
   ```

   ```sql
   with nacionales as (
     select user_id from public.perfil_sucursales group by user_id having count(*) >= 83
   )
   insert into public.perfil_sucursales (user_id, company_id)
   select n.user_id, 790 from nacionales n
   on conflict do nothing;
   ```

2. **BI:** el siguiente corte la da de alta en `bi_tiendas` como «Franquicia» (`asegurarTiendasBi`). Faltan su
   franquiciatario y su fecha de apertura.

3. **Historial del BI:** no hace falta, porque sus pedidos empiezan el 25 de noviembre. Si el corte de esa noche no
   la tomó:

   ```
   npx.cmd tsx --conditions=react-server scripts/sucursales/corte.ts --companias 790 --desde 2026-11-25 --hasta <ayer>
   ```

## Altas de diciembre: las que ya venden (2026-12-09)

La carga automática de metas de Zoho (#270) encontró 11 sucursales con meta y sin tienda en el BI. Carlos pidió dar de
alta solo las que ya venden.

- **San Felipe CUU** ya estaba dada de alta como «San Felipe» (795). Ahora `lib/bi/metas.ts` tiene un alias para que reciba su
  meta.
- **Solo 3 de las otras 10 venden**, según la API, del 9 de noviembre al 9 de diciembre:

| Sucursal (company_id / Jestor) | Ciudad | Desde | Pedidos 30 días | 8-dic (validación) |
| --- | --- | --- | --- | --- |
| San Juan de los Lagos (778 / 685) | San Juan de los Lagos (Jalisco) | 17-nov | 947 · ≈$148,171 | 28 · $2,868.00 · APTA |
| Vía San Ángel Puebla (797 / 708) | Puebla | 17-nov | 1,263 · ≈$189,297 | 71 · $11,884.00 · APTA |
| Parque las Antenas (800 / 711) | Ciudad de México (Iztapalapa) | 1-dic | 317 · ≈$62,849 | 26 · $4,519.32 · REVISAR¹ |

¹ La única alerta es «primer pedido a las 10h (atípico)»: la tienda abre a esa hora. La venta es igual a la suma por
productos (0 ¢).

- **Sin pedidos en 30 días** (se dan de alta cuando vendan): Campestre Morelia (814; alta el 28-dic), Kauma Cumbres MTY (805), Mercado
  Romina (843), Montes Urales CDMX (847), Paseo Tabasco (823), Plaza Sania GDL (808), Sonata Puebla (802).
- **Identidad:** coincide con el CRM: «San Juan de los Lagos - 685», «Via San Angel Puebla - 708» y «Parque las Antenas
  -711».
- **Rappi:** entran solo con el POS.
- **Tablero:** San Juan de los Lagos se agregó al mapa (Jalisco).
- **Accesos:** los mismos que en Costera Acapulco, para quien ve todas (`having count(*) >= 84`), con 778, 797 y 800.
- **BI y metas:** el corte de la noche las da de alta en `bi_tiendas` y, desde el día siguiente, el cron de metas
  carga y reparte su meta de diciembre.

## Plaza Sania GDL (2026-12-17)

Abre el 17 de diciembre. Es la primera de Guadalajara que **no es de las propias**: es una franquicia de Jorge
Montelongo.

- **Identidad.** En la API es «The Coffee Plaza Sania GDL» (company 808, lookerStoreId 722). En el sitio viejo es la
  apertura 722 «Plaza Sania GDL» y en Zoho se llama igual. Todavía no tiene tienda en el CRM.
- **Su día de apertura:** 23 pedidos y $2,769 brutos hasta las 11:04, según el inventario de la API.
- **Validación** con `scripts/sucursales/validar-sucursal.ts` y el 17 de diciembre (día cerrado, `America/Mexico_City`):
  **APTA**. 86 pedidos por $11,094.00, ticket de $129. La venta es igual a la suma por productos (0 ¢ de diferencia).
  Los pedidos van de las 8 a las 20 h, todos de mostrador (82 con tarjeta y 4 en efectivo), sin alertas.
  - En producción, `sucursales_resumen_dia` del 17 da lo mismo (86 · $11,094.00) y `sucursales_ciudades` tiene las 12
    de Guadalajara con 808 (lectura del 18-dic).
  - El #324 se mergeó el 17-dic antes de esta validación, a pedido de Carlos, como demostración.
- **En la plataforma.** Se dio de alta con `delPos('Guadalajara')`, solo con el POS, y queda en el Tablero Guadalajara por su
  ciudad y por el renglón de `sucursales_ciudades` (migración 131). Su punto en el mapa es el centro de la plaza en OSM.
  - En `bi_tiendas` entra como «Franquicia» por el corte, y así se queda: no va al filtro «Sucursales Propias».
  - Mientras no tenga costos propios, su costeo usa la base de precios de la ciudad (Essentia, migración 112).
- **Accesos.** No se le da al franquiciatario del grupo GDL. Sus cuentas propias de Franquiciatarios (franquiciatario,
  gerente y baristas) se crean aparte. Las cuentas que ven todas reciben 808 con la consulta de siempre, ahora con
  `having count(*) >= 87`.
- **Cuentas de Franquiciatarios:** se crean con `scripts/franquiciatarios/invitar-cuentas.ts <personas.json> --company 808`.
  - La lista de personas es un JSON local, fuera del repositorio.
  - Sin `--aplicar` solo muestra el plan.
  - Cada persona recibe la invitación y elige su contraseña.
  - Con `--aplicar` se detiene si 808 todavía no está en main.
  - Rechaza las cuentas que ven o vieron otras sucursales, las cuentas internas y las que tienen otros módulos o el
    módulo en otro nivel.
- **Rappi:** sin tiendas en el portal el 17-dic. Desde el 21-dic tiene tienda MX1930507040 (ver «Aperturas del 17 y 18
  de diciembre»).
- **Otras aperturas en la API sin alta** (inventario del 10 al 17 de diciembre): solo Kauma Cumbres MTY (805) tiene un
  pedido (de prueba, el 15-dic). Las demás no tienen ni un pedido y se dan de alta cuando vendan:
  - Guadalajara: Niños Héroes (826), Country (838), Clouthier (841) y Urban Center (848);
  - resto de Jalisco: Plaza Vertika Cd. Guzmán (803) y Malecón Ocotlán (824);
  - las de la lista anterior (802, 814, 823, 843, 847) y otras 29, más dos internas (Station TTG 539 y DEV 592).

## Aperturas del 17 y 18 de diciembre (2026-12-18)

Carlos las pidió el 18-dic: empiezan a vender y ya están dadas de alta en nuestro Partner de Rappi. Las tres entran con
el POS y con Rappi del portal (ver abajo). Ninguna tiene tienda en el CRM. Sus nombres son los del sitio viejo, que
enlazan sus pedidos de la Comercializadora.

| Sucursal (company / lookerStoreId) | Ciudad | Zona | Día validado | Resultado |
| --- | --- | --- | --- | --- |
| Kauma Cumbres MTY (805 / 719) | Monterrey | `America/Monterrey` | 17-dic, cerrado | 48 pedidos · $10,308.00 · 0 ¢ |
| Mercado Romina (843 / 752) | Villahermosa (Tabasco) | hora del centro | 17-dic, cerrado | 43 · $6,606.00 · 0 ¢ |
| Sonata Puebla (802 / 715) | Puebla | hora del centro | 18-dic, hasta las 12 h | 22 · $3,218.00 · 0 ¢ |

- **Validación** con `scripts/sucursales/validar-sucursal.ts`. La venta es igual a la suma por productos en las tres.
  - El validador dice «REVISAR» solo por el horario del primer día. Kauma vendió el 17 de las 18 a las 21 h. Romina
    vendió el 17 de las 20 a las 23 h, y la inauguración siguió hasta la 1 h del 18 (esos pedidos cuentan en el 18).
    El 18, Romina abrió a las 11 h. Sonata abrió el 18 a las 11 h.
  - Kauma tiene un pedido de prueba el 15-dic ($54), antes de abrir. El corte diario de 8 días lo va a guardar en el
    historial y en el BI. Se acepta; si se quiere quitar, se borra a mano después del primer corte.
- **Sonata:** en la API es «The Coffee Sonata», con lookerStoreId 715. Antes se llamaba «The Coffee Parque las Antenas»,
  igual que la 800 (doc 02). En el sitio viejo es la apertura 714 «Sonata Puebla» y no existe una apertura 715. Por eso
  su config trae `aperturaLegado: 714`, y sus pedidos de la Comercializadora se leen de la 714 con el mismo candado de
  nombre.
- **No confundir** con Paseo Tabasco (823 / 733) ni con Plaza San Agustín MTY (825 / 735): todavía no tienen pedidos.
- **Rappi del portal (21-dic):** Rappi ligó las cuatro aperturas, Sania incluida, a nuestra cuenta de Partners. Todas
  son de la marca The Coffee (575472), canal normal y sin Turbo. n8n thecoffee da de alta sus tiendas en
  `rappi_tiendas` con la migración 132 (PR #329); este PR les prende `conPortal`.

  | Sucursal | Tienda de Rappi | Primer pedido |
  | --- | --- | --- |
  | Plaza Sania GDL (808) | MX1930507040 «The Coffee Sania» | 19-dic |
  | Kauma Cumbres MTY (805) | MX1930510938 «The Coffee - Kauma Cumbres» | ninguno al 21-dic |
  | Mercado Romina (843) | MX1930510865 «The Coffee Mercado Romina» | 18-dic |
  | Sonata Puebla (802) | MX1930508887 «The Coffee Sonata» | 20-dic |

  - **Orden:** primero el merge del #329 y la 132 en producción, y RAPPI_TIENDAS en el servidor del lector. Luego se
    repone el historial desde el 18-dic. Después va este PR y el recorte del Tablero (`scripts/sucursales/corte.ts
    --companias 808,805,843,802` desde el 18-dic), cuadrado contra `rappi_pedidos`.
  - Paseo Tabasco (823, MX1930511182) y Guadalupe Inn (MX1930510458) ya aparecen en la cuenta, pero sin pedidos. Se dan
    de alta cuando vendan.
- **Accesos (hecho el 21-dic, con OK de Carlos):** las 12 cuentas que veían todas pasaron de 87 a 91 sucursales, Sania
  incluida.

## Paseo Tabasco (2026-12-22)

Abre el 22-dic (pedido de Carlos). Es la segunda de Villahermosa y otra tienda que Mercado Romina (843).

- **Identidad:** company 823, lookerStoreId 733, «The Coffee Paseo Tabasco» en la API. En el sitio viejo es la apertura
  733 «Paseo Tabasco», con el mismo nombre, así que sus pedidos de la Comercializadora se enlazan solos. Hora del centro.
- **Validación:** al darla de alta no tenía ningún pedido en el POS. Falta correr `validar-sucursal.ts --company 823
  --jestor 733` con su primer día cerrado.
- **Rappi:** tienda MX1930511182, canal normal y sin Turbo, en pausa y sin pedidos el 22-dic. Su renglón de
  `rappi_tiendas` es la migración 139 (PR #344).
- **Orden:** aplicar la 139, subir RAPPI_TIENDAS a 123 y después este PR. Con el merge, el corte de cada 10 minutos la
  empieza a leer y la da de alta en `bi_tiendas`.
- **Después del merge, con OK:** accesos de quien ve las 91.

## Campestre Morelia (2026-12-28)

Abrió el 28-dic (pedido de Carlos ese día). Es la primera de Morelia y de Michoacán.

- **Identidad:** company 814, lookerStoreId 727, «The Coffee Campestre Morelia» en la API. En el sitio viejo es la
  apertura 727 «Campestre Morelia», con el mismo nombre, así que sus pedidos de la Comercializadora se enlazan solos.
  Hora del centro. Sin tienda en el CRM.
- **Pedidos:** 15 hasta las 11:14 del primer día ($3,362.00); en todos, el cobro es la suma de sus productos. Hay uno
  suelto el 22-dic y otro el 23-dic, de prueba: por eso su `apertura` es el 28. No hay historial por reponer.
- **Productos:** los 17 que ha vendido están enlazados a Costeo por su nombre del POS, así que Costeo y Consumo la
  incluyen desde el primer día.
- **Rappi del portal (30-dic):** Rappi la ligó a la cuenta: MX1930511712 «The Coffee - Campestre Morelia», canal normal
  y sin Turbo, activa y con 9 pedidos. Su renglón de `rappi_tiendas` es la migración 145. Orden: la 145, el lector
  (`RAPPI_TIENDAS`), reponer desde el 28-dic, el merge con `conPortal` y el recorte del Tablero desde el 28-dic.
- **Con el merge,** el corte de cada 10 minutos la empieza a leer y la da de alta en `bi_tiendas`.
- **Después del merge, con OK:** accesos de las 15 cuentas que ven las 92.
- **Falta:** `validar-sucursal.ts --company 814 --jestor 727 --fecha 2026-12-28` con el día cerrado.

## Aperturas y números (migración 140)

Una sucursal que aún no abría no cuenta como cero. La fecha es la de su primer día con venta normal, y va en dos
lugares: `apertura` en `lib/sucursales/config.ts` y `bi_tiendas.fecha_apertura`.

- **Orden:** la 140 va aplicada ANTES del merge. El panel de Franquiciatarios lee su vista `rappi_servicio_activo` y sin
  ella no abre. Entre una y otro, probar esa lectura por la API con `rappi_tiendas!inner`.
- **Rappi:** los días antes de abrir la sucursal o de activarse en Rappi no entran a la disponibilidad. Una tienda que
  nunca se ha activado, de una sucursal ya abierta, sigue en 0 % hasta que se decida (520, 608 y 610 Turbo).
- **Consumo:** contra el periodo anterior solo van sucursales que ya habían abierto al empezarlo; «x de y» no espera a
  las que abrieron después.
- **Metas:** desde la apertura (`docs/bi/04-METAS-PE.md`). Si Zoho trae fecha, la meta se reparte completa desde ese
  día; si no, cada día conserva su meta de mes completo. El panel y el P&L toman como meta del mes la suma de sus días.
- **Ojo:** en las sucursales con `origen_apertura = 'zoho'` la fecha es su primera venta, a veces una prueba días antes de
  abrir (unas 24 abiertas desde octubre de 2025). Corregirlas es un cambio de datos aparte.
- **Costeo mensual:** con los costos de cada sucursal (Guadalajara usa los de Essentia), como su página.

En cada alta nueva: `apertura` en la config (si va desde el alta, el corte la copia a `bi_tiendas`; si se agrega o cambia
después, `bi_tiendas.fecha_apertura` va a mano con origen `pos`), reponer las ventas desde el primer pedido con
`corte.ts` (el corte diario solo relee 7 días), `rappi_tiendas` y `perfil_sucursales`.
