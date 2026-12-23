import { describe, expect, it } from 'vitest';

import {
  cambiosPersonalizaciones,
  claveCosto,
  costear,
  tamanoVerificado,
  type DatosCosteo,
} from '../../lib/sucursales/costeo';
import type { LineaNormal, PedidoNormal } from '../../lib/sucursales/normalizar';
import {
  PERSONALIZACIONES_AJUSTADAS,
  PERSONALIZACIONES_NEUTRAS,
  TEMPERATURAS,
  personalizacionNeutra,
} from '../../lib/sucursales/personalizaciones-verificadas';

// Recetas reales: Iced Latte (vaso verificado) y Grilled Ham & Cheese Sandwich (Único).
const ICED_LATTE = 'fcf0d45d-76b2-48a4-8d96-d8abc228eca8';
const GRILLED_HAM = 'ae3742b2-0188-4fc3-88c4-533a8ecb40c9';
const MUG = 'cef677b4-0976-4640-8bc7-2ce82337466f'; // la receta suma las dos tazas: no puede ser neutra

const datos = (): DatosCosteo => ({
  leidoEn: '2026-10-28T03:00:00.000Z',
  iva: 0.16,
  enlaces: new Map([
    ['5IL', { recetaId: ICED_LATTE, receta: 'Iced Latte' }],
    ['MQ1', { recetaId: GRILLED_HAM, receta: 'Grilled Ham & Cheese Sandwich' }],
  ]),
  costos: new Map([
    [claveCosto(ICED_LATTE, 'Chica'), { costoCent: 1544, usaInactivo: false }],
    [claveCosto(ICED_LATTE, 'Grande'), { costoCent: 1828, usaInactivo: false }],
    [claveCosto(GRILLED_HAM, 'Único'), { costoCent: 3674, usaInactivo: false }],
  ]),
  unicas: new Set([GRILLED_HAM]),
});

const c = (nombre: string, importeCent = 0) => ({ codigo: nombre, nombre, importeCent, descuentoPct: 0 });
const linea = (
  codigo: string,
  nombre: string,
  importeCent: number,
  customs: ReturnType<typeof c>[],
): LineaNormal => ({
  codigo,
  nombre,
  importeCent,
  descuentoPct: 0,
  customs,
});
let id = 1;
const pedido = (...lineas: LineaNormal[]): PedidoNormal => ({
  id: id++,
  fecha: '2026-10-20',
  segundo: 0,
  hora: '10:00',
  origen: 'mostrador',
  ventaCent: lineas.reduce((s, l) => s + l.importeCent + l.customs.reduce((t, x) => t + x.importeCent, 0), 0),
  netoCent: null,
  descuentoCent: 0,
  metodo: 'CARTAO',
  tipo: 'CREDIT',
  lineas,
  numeroPedidoRappi: null,
  cuadra: true,
});
const latte = (...extras: string[]) =>
  linea('5IL', 'Iced Latte', 7000, [c('Regular - 440ml'), ...extras.map((n) => c(n))]);
const costeo = (...ls: LineaNormal[]) => costear([pedido(...ls)], datos()).resumen;

describe('personalizaciones neutras', () => {
  it('temperatura (con «°» o «º») y opciones de la receta: costeo completo con el costo de la receta', () => {
    const r = costeo(latte('Original (60°C)'), latte('Warm (50ºC)'), latte('Milk', 'Without Honey'));
    expect(r.completo.lineas).toBe(3);
    expect(r.completo.costoCent).toBe(3 * 1544);
    expect(r.parcial.lineas).toBe(0);
  });

  it('basta una personalización que cambia la receta para que la línea sea parcial', () => {
    const r = costeo(
      latte('Lactose free'),
      latte('Milk', 'Oatmilk'),
      latte('Without Honey', 'Average Honey'),
    );
    expect(r.completo.lineas).toBe(0);
    expect(r.parcial.motivos.personalizacion).toBe(3);
  });

  it('la lista es por receta: «Without Chipotle Mayo» es neutra en el sándwich, no en el Iced Latte', () => {
    const r = costeo(
      linea('MQ1', 'Grilled Ham & Cheese Sandwich', 8900, [c('Without Chipotle Mayo')]),
      latte('Without Chipotle Mayo'),
    );
    expect(r.completo.lineas).toBe(1);
    expect(r.completo.costoCent).toBe(3674);
    expect(r.completo.margenCent).toBe(Math.round(8900 / 1.16) - 3674);
    expect(r.parcial.motivos.personalizacion).toBe(1);
  });

  it('«Chipotle Mayo» es neutra en los sándwiches: extra sin costo, se costea en $0 (Carlo, 2026-11-02)', () => {
    const r = costeo(
      linea('MQ1', 'Grilled Ham & Cheese Sandwich', 8900, [c('Chipotle Mayo')]),
      latte('Chipotle Mayo'),
    );
    expect(r.completo.lineas).toBe(1);
    expect(r.completo.costoCent).toBe(3674);
    expect(r.parcial.motivos.personalizacion).toBe(1);
  });

  it('sin vaso en una receta de dos tamaños se costea como Regular (Carlos, 2026-12-10)', () => {
    const r = costeo(linea('5IL', 'Iced Latte', 7000, [c('Milk'), c('Original (60°C)')]));
    expect(r.parcial.motivos.tamano).toBe(0);
    expect(r.completo.lineas).toBe(1);
  });
});

