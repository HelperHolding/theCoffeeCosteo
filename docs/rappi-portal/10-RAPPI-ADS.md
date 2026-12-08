# 10 · RappiAds (Marketing → RappiAds del portal de Partners)

Pedido de Carlos (2026-12-08, vía «Módulo Sucursales»): apartado **Ads** en el Tablero de México, junto a Nivel de
consumo, con las inversiones activas, las inactivas y el desempeño de RappiAds. Reparto:

- **Este lado** (lector, n8n, migración **106**): leer RappiAds y guardarlo.
- **Módulo Sucursales** (migración **107** y la pantalla): `sucursales_ads_nacional(p_companias, p_desde, p_hasta)` y
  el apartado.

## Solo lectura

Son las mismas búsquedas que hace el portal al abrir las pestañas; todas van por
`https://services.rappi.com/ads-partners-gateway/cauth` y casi todas son **POST que solo buscan**. Están en las dos
listas del lector (`SALIDAS` del navegador y `LECTURAS` de `pedirApi`) con la ruta exacta. **Nunca**: «Crear
inversión», «Acciones» (pausar, editar, extender, borrar), «Descargar Excel» ni ninguna otra ruta de ese gateway.

| Para qué                      | Consulta                                                                                                                        |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Marcas y tiendas de la cuenta | `GET /rests-partners-accounts/brand/family/email?country=MX` (gateway de siempre)                                               |
| Activas / Inactivas           | `POST /rs-ad-exp-integrations/marketing/investments/all?page=&size=&country=MX` con `states: ['ACTIVE']` o `['ENDED','ENDING']` |
| Tiendas de cada inversión     | `POST /rappi-ads/v2/campaigns/all?country=MX` (`budget_config[].store_id`)                                                      |
| Desempeño por tienda          | `POST /rs-ad-exp-reports/v1/reports/weekly-metrics-evolution/stores?country=MX`                                                 |
| Por tipo de usuario           | `POST /rs-ad-exp-integrations/marketing/reports/investment-ads?country=MX`                                                      |
| Prime / no Prime              | `POST /rs-ad-exp-integrations/marketing/reports/users-metrics?country=MX`                                                       |

## Lo que se vio (2026-12-08)

- La cuenta tiene **dos marcas**: The Coffee (575472, 84 tiendas en su lista) y The Coffee - Turbo (622404, 39). Cada
  una tiene sus propias inversiones (575472: 18 activas y 107 inactivas desde 2024-10-31; 622404: 9 y 17). El
  desempeño de las tiendas Turbo solo sale pidiéndolo con la marca 622404.
- «ID inversión» del portal = `last_period_id`; «ID campaña Ads» = `campaign_v2_id`. Una inversión que se renueva
  cada semana deja un periodo por semana.
- La liga inversión → tiendas es por la campaña: `campaign_v2_id` = `campaign_id` de `campaigns/all`, y sus tiendas en
  `budget_config`. Las 18 activas ligaron (ADS Rappi: 53 tiendas; las de cada sucursal, 1 o 2).
- `funding_products`: `DISCOUNT` (la promoción de la marca, con `%`) o `FREE_TRIALS` (la paga Rappi: «ADS Rappi»,
  40,000 de presupuesto). El estado de la campaña puede no ser el de la inversión (una sin presupuesto sale
  `PAUSED_BY_BUDGET` y la inversión sigue en Activas). Rappi también tiene campañas propias sin inversión (origen
  `MANAGER_GROWTH_SUITE` / `MERCHANDISING`).
- El desempeño acepta un solo día; el de hoy sale en ceros. **Rappi guarda unos 3 meses**: lo más viejo era la semana
  del 7-sep-2026; antes, todo en cero. La suma por tienda cuadra con el total de la marca (1,251.18 contra 1,251.17
  el 7-dic).

## Qué se guarda (migración 106)

| Tabla                                 | Llave            | Qué                                                                                                                                        |
| ------------------------------------- | ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `rappi_ads_inversiones`               | `periodo_id`     | marca, inversión, campaña, nombre, estado (activa/inactiva), fechas, presupuesto, consumido, financiamiento, `descuento_pct`, `paga_rappi` |
| `rappi_ads_campanas`                  | `campana_id`     | estado de Rappi, presupuesto, estrategia, origen, fechas, dónde sale (`productos`)                                                         |
| `rappi_ads_campana_tiendas`           | campaña + tienda | `rappi_tienda_id` (con MX), `cpc`, `franjas`                                                                                               |
| `rappi_ads_inversion_tiendas` (vista) | periodo + tienda | inversión → tiendas; sin filas = toda la marca                                                                                             |
| `rappi_ads_desempeno`                 | fecha + tienda   | inversión, clics, órdenes, ventas, órdenes y ventas atribuibles                                                                            |
| `rappi_ads_desempeno_marca`           | fecha + marca    | lo mismo en total, más inversión con co-inversión de Rappi, `tipos` y `prime` (jsonb)                                                      |
| `rappi_ads_corridas`                  | id               | cada lectura y si vino completa                                                                                                            |

Sin ROAS guardado: se calcula al leer (ventas ÷ inversión) para poder sumar días y tiendas. Tablas cerradas para anon y
authenticated; escribe solo `rappi_importar_ads` (service_role, desde n8n).

## Cuándo se lee

- En vivo, en las corridas de las **7:27** y **19:27** (hora de México; las de :17 leen el menú): inversiones activas e
  inactivas y campañas activas. A las 7:27, además, el desempeño de los **últimos 7 días** hasta ayer (Rappi corrige la
  atribución unos días después; el día releído reemplaza al anterior).
- Si algo de Ads falla, no tumba la corrida de pedidos: va en el correo diario como las fallas de Nivel de servicio y
  menú.

## Cargar la historia (una vez)

POST al webhook «Reponer» (pedidos solo de ayer, para no releer meses; Ads con su propia ventana, a lo más 31 días):

```json
{
  "tipo": "manual",
  "desde": "<ayer>",
  "hasta": "<ayer>",
  "ads": true,
  "ads_desde": "2026-09-07",
  "ads_hasta": "2026-09-21",
  "ads_campanas_todas": true
}
```

Luego tramos de 15 días hasta ayer, sin `ads_campanas_todas` (las campañas cerradas pesan ~4 MB por cada 200; con una
vez basta). Cada tramo: 3 consultas por día y marca, de 1 a 3 s cada una (~3 min con los pedidos de ayer). Mientras
corre, la corrida de cada 10 min sale «ocupado» y la siguiente relee ayer y hoy.
