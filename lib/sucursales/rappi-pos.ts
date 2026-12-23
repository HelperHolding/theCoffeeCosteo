import { prorratear, type CustomNormal, type LineaNormal, type PedidoNormal } from './normalizar';
import type { PedidoRappi, ProductoRappi } from './rappi-portal';
import { enZona } from './tiempo';

/**
 * Traductor de pedidos de Rappi (portal de Partners, docs/rappi-portal) a la forma del POS, para que Ventas, Costeo y
 * Consumo los procesen con las MISMAS reglas que los del POS: código POS → receta (producto_codigo_pos), vaso
 * («Regular - 440ml»…) → tamaño verificado, personalizaciones neutras o con ajuste. Piloto: Namóra (docs/rappi-portal/04).
 *
 * Listas explícitas, NUNCA una regla global, como TAMANOS_VERIFICADOS. Lo que no está aquí no se adivina: un producto
 * sin equivalencia queda «sin enlace» y un acompañamiento sin equivalencia llega con su texto de Rappi (personalización
 * no calculada). Cambiar estas listas exige evidencia y revisión.
 */

/** Nombre del menú de Rappi normalizado: minúsculas, sin espacios dobles ni punto final. */
export const normalizarRappi = (s: string) =>
  s.replace(/\s+/g, ' ').trim().replace(/\.$/, '').toLocaleLowerCase('es-MX');

/**
 * Producto de Rappi → código POS (producto_codigo_pos). Evidencia: mismo producto en el menú del POS
 * (docs/conciliacion-brasil/36) con el nombre en español o ligeramente distinto; los tres combos del POS (MISICEDAPP,
 * TRWCROAPP, MATLEMAPP) son los mismos combos de Rappi. Lista para revisión de Carlo en docs/rappi-portal/04. Pan de
 * Muerto (docs/conciliacion-brasil/39): el Tradicional es PANMUEAPP; el de Naranja no tiene código en el POS y usa el
 * código propio RAPPIPANMUENAR (lote 7 de enlaces).
 */
export const PRODUCTOS_RAPPI: Readonly<Record<string, string>> = {
  americano: '2AM',
  'açai bowl': 'ACABOWAPP',
  'banana cake': 'CAKBANAPP',
  'black ginger': '3BG',
  brownie: 'BRO13',
  'chai frappé': 'FRACHAAPP',
  'chai iced latte': '1ICHAI',
  'chai latte': '6CM',
  'cinnamon roll': '5CR',
  'coffee frappé': 'COFFRAAPP',
  'cold brew': '1COLDB',
  'cold drip v60': '1CDV60',
  // Sin receta todavía (2026-10-30): quedan ligadas a su código del POS; cuentan solas cuando el código tenga receta.
  'cookie matcha & white chocolate': 'COOMATAPP',
  'cookie tradicional': 'COOTRAAPP',
  'cookie triple chocolate': 'COOCHOAPP',
  'croissant relleno de queso y jamón': 'CROSTUAPP',
  'croissant serrano & gouda': 'CROGOUAPP',
  'croissant traditional': '2FOOD2',
  // Mismo producto del POS: «Croissant with matcha cream» (CROMATAPP), con receta en Costeo (Carlos, 2026-12-11)
  'croissant con crema de matcha': 'CROMATAPP',
  'flat caramel': '1FC',
  'gelato frappé coffee': 'SHCO',
  'hazelnut cream croissant': 'HALCRCAPP',
  'hot drip v60': '1HDV60',
  'iced black': '6ICB',
  'iced chocolate': 'ICECHOAPP',
  'iced mocha': 'ICEMOCAPP', // Iced Mocha (receta y código del POS; el POS lo vendió hasta feb-2026)
  'iced latte': '5IL',
  'iced latte + sandwich jamón y queso': 'MISICEDAPP',
  'iced vanilla': '1IC',
  'ichigo matcha': '9IMT',
  'isopure iced latte': 'PCFICEAPP',
  'isopure iced matcha': 'PCFMATAPP',
  'kouign amann dulce de leche': 'KOAMDLAPP',
  'kouign amann': 'KOAMANAPP', // Kouign Amann (receta y código del POS; Rappi lo vende sin sabor)
  'roulette hazelnut': 'ROUHAZAPP', // Roulette Hazelnut (receta y código del POS)
  'rosca de reyes': 'REYROSAPP', // King’s Cake del POS (temporada; Rappi lo vende sin opciones)
  'kouign amann hazelnut': 'KOAMAVAPP',
  'lemon cake': 'CAKLEMAPP',
  'mad mocha': '3MC',
  'matcha frappé': 'FRAMATAPP',
  'matcha iced latte': '4MIL',
  'matcha iced latte + lemon cake': 'MATLEMAPP',
  'matcha iced mint': '7IC',
  'matcha latte': '5MC',
  'matcha vanilla latte': '7MVT',
  'mineral water perrier': 'WATPERAPP',
  'pain au chocolat': '3FOOD3',
  'pan de muerto con glaseado de naranja': 'RAPPIPANMUENAR',
  'pan de muerto tradicional': 'PANMUEAPP',
  // Peppermint Mocha (temporada, desde el 2026-11-12 en Rappi): mismo producto que en el POS. El Iced Matcha del POS
  // se llama en Rappi «Peppermint Mocha Matcha Iced Latte» (Productos_nuevos_Costeo_2026-11-17.xlsx, docs/bi/04).
  'peppermint mocha iced latte': 'PEPMIALPP',
  'peppermint mocha latte': 'PEPMOLAPP',
  'peppermint mocha matcha iced latte': 'PEPIMLAPP',
  'peppermint mocha matcha latte': 'PEPMMLAPP',
  'pumpkin iced latte': 'CPUMICAPP',
  'pumpkin latte': 'CPUMLAAPP',
  'pumpkin spice frap': 'CPUMFRAPP',
  'salted caramel': '2SC',
  'salted caramel frappé': 'SALFRAAPP',
  'sandwich jamón, queso, cherry y orégano': 'BR3',
  'sora iced latte': 'SOICAUAPP',
  'spooky biscuits': 'SPOBISAPP', // sin receta todavía, ligada a su código del POS
  'sora latte': 'SOLAAUAPP',
  'sándwich de tres quesos': 'QQ2',
  'sándwich jamón y queso': 'MQ1',
  'sándwich tres quesos al grill': 'QQ2',
  'taro frappé': 'FRATARAPP',
  'true white': '4TW',
  'true white + croissant de queso y jamón': 'TRWCROAPP',
  'tumbler (360ml) タンブラーカップ': '3TBB',
  'urban chocolat': '4UC',
  'vainilla latte': '2VLT',
  'white bag 250g': '1CBWB',
  // Auditoría de costeo (2026-11-27): nombres de Rappi sin enlace del 28-oct al 26-nov, cada uno igual a un producto del
  // menú MEX - A del POS. Evidencia: mismo nombre (o el de Rappi con su texto en japonés) y precio de Rappi = precio del
  // POS con el recargo de Rappi (Kraft $390 vs $300, Tumbler 240 $549 vs $426, Zoé $52 vs $45, Croque $98 vs $79…).
  // Los 4 Peppermint Mocha van en el PR #148, con sus tamaños y personalizaciones.
  'black edition 250g': '3CBBE',
  'croque monsieur': 'CROQMNAPP',
  'félix schorle': 'FELSCHAPP',
  'focaccia ham': 'FOCJAMAPP',
  'fresh soda passion fruit': 'FSOD4',
  'fresh soda pink lemonade': 'FSOD2',
  'gelato frappé chai': 'SHCI',
  'gelato frappé matcha': 'SHMA',
  'kit coffee editions ローストコーヒー豆': 'KITEDIAPP', // Kit Cafés Editions
  'kit white bag 1kg': 'KITWHIAPP', // Kit Café White 1kg
  'kraft edition 250g': '2CBKE',
  'kraft edition 250g クラフト版': '2CBKE',
  'sandwich jamón, queso. tomate y orégano': 'BR3', // Grilled Ham Cheese and Tomato Sandwich
  totebags: '1TB',
  'tumbler (240ml)': '4TBS',
  'tumbler (240ml) タンブラーカップ': '4TBS',
  'tumbler (360ml)': '3TBB',
  'white bag 250g グラウンドコーヒー': '1CBWB',
  'zoe water twist': 'ZOETWIAPP',
  'zoé water': 'ZOEWATAPP',
  // Partes de The Perfect Match (COMBOS_RAPPI) con otro nombre que el producto suelto.
  'croissant jamón y queso': 'CROSTUAPP',
  'iced vainilla': '1IC',
  // Partes de los combos con el menú de Rappi de diciembre (desde el 2026-11-28): mismos productos con otro nombre.
  'croissant de jamón y queso': 'CROSTUAPP',
  'croissant de queso y jamón': 'CROSTUAPP',
  'sándwich de jamon y queso': 'MQ1',
  // Con receta desde el 2026-12-09 (recetario de Canva); antes se ligaron sin receta (2026-11-27).
  'coconut matcha latte': 'COCMALAAP',
  'foam coconut matcha': 'FOACMAAPP',
  // Navidad (2026-12-09): Rappi los vende con el mismo nombre que el POS desde el 1-dic.
  'christmas gingerbread': 'GIBRNAAPP',
  'gingerbread iced latte': 'GINBILAPP',
  'gingerbread latte': 'GINBLAAPP',
};