describe('integridad de la lista', () => {
  it('solo ids de receta y nombres no vacíos', () => {
    for (const [receta, nombres] of Object.entries(PERSONALIZACIONES_NEUTRAS)) {
      expect(receta).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
      expect(nombres.length).toBeGreaterThan(0);
      for (const n of nombres) expect(n.trim()).toBe(n);
    }
    expect(TEMPERATURAS.size).toBe(6);
  });

  it('no incluye opciones que cambian cantidades o insumos (requieren calcular la diferencia)', () => {
    const cambian = [
      'Lactose free',
      'Oatmilk',
      'Almond Milk',
      'Coconut Milk',
      'Extra Double shot (36ml)',
      'Less Honey',
      'Average Honey',
      'More Honey',
      'More Vanilla (20ml)',
      'Less Vanilla (10ml)',
      'Cold brew - White',
      'Hot Drip White',
    ];
    const todas = new Set(Object.values(PERSONALIZACIONES_NEUTRAS).flat());
    for (const n of cambian) expect(todas.has(n), n).toBe(false);
    // «Without Sprinkles» solo es neutra donde la receta no lleva chips (Matcha Iced Latte, 2026-12-10); en el Iced
    // Chocolate y el Iced Mocha quita los 4 g de la receta.
    for (const r of ['c55e8b1f-300e-42f7-9c4a-f57b038c987e', '52ca3526-121b-4b47-b833-fe8b6aec473a'])
      expect(personalizacionNeutra(r, 'Without Sprinkles')).toBe(false);
  });

  it('«Average» de jarabe = la receta (Carlo, 2026-11-03): solo en las recetas que llevan ese jarabe', () => {
    const conAverage = Object.entries(PERSONALIZACIONES_NEUTRAS)
      .flatMap(([receta, ns]) =>
        ns
          .filter((n) => /^Average (Caramelo|Salted Caramel|Gengibre|Mint)( |$)/.test(n))
          .map((n) => `${receta} ${n}`),
      )
      .sort();
    expect(conAverage).toEqual([
      '052a61f6-55ff-4ac8-9459-ab4939789420 Average Salted Caramel (cold)', // Salted Caramel Frap
      '4b651700-0745-42fe-8e78-7b44dbdb66ee Average Mint', // Matcha Iced Mint
      '7867787b-4957-485c-822b-3106558d33a1 Average Caramelo (hot)', // Salted Caramel
      '7867787b-4957-485c-822b-3106558d33a1 Average Salted Caramel (cold)', // Salted Caramel
      'af7eeb7f-d1e2-4ea8-a8ab-d3c0f96b2e95 Average Gengibre (Black Ginger)', // Black Ginger
      'f33b95a8-a338-4009-8c03-42edfd81bb6a Average Caramelo (hot)', // Flat Caramel
    ]);
    // More y Less cambian la cantidad: no son neutras (se calculan con JARABES_CANVA, ver «recetario de Canva»).
    const todas = new Set(Object.values(PERSONALIZACIONES_NEUTRAS).flat());
    for (const n of [
      'More Salted Caramel (cold)',
      'Less Salted Caramel (cold)',
      'More Caramel (hot)',
      'Less Mint',
    ])
      expect(todas.has(n), n).toBe(false);
    expect(personalizacionNeutra(ICED_LATTE, 'Average Salted Caramel (cold)')).toBe(false);
  });

  it('Mug: la receta es la taza blanca (recetario 2026-12-09); la negra no es neutra, va como ajuste', () => {
    expect(personalizacionNeutra(MUG, 'Mug White')).toBe(true);
    expect(personalizacionNeutra(MUG, 'Mug Black')).toBe(false);
  });
});

