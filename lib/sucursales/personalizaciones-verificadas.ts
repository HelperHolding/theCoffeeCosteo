/**
 * Personalizaciones del POS que NO cambian el costo de la receta de Costeo (docs/conciliacion-brasil/33). Una línea con
 * personalizaciones solo es de costeo completo si TODAS están aquí para su receta (o son de temperatura).
 * Lista explícita por receta, NUNCA una regla global: «lo que cuesta $0 no cambia la receta» sería falso (el shot
 * sencillo cuesta $0 y lleva menos café). Cada par se verificó contra la receta vigente el 2026-10-28; los «Milk» de
 * los pedidos de Rappi (que siempre mandan la leche, también la entera), el 2026-10-29: leche entera directa en todos
 * los tamaños de la receta (docs/rappi-portal/04).
 * Las que cambian un insumo o su cantidad van aparte, en PERSONALIZACIONES_AJUSTADAS (etapa 1b, doc 35): el costeo
 * calcula la diferencia con las líneas de la receta y el costo de los insumos. Cambiar estas listas exige evidencia,
 * como un lote.
 */

/** Temperatura de servicio: no cambia ningún insumo, en ninguna receta. El POS usa «º» y «°». */
export const TEMPERATURAS: ReadonlySet<string> = new Set([
  'Original (60°C)',
  'Original (60ºC)',
  'Extra Hot (70°C)',
  'Extra Hot (70ºC)',
  'Warm (50°C)',
  'Warm (50ºC)',
]);