/**
 * Productos que Rappi vende con el sabor como opción («Elige Tu Favorito»): el sabor elegido decide el producto (Carlo,
 * 2026-10-30). «Kouign Amann Dulce de Leche» con «Avellana» es el Kouign Amann de avellana (en Namóra, 2 unidades el 29
 * y el 30 de octubre). El renglón toma el nombre del producto de ese sabor: así un mismo nombre no queda con dos
 * códigos (ver identificador). Con «Dulce de Leche» es el mismo producto.
 */
const SABORES_RAPPI: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  'kouign amann dulce de leche': { avellana: 'Kouign Amann Hazelnut' },
};
const CATEGORIA_SABOR = 'elige tu favorito';

/**
 * Combos que solo existen en Rappi: se venden a su precio y se arman con sus partes (decisión de Carlo, 2026-10-29:
 * costo = suma de las partes). Cada parte sale de una categoría de acompañamientos; sus personalizaciones son las de
 * las categorías indicadas. Una parte sin receta deja el combo sin enlace (p. ej. Pan de Muerto,
 * docs/conciliacion-brasil/37).
 */
interface ParteCombo {
  /**
   * Categorías (normalizadas) cuyo acompañamiento elegido ES la parte (Rappi la renombra: «Elige tu bebida» y, desde
   * diciembre, «Elige tu bebida en tu combo»); o un producto fijo del combo.
   */
  eleccion?: readonly string[];
  fijo?: string;
  /** Categorías (normalizadas) de acompañamientos que personalizan esta parte. */
  personaliza: readonly string[];
}
/**
 * Rappi escribe la categoría del vaso de varias formas: «Elige el Tamaño», «Elige tu tamaño» (Pumpkin Iced Latte, True
 * White…) y «Elige el tamaño caliente» (True White). Desde el 2026-12-01 (menú nuevo, todas las sucursales):
 * «TAMAÑO FRIO» y «TAMAÑO CALIENTE» (y «Tamaño iced» en «Crea tu The Coffee»).
 */
const CATEGORIAS_TAMANO = [
  'elige el tamaño',
  'elige tu tamaño',
  'elige el tamaño caliente',
  'tamaño frio',
  'tamaño frío',
  'tamaño caliente',
  'tamaño iced',
] as const;
/**
 * En «Crea tu The Coffee» (diciembre) el vaso de la bebida a veces viene en una categoría con el nombre de la bebida,
 * con erratas: «Iced latte», «Icedl latte», «True White», «Tru whrite». Solo cuentan como tamaño dentro de ese combo.
 */