describe('ajustes calculados (etapa 1b)', () => {
  const ICED_VANILLA = '15556232-34f4-490e-a9b7-0c01998bc4c1';
  const AMERICANO = '500360bd-fd76-4e22-bf01-9bd3ed6e2ae7';
  const l = (insumo: string, cantidad: number, costoUnitario: number, activo = true) => ({
    lineaId: insumo,
    insumoId: insumo,
    insumo,
    unidad: 'ml',
    cantidad,
    costoUnitario,
    activo,
  });
  const conLineas = (o: Partial<DatosCosteo> = {}): DatosCosteo => ({
    ...datos(),
    enlaces: new Map([
      ['5IL', { recetaId: ICED_LATTE, receta: 'Iced Latte' }],
      ['1IC', { recetaId: ICED_VANILLA, receta: 'Iced Vanilla' }],
      ['2AM', { recetaId: AMERICANO, receta: 'Americano' }],
    ]),
    costos: new Map([
      [claveCosto(ICED_LATTE, 'Chica'), { costoCent: 1544, usaInactivo: false }],
      [claveCosto(ICED_VANILLA, 'Chica'), { costoCent: 1900, usaInactivo: false }],
      [claveCosto(AMERICANO, 'Chica'), { costoCent: 1100, usaInactivo: false }],
    ]),
    lineas: new Map([
      [
        claveCosto(ICED_LATTE, 'Chica'),
        [l('LECHE ENTERA', 170, 0.022), l('CAFÉ TOSTADO EN GRANO WHITE 1.5 KG', 18, 0.4)],
      ],
      [
        claveCosto(ICED_VANILLA, 'Chica'),
        [
          l('LECHE ENTERA', 170, 0.022),
          l('JARABE DE VANILLA 1 LT (3 PZAS)', 15, 0.23),
          l('CHIP DE SABOR CHOCOLATE 1 KG', 4, 0.18),
        ],
      ],
      [claveCosto(AMERICANO, 'Chica'), [l('CAFÉ TOSTADO EN GRANO WHITE 1.5 KG', 18, 0.4)]],
    ]),
    sustitutos: new Map([['LECHE DESLACTOSADAS', { costoUnitario: 0.03, activo: true }]]),
    ...o,
  });
  const vaso = (codigo: string, nombre: string, ...extras: string[]) =>
    linea(codigo, nombre, 7000, [c('Regular - 440ml'), ...extras.map((n) => c(n))]);
  const costeo = (d: DatosCosteo, ...ls: LineaNormal[]) => costear([pedido(...ls)], d).resumen;

  it('deslactosada: cambia la leche entera, misma cantidad; suma la diferencia de costo', () => {
    const r = costeo(conLineas(), vaso('5IL', 'Iced Latte', 'Lactose free', 'Without Honey'));
    expect(r.completo.lineas).toBe(1);
    expect(r.completo.costoCent).toBe(1544 + Math.round(170 * (0.03 - 0.022) * 100));
  });

  it('cantidad total con ml en el nombre y «sin chispas»: con los costos de la receta', () => {
    const r = costeo(
      conLineas(),
      vaso('1IC', 'Iced Vanilla', 'More Vanilla (20ml)'),
      vaso('1IC', 'Iced Vanilla', 'Without Sprinkles'),
      vaso('1IC', 'Iced Vanilla', 'Average Vanilla (10ml)', 'Lactose free'),
    );
    expect(r.completo.lineas).toBe(3);
    expect(r.completo.costoCent).toBe(
      3 * 1900 +
        Math.round(5 * 0.23 * 100) -
        Math.round(4 * 0.18 * 100) +
        Math.round((-5 * 0.23 + 170 * 0.008) * 100),
    );
  });

  it('sin datos para calcular queda parcial: sin sustitutos (migración 26), sin líneas (25) o sin ajuste en esa receta', () => {
    expect(
      costeo(conLineas({ sustitutos: undefined }), vaso('5IL', 'Iced Latte', 'Lactose free')).parcial.motivos
        .personalizacion,
    ).toBe(1);
    expect(
      costeo(conLineas({ lineas: undefined }), vaso('5IL', 'Iced Latte', 'Lactose free')).parcial.motivos
        .personalizacion,
    ).toBe(1);
    // Americano no lleva leche: «Lactose free» la agrega desde los sustitutos; sin la lista, queda parcial.
    expect(
      costeo(conLineas({ sustitutos: undefined }), vaso('2AM', 'Americano', 'Lactose free')).parcial.motivos
        .personalizacion,
    ).toBe(1);
    // Un ajuste verificado junto a una personalización que pide datos sigue parcial.
    expect(
      costeo(conLineas(), vaso('5IL', 'Iced Latte', 'Lactose free', 'Chipotle Mayo')).parcial.lineas,
    ).toBe(1);
    // La miel se agrega desde los sustitutos: sin ella en la lista, queda parcial.
    expect(
      costeo(conLineas(), vaso('5IL', 'Iced Latte', 'Average Honey')).parcial.motivos.personalizacion,
    ).toBe(1);
  });

  it('shots (Carlo, regla final 2026-10-30): Single y Double usan los 18 g de la receta; Extra Double, 36 g', () => {
    const shot = Math.round(18 * 0.4 * 100); // 18 g de café White en centavos
    const r = costeo(
      conLineas(),
      vaso('5IL', 'Iced Latte', 'Single Shot (18ml)'),
      vaso('5IL', 'Iced Latte', 'Double shot (36ml)'),
      vaso('5IL', 'Iced Latte', 'Double shot (36ml)', 'Lactose free'),
      vaso('2AM', 'Americano', 'Double shot (36ml)'),
      vaso('5IL', 'Iced Latte', 'Extra Double shot (36ml)'),
    );
    expect(r.completo.lineas).toBe(5);
    expect(r.parcial.lineas).toBe(0);
    // Single y Double = la receta; Extra Double = 36 g: un shot más.
    expect(r.completo.costoCent).toBe(
      1544 + 1544 + (1544 + Math.round(170 * 0.008 * 100)) + 1100 + (1544 + shot),
    );
  });

  it('Espresso Tonic (Único, 2026-10-30): Single, Double y Traditional Tonic son la receta; Extra Double, 36 g', () => {
    const ESPRESSO_TONIC = '4af99017-fa21-4a12-8aa1-213a145b8d4b';
    const d: DatosCosteo = {
      ...conLineas(),
      enlaces: new Map([['ESPTONAPP', { recetaId: ESPRESSO_TONIC, receta: 'Espresso Tonic' }]]),
      costos: new Map([[claveCosto(ESPRESSO_TONIC, 'Único'), { costoCent: 1974, usaInactivo: false }]]),
      unicas: new Set([ESPRESSO_TONIC]),
      lineas: new Map([
        [
          claveCosto(ESPRESSO_TONIC, 'Único'),
          [l('CAFÉ TOSTADO EN GRANO WHITE 1.5 KG', 18, 0.4), l('SCHWEPPES AGUA TÓNICA 296 ML', 170, 0.07)],
        ],
      ]),
    };
    // El POS lo vende sin vaso: es Único.
    const tonic = (...extras: string[]) =>
      linea(
        'ESPTONAPP',
        'Espresso Tonic',
        9400,
        extras.map((n) => c(n)),
      );
    const r = costeo(
      d,
      tonic('Double shot (36ml)', 'Traditional Tonic'),
      tonic('Single Shot (18ml)', 'Traditional Tonic'),
      tonic('Extra Double shot (36ml)', 'Traditional Tonic'),
      tonic('Double shot (36ml)', 'With Sparkling Water (Fresh Soda)'),
    );
    expect(r.completo.lineas).toBe(3);
    expect(r.completo.costoCent).toBe(1974 + 1974 + (1974 + Math.round(18 * 0.4 * 100)));
    // Agua mineral en lugar de tónica: aún no se calcula.
    expect(r.parcial.motivos.personalizacion).toBe(1);
  });

  it('el sustituto inactivo vuelve la línea parcial por costo', () => {
    const d = conLineas({
      sustitutos: new Map([['LECHE DESLACTOSADAS', { costoUnitario: 0.03, activo: false }]]),
    });
    expect(costeo(d, vaso('5IL', 'Iced Latte', 'Lactose free')).parcial.motivos.costo).toBe(1);
  });

  it('integridad: ajustes solo en recetas reales, sin repetir neutras; en Americano y Cold brew la leche se agrega', () => {
    const neutras = new Set(
      Object.entries(PERSONALIZACIONES_NEUTRAS).flatMap(([r, ns]) => ns.map((n) => `${r}:${n}`)),
    );
    for (const [receta, ajustes] of Object.entries(PERSONALIZACIONES_AJUSTADAS)) {
      expect(receta).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
      for (const n of Object.keys(ajustes)) expect(neutras.has(`${receta}:${n}`), n).toBe(false);
    }
    // Americano y Cold brew no llevan leche: se agregan 40 ml (Carlos, 2026-12-10), nunca un cambio de la entera.
    for (const r of [AMERICANO, '00f47aba-88e6-4ebc-a815-5833f8b29871'])
      for (const n of ['Lactose free', 'Oatmilk', 'Almond Milk', 'Coconut Milk'])
        expect(PERSONALIZACIONES_AJUSTADAS[r]?.[n], n).toMatchObject({ leche: { valor: 40 } });
    // Leches vegetales (Carlo, 2026-10-30): exactamente donde va «Lactose free». En los Gelato Frappé el POS las nombra
    // «(Gelato)» y Rappi manda almendra y coco con el nombre normal (2026-12-11).
    for (const a of Object.values(PERSONALIZACIONES_AJUSTADAS)) {
      expect('Oatmilk' in a, 'Oatmilk').toBe('Lactose free' in a);
      for (const n of ['Almond Milk', 'Coconut Milk'])
        expect(n in a, n).toBe('Lactose free' in a || 'Lactose free (Gelato)' in a);
    }
    expect(Object.values(PERSONALIZACIONES_AJUSTADAS).some((a) => 'Chipotle Mayo' in a)).toBe(false);
    // Single y Double son neutros donde la receta ya trae café; solo suman café en bebidas sin café (2026-12-10).
    const SIN_CAFE = [
      '2cc57a88-1966-4f7d-9604-461978c7c252', // Sora Latte (Signature)
      '7378c4b9-2dc9-460b-8f35-5d27a38be89f', // Peppermint Mocha Matcha Latte
      '6e3ce350-c788-45ac-a482-d84ca8c7b82c', // Peppermint Mocha Iced Matcha
    ];
    for (const n of ['Single Shot (18ml)', 'Double shot (36ml)'])
      expect(
        Object.entries(PERSONALIZACIONES_AJUSTADAS)
          .filter(([, a]) => n in a)
          .map(([r]) => r)
          .sort(),
        n,
      ).toEqual([...SIN_CAFE].sort());
  });

  describe('recetario de Canva (2026-12-09): miel y jarabes Más/Menos', () => {
    const MIEL = 'MIEL DE ABEJA 1 LT';
    const TRUE_WHITE = 'a96339d6-80e7-440b-a33b-bca51440d8e6';
    const FLAT_CARAMEL = 'f33b95a8-a338-4009-8c03-42edfd81bb6a';
    const SALTED_CARAMEL = '7867787b-4957-485c-822b-3106558d33a1';
    const BLACK_GINGER = 'af7eeb7f-d1e2-4ea8-a8ab-d3c0f96b2e95';
    const MATCHA_ICED_MINT = '4b651700-0745-42fe-8e78-7b44dbdb66ee';
    const leche = [{ insumo: 'LECHE ENTERA', cantidad: 170 }];

    it('miel: Less / Average / More Honey = 5 / 10 / 15 ml que la receta no trae', () => {
      for (const [n, ml] of [
        ['Less Honey', 5],
        ['Average Honey', 10],
        ['More Honey', 15],
      ] as const)
        expect(cambiosPersonalizaciones(TRUE_WHITE, [n], leche)).toEqual(new Map([[MIEL, ml]]));
      // Junto con otra personalización calculada.
      expect(cambiosPersonalizaciones(ICED_LATTE, ['More Honey', 'Lactose free'], leche)).toEqual(
        new Map([
          ['LECHE ENTERA', -170],
          ['LECHE DESLACTOSADAS', 170],
          [MIEL, 15],
        ]),
      );
      // Sin miel sigue igual que antes: neutra.
      expect(cambiosPersonalizaciones(ICED_LATTE, ['Without Honey'], leche)).toEqual(new Map());
    });

    it('la miel cuesta lo que dice la lista de sustitutos', () => {
      const d = conLineas({ sustitutos: new Map([[MIEL, { costoUnitario: 0.098, activo: true }]]) });
      const r = costeo(d, vaso('5IL', 'Iced Latte', 'More Honey'));
      expect(r.completo.lineas).toBe(1);
      expect(r.completo.costoCent).toBe(1544 + Math.round(15 * 0.098 * 100));
    });

    it('jarabes: Menos y Más = receta ∓ 5 ml (calientes 5/10/15, fríos 10/15/20)', () => {
      const cambio = (receta: string, n: string, insumo: string, receta_ml: number) =>
        cambiosPersonalizaciones(receta, [n], [{ insumo, cantidad: receta_ml }])?.get(insumo);
      expect(cambio(FLAT_CARAMEL, 'Less Caramel (hot)', 'JARABE DE CARAMELO 1 LT (3 PZAS)', 10)).toBe(-5);
      expect(cambio(FLAT_CARAMEL, 'More Caramel (hot)', 'JARABE DE CARAMELO 1 LT (3 PZAS)', 10)).toBe(5);
      expect(
        cambio(SALTED_CARAMEL, 'Less Salted Caramel (cold)', 'JARABE DE CARAMELO SALADO 1 LT (3 PZAS)', 15),
      ).toBe(-5);
      expect(
        cambio(SALTED_CARAMEL, 'More Salted Caramel (cold)', 'JARABE DE CARAMELO SALADO 1 LT (3 PZAS)', 15),
      ).toBe(5);
      expect(
        cambio(BLACK_GINGER, 'Less Gengibre (Black Ginger)', 'JARABE DE JENGIBRE 1 LT (3 PZAS)', 15),
      ).toBe(-5);
      expect(cambio(MATCHA_ICED_MINT, 'More Mint', 'JARABE DE MENTA 1 LT (3 PZAS)', 15)).toBe(5);
      // Las reglas de antes de la receta se conservan.
      expect(PERSONALIZACIONES_AJUSTADAS[BLACK_GINGER]?.['No ginger']).toEqual({
        cantidad: { insumo: 'JARABE DE JENGIBRE 1 LT (3 PZAS)', valor: 0 },
      });
    });
  });
});