export const PERSONALIZACIONES_NEUTRAS: Record<string, readonly string[]> = {
  // Americano
  '500360bd-fd76-4e22-bf01-9bd3ed6e2ae7': [
    'Double shot (36ml)', // la receta lleva 18 g de café: Single y Double usan 18 g (Carlo, 2026-10-30)
    'No Milk (Americano)', // la receta no lleva leche
    'Single Shot (18ml)', // la receta lleva 18 g de café: Single y Double usan 18 g (Carlo, 2026-10-30)
  ],
  // Black Ginger
  'af7eeb7f-d1e2-4ea8-a8ab-d3c0f96b2e95': [
    'Average Gengibre (Black Ginger)', // = receta: 15 ml de jarabe de jengibre (Carlo, 2026-11-03)
    'Double shot (36ml)', // la receta lleva 18 g de café: Single y Double usan 18 g (Carlo, 2026-10-30)
    'Single Shot (18ml)', // la receta lleva 18 g de café: Single y Double usan 18 g (Carlo, 2026-10-30)
    'Traditional Tonic', // tónica de la receta
    'With tonic Zero Sugar', // se costea con la tónica normal de la receta (Carlos, 2026-12-11)
  ],
  // Black edition 250g
  'd22e139c-c4d7-49b7-b8e6-9b13b40a3519': [
    'Ground (V60)', // grano o molido, misma bolsa
    'In Grains', // grano o molido, misma bolsa
  ],
  // Chai Frap
  'a00da002-92a3-4a48-ab47-b62ee9aa6a13': [
    'Milk', // leche entera, la de la receta
  ],
  // Chai Iced Latte
  '130033f6-dd70-4178-8366-945ea9674199': [
    'Milk', // leche entera, la de la receta
    'Original Chai', // chai de la receta
    'Without Honey', // la receta no lleva miel
  ],
  // Chai Latte
  '5153b158-4329-4ffd-9e79-9cc9d4f06a2a': [
    'Milk', // leche entera, la de la receta
    'Without Honey', // la receta no lleva miel
  ],
  // Chai Latte + Lemon Cake: el endulzante solo va si lo pide el cliente (recetario de Canva; Carlos, 2026-12-10)
  '07382fb6-ea6e-4c4e-bd98-a112daf1d62f': [
    'Without Honey', // la receta no lleva miel
  ],
  // Coffee bag 250g + Tumbler 240ml: la receta trae la bolsa White (Carlos, 2026-12-10)
  '95c66c8f-c54a-4387-aa43-b3feb46c8e4b': [
    'Black Tumbler (240ml)', // color; un solo insumo TUMBLER (240ML), mismo costo (Carlos, 2026-12-11)
    'Coffee bag 250g - White', // bolsa White, la de la receta
    'White Tumbler (240ml)', // color; un solo insumo TUMBLER (240ML), mismo costo (Carlos, 2026-12-11)
  ],
  // Coffee Frap
  'ad75d625-2fef-4ce3-8a3f-1e3c049ebbcf': [
    'Double shot (36ml)', // la receta lleva 18 g de café: Single y Double usan 18 g (Carlo, 2026-10-30)
    'Milk', // leche entera, la de la receta
    'Single Shot (18ml)', // la receta lleva 18 g de café: Single y Double usan 18 g (Carlo, 2026-10-30)
  ],
  // Cold brew
  '00f47aba-88e6-4ebc-a815-5833f8b29871': [
    'Cold brew - Black', // grano BLACK, el de la receta
    'No Milk (Americano)', // la receta no lleva leche
  ],
  // Coconut Matcha Latte (alta 2026-12-09, recetario de Canva)
  '58fff580-f38b-45f8-a14d-dfff4c2e8ad1': [
    'Milk', // leche entera, la de la receta
  ],
  // Cold Drip V60: Black o White, siempre 18 g de grano y se costea con White (Carlos, 2026-12-10)
  '7799a6fe-bf6f-4247-842c-a071588cd9ac': [
    'Cold Drip V60 Black', // misma cantidad de grano; se costea con White, el de la receta
    'Cold Drip V60 Kraft', // misma cantidad de grano; se costea con White, el de la receta
    'Cold Drip V60 White', // grano White de la receta
  ],
  // Cold Drip V60 + Milk: mismo grano que el Cold Drip V60
  '49ef4055-997e-4fcc-a52d-16aca66d964b': [
    'Cold Drip V60 + Milk Black', // misma cantidad de grano; se costea con White, el de la receta
    'Cold Drip V60 + Milk Kraft', // misma cantidad de grano; se costea con White, el de la receta
    'Cold Drip V60 + Milk White', // grano White de la receta
    'Cold Drip V60 Black', // misma cantidad de grano; se costea con White, el de la receta
    'Cold Drip V60 White', // grano White de la receta
  ],
  // Fresh Soda Pink Lemonade y Passion fruit: la receta lleva agua con gas Topo Chico (Canva; Carlos, 2026-12-10)
  'e5b9dc6b-e750-4a91-8120-065cd719582c': [
    'With Sparkling Water (Fresh Soda)', // agua con gas Topo Chico, la de la receta
  ],
  '6465a09a-6612-4542-8298-67108c507e12': [
    'With Sparkling Water (Fresh Soda)', // agua con gas Topo Chico, la de la receta
  ],
  // Croissant filled with cheese
  '49a02218-0eb3-4a49-8742-c4b6c6c0da9c': [
    'Chipotle Mayo', // extra sin costo: se costea en $0 (Carlo, 2026-11-02)
    'Without Chipotle Mayo', // la receta no lleva mayonesa
  ],
  // Croissant filled with cheese and ham
  '4ac9187c-fdaf-4678-8e91-7ead2d596c9b': [
    'Chipotle Mayo', // extra sin costo: se costea en $0 (Carlo, 2026-11-02)
    'Without Chipotle Mayo', // la receta no lleva mayonesa
  ],
  // Espresso Tonic
  '4af99017-fa21-4a12-8aa1-213a145b8d4b': [
    'Double shot (36ml)', // la receta lleva 18 g de café: Single y Double usan 18 g (Carlo, 2026-10-30)
    'Single Shot (18ml)', // la receta lleva 18 g de café: Single y Double usan 18 g (Carlo, 2026-10-30)
    'Traditional Tonic', // tónica de la receta (Carlo, 2026-10-30)
    'With tonic Zero Sugar', // se costea con la tónica normal de la receta (Carlos, 2026-12-11)
  ],
  // Flat Caramel
  'f33b95a8-a338-4009-8c03-42edfd81bb6a': [
    'Average Caramelo (hot)', // = receta: 10 ml de jarabe de caramelo (Carlo, 2026-11-03)
    'Double shot (36ml)', // la receta lleva 18 g de café: Single y Double usan 18 g (Carlo, 2026-10-30)
    'Milk', // leche entera, la de la receta
    'Single Shot (18ml)', // la receta lleva 18 g de café: Single y Double usan 18 g (Carlo, 2026-10-30)
  ],
  // Foam Coconut Matcha (alta 2026-12-09, recetario de Canva)
  '00c5e340-933f-44fa-a7f1-fc0ab38fc713': [
    'Milk', // leche entera, la de la receta
  ],
  // Félix Schorle: la receta es el de frambuesa (FELIX SCHORLE FRAMBUESA 1, MARACUYA 0)
  'fb4ffbc7-8a31-4261-8534-c9885f51fc58': [
    'Raspberry Jalisco', // frambuesa, la de la receta
  ],
  // Gelato Frappé Chai
  '0252e4e5-3d19-49c1-9f01-2b0f72c1e21b': [
    'Milk uht (Gelato)', // leche entera, la de la receta
    'Tradicional Gelato', // helado de la receta
  ],
  // Gelato Frappé Coffee
  'adfc682f-380c-41a9-a83d-63f94e0d3042': [
    'Double shot (36ml)', // la receta lleva 18 g de café: Single y Double usan 18 g (Carlo, 2026-10-30)
    'Milk uht (Gelato)', // leche entera, la de la receta
    'Single Shot (18ml)', // la receta lleva 18 g de café: Single y Double usan 18 g (Carlo, 2026-10-30)
    'Tradicional Gelato', // helado de la receta
  ],
  // Gelato Frappé Matcha
  '22e7e73c-3f8e-471d-b86a-63a35fcfcb64': [
    'Milk uht (Gelato)', // leche entera, la de la receta
    'Tradicional Gelato', // helado de la receta
  ],
  // Gingerbread Iced Latte (alta 2026-12-09, recetario de Canva)
  'b0e6edcd-a1ac-4c53-ac20-7b7c4dd339db': [
    'Double shot (36ml)', // la receta lleva 18 g de café: Single y Double usan 18 g (Carlo, 2026-10-30)
    'Milk', // leche entera, la de la receta
    'Single Shot (18ml)', // la receta lleva 18 g de café: Single y Double usan 18 g (Carlo, 2026-10-30)
  ],
  // Gingerbread Latte (alta 2026-12-09, recetario de Canva)
  '7e2f7ab3-908a-478e-b6b2-a2afdb043ae0': [
    'Double shot (36ml)', // la receta lleva 18 g de café: Single y Double usan 18 g (Carlo, 2026-10-30)
    'Milk', // leche entera, la de la receta
    'Single Shot (18ml)', // la receta lleva 18 g de café: Single y Double usan 18 g (Carlo, 2026-10-30)
  ],
  // Grilled Cheese Sandwich
  '9c5f7529-8809-464a-a61a-911d507e2d03': [
    'Chipotle Mayo', // extra sin costo: se costea en $0 (Carlo, 2026-11-02)
    'Without Chipotle Mayo', // la receta no lleva mayonesa
  ],
  // Grilled Ham & Cheese Sandwich
  'ae3742b2-0188-4fc3-88c4-533a8ecb40c9': [
    'Chipotle Mayo', // extra sin costo: se costea en $0 (Carlo, 2026-11-02)
    'Without Chipotle Mayo', // la receta no lleva mayonesa
  ],
  // Grilled Ham Cheese and Tomato Sandwich
  'ff0a88ca-d7c0-4d73-84a3-125815f9274e': [
    'Chipotle Mayo', // extra sin costo: se costea en $0 (Carlo, 2026-11-02)
    'Without Chipotle Mayo', // la receta no lleva mayonesa
  ],
  // Hot Drip V60
  'e0b13ec8-1c24-4ed8-9be2-5198d63a5485': [
    'Hot Drip Black', // grano BLACK, el de la receta
  ],
  // Iced Black
  'cb33752f-e335-46ec-b091-a8a2229eb946': [
    'Double shot (36ml)', // la receta lleva 18 g de café: Single y Double usan 18 g (Carlo, 2026-10-30)
    'Single Shot (18ml)', // la receta lleva 18 g de café: Single y Double usan 18 g (Carlo, 2026-10-30)
  ],
  // Iced Chocolate
  'c55e8b1f-300e-42f7-9c4a-f57b038c987e': [
    'Milk', // leche entera, la de la receta
    'With Sprinkles', // la receta ya lleva 4 g de chips de chocolate
    'Without Coffee', // la receta no lleva café
  ],
  // Iced Mocha: Rappi manda tamaño, chispas y leche (2026-12-10)
  '52ca3526-121b-4b47-b833-fe8b6aec473a': [
    'Milk', // leche entera, la de la receta
    'With Sprinkles', // la receta ya lleva 4 g de chips de chocolate
  ],
  // Iced Latte
  'fcf0d45d-76b2-48a4-8d96-d8abc228eca8': [
    'Double shot (36ml)', // la receta lleva 18 g de café: Single y Double usan 18 g (Carlo, 2026-10-30)
    'Milk', // leche entera, la de la receta
    'Single Shot (18ml)', // la receta lleva 18 g de café: Single y Double usan 18 g (Carlo, 2026-10-30)
    'Without Honey', // la receta no lleva miel
  ],
  // Iced Latte + Cookie Tradicional
  '480a3080-d543-4540-adfc-d4e64ba06248': [
    'Double shot (36ml)', // la receta lleva 18 g de café: Single y Double usan 18 g (Carlo, 2026-10-30)
    'Single Shot (18ml)', // la receta lleva 18 g de café: Single y Double usan 18 g (Carlo, 2026-10-30)
    'Without Honey', // la receta no lleva miel
  ],
  // Iced Latte + Ham & Cheese Sandwich
  'e95e45e9-b5fc-4d10-ab5c-170e13cedf15': [
    'Chipotle Mayo', // extra sin costo: se costea en $0 (Carlo, 2026-11-02)
    'Double shot (36ml)', // la receta lleva 18 g de café: Single y Double usan 18 g (Carlo, 2026-10-30)
    'Milk', // leche entera, la de la receta
    'Single Shot (18ml)', // la receta lleva 18 g de café: Single y Double usan 18 g (Carlo, 2026-10-30)
    'Without Chipotle Mayo', // la receta no lleva mayonesa
    'Without Honey', // la receta no lleva miel
  ],
  // Iced Vanilla
  '15556232-34f4-490e-a9b7-0c01998bc4c1': [
    'Average Vanilla (15ml)', // la receta lleva 15 ml de vainilla
    'Double shot (36ml)', // la receta lleva 18 g de café: Single y Double usan 18 g (Carlo, 2026-10-30)
    'Milk', // leche entera, la de la receta
    'Single Shot (18ml)', // la receta lleva 18 g de café: Single y Double usan 18 g (Carlo, 2026-10-30)
    'With Sprinkles', // la receta ya lleva 4 g de chips de chocolate
    'Without White Sprinkles', // la receta no lleva chispas blancas
  ],
  // Ichigo Matcha
  'e201b60f-62e1-4c56-80e5-2b4873baf74f': [
    'Average Vanilla (15ml)', // la receta lleva 15 ml de vainilla
    'Milk', // leche entera, la de la receta
  ],
  // Isopure Iced Latte
  '1a316b88-1212-4403-9dfd-4de2652653ab': [
    'Double shot (36ml)', // la receta lleva 18 g de café: Single y Double usan 18 g (Carlo, 2026-10-30)
    'Milk', // leche entera, la de la receta
    'Single Shot (18ml)', // la receta lleva 18 g de café: Single y Double usan 18 g (Carlo, 2026-10-30)
    'Without Honey', // la receta no lleva miel
  ],
  // Isopure Iced Matcha
  'be97f8cd-e66b-4dca-a38a-c971bdecd3d3': [
    'Milk', // leche entera, la de la receta
    'Without Honey', // la receta no lleva miel
  ],
  // Kraft edition 250g
  '8359cad0-fe26-402b-9389-70775647164c': [
    'Ground (V60)', // grano o molido, misma bolsa
    'In Grains', // grano o molido, misma bolsa
  ],
  // Macchiato
  '4255bb6b-1a50-42a4-896d-d3f424b6ceab': [
    'Double shot (36ml)', // la receta lleva 18 g de café: Single y Double usan 18 g (Carlo, 2026-10-30)
    'Single Shot (18ml)', // la receta lleva 18 g de café: Single y Double usan 18 g (Carlo, 2026-10-30)
    'Without Honey', // la receta no lleva miel
  ],
  // Mad Mocha
  'da45b5bd-3eca-452e-a18e-5a558e4dc517': [
    'Double shot (36ml)', // la receta lleva 18 g de café: Single y Double usan 18 g (Carlo, 2026-10-30)
    'Milk', // leche entera, la de la receta
    'Single Shot (18ml)', // la receta lleva 18 g de café: Single y Double usan 18 g (Carlo, 2026-10-30)
  ],
  // Matcha Frap
  'bb72c7a6-d900-4d47-bf56-4a74654ccf4b': [
    'Milk', // leche entera, la de la receta
  ],
  // Matcha Iced Latte
  '9756eec9-1f09-45ee-a45b-21ac8c54bb22': [
    'Milk', // leche entera, la de la receta
    'Without Honey', // la receta no lleva miel
    'Without Sprinkles', // la receta no lleva chispas
    'Without White Sprinkles', // la receta no lleva chispas blancas
  ],
  // Matcha Iced Latte + Lemon Cake
  'a1455ee0-cb6d-4195-bd11-01660fc56cb3': [
    'Milk', // leche entera, la de la receta
    'Without Sprinkles', // la receta no lleva chispas
  ],
  // Matcha Iced Mint
  '4b651700-0745-42fe-8e78-7b44dbdb66ee': [
    'Average Mint', // = receta: 15 ml de jarabe de menta (Carlo, 2026-11-03)
    'Milk', // leche entera, la de la receta
    'Without Sprinkles', // la receta no lleva chispas
    'Without White Sprinkles', // la receta no lleva chispas blancas (como el Matcha Iced Latte)
  ],
  // Matcha Latte
  'c7ca994c-897c-45d7-a62f-a7ba2f66bbce': [
    'Milk', // leche entera, la de la receta
    'Without Honey', // la receta no lleva miel
  ],
  // Matcha Vanilla Latte
  '3f7f8456-b0a4-49fd-be25-32c1f4b0e17c': [
    'Average Vanilla (10ml)', // la receta lleva 10 ml de vainilla
    'Milk', // leche entera, la de la receta
  ],
  // Mug: la receta es la taza blanca (COFFEE MUG 300 ML WHITE 1, BLACK 0); «Mug Black» va como ajuste.
  'cef677b4-0976-4640-8bc7-2ce82337466f': [
    'Mug White', // = receta
  ],
  // Nutty Latte (Signature)
  '28d68f0b-1896-491a-9350-02ca52d7d1bd': [
    'Double shot (36ml)', // la receta lleva 18 g de café: Single y Double usan 18 g (Carlo, 2026-10-30)
    'Single Shot (18ml)', // la receta lleva 18 g de café: Single y Double usan 18 g (Carlo, 2026-10-30)
  ],
  // Peppermint Mocha Iced Latte (alta 2026-11-17, como Mad Mocha)
  '3e5d0c52-63d5-4fee-825c-1923222e6908': [
    'Double shot (36ml)', // la receta lleva 18 g de café: Single y Double usan 18 g, como Mad Mocha
    'Milk', // leche entera, la de la receta
    'Single Shot (18ml)', // la receta lleva 18 g de café: Single y Double usan 18 g, como Mad Mocha
  ],
  // Peppermint Mocha Iced Matcha (alta 2026-11-17, como Matcha Iced Mint)
  '6e3ce350-c788-45ac-a482-d84ca8c7b82c': [
    'Milk', // leche entera, la de la receta
  ],
  // Peppermint Mocha Latte (alta 2026-11-17, como Mad Mocha)
  '4fa37a2c-e30b-4e0b-89bc-210faa97522c': [
    'Double shot (36ml)', // la receta lleva 18 g de café: Single y Double usan 18 g, como Mad Mocha
    'Milk', // leche entera, la de la receta
    'Single Shot (18ml)', // la receta lleva 18 g de café: Single y Double usan 18 g, como Mad Mocha
  ],
  // Peppermint Mocha Matcha Latte (alta 2026-11-17, como Matcha Iced Mint)
  '7378c4b9-2dc9-460b-8f35-5d27a38be89f': [
    'Milk', // leche entera, la de la receta
  ],
  // Pumpkin Iced Latte
  '38847fe5-2d6f-4050-9fd7-aa94bb3d4024': [
    'Double shot (36ml)', // la receta lleva 18 g de café: Single y Double usan 18 g (Carlo, 2026-10-30)
    'Milk', // leche entera, la de la receta
    'Single Shot (18ml)', // la receta lleva 18 g de café: Single y Double usan 18 g (Carlo, 2026-10-30)
  ],
  // Pumpkin Latte
  '170be377-ff76-4bbc-b6d5-85cd9708b21c': [
    'Average Creamer (30ml)', // solo Rappi: la receta lleva 30 ml de creamer (Medio, Carlo 2026-10-29)
    'Double shot (36ml)', // la receta lleva 18 g de café: Single y Double usan 18 g (Carlo, 2026-10-30)
    'Milk', // leche entera, la de la receta
    'Single Shot (18ml)', // la receta lleva 18 g de café: Single y Double usan 18 g (Carlo, 2026-10-30)
  ],
  // Pumpkin Spice Frap
  '7769fb2e-d7ac-46b6-abeb-e23634d40bd5': [
    'Double shot (36ml)', // la receta lleva 18 g de café: Single y Double usan 18 g (Carlo, 2026-10-30)
    'Milk', // leche entera, la de la receta
    'Single Shot (18ml)', // la receta lleva 18 g de café: Single y Double usan 18 g (Carlo, 2026-10-30)
  ],
  // Pure Black (Double Shot)
  '89e80a88-123d-4b13-b166-f4e56c506525': [
    'Double shot (36ml)', // la receta lleva 18 g de café: Single y Double usan 18 g (Carlo, 2026-10-30)
    'Lungo (Pure Black)', // mismos 18 g de café; cambia el agua
    'Ristretto (Pure Black)', // mismos 18 g de café; cambia el agua
    'Single Shot (18ml)', // la receta lleva 18 g de café: Single y Double usan 18 g (Carlo, 2026-10-30)
  ],
  // Pure Black (Single Shot)
  'd9954c93-6a80-45f6-95fb-579b837a62be': [
    'Double shot (36ml)', // la receta lleva 18 g de café: Single y Double usan 18 g (Carlo, 2026-10-30)
    'Single Shot (18ml)', // la receta lleva 18 g de café: Single y Double usan 18 g (Carlo, 2026-10-30)
  ],
  // Salted Caramel
  '7867787b-4957-485c-822b-3106558d33a1': [
    'Average Caramelo (hot)', // = receta: jarabe de caramelo salado y salsa (Carlo, 2026-11-03)
    'Average Salted Caramel (cold)', // = receta: jarabe de caramelo salado y salsa (Carlo, 2026-11-03)
    'Double shot (36ml)', // la receta lleva 18 g de café: Single y Double usan 18 g (Carlo, 2026-10-30)
    'Milk', // leche entera, la de la receta
    'Single Shot (18ml)', // la receta lleva 18 g de café: Single y Double usan 18 g (Carlo, 2026-10-30)
  ],
  // Salted Caramel Frap
  '052a61f6-55ff-4ac8-9459-ab4939789420': [
    'Average Salted Caramel (cold)', // = receta: jarabe de caramelo salado y salsa, como el Salted Caramel (Carlo, 2026-11-03)
    'Double shot (36ml)', // la receta lleva 18 g de café: Single y Double usan 18 g (Carlo, 2026-10-30)
    'Milk', // leche entera, la de la receta
    'Single Shot (18ml)', // la receta lleva 18 g de café: Single y Double usan 18 g (Carlo, 2026-10-30)
  ],
  // Sora Iced Latte (Signature)
  '087d714a-45ca-44da-a3ad-55ce92a2bccb': [
    'Milk', // leche entera, la de la receta
    'Original Coco Vanilla Flavor (15ml)', // sabor de la receta
  ],
  // Sora Latte (Signature)
  '2cc57a88-1966-4f7d-9604-461978c7c252': [
    'Milk', // leche entera, la de la receta
    'Original Coco Vanilla Flavor (10ml)', // sabor de la receta
  ],
  // Taro Frap
  '817fe3be-7d8b-49be-8e1a-6acde12ccb1c': [
    'Milk', // leche entera, la de la receta
  ],
  // Totebags
  '96e85958-1f5a-44cf-98d7-acd7c7d8102c': [
    'Totebags Black', // = receta: BOLSA TOTE BAG NEGRA THE COFFEE
    'Totebags Cru', // color; todas las tote bags cuestan igual
  ],
  // True White
  'a96339d6-80e7-440b-a33b-bca51440d8e6': [
    'Double shot (36ml)', // la receta lleva 18 g de café: Single y Double usan 18 g (Carlo, 2026-10-30)
    'Milk', // leche entera, la de la receta
    'Single Shot (18ml)', // la receta lleva 18 g de café: Single y Double usan 18 g (Carlo, 2026-10-30)
    'Without Honey', // la receta no lleva miel
  ],
  // True White + Croissant Serrano & Gouda
  '14c61cda-2564-402a-b70f-82ebafc8d7b4': [
    'Double shot (36ml)', // la receta lleva 18 g de café: Single y Double usan 18 g (Carlo, 2026-10-30)
    'Single Shot (18ml)', // la receta lleva 18 g de café: Single y Double usan 18 g (Carlo, 2026-10-30)
  ],
  // True White + Croissant filled with cheese and ham
  'fd4c5628-6681-47dd-ab01-2d0de8ae6d28': [
    'Chipotle Mayo', // extra sin costo: se costea en $0 (Carlo, 2026-11-02)
    'Double shot (36ml)', // la receta lleva 18 g de café: Single y Double usan 18 g (Carlo, 2026-10-30)
    'Milk', // leche entera, la de la receta
    'Single Shot (18ml)', // la receta lleva 18 g de café: Single y Double usan 18 g (Carlo, 2026-10-30)
    'Without Chipotle Mayo', // la receta no lleva mayonesa
    'Without Honey', // la receta no lleva miel
  ],
  // True White + Grilled Ham & Cheese Sandwich
  'd950794b-23cf-4f1c-a775-ee71f5001eff': [
    'Double shot (36ml)', // la receta lleva 18 g de café: Single y Double usan 18 g (Carlo, 2026-10-30)
    'Single Shot (18ml)', // la receta lleva 18 g de café: Single y Double usan 18 g (Carlo, 2026-10-30)
  ],
  // True White + Pain Au Chocolat
  '370a151c-2cc8-4d54-bea6-0b81310637e7': [
    'Double shot (36ml)', // la receta lleva 18 g de café: Single y Double usan 18 g (Carlo, 2026-10-30)
    'Single Shot (18ml)', // la receta lleva 18 g de café: Single y Double usan 18 g (Carlo, 2026-10-30)
  ],
  // True White + Pan de Muerto
  'e500b148-2921-4139-bdf0-184dcb567900': [
    'Double shot (36ml)', // la receta lleva 18 g de café: Single y Double usan 18 g (Carlo, 2026-10-30)
    'Single Shot (18ml)', // la receta lleva 18 g de café: Single y Double usan 18 g (Carlo, 2026-10-30)
  ],
  // Tumbler (240ml)
  '7962a115-d69b-4b9d-afa8-8eb753b077ab': [
    'Black Tumbler (240ml)', // color; un solo insumo
    'White Tumbler (240ml)', // color; un solo insumo
  ],
  // Tumbler (360ml)
  '5d918d0f-3cbc-4c86-a0fb-f965df7ba976': [
    'Black Tumbler (360ml)', // color; un solo insumo
    'White Tumbler (360ml)', // color; un solo insumo
  ],
  // Umbrella
  '74e9cffe-f459-42a5-ac57-4e58277ad8f7': [
    'Transparent Umbrella', // color; un solo insumo
    'White Umbrella', // color; mismo costo, solo variantes (Carlos, 2026-12-10)
  ],
  // Urban Chocolate
  '2c8b49a6-7b2f-489e-8932-1d1ff8c7754c': [
    'Milk', // leche entera, la de la receta
  ],
  // Vanilla Latte
  '1183a781-40b8-4654-9f49-92d317873907': [
    'Average Vanilla (10ml)', // la receta lleva 10 ml de vainilla
    'Double shot (36ml)', // la receta lleva 18 g de café: Single y Double usan 18 g (Carlo, 2026-10-30)
    'Milk', // leche entera, la de la receta
    'Single Shot (18ml)', // la receta lleva 18 g de café: Single y Double usan 18 g (Carlo, 2026-10-30)
  ],
  // Vanilla Latte + Pain au Chocolat
  '2f38f651-98ba-4937-b541-b060854f45a7': [
    'Double shot (36ml)', // la receta lleva 18 g de café: Single y Double usan 18 g (Carlo, 2026-10-30)
    'Single Shot (18ml)', // la receta lleva 18 g de café: Single y Double usan 18 g (Carlo, 2026-10-30)
  ],
  // Zoe Water Twist: la receta ya es mitad y mitad de los dos sabores (ZOE WATER TWIST LIMÓN Y JENGIBRE 0.5, FRUTOS
  // ROJOS 0.5) y los dos cuestan $22 (insumos, 2026-11-27), como en Rappi («Elige el sabor de tu zoe»).
  '902a845f-5a02-4ac7-a424-e64ce036bc9f': [
    'Lemon Ginger', // sabor; mismo costo, la receta es mitad y mitad
    'Mixed Berries', // sabor; mismo costo, la receta es mitad y mitad
  ],
  // White bag 250g
  '5ce9b244-40e2-4153-92b8-7c5dc38968d4': [
    'Ground (V60)', // grano o molido, misma bolsa
    'In Grains', // grano o molido, misma bolsa
  ],
};