const TAMANO_EN_COMBO = ['iced latte', 'icedl latte', 'true white', 'tru whrite'] as const;
const BEBIDA = [
  'leche',
  'elige tu leche',
  'añade leche',
  'café',
  'cafe',
  'añade café',
  ...CATEGORIAS_TAMANO,
  'miel',
  'temperatura',
] as const;
/** Mayonesa del sándwich o croissant de un combo. */
const MAYONESA_COMBO = ['con mayonesa de chipotle', 'con mayonesa chipotle', 'sabor'] as const;
/** Jarabes y chispas de la bebida de un combo (si la bebida no los lleva, quedan a la vista como parcial). */
const JARABES_BEBIDA = ['vainilla', 'caramelo salado', 'caramelo', 'coco vainilla', 'chispitas'] as const;
export const COMBOS_RAPPI: Readonly<Record<string, readonly ParteCombo[]>> = {
  // Desde diciembre: «Elige tu bebida en tu combo», «Elige tu Sandwich» y la mayonesa en «SABOR».
  'crea tu the coffee': [
    {
      eleccion: ['elige tu bebida', 'elige tu bebida en tu combo'],
      personaliza: [...BEBIDA, ...TAMANO_EN_COMBO, ...JARABES_BEBIDA],
    },
    { eleccion: ['elige tu sandwich'], personaliza: MAYONESA_COMBO },
  ],
  'pan de muerto tradicional + true white': [
    { fijo: 'true white', personaliza: BEBIDA },
    { fijo: 'pan de muerto tradicional', personaliza: [] },
  ],
  // Desde el 2026-11-03 (341 unidades al 26-nov): bebida (Iced Latte, Salted Caramel, Iced Vainilla, True White o
  // Salted Caramel Frappé) + match (Cinnamon Roll o Croissant de jamón y queso), con los jarabes de cada bebida.
  // Desde diciembre: «Elige tu bebida match» y «Elige tu alimento match»; el jarabe de la bebida en «CARAMELO».
  'the perfect match': [
    {
      eleccion: ['elige tu bebida', 'elige tu bebida match'],
      personaliza: [...BEBIDA, ...JARABES_BEBIDA],
    },
    {
      eleccion: ['elige tu match', 'elige tu alimento match'],
      personaliza: MAYONESA_COMBO,
    },
  ],
};
/**
 * Menú de diciembre: a un pan, cake o sándwich se le puede añadir una bebida («Añade una bebida»: Iced latte, True White,
 * Americano). Se costea como combo: la bebida con su vaso, leche, café, miel y temperatura, y el alimento con su
 * mayonesa (Carlos, 2026-12-11). La línea queda aparte del alimento solo («<alimento> + bebida»).
 */
const CATEGORIA_ANADE_BEBIDA = 'añade una bebida';
const comboConBebida = (alimento: string): readonly ParteCombo[] => [
  { eleccion: [CATEGORIA_ANADE_BEBIDA], personaliza: [...BEBIDA, ...JARABES_BEBIDA] },
  { fijo: alimento, personaliza: MAYONESA_COMBO },
];

/**
 * Acompañamiento de Rappi → personalización del POS, por categoría normalizada (Rappi la escribe con variantes:
 * «Leche», «Leche.», «Leche Latte»…). `null` = descriptivo, se omite (el combo del POS ya es eso).
 */
/**
 * Bebidas calientes (código POS): en el POS y en Rappi van en Tradicional 240 ml o Grande 355 ml; las demás bebidas son
 * frías, en Tradicional 440 ml o Grande 600 ml (Carlos, 2026-11-18). Incluye los combos del POS con bebida caliente.
 */
const CALIENTES: ReadonlySet<string> = new Set([
  '2AM', // Americano
  '4TW', // True White
  '6CM', // Chai Latte
  '1FC', // Flat Caramel
  '3MC', // Mad Mocha
  '5MC', // Matcha Latte
  '7MVT', // Matcha Vanilla Latte
  '2VLT', // Vainilla Latte
  '4UC', // Urban Chocolat
  'CPUMLAAPP', // Pumpkin Latte
  'SOLAAUAPP', // Sora Latte
  'PEPMOLAPP', // Peppermint Mocha Latte
  'PEPMMLAPP', // Peppermint Mocha Matcha Latte
  'COCMALAAP', // Coconut Matcha Latte
  'GINBLAAPP', // Gingerbread Latte
  'TRWCROAPP', // True White + Croissant de queso y jamón
]);
/**
 * Bebidas de un solo tamaño (Único en Costeo): el tamaño que mande Rappi no es un vaso. Hot Drip V60 solo es
 * Tradicional caliente; Cold Drip V60 y + Milk, desde el 2026-12-09 (recetario de Canva: una porción; el POS no manda vaso).
 */
const SIN_TAMANO: ReadonlySet<string> = new Set(['1HDV60', '1CDV60', '1CDV60M']);
/**
 * Vaso del POS para el tamaño de Rappi. Rappi escribe el tamaño de muchas formas («Tradicional», «Tradicional 240 ml»,
 * «Mediano 440 ml», «Grande», «Grande 590 ml.»…) y sus ml no siempre corresponden a la bebida (un Americano llega como
 * «Grande 590 ml»): manda la palabra (Tradicional y Mediano = Regular, Grande = Large) y la bebida da los ml. Otra
 * palabra queda a la vista (fuera por tamaño), nunca como Grande.
 */
function vasoRappi(d: string, codigo: string): string | null | undefined {
  const palabra = d.split(' ')[0];
  const regular = ['tradicional', 'mediano'].includes(palabra);
  if (!regular && palabra !== 'grande') return undefined;
  if (SIN_TAMANO.has(codigo)) return null;
  const caliente = CALIENTES.has(codigo);
  return regular
    ? caliente
      ? 'Regular - 240ml'
      : 'Regular - 440ml'
    : caliente
      ? 'Large - 355ml'
      : 'Large - 600ml';
}
/**
 * Vaso de las bebidas de Rappi que llegan sin opción de tamaño. Hasta el 2026-11-03 Rappi las vendía así y eran las
 * grandes (Carlo, 2026-10-29): el Large que usa el POS de Namóra para ese producto (1 al 28 de octubre), 355 ml en las
 * calientes y 600 ml en los frappés; el Gelato Frappé Coffee entra con su tamaño Grande (doc 42). Desde el 2026-11-03
 * todas traen los dos tamaños y manda el elegido, salvo los Métodos: los tres V60 son de tamaño Único, sin vaso (Cold
 * Drip V60 iba en el vaso chico desde el 2026-11-03; desde el 2026-12-09 es Único, recetario de Canva).
 */