describe('recetas del recetario de Canva (2026-12-09) y menú de Rappi de diciembre', () => {
  const GINGERBREAD = '7e2f7ab3-908a-478e-b6b2-a2afdb043ae0';
  const FOAM_COCONUT = '00c5e340-933f-44fa-a7f1-fc0ab38fc713';
  const MISICEDAPP = 'e95e45e9-b5fc-4d10-ab5c-170e13cedf15';
  const lineas = [
    { insumo: 'LECHE ENTERA', cantidad: 250 },
    { insumo: 'CAFÉ TOSTADO EN GRANO WHITE 1.5 KG', cantidad: 18 },
  ];
  it('leche entera directa: leches vegetales y deslactosada en lugar de la entera; shots como las demás', () => {
    expect(personalizacionNeutra(GINGERBREAD, 'Milk')).toBe(true);
    expect(personalizacionNeutra(GINGERBREAD, 'Double shot (36ml)')).toBe(true);
    expect(cambiosPersonalizaciones(GINGERBREAD, ['Oatmilk'], lineas)).toEqual(
      new Map([
        ['LECHE ENTERA', -250],
        ['LECHE AVENA', 250],
      ]),
    );
    expect(cambiosPersonalizaciones(GINGERBREAD, ['Extra Double shot (36ml)'], lineas)).toEqual(
      new Map([['CAFÉ TOSTADO EN GRANO WHITE 1.5 KG', 18]]),
    );
    expect(cambiosPersonalizaciones(FOAM_COCONUT, ['Lactose free'], lineas)?.get('LECHE DESLACTOSADAS')).toBe(
      250,
    );
  });
  it('combo Iced Latte + Ham & Cheese: mayonesa en $0 y miel como el Iced Latte', () => {
    expect(personalizacionNeutra(MISICEDAPP, 'Chipotle Mayo')).toBe(true);
    expect(cambiosPersonalizaciones(MISICEDAPP, ['Average Honey'], lineas)?.get('MIEL DE ABEJA 1 LT')).toBe(
      10,
    );
  });
  it('Mug negra: cambia la taza blanca de la receta por la negra', () => {
    expect(
      cambiosPersonalizaciones(
        MUG,
        ['Mug Black'],
        [
          { insumo: 'COFFEE MUG 300 ML WHITE', cantidad: 1 },
          { insumo: 'COFFEE MUG 300 ML BLACK', cantidad: 0 },
        ],
      ),
    ).toEqual(
      new Map([
        ['COFFEE MUG 300 ML WHITE', -1],
        ['COFFEE MUG 300 ML BLACK', 1],
      ]),
    );
  });
});