export const personalizacionNeutra = (recetaId: string, nombre: string) =>
  TEMPERATURAS.has(nombre) || (PERSONALIZACIONES_NEUTRAS[recetaId]?.includes(nombre) ?? false);

/**
 * Cómo cambia la receta una personalización: un insumo por otro con la misma cantidad (`cambia`), la cantidad final
 * de un insumo de la receta (`cantidad`; 0 = sin él; `cantidades` para varios a la vez), un insumo que la receta no
 * trae (`agrega`, solo de la lista cerrada de sustitutos, como la miel) o la leche que se agrega a una bebida sin
 * leche (`leche`). Los nombres son los de Costeo.
 */
export type Ajuste =
  | { cambia: { de: string; a: string } }
  | { cantidad: { insumo: string; valor: number } }
  | { cantidades: readonly { insumo: string; valor: number }[] }
  | { agrega: { insumo: string; valor: number } }
  /** Varios insumos que la receta no trae directos (p. ej. el jarabe dentro de la mezcla del Sora): se suman o restan. */
  | { agregan: readonly { insumo: string; valor: number }[] }
  /** Leche que la receta no trae (Americano, Cold brew): una sola por bebida; la deslactosada o vegetal gana. */
  | { leche: { insumo: string; valor: number } };

const LECHE = 'LECHE ENTERA';
const DESLACTOSADA = 'LECHE DESLACTOSADAS';
const VAINILLA = 'JARABE DE VANILLA 1 LT (3 PZAS)';
const CHIPS = 'CHIP DE SABOR CHOCOLATE 1 KG';
const JENGIBRE = 'JARABE DE JENGIBRE 1 LT (3 PZAS)';
const GRANO_BLACK = 'CAFÉ TOSTADO EN GRANO BLACK 1.5 KG';
const GRANO_WHITE = 'CAFÉ TOSTADO EN GRANO WHITE 1.5 KG';
const GRANO_KRAFT = 'CAFÉ TOSTADO EN GRANO KRAFT 1.5 KG';
/** Café de los shots (Carlo, 2026-10-30, regla final): Single y Double = 18 g (la receta); Extra Double = 36 g. */
const CAFE_WHITE = GRANO_WHITE;
const CAFE_BLACK = GRANO_BLACK;
const CREAMER_PUMPKIN = 'CHOBANI D.CREAMER PUMPKIN SPICE';
const DESLACTOSADA_POR_ENTERA: Ajuste = { cambia: { de: LECHE, a: DESLACTOSADA } };
/**
 * Leches vegetales (Carlo, 2026-10-30): las normales, no Califia, con los mismos ml que la leche entera de la receta,
 * igual que «Lactose free». Van en las mismas recetas que la deslactosada.
 */