export const VASO_UNICO_RAPPI: Readonly<Record<string, string>> = {
  americano: 'Large - 355ml',
  'chai latte': 'Large - 355ml',
  'flat caramel': 'Large - 355ml',
  'mad mocha': 'Large - 355ml',
  'matcha latte': 'Large - 355ml',
  'matcha vanilla latte': 'Large - 355ml',
  'pumpkin latte': 'Large - 355ml',
  'sora latte': 'Large - 355ml',
  'urban chocolat': 'Large - 355ml',
  'vainilla latte': 'Large - 355ml',
  'chai frappé': 'Large - 600ml',
  'coffee frappé': 'Large - 600ml',
  'matcha frappé': 'Large - 600ml',
  'pumpkin spice frap': 'Large - 600ml',
  'salted caramel frappé': 'Large - 600ml',
  'taro frappé': 'Large - 600ml',
  'gelato frappé coffee': 'Large - 600ml',
};
const LECHES: Readonly<Record<string, string>> = {
  entera: 'Milk',
  deslactosada: 'Lactose free',
  avena: 'Oatmilk',
  almendra: 'Almond Milk',
  'leche de coco': 'Coconut Milk',
  coco: 'Coconut Milk',
  'sin leche': 'No Milk (Americano)',
  // Menú de diciembre («ELIGE TU LECHE», «AÑADE LECHE»).
  'sin lactosa': 'Lactose free',
  'leche de avena': 'Oatmilk',
  'leche de almendras': 'Almond Milk',
};
const MIEL: Readonly<Record<string, string>> = {
  sin: 'Without Honey',
  poco: 'Less Honey',
  promedio: 'Average Honey',
  mucho: 'More Honey',
};
const SHOTS: Readonly<Record<string, string>> = {
  'double shot (36ml)': 'Double shot (36ml)',
  'single shot (18ml)': 'Single Shot (18ml)',
  'extra double shot (+36ml)': 'Extra Double shot (36ml)',
};
/** El menú de diciembre escribe espacios dentro del paréntesis: «Double Shot ( 36ml )», «Original ( 60°C)». */
const sinEspaciosEnParentesis = (d: string) => d.replace(/\(\s+/g, '(').replace(/\s+\)/g, ')');
/**
 * Café en el chai y en el Iced Chocolate (menú de diciembre «AÑADE CAFÉ»; antes «Café & Chai» y «Café»): «Con café» es
 * la personalización del POS de esa bebida (aún sin regla de costo); «Sin café» es la receta.
 */
const CON_CAFE: Readonly<Record<string, string>> = {
  '6CM': 'With Coffee (Dirty Chai)', // Chai Latte
  '1ICHAI': 'With Coffee (Dirty Chai)', // Chai Iced Latte
  ICECHOAPP: 'With coffee (Chocold Mint)', // Iced Chocolate
};
const cafe = (d: string, codigo: string) =>
  d === 'sin café'
    ? CON_CAFE[codigo]
      ? null
      : undefined
    : d === 'con café'
      ? CON_CAFE[codigo]
      : SHOTS[sinEspaciosEnParentesis(d)];
/** Panes y sándwiches a los que Rappi les pone «AÑADE LECHE: Sin Leche» (menú de diciembre): su receta no lleva leche. */
const SIN_LECHE_EN_RECETA: ReadonlySet<string> = new Set(['5CR', 'HALCRCAPP', 'BR3']);
/** Bolsas de café: el molido no cambia la bolsa (como «Ground (V60)» e «In Grains» en el POS). */
const BOLSAS_CAFE: ReadonlySet<string> = new Set(['1CBWB', '2CBKE', '3CBBE', 'KITEDIAPP', 'KITWHIAPP']);
const soloEn = (codigos: ReadonlySet<string>) => (_d: string, codigo: string) =>
  codigos.has(codigo) ? null : undefined;