describe('medición nacional (2026-12-09): reglas ya decididas en más recetas', () => {
  const SALTED_FRAP = '052a61f6-55ff-4ac8-9459-ab4939789420';
  const FELIX = 'fb4ffbc7-8a31-4261-8534-c9885f51fc58';
  it('Salted Caramel Frap: «Average» = receta; Más y Menos = 20 y 10 ml (fríos de Canva, como el Salted Caramel)', () => {
    expect(personalizacionNeutra(SALTED_FRAP, 'Average Salted Caramel (cold)')).toBe(true);
    const lineas = [{ insumo: 'JARABE DE CARAMELO SALADO 1 LT (3 PZAS)', cantidad: 15 }];
    expect(cambiosPersonalizaciones(SALTED_FRAP, ['More Salted Caramel (cold)'], lineas)).toEqual(
      new Map([['JARABE DE CARAMELO SALADO 1 LT (3 PZAS)', 5]]),
    );
    expect(cambiosPersonalizaciones(SALTED_FRAP, ['Less Salted Caramel (cold)'], lineas)).toEqual(
      new Map([['JARABE DE CARAMELO SALADO 1 LT (3 PZAS)', -5]]),
    );
  });
  it('Félix Schorle de maracuyá: cambia la lata de frambuesa de la receta', () => {
    expect(
      cambiosPersonalizaciones(
        FELIX,
        ['Veracruz Passion Fruit'],
        [
          { insumo: 'FELIX SCHORLE FRAMBUESA', cantidad: 1 },
          { insumo: 'FELIX SCHORLE MARACUYA', cantidad: 0 },
        ],
      ),
    ).toEqual(
      new Map([
        ['FELIX SCHORLE FRAMBUESA', -1],
        ['FELIX SCHORLE MARACUYA', 1],
      ]),
    );
  });
});