const AVENA_POR_ENTERA: Ajuste = { cambia: { de: LECHE, a: 'LECHE AVENA' } };
const ALMENDRA_POR_ENTERA: Ajuste = { cambia: { de: LECHE, a: 'LECHE ALMENDRA' } };
const COCO_POR_ENTERA: Ajuste = { cambia: { de: LECHE, a: 'LECHE COCO' } };

/**
 * Personalizaciones que cambian la receta y cuyo efecto se conoce sin pedir datos (etapa 1b, doc 35), por receta de
 * Costeo. Solo donde se vendieron (28-sep a 25-oct) y donde el insumo que tocan está directo en la receta, en todos sus
 * tamaños. La vainilla con ml en el nombre es la cantidad total (Average = la de la receta). Shots (Carlo, regla final
 * del 2026-10-30): en las recetas de espresso con 18 g de café en todos sus tamaños, «Single Shot (18ml)» y «Double shot
 * (36ml)» usan los mismos 18 g de la receta (neutras; cambia la preparación) y «Extra Double shot (36ml)» deja 36 g.
 * Fuera, a propósito: Hot Drip V60 (café filtrado), «Lactose free» en Americano y Cold brew (no llevan leche: la agrega)
 * y lo que pide datos a Operaciones/Compras (Chipotle Mayo; la miel y el More/Less de jarabes ya vienen del recetario
 * de Canva, abajo en CON_MIEL y JARABES_CANVA). Las leches vegetales
 * (Oatmilk, Almond Milk, Coconut Milk) van donde va «Lactose free» (Carlo, 2026-10-30).
 */