/** Temperatura (menú de diciembre): neutra en todas las recetas (TEMPERATURAS), con el nombre del POS. */
const TEMPERATURA: Readonly<Record<string, string>> = {
  'original (60°c)': 'Original (60°C)',
  'más caliente (70°c)': 'Extra Hot (70°C)',
  'menos calor (50°c)': 'Warm (50°C)',
};
/** Jarabe de caramelo por bebida (menú de diciembre «CARAMELO»: Promedio / Más / Menos). */
const CARAMELO: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  '1FC': { promedio: 'Average Caramelo (hot)', más: 'More Caramel (hot)', menos: 'Less Caramel (hot)' },
  '2SC': {
    promedio: 'Average Salted Caramel (cold)',
    más: 'More Salted Caramel (cold)',
    menos: 'Less Salted Caramel (cold)',
  },
  // Salted Caramel Frappé: mismo jarabe de caramelo salado (frío) que el Salted Caramel.
  SALFRAAPP: {
    promedio: 'Average Salted Caramel (cold)',
    medio: 'Average Salted Caramel (cold)',
    más: 'More Salted Caramel (cold)',
    menos: 'Less Salted Caramel (cold)',
  },
};
/** Coco vainilla del Sora (POS: 10 ml en el caliente, 15 ml en el frío; Más/Menos = ± 5 ml). */
const COCO_VAINILLA: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  SOLAAUAPP: {
    promedio: 'Original Coco Vanilla Flavor (10ml)',
    más: 'More Coco Vanilla Flavor (15ml)',
    menos: 'Less Coco Vanilla Flavor (5ml)',
  },
  SOICAUAPP: {
    promedio: 'Original Coco Vanilla Flavor (15ml)',
    más: 'More Coco Vanilla Flavor (20ml)',
    menos: 'Less Coco Vanilla Flavor (10ml)',
  },
};
/** Mayonesa de chipotle de sándwiches y croissants (Rappi escribe categoría y valor con y sin «de»). */
const MAYONESA: Readonly<Record<string, string>> = {
  'con mayonesa chipotle': 'Chipotle Mayo',
  'con mayonesa de chipotle': 'Chipotle Mayo',
  'sin mayonesa chipotle': 'Without Chipotle Mayo',
  'sin mayonesa de chipotle': 'Without Chipotle Mayo',
};
/** «Promedio» (diciembre) = «medio» (antes). */
const medio = (d: string) => (d === 'promedio' ? 'medio' : d);
/** Jarabes con ml en el POS: dependen de la receta (código POS) porque la cantidad de la receta cambia. */
const VAINILLA: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  '2VLT': { medio: 'Average Vanilla (10ml)', más: 'More Vanilla (15ml)', menos: 'Less Vanilla (5ml)' },
  '7MVT': { medio: 'Average Vanilla (10ml)', más: 'More Vanilla (15ml)', menos: 'Less Vanilla (5ml)' },
  '1IC': { medio: 'Average Vanilla (15ml)', más: 'More Vanilla (20ml)', menos: 'Less Vanilla (10ml)' },
  '9IMT': { medio: 'Average Vanilla (15ml)', más: 'More Vanilla (20ml)', menos: 'Less Vanilla (10ml)' },
};
/** Gelato Frappé (Coffee, Chai, Matcha): la leche del POS tiene nombre propio («Milk uht (Gelato)»…). */
const GELATO: ReadonlySet<string> = new Set(['SHCO', 'SHCI', 'SHMA']);
const LECHES_GELATO: Readonly<Record<string, string>> = {
  entera: 'Milk uht (Gelato)', // la de la receta
  deslactosada: 'Lactose free (Gelato)',
  'sin lactosa': 'Lactose free (Gelato)',
  avena: 'Oatmilk (Gelato)',
  'leche de avena': 'Oatmilk (Gelato)',
  // El POS no tiene almendra ni coco «(Gelato)»: se usan los nombres normales (regla de la receta, 2026-12-11).
  almendra: 'Almond Milk',
  'leche de almendras': 'Almond Milk',
  coco: 'Coconut Milk',
  'leche de coco': 'Coconut Milk',
};
const leche = (d: string, codigo: string) => (GELATO.has(codigo) ? LECHES_GELATO[d] : undefined) ?? LECHES[d];
const CATEGORIAS: Readonly<Record<string, (d: string, codigo: string) => string | null | undefined>> = {
  ...Object.fromEntries([...CATEGORIAS_TAMANO, ...TAMANO_EN_COMBO].map((c) => [c, vasoRappi])),
  leche,
  'leche latte': leche,
  'elige tu leche': leche,
  // «Sin Leche» en «AÑADE LECHE» también aparece en panes y sándwiches: ahí es la receta.
  'añade leche': (d, codigo) =>
    d === 'sin leche' && SIN_LECHE_EN_RECETA.has(codigo) ? null : leche(d, codigo),
  'leche para tú gelato frappé': (d) => LECHES_GELATO[d],
  // Color del Tumbler: el POS lo nombra con los ml de cada uno; el color no cambia el costo (2026-12-11).
  'elige el color de tu tumbler': (d, codigo) => {
    const ml = ({ '4TBS': '240ml', '3TBB': '360ml' } as Record<string, string>)[codigo];
    const color = ({ 'tumbler negro': 'Black', 'tumbler blanco': 'White' } as Record<string, string>)[d];
    return ml && color ? `${color} Tumbler (${ml})` : undefined;
  },
  café: cafe,
  cafe,
  'añade café': cafe,
  'café & chai': cafe,
  miel: (d) => MIEL[d],
  temperatura: (d) => TEMPERATURA[sinEspaciosEnParentesis(d)],
  vainilla: (d, codigo) => VAINILLA[codigo]?.[medio(d)],
  'caramelo salado': (d) =>
    ({
      medio: 'Average Salted Caramel (cold)',
      más: 'More Salted Caramel (cold)',
      menos: 'Less Salted Caramel (cold)',
    })[medio(d)],
  // «Medio» del menú anterior; «Promedio» de diciembre solo en las bebidas de la tabla.
  caramelo: (d, codigo) => CARAMELO[codigo]?.[d] ?? (d === 'medio' ? 'Average Caramelo (hot)' : undefined),
  'coco vainilla': (d, codigo) => COCO_VAINILLA[codigo]?.[d],
  // Más / Menos: la misma regla del POS (Canva, jarabes fríos 10 / 15 / 20 ml); Sin = sin jarabe (Carlos, 2026-12-11).
  jengibre: (d) =>
    ({
      médio: 'Average Gengibre (Black Ginger)',
      medio: 'Average Gengibre (Black Ginger)',
      más: 'More Gengibre (Black Ginger)',
      mas: 'More Gengibre (Black Ginger)',
      menos: 'Less Gengibre (Black Ginger)',
      sin: 'No ginger',
    })[medio(d)],
  menta: (d) => ({ medio: 'Average Mint', menos: 'Less Mint', mas: 'More Mint' })[d],
  chispitas: (d) =>
    ({
      'con chispas': 'With Sprinkles',
      'sin chispas': 'Without Sprinkles',
      'con chispitas': 'With Sprinkles',
      'sin chispitas': 'Without Sprinkles',
    })[d],
  'con mayonesa de chipotle': (d) => MAYONESA[d],
  'con mayonesa chipotle': (d) => MAYONESA[d],
  // Menú de diciembre: la mayonesa de los sándwiches y croissants va en «SABOR».
  sabor: (d) =>
    ({ 'mayonesa chipotle': 'Chipotle Mayo', 'sin mayonesa chipotle': 'Without Chipotle Mayo' })[d],
  // Agua de la Fresh Soda (personalización del POS de la Fresh Soda) o tónica de la receta (Black Ginger).
  'elige el agua de tu fresh soda': (d, codigo) =>
    codigo === 'FSOD2' || codigo === 'FSOD4'
      ? {
          'con agua con gas': 'With Sparkling Water (Fresh Soda)',
          'con agua tónica tradicional': 'With Tonic (Fresh Soda)',
        }[d]
      : undefined,
  agua: (d, codigo) =>
    codigo === 'FSOD2' || codigo === 'FSOD4'
      ? {
          'con agua con gas': 'With Sparkling Water (Fresh Soda)',
          'con tónica tradicional': 'With Tonic (Fresh Soda)',
        }[d]
      : {
          'con tónica tradicional': 'Traditional Tonic',
          // Black Ginger y Espresso Tonic: el agua con gas cambia la tónica por Topo Chico (2026-12-11)
          ...(codigo === '3BG' || codigo === 'ESPTONAPP'
            ? { 'con agua con gas': 'With Sparkling Water (Fresh Soda)' }
            : {}),
        }[d],
  // Grano del café filtrado (V60): el nombre del POS de cada bebida (Hot Drip cambia el grano; los Cold Drip son neutros).
  'elige tu café filtrado': (d, codigo) => {
    const grano = ({ black: 'Black', white: 'White', kraft: 'Kraft' } as Record<string, string>)[d];
    if (!grano) return undefined;
    return (
      {
        '1HDV60': `Hot Drip ${grano}`,
        '1CDV60': `Cold Drip V60 ${grano}`,
        '1CDV60M': `Cold Drip V60 + Milk ${grano}`,
      } as Record<string, string>
    )[codigo];
  },
  // Grano o molido y color: misma bolsa y mismo costo (como «Ground (V60)» e «In Grains», y los colores de la tote bag).
  'en grano / molido': soloEn(BOLSAS_CAFE),
  'tipo de molido': soloEn(BOLSAS_CAFE),
  'elige el molido de tu café': soloEn(BOLSAS_CAFE),
  'elige el molido de tu kraft edition': soloEn(BOLSAS_CAFE),
  'elige el molido de tu white bag': soloEn(BOLSAS_CAFE),
  'elige el molido de tu black edition': soloEn(BOLSAS_CAFE),
  'elige tu molido de café': soloEn(BOLSAS_CAFE),
  'elige tu café': soloEn(BOLSAS_CAFE),
  'elige tu white bag 1': soloEn(BOLSAS_CAFE),
  'elige tu white bag 2': soloEn(BOLSAS_CAFE),
  'elige tu white bag 3': soloEn(BOLSAS_CAFE),
  'elige tu white bag 4': soloEn(BOLSAS_CAFE),
  // Jarabe de avellana extra: «Sin avellana» es la receta; agregarlo queda a la vista.
  'agrega sabor avellana': (d) => (d === 'sin avellana' ? null : undefined),
  'elige tu color': soloEn(new Set(['1TB'])),
  // Sabor del Zoe Twist (menú de diciembre), como «Elige el sabor de tu zoe».
  'elige tu sabor': soloEn(new Set(['ZOETWIAPP'])),
  // Solo existe en Rappi (Pumpkin): cantidad total de creamer, como la vainilla con ml del POS.
  'ajusta tu creamer': (d) =>
    ({
      'medio - 30 ml de creamer': 'Average Creamer (30ml)',
      'mas - 40 ml de creamer': 'More Creamer (40ml)',
      'menos - 20 ml de creamer': 'Less Creamer (20ml)',
    })[d],
  // El sabor ya decidió el producto (SABORES_RAPPI): no es una personalización.
  [CATEGORIA_SABOR]: () => null,
  // Félix Schorle: la receta es la frambuesa; el maracuyá es la personalización del POS «Veracruz Passion Fruit» (su
  // ajuste cambia la lata). Zoe Twist: la receta ya es mitad y mitad y los dos sabores cuestan $22 (2026-11-27).
  'elige el sabor de tú felix schorle': (d) =>
    d.startsWith('frambuesa') ? null : d.startsWith('maracuy') ? 'Veracruz Passion Fruit' : undefined,
  'elige el sabor de tu zoe': () => null,
  // Combo del POS «Iced Latte + Ham & Cheese Sandwich»: solo nombran sus partes fijas.
  'personaliza tu iced latte': () => null,
  'personaliza tu sandwich': () => null,
};