describe('respuestas del PDF de Essentia (Carlos, 2026-12-10, recetario de Canva)', () => {
  const AMERICANO_ID = '500360bd-fd76-4e22-bf01-9bd3ed6e2ae7';
  const COLD_BREW = '00f47aba-88e6-4ebc-a815-5833f8b29871';
  const CHAI_LATTE = '5153b158-4329-4ffd-9e79-9cc9d4f06a2a';
  const ICED_CHOCOLATE = 'c55e8b1f-300e-42f7-9c4a-f57b038c987e';
  const SORA_ICED = '087d714a-45ca-44da-a3ad-55ce92a2bccb';
  const COLD_DRIP = '7799a6fe-bf6f-4247-842c-a071588cd9ac';
  const WHITE = 'CAFÉ TOSTADO EN GRANO WHITE 1.5 KG';
  const americano = [{ insumo: WHITE, cantidad: 18 }];

  it('Dirty Chai y Chocold Mint «With Coffee»: espresso doble = 18 g de café White', () => {
    expect(
      cambiosPersonalizaciones(
        CHAI_LATTE,
        ['With Coffee (Dirty Chai)'],
        [{ insumo: 'LECHE ENTERA', cantidad: 170 }],
      ),
    ).toEqual(new Map([[WHITE, 18]]));
    expect(
      cambiosPersonalizaciones(
        ICED_CHOCOLATE,
        ['With coffee (Chocold Mint)'],
        [{ insumo: 'LECHE ENTERA', cantidad: 170 }],
      ),
    ).toEqual(new Map([[WHITE, 18]]));
  });

  it('Americano y Cold brew con leche: 40 ml, una sola leche (la deslactosada o vegetal gana a «With Milk»)', () => {
    expect(cambiosPersonalizaciones(AMERICANO_ID, ['With Milk (Americano)'], americano)).toEqual(
      new Map([['LECHE ENTERA', 40]]),
    );
    expect(
      cambiosPersonalizaciones(AMERICANO_ID, ['With Milk (Americano)', 'Lactose free'], americano),
    ).toEqual(new Map([['LECHE DESLACTOSADAS', 40]]));
    expect(cambiosPersonalizaciones(COLD_BREW, ['Oatmilk', 'With Milk (Cold Brew)'], americano)).toEqual(
      new Map([['LECHE AVENA', 40]]),
    );
  });

  it('Sora Iced: Más y Menos Coco Vanilla = 20 y 10 ml, mitad coco y mitad vainilla', () => {
    const sora = [
      { insumo: 'JARABE DE COCO 1 LT (1 PZA)', cantidad: 7.5 },
      { insumo: 'JARABE DE VANILLA 1 LT (3 PZAS)', cantidad: 7.5 },
    ];
    expect(cambiosPersonalizaciones(SORA_ICED, ['More Coco Vanilla Flavor (20ml)'], sora)).toEqual(
      new Map([
        ['JARABE DE COCO 1 LT (1 PZA)', 2.5],
        ['JARABE DE VANILLA 1 LT (3 PZAS)', 2.5],
      ]),
    );
    expect(cambiosPersonalizaciones(SORA_ICED, ['Less Coco Vanilla Flavor (10ml)'], sora)).toEqual(
      new Map([
        ['JARABE DE COCO 1 LT (1 PZA)', -2.5],
        ['JARABE DE VANILLA 1 LT (3 PZAS)', -2.5],
      ]),
    );
  });

  it('combos True White + Serrano & Gouda / Grilled Ham & Cheese: leches como el True White', () => {
    for (const r of ['14c61cda-2564-402a-b70f-82ebafc8d7b4', 'd950794b-23cf-4f1c-a775-ee71f5001eff'])
      expect(
        cambiosPersonalizaciones(r, ['Lactose free'], [{ insumo: 'LECHE ENTERA', cantidad: 170 }]),
      ).toEqual(
        new Map([
          ['LECHE ENTERA', -170],
          ['LECHE DESLACTOSADAS', 170],
        ]),
      );
  });

  it('Matcha Iced Mint «Without White Sprinkles»: la receta no lleva chispas blancas, es neutra', () => {
    expect(personalizacionNeutra('4b651700-0745-42fe-8e78-7b44dbdb66ee', 'Without White Sprinkles')).toBe(
      true,
    );
  });

  it('agua: Fresh Soda con Topo Chico (tónica como cambio); Black Ginger y Espresso Tonic al revés', () => {
    const TOPO = 'AGUA MINERAL TOPO CHICO 355 ML';
    const TONICA = 'SCHWEPPES AGUA TÓNICA 296 ML';
    expect(
      personalizacionNeutra('e5b9dc6b-e750-4a91-8120-065cd719582c', 'With Sparkling Water (Fresh Soda)'),
    ).toBe(true);
    expect(
      cambiosPersonalizaciones(
        '6465a09a-6612-4542-8298-67108c507e12',
        ['With Tonic (Fresh Soda)'],
        [{ insumo: TOPO, cantidad: 220 }],
      ),
    ).toEqual(
      new Map([
        [TOPO, -220],
        [TONICA, 220],
      ]),
    );
    expect(
      cambiosPersonalizaciones(
        'af7eeb7f-d1e2-4ea8-a8ab-d3c0f96b2e95',
        ['With Sparkling Water (Fresh Soda)'],
        [{ insumo: TONICA, cantidad: 170 }],
      ),
    ).toEqual(
      new Map([
        [TONICA, -170],
        [TOPO, 170],
      ]),
    );
  });

  it('Matcha Iced Latte: «With Sprinkles» agrega 4 g de chip; «Without Sprinkles» es la receta', () => {
    const MATCHA = '9756eec9-1f09-45ee-a45b-21ac8c54bb22';
    expect(
      cambiosPersonalizaciones(MATCHA, ['With Sprinkles'], [{ insumo: 'LECHE ENTERA', cantidad: 170 }]),
    ).toEqual(new Map([['CHIP DE SABOR CHOCOLATE 1 KG', 4]]));
    expect(personalizacionNeutra(MATCHA, 'Without Sprinkles')).toBe(true);
  });

  it('Cold Drip V60 Black o White: misma cantidad de grano, se costea con la receta', () => {
    expect(personalizacionNeutra(COLD_DRIP, 'Cold Drip V60 Black')).toBe(true);
    expect(personalizacionNeutra(COLD_DRIP, 'Cold Drip V60 White')).toBe(true);
  });

  it('Banana Cake: un vaso en el ticket es error de captura; se costea el Único', () => {
    const BANANA = 'dfc7c79e-a484-4e61-8306-063acc0fe9c8';
    const l = { customs: [c('Large - 600ml')] };
    expect(tamanoVerificado(l, BANANA, { unicas: new Set([BANANA]) })).toBe('Único');
    expect(tamanoVerificado(l, 'otro', { unicas: new Set(['otro']) })).toBeNull();
  });
});