const AJUSTES_BASE: Record<string, Readonly<Record<string, Ajuste>>> = {
  // Americano
  '500360bd-fd76-4e22-bf01-9bd3ed6e2ae7': {
    'Extra Double shot (36ml)': { cantidad: { insumo: CAFE_WHITE, valor: 36 } },
  },
  // Black Ginger
  'af7eeb7f-d1e2-4ea8-a8ab-d3c0f96b2e95': {
    'Extra Double shot (36ml)': { cantidad: { insumo: CAFE_WHITE, valor: 36 } },
    'No ginger': { cantidad: { insumo: JENGIBRE, valor: 0 } },
  },
  // Chai Frap
  'a00da002-92a3-4a48-ab47-b62ee9aa6a13': {
    'Almond Milk': ALMENDRA_POR_ENTERA,
    'Coconut Milk': COCO_POR_ENTERA,
    'Lactose free': DESLACTOSADA_POR_ENTERA,
    Oatmilk: AVENA_POR_ENTERA,
  },
  // Chai Iced Latte
  '130033f6-dd70-4178-8366-945ea9674199': {
    'Almond Milk': ALMENDRA_POR_ENTERA,
    'Coconut Milk': COCO_POR_ENTERA,
    'Lactose free': DESLACTOSADA_POR_ENTERA,
    Oatmilk: AVENA_POR_ENTERA,
  },
  // Chai Latte
  '5153b158-4329-4ffd-9e79-9cc9d4f06a2a': {
    'Almond Milk': ALMENDRA_POR_ENTERA,
    'Coconut Milk': COCO_POR_ENTERA,
    'Lactose free': DESLACTOSADA_POR_ENTERA,
    Oatmilk: AVENA_POR_ENTERA,
  },
  // Coffee Frap
  'ad75d625-2fef-4ce3-8a3f-1e3c049ebbcf': {
    'Extra Double shot (36ml)': { cantidad: { insumo: CAFE_WHITE, valor: 36 } },
    'Almond Milk': ALMENDRA_POR_ENTERA,
    'Coconut Milk': COCO_POR_ENTERA,
    'Lactose free': DESLACTOSADA_POR_ENTERA,
    Oatmilk: AVENA_POR_ENTERA,
  },
  // Cold brew
  '00f47aba-88e6-4ebc-a815-5833f8b29871': {
    'Cold brew - Kraft': { cambia: { de: GRANO_BLACK, a: GRANO_KRAFT } },
    'Cold brew - White': { cambia: { de: GRANO_BLACK, a: GRANO_WHITE } },
  },
  // Espresso Tonic
  '4af99017-fa21-4a12-8aa1-213a145b8d4b': {
    'Extra Double shot (36ml)': { cantidad: { insumo: CAFE_WHITE, valor: 36 } },
  },
  // Flat Caramel
  'f33b95a8-a338-4009-8c03-42edfd81bb6a': {
    'Extra Double shot (36ml)': { cantidad: { insumo: CAFE_WHITE, valor: 36 } },
    'Almond Milk': ALMENDRA_POR_ENTERA,
    'Coconut Milk': COCO_POR_ENTERA,
    'Lactose free': DESLACTOSADA_POR_ENTERA,
    Oatmilk: AVENA_POR_ENTERA,
  },
  // Gelato Frappé Chai
  '0252e4e5-3d19-49c1-9f01-2b0f72c1e21b': {
    'Almond Milk': ALMENDRA_POR_ENTERA, // Rappi; leche entera directa en los dos tamaños (2026-12-11)
    'Coconut Milk': COCO_POR_ENTERA, // Rappi; leche entera directa en los dos tamaños (2026-12-11)
    'Lactose free (Gelato)': DESLACTOSADA_POR_ENTERA,
    'Oatmilk (Gelato)': AVENA_POR_ENTERA,
  },
  // Gelato Frappé Coffee
  'adfc682f-380c-41a9-a83d-63f94e0d3042': {
    'Extra Double shot (36ml)': { cantidad: { insumo: CAFE_WHITE, valor: 36 } },
    'Almond Milk': ALMENDRA_POR_ENTERA, // Rappi; leche entera directa en los dos tamaños (2026-12-11)
    'Coconut Milk': COCO_POR_ENTERA, // Rappi; leche entera directa en los dos tamaños (2026-12-11)
    'Lactose free (Gelato)': DESLACTOSADA_POR_ENTERA,
    'Oatmilk (Gelato)': AVENA_POR_ENTERA,
  },
  // Gelato Frappé Matcha
  '22e7e73c-3f8e-471d-b86a-63a35fcfcb64': {
    'Almond Milk': ALMENDRA_POR_ENTERA, // Rappi; leche entera directa en los dos tamaños (2026-12-11)
    'Coconut Milk': COCO_POR_ENTERA, // Rappi; leche entera directa en los dos tamaños (2026-12-11)
    'Lactose free (Gelato)': DESLACTOSADA_POR_ENTERA,
    'Oatmilk (Gelato)': AVENA_POR_ENTERA,
  },
  // Hot Drip V60
  'e0b13ec8-1c24-4ed8-9be2-5198d63a5485': {
    'Hot Drip Kraft': { cambia: { de: GRANO_BLACK, a: GRANO_KRAFT } },
    'Hot Drip White': { cambia: { de: GRANO_BLACK, a: GRANO_WHITE } },
  },
  // Iced Black
  'cb33752f-e335-46ec-b091-a8a2229eb946': {
    'Extra Double shot (36ml)': { cantidad: { insumo: CAFE_WHITE, valor: 36 } },
  },
  // Iced Chocolate
  'c55e8b1f-300e-42f7-9c4a-f57b038c987e': {
    'Almond Milk': ALMENDRA_POR_ENTERA,
    'Coconut Milk': COCO_POR_ENTERA,
    'Lactose free': DESLACTOSADA_POR_ENTERA,
    Oatmilk: AVENA_POR_ENTERA,
    'Without Sprinkles': { cantidad: { insumo: CHIPS, valor: 0 } },
  },
  // Iced Mocha: leche entera directa en los dos tamaños y 4 g de chips, como el Iced Chocolate
  '52ca3526-121b-4b47-b833-fe8b6aec473a': {
    'Almond Milk': ALMENDRA_POR_ENTERA,
    'Coconut Milk': COCO_POR_ENTERA,
    'Lactose free': DESLACTOSADA_POR_ENTERA,
    Oatmilk: AVENA_POR_ENTERA,
    'Without Sprinkles': { cantidad: { insumo: CHIPS, valor: 0 } },
  },
  // Iced Latte
  'fcf0d45d-76b2-48a4-8d96-d8abc228eca8': {
    'Extra Double shot (36ml)': { cantidad: { insumo: CAFE_WHITE, valor: 36 } },
    'Almond Milk': ALMENDRA_POR_ENTERA,
    'Coconut Milk': COCO_POR_ENTERA,
    'Lactose free': DESLACTOSADA_POR_ENTERA,
    Oatmilk: AVENA_POR_ENTERA,
  },
  // Iced Latte + Cookie Tradicional: leche entera directa en Chica y Grande desde que tiene tamaños (Carlos, 2026-12-11)
  '480a3080-d543-4540-adfc-d4e64ba06248': {
    'Extra Double shot (36ml)': { cantidad: { insumo: CAFE_WHITE, valor: 36 } },
    'Almond Milk': ALMENDRA_POR_ENTERA,
    'Coconut Milk': COCO_POR_ENTERA,
    'Lactose free': DESLACTOSADA_POR_ENTERA,
    Oatmilk: AVENA_POR_ENTERA,
  },
  // Iced Latte + Ham & Cheese Sandwich
  'e95e45e9-b5fc-4d10-ab5c-170e13cedf15': {
    'Almond Milk': ALMENDRA_POR_ENTERA,
    'Coconut Milk': COCO_POR_ENTERA,
    'Extra Double shot (36ml)': { cantidad: { insumo: CAFE_WHITE, valor: 36 } },
    'Lactose free': DESLACTOSADA_POR_ENTERA,
    Oatmilk: AVENA_POR_ENTERA,
  },
  // Iced Vanilla
  '15556232-34f4-490e-a9b7-0c01998bc4c1': {
    'Average Vanilla (10ml)': { cantidad: { insumo: VAINILLA, valor: 10 } },
    'Extra Double shot (36ml)': { cantidad: { insumo: CAFE_WHITE, valor: 36 } },
    'Almond Milk': ALMENDRA_POR_ENTERA,
    'Coconut Milk': COCO_POR_ENTERA,
    'Lactose free': DESLACTOSADA_POR_ENTERA,
    Oatmilk: AVENA_POR_ENTERA,
    'Less Vanilla (10ml)': { cantidad: { insumo: VAINILLA, valor: 10 } },
    'More Vanilla (15ml)': { cantidad: { insumo: VAINILLA, valor: 15 } },
    'More Vanilla (20ml)': { cantidad: { insumo: VAINILLA, valor: 20 } },
    'Without Sprinkles': { cantidad: { insumo: CHIPS, valor: 0 } },
  },
  // Ichigo Matcha
  'e201b60f-62e1-4c56-80e5-2b4873baf74f': {
    'Average Vanilla (10ml)': { cantidad: { insumo: VAINILLA, valor: 10 } },
    'Almond Milk': ALMENDRA_POR_ENTERA,
    'Coconut Milk': COCO_POR_ENTERA,
    'Lactose free': DESLACTOSADA_POR_ENTERA,
    Oatmilk: AVENA_POR_ENTERA,
    'Less Vanilla (10ml)': { cantidad: { insumo: VAINILLA, valor: 10 } },
    'More Vanilla (15ml)': { cantidad: { insumo: VAINILLA, valor: 15 } },
    'More Vanilla (20ml)': { cantidad: { insumo: VAINILLA, valor: 20 } },
  },
  // Isopure Iced Latte
  '1a316b88-1212-4403-9dfd-4de2652653ab': {
    'Extra Double shot (36ml)': { cantidad: { insumo: CAFE_WHITE, valor: 36 } },
    'Almond Milk': ALMENDRA_POR_ENTERA,
    'Coconut Milk': COCO_POR_ENTERA,
    'Lactose free': DESLACTOSADA_POR_ENTERA,
    Oatmilk: AVENA_POR_ENTERA,
  },
  // Isopure Iced Matcha
  'be97f8cd-e66b-4dca-a38a-c971bdecd3d3': {
    'Almond Milk': ALMENDRA_POR_ENTERA,
    'Coconut Milk': COCO_POR_ENTERA,
    'Lactose free': DESLACTOSADA_POR_ENTERA,
    Oatmilk: AVENA_POR_ENTERA,
  },
  // Macchiato
  '4255bb6b-1a50-42a4-896d-d3f424b6ceab': {
    'Extra Double shot (36ml)': { cantidad: { insumo: CAFE_WHITE, valor: 36 } },
    'Almond Milk': ALMENDRA_POR_ENTERA,
    'Coconut Milk': COCO_POR_ENTERA,
    'Lactose free': DESLACTOSADA_POR_ENTERA,
    Oatmilk: AVENA_POR_ENTERA,
  },
  // Mad Mocha
  'da45b5bd-3eca-452e-a18e-5a558e4dc517': {
    'Extra Double shot (36ml)': { cantidad: { insumo: CAFE_WHITE, valor: 36 } },
    'Almond Milk': ALMENDRA_POR_ENTERA,
    'Coconut Milk': COCO_POR_ENTERA,
    'Lactose free': DESLACTOSADA_POR_ENTERA,
    Oatmilk: AVENA_POR_ENTERA,
  },
  // Matcha Frap
  'bb72c7a6-d900-4d47-bf56-4a74654ccf4b': {
    'Almond Milk': ALMENDRA_POR_ENTERA,
    'Coconut Milk': COCO_POR_ENTERA,
    'Lactose free': DESLACTOSADA_POR_ENTERA,
    Oatmilk: AVENA_POR_ENTERA,
  },
  // Matcha Iced Latte
  '9756eec9-1f09-45ee-a45b-21ac8c54bb22': {
    'Almond Milk': ALMENDRA_POR_ENTERA,
    'Coconut Milk': COCO_POR_ENTERA,
    'Lactose free': DESLACTOSADA_POR_ENTERA,
    Oatmilk: AVENA_POR_ENTERA,
  },
  // Matcha Iced Latte + Lemon Cake
  'a1455ee0-cb6d-4195-bd11-01660fc56cb3': {
    'Almond Milk': ALMENDRA_POR_ENTERA,
    'Coconut Milk': COCO_POR_ENTERA,
    'Lactose free': DESLACTOSADA_POR_ENTERA,
    Oatmilk: AVENA_POR_ENTERA,
  },
  // Matcha Iced Mint
  '4b651700-0745-42fe-8e78-7b44dbdb66ee': {
    'Almond Milk': ALMENDRA_POR_ENTERA,
    'Coconut Milk': COCO_POR_ENTERA,
    'Lactose free': DESLACTOSADA_POR_ENTERA,
    Oatmilk: AVENA_POR_ENTERA,
  },
  // Matcha Latte
  'c7ca994c-897c-45d7-a62f-a7ba2f66bbce': {
    'Almond Milk': ALMENDRA_POR_ENTERA,
    'Coconut Milk': COCO_POR_ENTERA,
    'Lactose free': DESLACTOSADA_POR_ENTERA,
    Oatmilk: AVENA_POR_ENTERA,
  },
  // Matcha Vanilla Latte
  '3f7f8456-b0a4-49fd-be25-32c1f4b0e17c': {
    'Almond Milk': ALMENDRA_POR_ENTERA,
    'Coconut Milk': COCO_POR_ENTERA,
    'Lactose free': DESLACTOSADA_POR_ENTERA,
    Oatmilk: AVENA_POR_ENTERA,
    'Less Vanilla (5ml)': { cantidad: { insumo: VAINILLA, valor: 5 } },
    'More Vanilla (15ml)': { cantidad: { insumo: VAINILLA, valor: 15 } },
  },
  // Nutty Latte (Signature)
  '28d68f0b-1896-491a-9350-02ca52d7d1bd': {
    'Extra Double shot (36ml)': { cantidad: { insumo: CAFE_WHITE, valor: 36 } },
  },
  // Peppermint Mocha Iced Latte (alta 2026-11-17, como Mad Mocha)
  '3e5d0c52-63d5-4fee-825c-1923222e6908': {
    'Extra Double shot (36ml)': { cantidad: { insumo: CAFE_WHITE, valor: 36 } },
    'Almond Milk': ALMENDRA_POR_ENTERA,
    'Coconut Milk': COCO_POR_ENTERA,
    'Lactose free': DESLACTOSADA_POR_ENTERA,
    Oatmilk: AVENA_POR_ENTERA,
  },
  // Peppermint Mocha Iced Matcha (alta 2026-11-17, como Matcha Iced Mint)
  '6e3ce350-c788-45ac-a482-d84ca8c7b82c': {
    'Almond Milk': ALMENDRA_POR_ENTERA,
    'Coconut Milk': COCO_POR_ENTERA,
    'Lactose free': DESLACTOSADA_POR_ENTERA,
    Oatmilk: AVENA_POR_ENTERA,
  },
  // Peppermint Mocha Latte (alta 2026-11-17, como Mad Mocha)
  '4fa37a2c-e30b-4e0b-89bc-210faa97522c': {
    'Extra Double shot (36ml)': { cantidad: { insumo: CAFE_WHITE, valor: 36 } },
    'Almond Milk': ALMENDRA_POR_ENTERA,
    'Coconut Milk': COCO_POR_ENTERA,
    'Lactose free': DESLACTOSADA_POR_ENTERA,
    Oatmilk: AVENA_POR_ENTERA,
  },
  // Peppermint Mocha Matcha Latte (alta 2026-11-17, como Matcha Iced Mint)
  '7378c4b9-2dc9-460b-8f35-5d27a38be89f': {
    'Almond Milk': ALMENDRA_POR_ENTERA,
    'Coconut Milk': COCO_POR_ENTERA,
    'Lactose free': DESLACTOSADA_POR_ENTERA,
    Oatmilk: AVENA_POR_ENTERA,
  },
  // Pumpkin Iced Latte
  '38847fe5-2d6f-4050-9fd7-aa94bb3d4024': {
    'Extra Double shot (36ml)': { cantidad: { insumo: CAFE_WHITE, valor: 36 } },
    'Almond Milk': ALMENDRA_POR_ENTERA,
    'Coconut Milk': COCO_POR_ENTERA,
    'Lactose free': DESLACTOSADA_POR_ENTERA,
    Oatmilk: AVENA_POR_ENTERA,
  },
  // Pumpkin Latte
  '170be377-ff76-4bbc-b6d5-85cd9708b21c': {
    'Extra Double shot (36ml)': { cantidad: { insumo: CAFE_WHITE, valor: 36 } },
    'Almond Milk': ALMENDRA_POR_ENTERA,
    'Coconut Milk': COCO_POR_ENTERA,
    'Lactose free': DESLACTOSADA_POR_ENTERA,
    Oatmilk: AVENA_POR_ENTERA,
    // Solo Rappi («Ajusta tu creamer», rappi-pos.ts): la receta lleva 30 ml en Chica y Grande (= Medio, Carlo).
    'Less Creamer (20ml)': { cantidad: { insumo: CREAMER_PUMPKIN, valor: 20 } },
    'More Creamer (40ml)': { cantidad: { insumo: CREAMER_PUMPKIN, valor: 40 } },
  },
  // Pumpkin Spice Frap
  '7769fb2e-d7ac-46b6-abeb-e23634d40bd5': {
    'Extra Double shot (36ml)': { cantidad: { insumo: CAFE_WHITE, valor: 36 } },
    'Almond Milk': ALMENDRA_POR_ENTERA,
    'Coconut Milk': COCO_POR_ENTERA,
    'Lactose free': DESLACTOSADA_POR_ENTERA,
    Oatmilk: AVENA_POR_ENTERA,
  },
  // Pure Black (Double Shot)
  '89e80a88-123d-4b13-b166-f4e56c506525': {
    'Extra Double shot (36ml)': { cantidad: { insumo: CAFE_BLACK, valor: 36 } },
  },
  // Pure Black (Single Shot)
  'd9954c93-6a80-45f6-95fb-579b837a62be': {
    'Extra Double shot (36ml)': { cantidad: { insumo: CAFE_BLACK, valor: 36 } },
  },
  // Salted Caramel
  '7867787b-4957-485c-822b-3106558d33a1': {
    'Extra Double shot (36ml)': { cantidad: { insumo: CAFE_WHITE, valor: 36 } },
    'Almond Milk': ALMENDRA_POR_ENTERA,
    'Coconut Milk': COCO_POR_ENTERA,
    'Lactose free': DESLACTOSADA_POR_ENTERA,
    Oatmilk: AVENA_POR_ENTERA,
  },
  // Salted Caramel Frap
  '052a61f6-55ff-4ac8-9459-ab4939789420': {
    'Extra Double shot (36ml)': { cantidad: { insumo: CAFE_WHITE, valor: 36 } },
    'Almond Milk': ALMENDRA_POR_ENTERA,
    'Coconut Milk': COCO_POR_ENTERA,
    'Lactose free': DESLACTOSADA_POR_ENTERA,
    Oatmilk: AVENA_POR_ENTERA,
  },
  // Sora Iced Latte (Signature)
  '087d714a-45ca-44da-a3ad-55ce92a2bccb': {
    'Almond Milk': ALMENDRA_POR_ENTERA,
    'Coconut Milk': COCO_POR_ENTERA,
    'Lactose free': DESLACTOSADA_POR_ENTERA,
    Oatmilk: AVENA_POR_ENTERA,
  },
  // Sora Latte (Signature)
  '2cc57a88-1966-4f7d-9604-461978c7c252': {
    'Almond Milk': ALMENDRA_POR_ENTERA,
    'Coconut Milk': COCO_POR_ENTERA,
    'Lactose free': DESLACTOSADA_POR_ENTERA,
    Oatmilk: AVENA_POR_ENTERA,
  },
  // Taro Frap
  '817fe3be-7d8b-49be-8e1a-6acde12ccb1c': {
    'Almond Milk': ALMENDRA_POR_ENTERA,
    'Coconut Milk': COCO_POR_ENTERA,
    'Lactose free': DESLACTOSADA_POR_ENTERA,
    Oatmilk: AVENA_POR_ENTERA,
  },
  // True White
  'a96339d6-80e7-440b-a33b-bca51440d8e6': {
    'Extra Double shot (36ml)': { cantidad: { insumo: CAFE_WHITE, valor: 36 } },
    'Almond Milk': ALMENDRA_POR_ENTERA,
    'Coconut Milk': COCO_POR_ENTERA,
    'Lactose free': DESLACTOSADA_POR_ENTERA,
    Oatmilk: AVENA_POR_ENTERA,
  },
  // True White + Croissant Serrano & Gouda: leche entera directa en los dos tamaños, como el True White (2026-12-10)
  '14c61cda-2564-402a-b70f-82ebafc8d7b4': {
    'Almond Milk': ALMENDRA_POR_ENTERA,
    'Coconut Milk': COCO_POR_ENTERA,
    'Extra Double shot (36ml)': { cantidad: { insumo: CAFE_WHITE, valor: 36 } },
    'Lactose free': DESLACTOSADA_POR_ENTERA,
    Oatmilk: AVENA_POR_ENTERA,
  },
  // True White + Croissant filled with cheese and ham
  'fd4c5628-6681-47dd-ab01-2d0de8ae6d28': {
    'Almond Milk': ALMENDRA_POR_ENTERA,
    'Coconut Milk': COCO_POR_ENTERA,
    'Extra Double shot (36ml)': { cantidad: { insumo: CAFE_WHITE, valor: 36 } },
    'Lactose free': DESLACTOSADA_POR_ENTERA,
    Oatmilk: AVENA_POR_ENTERA,
  },
  // True White + Grilled Ham & Cheese Sandwich: leche entera directa en los dos tamaños, como el True White (2026-12-10)
  'd950794b-23cf-4f1c-a775-ee71f5001eff': {
    'Almond Milk': ALMENDRA_POR_ENTERA,
    'Coconut Milk': COCO_POR_ENTERA,
    'Extra Double shot (36ml)': { cantidad: { insumo: CAFE_WHITE, valor: 36 } },
    'Lactose free': DESLACTOSADA_POR_ENTERA,
    Oatmilk: AVENA_POR_ENTERA,
  },
  // True White + Pain Au Chocolat: leche entera directa en Chica y Grande desde que tiene tamaños (Carlos, 2026-12-11)
  '370a151c-2cc8-4d54-bea6-0b81310637e7': {
    'Extra Double shot (36ml)': { cantidad: { insumo: CAFE_WHITE, valor: 36 } },
    'Almond Milk': ALMENDRA_POR_ENTERA,
    'Coconut Milk': COCO_POR_ENTERA,
    'Lactose free': DESLACTOSADA_POR_ENTERA,
    Oatmilk: AVENA_POR_ENTERA,
  },
  // True White + Pan de Muerto
  'e500b148-2921-4139-bdf0-184dcb567900': {
    'Extra Double shot (36ml)': { cantidad: { insumo: CAFE_WHITE, valor: 36 } },
  },
  // Urban Chocolate
  '2c8b49a6-7b2f-489e-8932-1d1ff8c7754c': {
    'Almond Milk': ALMENDRA_POR_ENTERA,
    'Coconut Milk': COCO_POR_ENTERA,
    'Lactose free': DESLACTOSADA_POR_ENTERA,
    Oatmilk: AVENA_POR_ENTERA,
  },
  // Vanilla Latte
  '1183a781-40b8-4654-9f49-92d317873907': {
    'Extra Double shot (36ml)': { cantidad: { insumo: CAFE_WHITE, valor: 36 } },
    'Almond Milk': ALMENDRA_POR_ENTERA,
    'Coconut Milk': COCO_POR_ENTERA,
    'Lactose free': DESLACTOSADA_POR_ENTERA,
    Oatmilk: AVENA_POR_ENTERA,
    'Less Vanilla (5ml)': { cantidad: { insumo: VAINILLA, valor: 5 } },
    'More Vanilla (15ml)': { cantidad: { insumo: VAINILLA, valor: 15 } },
  },
  // Vanilla Latte + Pain au Chocolat
  '2f38f651-98ba-4937-b541-b060854f45a7': {
    'Extra Double shot (36ml)': { cantidad: { insumo: CAFE_WHITE, valor: 36 } },
  },
  // Recetas del 2026-12-09 (recetario de Canva) con la misma regla que las demás: leche entera directa en sus dos
  // tamaños → leches vegetales y deslactosada en lugar de la entera (Carlo, 2026-10-30); café White 18 g en los dos
  // tamaños → Extra Double = 36 g.
  // Coconut Matcha Latte (alta 2026-12-09): 250 / 170 ml de leche entera
  '58fff580-f38b-45f8-a14d-dfff4c2e8ad1': {
    'Almond Milk': ALMENDRA_POR_ENTERA,
    'Coconut Milk': COCO_POR_ENTERA,
    'Lactose free': DESLACTOSADA_POR_ENTERA,
    Oatmilk: AVENA_POR_ENTERA,
  },
  // Foam Coconut Matcha (alta 2026-12-09): 280 / 200 ml de leche entera
  '00c5e340-933f-44fa-a7f1-fc0ab38fc713': {
    'Almond Milk': ALMENDRA_POR_ENTERA,
    'Coconut Milk': COCO_POR_ENTERA,
    'Lactose free': DESLACTOSADA_POR_ENTERA,
    Oatmilk: AVENA_POR_ENTERA,
  },
  // Gingerbread Iced Latte (alta 2026-12-09): 290 / 170 ml de leche entera y 18 g de café White
  'b0e6edcd-a1ac-4c53-ac20-7b7c4dd339db': {
    'Extra Double shot (36ml)': { cantidad: { insumo: CAFE_WHITE, valor: 36 } },
    'Almond Milk': ALMENDRA_POR_ENTERA,
    'Coconut Milk': COCO_POR_ENTERA,
    'Lactose free': DESLACTOSADA_POR_ENTERA,
    Oatmilk: AVENA_POR_ENTERA,
  },
  // Gingerbread Latte (alta 2026-12-09): 250 / 170 ml de leche entera y 18 g de café White
  '7e2f7ab3-908a-478e-b6b2-a2afdb043ae0': {
    'Extra Double shot (36ml)': { cantidad: { insumo: CAFE_WHITE, valor: 36 } },
    'Almond Milk': ALMENDRA_POR_ENTERA,
    'Coconut Milk': COCO_POR_ENTERA,
    'Lactose free': DESLACTOSADA_POR_ENTERA,
    Oatmilk: AVENA_POR_ENTERA,
  },
  // Félix Schorle: la receta es la lata de frambuesa (FRAMBUESA 1, MARACUYA 0); la de maracuyá cambia la lata.
  'fb4ffbc7-8a31-4261-8534-c9885f51fc58': {
    'Veracruz Passion Fruit': { cambia: { de: 'FELIX SCHORLE FRAMBUESA', a: 'FELIX SCHORLE MARACUYA' } },
  },
  // Mug: la receta es la taza blanca (COFFEE MUG 300 ML WHITE 1, BLACK 0); la negra cuesta lo suyo.
  'cef677b4-0976-4640-8bc7-2ce82337466f': {
    'Mug Black': { cambia: { de: 'COFFEE MUG 300 ML WHITE', a: 'COFFEE MUG 300 ML BLACK' } },
  },
};