/** Un acompañamiento en el idioma del POS; sin equivalencia, conserva el texto de Rappi (no calculado). */
export function opcionPos(categoria: string, descripcion: string, codigo: string): string | null {
  const c = normalizarRappi(categoria);
  const d = normalizarRappi(descripcion);
  const traducida = CATEGORIAS[c]?.(d, codigo);
  if (traducida === null) return null;
  const limpio = (s: string) => s.replace(/\s+/g, ' ').trim().replace(/\.$/, '');
  return traducida ?? `${limpio(categoria)}: ${limpio(descripcion)}`;
}

const cent = (pesos: number) => Math.round(pesos * 100);
/** Vaso traducido por vasoRappi. */
const ES_VASO = /^(Regular|Large) - \d+ml$/;
const customs = (opciones: ProductoRappi['opciones'], codigo: string, categorias?: readonly string[]) =>
  opciones
    .filter((o) => !categorias || categorias.includes(normalizarRappi(o.categoria)))
    .flatMap((o): CustomNormal[] => {
      const nombre = opcionPos(o.categoria, o.descripcion, codigo);
      return nombre === null
        ? []
        : [{ codigo: 'RAPPI', nombre, importeCent: cent(o.precio), descuentoPct: 0 }];
    })
    // Rappi a veces repite el mismo tamaño en el pedido («Elige el Tamaño: Grande 590 ml.» dos veces, cobrado dos
    // veces): es un solo vaso. Se junta en uno con la suma del importe (la venta no cambia).
    .reduce<CustomNormal[]>((out, c) => {
      const igual = ES_VASO.test(c.nombre) ? out.find((x) => x.nombre === c.nombre) : undefined;
      if (igual) igual.importeCent += c.importeCent;
      else out.push(c);
      return out;
    }, []);
