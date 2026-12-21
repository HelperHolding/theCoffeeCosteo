# Traspasos entre sucursales (migración 133)

Carlos lo pidió el 2026-12-21. Una sucursal da de baja artículos de su inventario y se los pasa a otra. La que recibe confirma lo que llegó y le entra a su inventario.

## Quién y dónde

- **Solo entre las 11 propias de Guadalajara**: 384 Ventura, 457 Aleden, 459 Legacy, 477 Granja, 513 Namóra, 514 Essentia, 515 Chapu 67, 518 Calle Ottawa, 532 Rubén Darío, 567 Gran Plaza y 631 Forum Tlaquepaque.
  - Plaza Sania (808) no entra: es de otro dueño.
  - La regla vive en `franq_traspaso_grupos`. Abrir otra sucursal es un `insert`:
    ```sql
    insert into franq_traspaso_grupos (company_id, grupo) values (<id>, 'gdl');
    ```
  - Menú, página y RPC la leen de ahí; nada la copia.
- **Ven Traspasos** todos los de la sucursal (menú «Traspasos», debajo de Recepciones). Solo aparece donde hay destinos.
- **Crea un traspaso**: el gerente o el franquiciatario de la que envía.
- **Confirma la recepción**: cualquier rol de la que recibe. El barista primero declara quién es.
- **Cancela** (antes de que se reciba) **y resuelve diferencias**: la gerencia de la que envía.

## Cómo se mueve el inventario

| Momento | La que envía | La que recibe |
|---|---|---|
| Enviar | Sale al enviar: columna «− Traspasos» de Existencias. No es merma. | Nada todavía (aparece en «Por recibir»). |
| Recibir | — | Entrada de origen «Traspaso» por lo que llegó. |
| Cancelar (antes de recibir) | Lo enviado regresa como entrada, a la hora de la cancelación. | — |
| Diferencia → «Regresó» | Entra de nuevo a su inventario. | — |
| Diferencia → «Se perdió» | No se mueve (ya salió al enviar); queda registrado. | — |

- Si la que recibe no tiene el artículo, se busca primero el ligado al mismo insumo de Costeo y luego uno con el mismo nombre. Si no hay ninguno, el traspaso se lo da de alta con el mismo nombre, unidad y categoría (`franq_insumos.origen = 'traspaso'`).
- Las unidades se convierten por el insumo de Costeo (kg ↔ g, litro ↔ ml, paquete ↔ pieza). Si no se pueden convertir, el envío se rechaza con un mensaje claro.
- Las entradas de traspaso no se corrigen desde Existencias; se manejan desde Traspasos.

## Costo y P&L

- El costo se fija al enviar, por renglón y por unidad de la que envía, con IVA. Se toma el primero que exista:
  1. el costo propio de la sucursal;
  2. el de Costeo de su ciudad (base Essentia);
  3. el de Costeo general.
- Lo ve solo la gerencia de las dos sucursales (`franq_traspaso_costos`).
- P&L: línea «Traspasos entre sucursales» = lo recibido × costo, sin IVA, por la fecha de recepción.
  - Le suma a la que recibe y le resta a la que envía.
  - Lo perdido se le queda como costo a la que envía.

## Panel

- **Traspasos con diferencias sin resolver**: aparece en la sucursal que envió.
- **Traspasos sin recibir**: aparece en la que recibe, cuando lleva más de un día.

## Tablas y funciones

- Tablas (solo inserción):
  - `franq_traspasos`
  - `franq_traspaso_lineas`
  - `franq_traspaso_costos`
  - `franq_traspaso_cancelaciones`
  - `franq_traspaso_recepciones`
  - `franq_traspaso_recibido`
  - `franq_traspaso_resoluciones`
- Funciones:
  - `franq_traspaso_destinos`
  - `franq_traspaso_enviar` (idempotente por llave)
  - `franq_traspaso_recibir`
  - `franq_traspaso_cancelar`
  - `franq_traspaso_resolver`
- Ensayo en producción: `npx tsx scripts/franquiciatarios/ensayo-133.ts` (BEGIN…ROLLBACK).
- Arnés visual: `?franquiciatarios&vista=traspasos&rol=gerente&sub=por-recibir|enviados|nuevo`.