/**
 * Recetario oficial 2026 (Canva, leído el 2026-12-09; decisión 11 de Carlos, mismo día): miel y jarabes Más/Menos.
 * Miel: Less / Average / More Honey = 5 / 10 / 15 ml. Ninguna receta la trae, así que se agrega (MIEL DE ABEJA 1 LT
 * está en la lista cerrada de sustitutos de la RPC). Va en las bebidas donde el recetario la ofrece y el POS la vende.
 */
const MIEL = 'MIEL DE ABEJA 1 LT';
const CON_MIEL: Readonly<Record<string, Ajuste>> = {
  'Less Honey': { agrega: { insumo: MIEL, valor: 5 } },
  'Average Honey': { agrega: { insumo: MIEL, valor: 10 } },
  'More Honey': { agrega: { insumo: MIEL, valor: 15 } },
};
const RECETAS_CON_MIEL = [
  '500360bd-fd76-4e22-bf01-9bd3ed6e2ae7', // Americano (2AM)
  'a96339d6-80e7-440b-a33b-bca51440d8e6', // True White (4TW)
  'c7ca994c-897c-45d7-a62f-a7ba2f66bbce', // Matcha Latte (5MC)
  'fcf0d45d-76b2-48a4-8d96-d8abc228eca8', // Iced Latte (5IL)
  'cb33752f-e335-46ec-b091-a8a2229eb946', // Iced Black (6ICB)
  '9756eec9-1f09-45ee-a45b-21ac8c54bb22', // Matcha Iced Latte (4MIL)
  '4255bb6b-1a50-42a4-896d-d3f424b6ceab', // Macchiato (MACCHIAPP)
  '5153b158-4329-4ffd-9e79-9cc9d4f06a2a', // Chai Latte (6CM)
  '130033f6-dd70-4178-8366-945ea9674199', // Chai Iced Latte (1ICHAI)
  '07382fb6-ea6e-4c4e-bd98-a112daf1d62f', // Chai Latte + Lemon Cake (CHALEMAPP)
  // Combos cuya bebida es el Iced Latte o el True White, que la llevan en el recetario:
  'e95e45e9-b5fc-4d10-ab5c-170e13cedf15', // Iced Latte + Ham & Cheese Sandwich (MISICEDAPP)
  '480a3080-d543-4540-adfc-d4e64ba06248', // Iced Latte + Cookie Tradicional
  'fd4c5628-6681-47dd-ab01-2d0de8ae6d28', // True White + Croissant filled with cheese and ham (TRWCROAPP)
  // Isopure: Less / Average / More Honey agregan la miel; sin miel no se consume (Carlos, 2026-12-11)
  '1a316b88-1212-4403-9dfd-4de2652653ab', // Isopure Iced Latte
  'be97f8cd-e66b-4dca-a38a-c971bdecd3d3', // Isopure Iced Matcha
];
/**
 * Jarabes con Más/Menos sin ml en el nombre (los de vainilla ya traen los ml): Menos y Más = receta ∓ 5 ml. Calientes
 * 5 / 10 / 15 ml, fríos 10 / 15 / 20 ml (Canva). «Average» ya es neutra (= receta).
 */
