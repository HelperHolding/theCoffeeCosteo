/**
 * Tamaños verificados por producto (receta de Costeo): qué vaso del POS («Regular - …ml» / «Large - …ml») corresponde
 * a qué tamaño de Costeo. Lista explícita, NUNCA una regla global: solo productos con evidencia de precio por tamaño en
 * 532 (E1 del doc 16, lotes 3 y 4) o con la receta del recetario oficial 2026 (doc 42: Fresh Sodas, Iced Blueberry Matcha,
 * Matcha Iced Mint y los Gelato Frappés Coffee y Matcha). Queda fuera, por ejemplo, el Gelato Frappé Chai (el POS lo
 * vende sin vaso: es de tamaño Único). «Sin vaso» se costea como Único o, si la receta tiene tamaños, como su Regular
 * (Carlos, 2026-12-10; ver costeo.ts).
 * Cambiar esta lista exige evidencia y revisión, como un lote.
 */
export const TAMANOS_VERIFICADOS: Record<string, Partial<Record<'Regular' | 'Large', 'Chica' | 'Grande'>>> = {
  // True White (4TW)
  'a96339d6-80e7-440b-a33b-bca51440d8e6': { Regular: 'Chica', Large: 'Grande' }, // E1, doc 16
  // Americano (2AM)
  '500360bd-fd76-4e22-bf01-9bd3ed6e2ae7': { Regular: 'Chica', Large: 'Grande' }, // E1, doc 16
  // Salted Caramel (2SC)
  '7867787b-4957-485c-822b-3106558d33a1': { Regular: 'Chica', Large: 'Grande' }, // E1, doc 16
  // Matcha Iced Latte (4MIL)
  '9756eec9-1f09-45ee-a45b-21ac8c54bb22': { Regular: 'Chica', Large: 'Grande' }, // E1, doc 16
  // Matcha Iced Latte + Lemon Cake (combo): Chica 14 oz y Grande 20 oz, como el Matcha Iced Latte (doc 44)
  'a1455ee0-cb6d-4195-bd11-01660fc56cb3': { Regular: 'Chica', Large: 'Grande' },
  // Combos que el POS vende con Regular y Large (+$10): pasan a Chica y Grande con tamanos-combos-lote-1 (doc 45)
  // Iced Latte + Ham & Cheese Sandwich (MISICEDAPP)
  'e95e45e9-b5fc-4d10-ab5c-170e13cedf15': { Regular: 'Chica', Large: 'Grande' }, // doc 45
  // Chica y Grande desde 2026-12-10 (Carlos: el Grande con las cantidades de la bebida grande; Gelato Chai, recetario de
  // Canva p.47). Van con el SQL de tamaños: Único → Chica, Grande nuevo.
  '0252e4e5-3d19-49c1-9f01-2b0f72c1e21b': { Regular: 'Chica', Large: 'Grande' }, // Gelato Frappé Chai (SHCI)
  '370a151c-2cc8-4d54-bea6-0b81310637e7': { Regular: 'Chica', Large: 'Grande' }, // True White + Pain au Chocolat
  '480a3080-d543-4540-adfc-d4e64ba06248': { Regular: 'Chica', Large: 'Grande' }, // Iced Latte + Cookie Tradicional
  // True White + Croissant filled with cheese and ham (TRWCROAPP)
  'fd4c5628-6681-47dd-ab01-2d0de8ae6d28': { Regular: 'Chica', Large: 'Grande' }, // doc 45
  // True White + Croissant Serrano & Gouda (TRUGOUAPP)
  '14c61cda-2564-402a-b70f-82ebafc8d7b4': { Regular: 'Chica', Large: 'Grande' }, // doc 45
  // True White + Grilled Ham & Cheese Sandwich (TRUMISAPP)
  'd950794b-23cf-4f1c-a775-ee71f5001eff': { Regular: 'Chica', Large: 'Grande' }, // doc 45
  // Iced Vanilla (1IC)
  '15556232-34f4-490e-a9b7-0c01998bc4c1': { Regular: 'Chica', Large: 'Grande' }, // E1, doc 16
  // Vanilla Latte (2VLT)
  '1183a781-40b8-4654-9f49-92d317873907': { Regular: 'Chica', Large: 'Grande' }, // E1, doc 16
  // Ichigo Matcha (9IMT)
  'e201b60f-62e1-4c56-80e5-2b4873baf74f': { Regular: 'Chica', Large: 'Grande' }, // E1, doc 16
  // Chai Iced Latte (1ICHAI)
  '130033f6-dd70-4178-8366-945ea9674199': { Regular: 'Chica', Large: 'Grande' }, // E1, doc 16
  // Isopure Iced Latte (PCFICEAPP)
  '1a316b88-1212-4403-9dfd-4de2652653ab': { Regular: 'Chica', Large: 'Grande' }, // E1, doc 16
  // Chai Latte (6CM)
  '5153b158-4329-4ffd-9e79-9cc9d4f06a2a': { Regular: 'Chica', Large: 'Grande' }, // E1, doc 16
  // Flat Caramel (1FC)
  'f33b95a8-a338-4009-8c03-42edfd81bb6a': { Regular: 'Chica', Large: 'Grande' }, // E1, doc 16
  // Isopure Iced Matcha (PCFMATAPP)
  'be97f8cd-e66b-4dca-a38a-c971bdecd3d3': { Regular: 'Chica', Large: 'Grande' }, // E1, doc 16
  // Sora Iced Latte (Signature) (SOICAUAPP)
  '087d714a-45ca-44da-a3ad-55ce92a2bccb': { Regular: 'Chica', Large: 'Grande' }, // E1, doc 16
  // Cold brew (1COLDB)
  '00f47aba-88e6-4ebc-a815-5833f8b29871': { Regular: 'Chica', Large: 'Grande' }, // E1, doc 16
  // Black Ginger (3BG)
  'af7eeb7f-d1e2-4ea8-a8ab-d3c0f96b2e95': { Regular: 'Chica', Large: 'Grande' }, // E1, doc 16
  // Mad Mocha (3MC)
  'da45b5bd-3eca-452e-a18e-5a558e4dc517': { Regular: 'Chica', Large: 'Grande' }, // E1, doc 16
  // Iced Black (6ICB)
  'cb33752f-e335-46ec-b091-a8a2229eb946': { Regular: 'Chica', Large: 'Grande' }, // E1, doc 16
  // Iced Chocolate (ICECHOAPP)
  'c55e8b1f-300e-42f7-9c4a-f57b038c987e': { Regular: 'Chica', Large: 'Grande' }, // E1, doc 16
  // Iced Mocha (ICEMOCAPP): vaso 14 oz Chica y 20 oz Grande en la receta; Rappi «Tradicional 440 ml» y «Grande 590 ml»
  // (+$12), igual que el Iced Chocolate (2026-12-10)
  '52ca3526-121b-4b47-b833-fe8b6aec473a': { Regular: 'Chica', Large: 'Grande' },
  // Sora Latte (Signature) (SOLAAUAPP)
  '2cc57a88-1966-4f7d-9604-461978c7c252': { Regular: 'Chica', Large: 'Grande' }, // E1, doc 16
  // Matcha Latte (5MC)
  'c7ca994c-897c-45d7-a62f-a7ba2f66bbce': { Regular: 'Chica', Large: 'Grande' }, // E1, doc 16
  // Matcha Vanilla Latte (7MVT)
  '3f7f8456-b0a4-49fd-be25-32c1f4b0e17c': { Regular: 'Chica', Large: 'Grande' }, // E1, doc 16
  // Peppermint Mocha (alta 2026-11-17, docs/bi/04): el POS los vende en Regular $99 y Large $109 (+$10) y Rappi en
  // tradicional/mediano y grande (+$12), como Mad Mocha (calientes 240/355 ml) y Matcha Iced Mint (fríos 440/600 ml).
  // Peppermint Mocha Iced Latte (PEPMIALPP)
  '3e5d0c52-63d5-4fee-825c-1923222e6908': { Regular: 'Chica', Large: 'Grande' },
  // Peppermint Mocha Iced Matcha (PEPIMLAPP)
  '6e3ce350-c788-45ac-a482-d84ca8c7b82c': { Regular: 'Chica', Large: 'Grande' },
  // Peppermint Mocha Latte (PEPMOLAPP)
  '4fa37a2c-e30b-4e0b-89bc-210faa97522c': { Regular: 'Chica', Large: 'Grande' },
  // Peppermint Mocha Matcha Latte (PEPMMLAPP)
  '7378c4b9-2dc9-460b-8f35-5d27a38be89f': { Regular: 'Chica', Large: 'Grande' },
  // Altas del recetario de Canva (2026-12-09): en los pedidos del POS del 6 y 8-dic llegan con «Regular - 240ml» /
  // «Large - 355ml» (calientes) y «Regular - 440ml» / «Large - 600ml» (fríos), Large a +$12.
  // Coconut Matcha Latte (COCMALAAP)
  '58fff580-f38b-45f8-a14d-dfff4c2e8ad1': { Regular: 'Chica', Large: 'Grande' },
  // Foam Coconut Matcha (FOACMAAPP)
  '00c5e340-933f-44fa-a7f1-fc0ab38fc713': { Regular: 'Chica', Large: 'Grande' },
  // Gingerbread Latte (GINBLAAPP)
  '7e2f7ab3-908a-478e-b6b2-a2afdb043ae0': { Regular: 'Chica', Large: 'Grande' },
  // Gingerbread Iced Latte (GINBILAPP)
  'b0e6edcd-a1ac-4c53-ac20-7b7c4dd339db': { Regular: 'Chica', Large: 'Grande' },
  // Pumpkin Iced Latte (CPUMICAPP)
  '38847fe5-2d6f-4050-9fd7-aa94bb3d4024': { Regular: 'Chica', Large: 'Grande' }, // lote 3, doc 26
  // Pumpkin Latte (CPUMLAAPP)
  '170be377-ff76-4bbc-b6d5-85cd9708b21c': { Regular: 'Chica', Large: 'Grande' }, // lote 3, doc 26
  // Pumpkin Spice Frap (CPUMFRAPP)
  '7769fb2e-d7ac-46b6-abeb-e23634d40bd5': { Regular: 'Chica', Large: 'Grande' }, // lote 3, doc 26
  // Salted Caramel Frap (SALFRAAPP)
  '052a61f6-55ff-4ac8-9459-ab4939789420': { Regular: 'Chica', Large: 'Grande' }, // lote 3, doc 26
  // Taro Frap (FRATARAPP)
  '817fe3be-7d8b-49be-8e1a-6acde12ccb1c': { Regular: 'Chica', Large: 'Grande' }, // lote 3, doc 26
  // Coffee Frap (COFFRAAPP)
  'ad75d625-2fef-4ce3-8a3f-1e3c049ebbcf': { Regular: 'Chica', Large: 'Grande' }, // lote 3, doc 26
  // Matcha Frap (FRAMATAPP)
  'bb72c7a6-d900-4d47-bf56-4a74654ccf4b': { Regular: 'Chica', Large: 'Grande' }, // lote 3, doc 26
  // Chai Frap (FRACHAAPP)
  // Grande: 50 g de base, 200 ml de leche y 312 g de hielo, igual en el recetario de Canva (Carlos, 2026-12-10)
  'a00da002-92a3-4a48-ab47-b62ee9aa6a13': { Regular: 'Chica', Large: 'Grande' }, // lote 3, doc 26
  // Iced Latte (5IL)
  'fcf0d45d-76b2-48a4-8d96-d8abc228eca8': { Regular: 'Chica', Large: 'Grande' }, // lote 4, doc 28
  // Urban Chocolate (4UC)
  '2c8b49a6-7b2f-489e-8932-1d1ff8c7754c': { Regular: 'Chica', Large: 'Grande' }, // lote 4, doc 28
  // Fresh Soda Passion fruit (FSOD4)
  '6465a09a-6612-4542-8298-67108c507e12': { Regular: 'Chica', Large: 'Grande' }, // recetario oficial p.44, doc 42
  // Fresh Soda Pink Lemonade (FSOD2)
  'e5b9dc6b-e750-4a91-8120-065cd719582c': { Regular: 'Chica', Large: 'Grande' }, // recetario oficial p.43, doc 42
  // Gelato Frappé Coffee (SHCO): pasa a Chica y Grande con tamanos-gelato-lote-1
  'adfc682f-380c-41a9-a83d-63f94e0d3042': { Regular: 'Chica', Large: 'Grande' }, // recetario oficial p.46, doc 42
  // Gelato Frappé Matcha (SHMA): pasa a Chica y Grande con tamanos-gelato-lote-1
  '22e7e73c-3f8e-471d-b86a-63a35fcfcb64': { Regular: 'Chica', Large: 'Grande' }, // recetario oficial p.48, doc 42
  // Iced Blueberry Matcha (ICEBLMAPP)
  '4fb97fb3-b62f-4d7d-a9f5-db9d5cf5b5c9': { Regular: 'Chica', Large: 'Grande' }, // recetario oficial p.59, doc 42
  // Matcha Iced Mint (7IC)
  '4b651700-0745-42fe-8e78-7b44dbdb66ee': { Regular: 'Chica', Large: 'Grande' }, // recetario oficial p.37, doc 42
};

/**
 * Panes y alimentos de tamaño Único: un vaso en el ticket (p. ej. «Large») es un error de captura y se costea el Único
 * (Carlos, 2026-12-10: «es un pan, no tiene tamaño»).
 */
export const SIN_TAMANO: ReadonlySet<string> = new Set([
  'dfc7c79e-a484-4e61-8306-063acc0fe9c8', // Banana Cake
  // Sándwiches de tamaño Único: Rappi a veces manda un vaso (2026-12-11, misma regla)
  'ff0a88ca-d7c0-4d73-84a3-125815f9274e', // Grilled Ham Cheese and Tomato Sandwich (BR3)
  'ae3742b2-0188-4fc3-88c4-533a8ecb40c9', // Grilled Ham & Cheese Sandwich (MQ1)
  '9c5f7529-8809-464a-a61a-911d507e2d03', // Grilled Cheese Sandwich (QQ2)
]);