describe('pendientes de la medición de #285 (Carlos, 2026-12-10)', () => {
  it('Cold Drip V60 y + Milk: Black, White y Kraft son la misma cantidad de grano (se costea con White)', () => {
    for (const n of ['Cold Drip V60 Black', 'Cold Drip V60 White', 'Cold Drip V60 Kraft'])
      expect(personalizacionNeutra('7799a6fe-bf6f-4247-842c-a071588cd9ac', n), n).toBe(true);
    for (const n of [
      'Cold Drip V60 + Milk Black',
      'Cold Drip V60 + Milk White',
      'Cold Drip V60 + Milk Kraft',
    ])
      expect(personalizacionNeutra('49ef4055-997e-4fcc-a52d-16aca66d964b', n), n).toBe(true);
  });

  it('«Milk» de Rappi en Americano = «With Milk»: 40 ml de leche entera, una sola vez', () => {
    const AMERICANO = '500360bd-fd76-4e22-bf01-9bd3ed6e2ae7';
    expect(cambiosPersonalizaciones(AMERICANO, ['Milk'], [])).toEqual(new Map([['LECHE ENTERA', 40]]));
    expect(cambiosPersonalizaciones(AMERICANO, ['With Milk (Americano)', 'Milk'], [])).toEqual(
      new Map([['LECHE ENTERA', 40]]),
    );
    expect(cambiosPersonalizaciones('00f47aba-88e6-4ebc-a815-5833f8b29871', ['Milk', 'Oatmilk'], [])).toEqual(
      new Map([['LECHE AVENA', 40]]),
    );
  });

  it('Iced Blueberry Matcha y Chai Latte + Lemon Cake: las leches cambian la entera, mismos ml', () => {
    expect(
      cambiosPersonalizaciones(
        '4fb97fb3-b62f-4d7d-a9f5-db9d5cf5b5c9',
        ['Lactose free'],
        [{ insumo: 'LECHE ENTERA', cantidad: 290 }],
      ),
    ).toEqual(
      new Map([
        ['LECHE ENTERA', -290],
        ['LECHE DESLACTOSADAS', 290],
      ]),
    );
    expect(
      cambiosPersonalizaciones(
        '49ef4055-997e-4fcc-a52d-16aca66d964b',
        ['Cold Drip V60 + Milk White', 'Lactose free'],
        [{ insumo: 'LECHE ENTERA', cantidad: 36 }],
      ),
    ).toEqual(
      new Map([
        ['LECHE ENTERA', -36],
        ['LECHE DESLACTOSADAS', 36],
      ]),
    );
    const CHAI_LEMON = '07382fb6-ea6e-4c4e-bd98-a112daf1d62f';
    expect(
      cambiosPersonalizaciones(CHAI_LEMON, ['Oatmilk'], [{ insumo: 'LECHE ENTERA', cantidad: 170 }]),
    ).toEqual(
      new Map([
        ['LECHE ENTERA', -170],
        ['LECHE AVENA', 170],
      ]),
    );
    expect(cambiosPersonalizaciones(CHAI_LEMON, ['With Coffee (Dirty Chai)'], [])).toEqual(
      new Map([['CAFÉ TOSTADO EN GRANO WHITE 1.5 KG', 18]]),
    );
  });

  it('«Without Sprinkles» es la receta en Matcha Iced Mint y Matcha Iced Latte + Lemon Cake (no llevan chispas)', () => {
    expect(personalizacionNeutra('4b651700-0745-42fe-8e78-7b44dbdb66ee', 'Without Sprinkles')).toBe(true);
    expect(personalizacionNeutra('a1455ee0-cb6d-4195-bd11-01660fc56cb3', 'Without Sprinkles')).toBe(true);
  });
});

describe('decisiones de Carlos (2026-12-10): Sora caliente, chispas, Coffee bag, miel, Umbrella, shots', () => {
  const COCO = 'JARABE DE COCO 1 LT (1 PZA)';
  const VAINILLA = 'JARABE DE VANILLA 1 LT (3 PZAS)';
  const SORA = '2cc57a88-1966-4f7d-9604-461978c7c252';
  it('Sora Latte caliente: Menos = 75 % y Más = 125 % del jarabe (5 + 5 ml dentro de la mezcla)', () => {
    expect(cambiosPersonalizaciones(SORA, ['Less Coco Vanilla Flavor (5ml)'], [])).toEqual(
      new Map([
        [COCO, -1.25],
        [VAINILLA, -1.25],
      ]),
    );
    expect(cambiosPersonalizaciones(SORA, ['More Coco Vanilla Flavor (15ml)'], [])).toEqual(
      new Map([
        [COCO, 1.25],
        [VAINILLA, 1.25],
      ]),
    );
  });

  it('un solo tipo de chispas: «With White Sprinkles» = 4 g de chip en Matcha Iced Latte y Matcha Iced Mint', () => {
    for (const r of ['9756eec9-1f09-45ee-a45b-21ac8c54bb22', '4b651700-0745-42fe-8e78-7b44dbdb66ee'])
      for (const n of ['With White Sprinkles', 'With Sprinkles'])
        expect(cambiosPersonalizaciones(r, [n], []), `${r} ${n}`).toEqual(
          new Map([['CHIP DE SABOR CHOCOLATE 1 KG', 4]]),
        );
  });

  it('Coffee bag + Tumbler: White es la receta; Kraft cambia la bolsa', () => {
    const BAG = '95c66c8f-c54a-4387-aa43-b3feb46c8e4b';
    expect(personalizacionNeutra(BAG, 'Coffee bag 250g - White')).toBe(true);
    expect(
      cambiosPersonalizaciones(
        BAG,
        ['Coffee bag 250g - Kraft'],
        [{ insumo: 'CAFE TOSTADO EN GRANO WHITE MERCH 250 GRAMOS', cantidad: 1 }],
      ),
    ).toEqual(
      new Map([
        ['CAFE TOSTADO EN GRANO WHITE MERCH 250 GRAMOS', -1],
        ['CAFÉ TOSTADO EN GRANO KRAFT MERCH 250 GRAMOS', 1],
      ]),
    );
  });

  it('Chai Latte + Lemon Cake «Without Honey» y la Umbrella blanca son la receta', () => {
    expect(personalizacionNeutra('07382fb6-ea6e-4c4e-bd98-a112daf1d62f', 'Without Honey')).toBe(true);
    expect(personalizacionNeutra('74e9cffe-f459-42a5-ac57-4e58277ad8f7', 'White Umbrella')).toBe(true);
  });

  it('Single o Double Shot en Peppermint Mocha Matcha y Sora: 18 g de White', () => {
    for (const r of [SORA, '7378c4b9-2dc9-460b-8f35-5d27a38be89f', '6e3ce350-c788-45ac-a482-d84ca8c7b82c'])
      for (const n of ['Single Shot (18ml)', 'Double shot (36ml)'])
        expect(cambiosPersonalizaciones(r, [n], []), `${r} ${n}`).toEqual(
          new Map([['CAFÉ TOSTADO EN GRANO WHITE 1.5 KG', 18]]),
        );
  });
});