const jarabe = (insumo: string, menos: number, mas: number, nombreMenos: string, nombreMas: string) => ({
  [nombreMenos]: { cantidad: { insumo, valor: menos } },
  [nombreMas]: { cantidad: { insumo, valor: mas } },
});
const JARABES_CANVA: Record<string, Readonly<Record<string, Ajuste>>> = {
  // Flat Caramel: 10 ml de jarabe de caramelo
  'f33b95a8-a338-4009-8c03-42edfd81bb6a': jarabe(
    'JARABE DE CARAMELO 1 LT (3 PZAS)',
    5,
    15,
    'Less Caramel (hot)',
    'More Caramel (hot)',
  ),
  // Salted Caramel: 15 ml de jarabe de caramelo salado
  '7867787b-4957-485c-822b-3106558d33a1': jarabe(
    'JARABE DE CARAMELO SALADO 1 LT (3 PZAS)',
    10,
    20,
    'Less Salted Caramel (cold)',
    'More Salted Caramel (cold)',
  ),
  // Salted Caramel Frap: también 15 ml de jarabe de caramelo salado (frío)
  '052a61f6-55ff-4ac8-9459-ab4939789420': jarabe(
    'JARABE DE CARAMELO SALADO 1 LT (3 PZAS)',
    10,
    20,
    'Less Salted Caramel (cold)',
    'More Salted Caramel (cold)',
  ),
  // Black Ginger: 15 ml de jarabe de jengibre
  'af7eeb7f-d1e2-4ea8-a8ab-d3c0f96b2e95': jarabe(
    JENGIBRE,
    10,
    20,
    'Less Gengibre (Black Ginger)',
    'More Gengibre (Black Ginger)',
  ),
  // Matcha Iced Mint: 15 ml de jarabe de menta
  '4b651700-0745-42fe-8e78-7b44dbdb66ee': jarabe(
    'JARABE DE MENTA 1 LT (3 PZAS)',
    10,
    20,
    'Less Mint',
    'More Mint',
  ),
};

/**
 * Respuestas de Carlos al PDF «Costeo Essentia: lo que falta» (2026-12-10), con el recetario oficial de Canva. El
 * recetario es uno solo: valen para todas las sucursales.
 * - Dirty Chai y Chocold Mint «With Coffee»: espresso doble = 18 g de café White, en Regular y Large.
 * - Americano y Cold brew con leche: 40 ml (Canva: «añada 40 ml de leche vaporizada»); deslactosada y vegetales, los
 *   mismos ml. Una sola leche por bebida: si el ticket trae «With Milk» y «Lactose free», cuenta la deslactosada.
 * - Agua de la Fresh Soda: Topo Chico (insumo de preparación; Perrier es solo de venta); la tónica es Schweppes.
 *   Matcha Iced Latte «With Sprinkles»: 4 g de chip. Los tres van en la lista de sustitutos (migración 122).
 * - Sora Iced Latte: el blend es mitad coco y mitad vainilla (receta 7.5 + 7.5 = 15 ml); Más y Menos = 20 y 10 ml.
 *   El Sora Latte caliente lleva el blend como subreceta: su Más/Menos sigue sin calcularse.
 */