/**
 * «Crea tu The Coffee», True White y el Iced Latte + sándwich a veces llegan con opciones sin categoría («: Entera»,
 * «: Poco», «: Grande 600 ml»). Tamaño, leche, café, temperatura y mayonesa no se confunden con nada, así que se les pone
 * su categoría. «Sin/Poco/Promedio/Mucho» solo se toma como miel si la bebida es Iced Latte o True White (llevan miel y
 * no jarabes); en otra bebida del combo (Iced Vainilla, Salted Caramel) podría ser el jarabe y queda a la vista.
 */
const BEBIDAS_CON_MIEL: ReadonlySet<string> = new Set(['5IL', '4TW']);
const categoriaPorValor = (descripcion: string, conMiel: boolean): string | undefined => {
  const d = normalizarRappi(descripcion);
  const s = sinEspaciosEnParentesis(d);
  if (vasoRappi(d, '') !== undefined) return 'elige el tamaño';
  if (LECHES[d]) return 'leche';
  if (SHOTS[s]) return 'café';
  if (TEMPERATURA[s]) return 'temperatura';
  if (conMiel && MIEL[d]) return 'miel';
  if (MAYONESA[d]) return 'con mayonesa de chipotle';
  return undefined;
};
const SIN_CATEGORIA_INFERIBLE: ReadonlySet<string> = new Set([
  'crea tu the coffee',
  'true white',
  'iced latte + sandwich jamón y queso',
]);

/** Parte de un combo armado: su código POS (si tiene receta) y sus personalizaciones. */
export interface ParteLinea {
  codigo: string;
  nombre: string;
  customs: CustomNormal[];
}

/** Código para un producto de Rappi sin equivalencia: nunca coincide con un código del POS (queda «sin enlace»). */
const SIN_ENLACE = (nombre: string) => `RAPPI:${normalizarRappi(nombre)}`;

/**
 * Las líneas (una por unidad, como el POS) de un producto de Rappi. Importe de la unidad = precio del renglón /
 * unidades; los acompañamientos con precio van como personalizaciones con su importe, así que Σ = precio del renglón.
 */
export function lineasDe(x: ProductoRappi): (LineaNormal & { partes?: ParteLinea[] })[] {
  let nombre = x.nombre.replace(/\s+/g, ' ').trim();
  const sabor = x.opciones.find((o) => normalizarRappi(o.categoria) === CATEGORIA_SABOR);
  nombre = (sabor && SABORES_RAPPI[normalizarRappi(nombre)]?.[normalizarRappi(sabor.descripcion)]) ?? nombre;
  const clave = normalizarRappi(nombre);
  const conBebida =
    !COMBOS_RAPPI[clave] && x.opciones.some((o) => normalizarRappi(o.categoria) === CATEGORIA_ANADE_BEBIDA);
  const combo = COMBOS_RAPPI[clave] ?? (conBebida ? comboConBebida(nombre) : undefined);
  let codigo = PRODUCTOS_RAPPI[clave] ?? SIN_ENLACE(nombre);
  let lineaCustoms: CustomNormal[];
  let partes: ParteLinea[] | undefined;
  if (SIN_CATEGORIA_INFERIBLE.has(clave)) {
    // En el combo armado, la bebida elegida decide si «Poco», «Promedio»… son miel; True White y el Iced Latte +
    // sándwich siempre la llevan.
    const eleccion = combo?.[0].eleccion;
    const bebida = eleccion
      ? x.opciones.find((o) => eleccion.includes(normalizarRappi(o.categoria)))?.descripcion
      : undefined;
    const conMiel = eleccion
      ? BEBIDAS_CON_MIEL.has(PRODUCTOS_RAPPI[normalizarRappi(bebida ?? '')] ?? '')
      : true;
    x = {
      ...x,
      opciones: x.opciones.map((o) =>
        normalizarRappi(o.categoria)
          ? o
          : { ...o, categoria: categoriaPorValor(o.descripcion, conMiel) ?? o.categoria },
      ),
    };
  }
  if (combo) {
    codigo = conBebida ? `RAPPI-COMBO:${clave} + bebida` : `RAPPI-COMBO:${clave}`;
    // Con bebida añadida, la línea no se llama como el alimento solo: si compartiera el nombre con otro código, las
    // líneas sin código de la App con ese nombre dejarían de ligarse (identidad por nombre único en el periodo).
    const alimento = nombre;
    if (conBebida) nombre = `${alimento} + bebida`;
    // Todos los acompañamientos con precio quedan en la línea (importe); las partes llevan sus personalizaciones.
    lineaCustoms = x.opciones
      .filter((o) => o.precio)
      .map((o) => ({
        codigo: 'RAPPI',
        nombre: o.descripcion.trim(),
        importeCent: cent(o.precio),
        descuentoPct: 0,
      }));
    partes = combo.map((parte) => {
      const elegida = parte.eleccion
        ? x.opciones.find((o) => parte.eleccion!.includes(normalizarRappi(o.categoria)))?.descripcion
        : parte.fijo;
      const nombreParte = (elegida ?? '').replace(/\s+/g, ' ').trim();
      const codigoParte = PRODUCTOS_RAPPI[normalizarRappi(nombreParte)] ?? SIN_ENLACE(nombreParte || clave);
      return {
        codigo: codigoParte,
        nombre: nombreParte,
        // Conserva el precio de la opción solo para saber si tuvo costo extra (Consumo lo anota): la venta del combo
        // se suma por las personalizaciones de la línea, nunca por las de sus partes.
        customs: customs(x.opciones, codigoParte, parte.personaliza),
      };
    });
    // Una opción que ninguna parte elige ni personaliza (Rappi cambia sus categorías) no se pierde: va a la primera
    // parte (la bebida) con su texto de Rappi o su traducción, y la deja parcial si no es neutra.
    const usadas = new Set(combo.flatMap((p) => [...(p.eleccion ?? []), ...p.personaliza]));
    const sueltas = x.opciones.filter((o) => !usadas.has(normalizarRappi(o.categoria)));
    if (sueltas.length) partes[0].customs.push(...customs(sueltas, partes[0].codigo));
  } else {
    lineaCustoms = customs(x.opciones, codigo);
    const vaso = VASO_UNICO_RAPPI[clave];
    // Si el pedido trae tamaño, manda ese; uno que vasoRappi no reconoce queda a la vista (fuera por tamaño), no como Grande.
    const eligioTamano = x.opciones.some((o) =>
      (CATEGORIAS_TAMANO as readonly string[]).includes(normalizarRappi(o.categoria)),
    );
    if (vaso && !eligioTamano)
      lineaCustoms.push({ codigo: 'RAPPI', nombre: vaso, importeCent: 0, descuentoPct: 0 });
  }
  // Una línea por unidad; la última absorbe el redondeo, así que Σ líneas = precio del renglón.
  const n = Math.max(1, x.unidades);
  const repartir = (total: number) =>
    Array.from({ length: n }, (_, i) =>
      i < n - 1 ? Math.floor(total / n) : total - Math.floor(total / n) * (n - 1),
    );
  const extras = lineaCustoms.map((c) => repartir(c.importeCent));
  const bases = repartir(cent(x.precio) - lineaCustoms.reduce((s, c) => s + c.importeCent, 0));
  return bases.map((base, i) => ({
    codigo,
    nombre,
    importeCent: base,
    descuentoPct: 0,
    customs: lineaCustoms.map((c, k) => ({ ...c, importeCent: extras[k][i] })),
    ...(partes ? { partes } : {}),
  }));
}