describe('pendientes de la medición de #288 (Carlos, 2026-12-11)', () => {
  it('combos con Chica y Grande: las leches cambian la entera directa de cada tamaño', () => {
    for (const [r, ml] of [
      ['370a151c-2cc8-4d54-bea6-0b81310637e7', 250],
      ['480a3080-d543-4540-adfc-d4e64ba06248', 290],
    ] as const)
      for (const [n, leche] of [
        ['Lactose free', 'LECHE DESLACTOSADAS'],
        ['Oatmilk', 'LECHE AVENA'],
        ['Almond Milk', 'LECHE ALMENDRA'],
        ['Coconut Milk', 'LECHE COCO'],
      ] as const)
        expect(cambiosPersonalizaciones(r, [n], [{ insumo: 'LECHE ENTERA', cantidad: ml }]), `${r} ${n}`).toEqual(
          new Map([
            ['LECHE ENTERA', -ml],
            [leche, ml],
          ]),
        );
  });

  it('Coffee bag + Tumbler: el color del termo no cambia el costo', () => {
    for (const n of ['Black Tumbler (240ml)', 'White Tumbler (240ml)'])
      expect(personalizacionNeutra('95c66c8f-c54a-4387-aa43-b3feb46c8e4b', n), n).toBe(true);
  });
});

describe('últimos pendientes (Carlos, 2026-12-11)', () => {
  it('«With tonic Zero Sugar» se costea con la tónica normal', () => {
    for (const r of ['af7eeb7f-d1e2-4ea8-a8ab-d3c0f96b2e95', '4af99017-fa21-4a12-8aa1-213a145b8d4b'])
      expect(personalizacionNeutra(r, 'With tonic Zero Sugar'), r).toBe(true);
    for (const r of ['e5b9dc6b-e750-4a91-8120-065cd719582c', '6465a09a-6612-4542-8298-67108c507e12'])
      expect(
        cambiosPersonalizaciones(r, ['With tonic Zero Sugar'], [{ insumo: 'AGUA MINERAL TOPO CHICO 355 ML', cantidad: 170 }]),
        r,
      ).toEqual(
        new Map([
          ['AGUA MINERAL TOPO CHICO 355 ML', -170],
          ['SCHWEPPES AGUA TÓNICA 296 ML', 170],
        ]),
      );
  });

  it('Isopure: Less / Average / More Honey agregan 5 / 10 / 15 ml de miel; sin miel no cambia', () => {
    for (const r of ['1a316b88-1212-4403-9dfd-4de2652653ab', 'be97f8cd-e66b-4dca-a38a-c971bdecd3d3']) {
      expect(personalizacionNeutra(r, 'Without Honey'), r).toBe(true);
      for (const [n, ml] of [
        ['Less Honey', 5],
        ['Average Honey', 10],
        ['More Honey', 15],
      ] as const)
        expect(cambiosPersonalizaciones(r, [n], []), `${r} ${n}`).toEqual(new Map([['MIEL DE ABEJA 1 LT', ml]]));
    }
  });
});

describe('pendientes chicos de Rappi (2026-12-11)', () => {
  it('sándwiches de tamaño Único: el vaso que manda Rappi no cuenta', () => {
    const l = { customs: [c('Regular - 440ml')] };
    for (const r of [
      'ff0a88ca-d7c0-4d73-84a3-125815f9274e',
      'ae3742b2-0188-4fc3-88c4-533a8ecb40c9',
      '9c5f7529-8809-464a-a61a-911d507e2d03',
    ])
      expect(tamanoVerificado(l, r, { unicas: new Set([r]) }), r).toBe('Único');
  });

  it('almendra y coco en los Gelato Frappé cambian la leche entera directa', () => {
    for (const r of [
      '0252e4e5-3d19-49c1-9f01-2b0f72c1e21b',
      'adfc682f-380c-41a9-a83d-63f94e0d3042',
      '22e7e73c-3f8e-471d-b86a-63a35fcfcb64',
    ])
      for (const [n, leche] of [
        ['Almond Milk', 'LECHE ALMENDRA'],
        ['Coconut Milk', 'LECHE COCO'],
      ] as const)
        expect(cambiosPersonalizaciones(r, [n], [{ insumo: 'LECHE ENTERA', cantidad: 140 }]), `${r} ${n}`).toEqual(
          new Map([
            ['LECHE ENTERA', -140],
            [leche, 140],
          ]),
        );
  });
});