const CON_CAFE: Ajuste = { agrega: { insumo: CAFE_WHITE, valor: 18 } };
const CON_LECHE = (conLeche: string): Readonly<Record<string, Ajuste>> => ({
  [conLeche]: { leche: { insumo: LECHE, valor: 40 } },
  'Lactose free': { leche: { insumo: DESLACTOSADA, valor: 40 } },
  Oatmilk: { leche: { insumo: 'LECHE AVENA', valor: 40 } },
  'Almond Milk': { leche: { insumo: 'LECHE ALMENDRA', valor: 40 } },
  'Coconut Milk': { leche: { insumo: 'LECHE COCO', valor: 40 } },
});
const COCO_VAINILLA = (total: number): Ajuste => ({
  cantidades: [
    { insumo: 'JARABE DE COCO 1 LT (1 PZA)', valor: total / 2 },
    { insumo: VAINILLA, valor: total / 2 },
  ],
});
/**
 * Sora Latte caliente: lleva 46 ml de mezcla (por litro: 108.7 ml de jarabe de coco, 108.7 de vainilla, terneatea y agua),
 * o sea 5 + 5 ml de jarabe. Menos = 75 % y Más = 125 % del jarabe (Carlos, 2026-12-10): ∓ 1.25 ml de cada uno.
 */
const SORA_JARABE = (delta: number): Ajuste => ({
  agregan: [
    { insumo: 'JARABE DE COCO 1 LT (1 PZA)', valor: delta },
    { insumo: VAINILLA, valor: delta },
  ],
});
/** Un solo tipo de chispas: las «blancas» del POS son el mismo chip de chocolate, 4 g (Carlos, 2026-12-10). */
const CON_CHISPAS: Ajuste = { agrega: { insumo: CHIPS, valor: 4 } };
/** Shot en bebidas sin café (Peppermint Mocha Matcha, Sora): 18 g de White, Single o Double (Carlos, 2026-12-10). */
const SHOT_WHITE: Ajuste = { agrega: { insumo: CAFE_WHITE, valor: 18 } };
const TOPO_CHICO = 'AGUA MINERAL TOPO CHICO 355 ML';
const TONICA = 'SCHWEPPES AGUA TÓNICA 296 ML';
const ESSENTIA_CANVA: Record<string, Readonly<Record<string, Ajuste>>> = {
  // Fresh Soda: agua con gas Topo Chico en la receta; «With Tonic» la cambia por tónica Schweppes, mismos ml (Canva:
  // «se puede personalizar con agua de filtro o tónica, la misma cantidad»; Carlos, 2026-12-10).
  // «With tonic Zero Sugar» se costea con la tónica normal (Carlos, 2026-12-11).
  'e5b9dc6b-e750-4a91-8120-065cd719582c': {
    'With Tonic (Fresh Soda)': { cambia: { de: TOPO_CHICO, a: TONICA } },
    'With tonic Zero Sugar': { cambia: { de: TOPO_CHICO, a: TONICA } },
  },
  '6465a09a-6612-4542-8298-67108c507e12': {
    'With Tonic (Fresh Soda)': { cambia: { de: TOPO_CHICO, a: TONICA } },
    'With tonic Zero Sugar': { cambia: { de: TOPO_CHICO, a: TONICA } },
  },
  // Black Ginger y Espresso Tonic: tónica en la receta; «With Sparkling Water» la cambia por Topo Chico, mismos ml.
  'af7eeb7f-d1e2-4ea8-a8ab-d3c0f96b2e95': {
    'With Sparkling Water (Fresh Soda)': { cambia: { de: TONICA, a: TOPO_CHICO } },
  },
  '4af99017-fa21-4a12-8aa1-213a145b8d4b': {
    'With Sparkling Water (Fresh Soda)': { cambia: { de: TONICA, a: TOPO_CHICO } },
  },
  // Matcha Iced Latte: la receta no lleva chispas; «With Sprinkles» = 4 g de chip de chocolate (Carlos, 2026-12-10)
  '9756eec9-1f09-45ee-a45b-21ac8c54bb22': {
    'With Sprinkles': CON_CHISPAS,
    'With White Sprinkles': CON_CHISPAS,
  },
  // Matcha Iced Mint: la receta no lleva chispas; «With White Sprinkles» (POS) y «With Sprinkles» (Rappi) = 4 g de chip
  '4b651700-0745-42fe-8e78-7b44dbdb66ee': {
    'With Sprinkles': CON_CHISPAS,
    'With White Sprinkles': CON_CHISPAS,
  },
  // Sora Latte caliente (SOLAAUAPP): Más / Menos jarabe; shot de café
  '2cc57a88-1966-4f7d-9604-461978c7c252': {
    'Less Coco Vanilla Flavor (5ml)': SORA_JARABE(-1.25),
    'More Coco Vanilla Flavor (15ml)': SORA_JARABE(1.25),
    'Single Shot (18ml)': SHOT_WHITE,
    'Double shot (36ml)': SHOT_WHITE,
  },
  // Peppermint Mocha Matcha Latte e Iced: shot de café
  '7378c4b9-2dc9-460b-8f35-5d27a38be89f': {
    'Single Shot (18ml)': SHOT_WHITE,
    'Double shot (36ml)': SHOT_WHITE,
  },
  '6e3ce350-c788-45ac-a482-d84ca8c7b82c': {
    'Single Shot (18ml)': SHOT_WHITE,
    'Double shot (36ml)': SHOT_WHITE,
  },
  // Coffee bag 250g + Tumbler 240ml: «Kraft» cambia la bolsa White por la Kraft (Carlos, 2026-12-10)
  '95c66c8f-c54a-4387-aa43-b3feb46c8e4b': {
    'Coffee bag 250g - Kraft': {
      cambia: {
        de: 'CAFE TOSTADO EN GRANO WHITE MERCH 250 GRAMOS',
        a: 'CAFÉ TOSTADO EN GRANO KRAFT MERCH 250 GRAMOS',
      },
    },
  },
  // Chai Latte (6CM), Chai Iced Latte (1ICHAI) y Chai Latte + Lemon Cake (CHALEMAPP)
  '5153b158-4329-4ffd-9e79-9cc9d4f06a2a': { 'With Coffee (Dirty Chai)': CON_CAFE },
  '130033f6-dd70-4178-8366-945ea9674199': { 'With Coffee (Dirty Chai)': CON_CAFE },
  // Iced Chocolate: el espresso doble va en lugar de los 10 ml de agua (agua en $0)
  'c55e8b1f-300e-42f7-9c4a-f57b038c987e': { 'With coffee (Chocold Mint)': CON_CAFE },
  // Americano y Cold brew: no llevan leche. Rappi manda «Milk» (leche entera) en lugar de «With Milk»: la misma leche,
  // una sola vez aunque lleguen las dos.
  '500360bd-fd76-4e22-bf01-9bd3ed6e2ae7': {
    ...CON_LECHE('With Milk (Americano)'),
    Milk: { leche: { insumo: LECHE, valor: 40 } },
  },
  '00f47aba-88e6-4ebc-a815-5833f8b29871': {
    ...CON_LECHE('With Milk (Cold Brew)'),
    Milk: { leche: { insumo: LECHE, valor: 40 } },
  },
  // Iced Blueberry Matcha y Chai Latte + Lemon Cake: leche entera directa en la receta; las otras leches la cambian, mismos
  // ml (leches vegetales decididas, PR #81)
  // Cold Drip V60 + Milk: 36 ml de leche entera en la receta; las otras leches la cambian, mismos ml
  '49ef4055-997e-4fcc-a52d-16aca66d964b': {
    'Almond Milk': ALMENDRA_POR_ENTERA,
    'Coconut Milk': COCO_POR_ENTERA,
    'Lactose free': DESLACTOSADA_POR_ENTERA,
    Oatmilk: AVENA_POR_ENTERA,
  },
  '4fb97fb3-b62f-4d7d-a9f5-db9d5cf5b5c9': {
    'Almond Milk': ALMENDRA_POR_ENTERA,
    'Coconut Milk': COCO_POR_ENTERA,
    'Lactose free': DESLACTOSADA_POR_ENTERA,
    Oatmilk: AVENA_POR_ENTERA,
  },
  '07382fb6-ea6e-4c4e-bd98-a112daf1d62f': {
    'With Coffee (Dirty Chai)': CON_CAFE,
    'Almond Milk': ALMENDRA_POR_ENTERA,
    'Coconut Milk': COCO_POR_ENTERA,
    'Lactose free': DESLACTOSADA_POR_ENTERA,
    Oatmilk: AVENA_POR_ENTERA,
  },
  // Sora Iced Latte (Signature)
  '087d714a-45ca-44da-a3ad-55ce92a2bccb': {
    'More Coco Vanilla Flavor (20ml)': COCO_VAINILLA(20),
    'Less Coco Vanilla Flavor (10ml)': COCO_VAINILLA(10),
  },
};

export const PERSONALIZACIONES_AJUSTADAS: Record<
  string,
  Readonly<Record<string, Ajuste>>
> = Object.fromEntries(
  [
    ...new Set([
      ...Object.keys(AJUSTES_BASE),
      ...RECETAS_CON_MIEL,
      ...Object.keys(JARABES_CANVA),
      ...Object.keys(ESSENTIA_CANVA),
    ]),
  ].map((id) => [
    id,
    {
      ...AJUSTES_BASE[id],
      ...(RECETAS_CON_MIEL.includes(id) ? CON_MIEL : {}),
      ...JARABES_CANVA[id],
      ...ESSENTIA_CANVA[id],
    },
  ]),
);

export const ajusteVerificado = (recetaId: string, nombre: string): Ajuste | undefined =>
  PERSONALIZACIONES_AJUSTADAS[recetaId]?.[nombre];