/** Estados que suman: terminados y en curso. Cancelados y rechazados no son venta. */
const sumaVenta = (estado: string) => !/^cancel/.test(estado);

/**
 * Zona en la que el portal manda `created_at` de TODAS las tiendas (comprobado el 2026-11-15 con el número de pedido,
 * que es correlativo en todo el país: los de Tijuana y Hermosillo calzan con los de CDMX sin desfase). Por eso una
 * sucursal fuera de la hora del centro necesita convertirla para que su Rappi quede en la misma hora que su POS.
 */
export const ZONA_RAPPI = 'America/Mexico_City';

/**
 * Pasa la hora de pared del portal (hora del centro) a la de la sucursal (`zona` de su config, la misma en la que el POS
 * marca sus tickets). Devuelve fecha y segundo; en la zona del centro no cambia nada.
 */
export function horaRappiEnZona(
  fecha: string,
  segundo: number,
  zona: string,
): { fecha: string; segundo: number } {
  if (zona === ZONA_RAPPI) return { fecha, segundo };
  const [a, m, d] = fecha.split('-').map(Number);
  const pared = Date.UTC(a, m - 1, d) + segundo * 1000;
  // Instante real: la hora de pared del centro menos su desfase en ese momento (se ajusta una vez si el primer intento
  // cae del otro lado de un cambio de horario).
  let instante = pared + 6 * 3600_000;
  for (let i = 0; i < 2; i++) {
    const v = enZona(new Date(instante), ZONA_RAPPI);
    const [va, vm, vd] = v.fecha.split('-').map(Number);
    const visto = Date.UTC(va, vm - 1, vd) + v.segundo * 1000;
    if (visto === pared) break;
    instante += pared - visto;
  }
  return enZona(new Date(instante), zona);
}

/**
 * ¿La zona marca la misma hora que el centro en esa fecha? (Monterrey, Mérida o `Etc/GMT+6` sí: no hace falta leer días
 * de más ni convertir). Se compara a mediodía para no depender de la hora exacta de un cambio de horario.
 */
export function mismaHoraQueRappi(zona: string, fecha: string): boolean {
  if (zona === ZONA_RAPPI) return true;
  const r = horaRappiEnZona(fecha, 12 * 3600, zona);
  return r.fecha === fecha && r.segundo === 12 * 3600;
}

/**
 * Un pedido de Rappi en la forma del POS (origen «rappi»), o null si fue cancelado o rechazado. `zona` es la de la
 * sucursal (config): la hora del portal se convierte a ella.
 */
export function pedidoRappiAPos(p: PedidoRappi, zona: string = ZONA_RAPPI): PedidoNormal | null {
  if (!sumaVenta(p.estado)) return null;
  const c = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}):(\d{2}):(\d{2})/.exec(p.creado);
  if (!c) return null;
  const local = horaRappiEnZona(c[1], Number(c[2]) * 3600 + Number(c[3]) * 60 + Number(c[4]), zona);
  const hh = String(Math.floor(local.segundo / 3600)).padStart(2, '0');
  const mm = String(Math.floor((local.segundo % 3600) / 60)).padStart(2, '0');
  const ss = String(local.segundo % 60).padStart(2, '0');
  const m = [p.creado, local.fecha, hh, mm, ss] as const;
  const lineasLista = p.productos.flatMap(lineasDe);
  const brutoCent = cent(p.bruto);
  // Venta neta (decisión de Carlos, 2026-11-20): bruto − descuento que paga la tienda. Las promociones que paga Rappi
  // («Pro Rewards») no se restan. Las líneas se prorratean para que Σ líneas = venta, como en el POS.
  const tiendaCent = Math.min(brutoCent, Math.max(0, cent(p.descuento_venta ?? 0)));
  const rappiCent = Math.max(0, (p.descuento_aliado === null ? 0 : cent(p.descuento_aliado)) - tiendaCent);
  const ventaCent = brutoCent - tiendaCent;
  const suma = lineasLista.reduce(
    (s, l) => s + l.importeCent + l.customs.reduce((t, c) => t + c.importeCent, 0),
    0,
  );
  const lineas = suma === brutoCent ? prorratear(lineasLista, ventaCent) : lineasLista;
  return {
    id: Number(p.id),
    fecha: m[1],
    segundo: local.segundo,
    hora: `${m[2]}:${m[3]}:${m[4]}`,
    origen: 'rappi',
    ventaCent,
    netoCent: null,
    descuentoCent: tiendaCent,
    metodo: 'RAPPI',
    tipo: 'RAPPI_PORTAL',
    lineas,
    numeroPedidoRappi: p.id,
    // Σ productos del portal = bruto (antes de prorratear): si no, la conciliación lo reporta.
    cuadra: suma === brutoCent,
    brutoCent,
    ...(rappiCent > 0 ? { descuentoRappiCent: rappiCent } : {}),
  };
}
