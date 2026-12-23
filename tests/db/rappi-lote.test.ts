import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { crearDbLocal } from '../../scripts/db/pglite';
import {
  diasEntre,
  enParalelo,
  esFallaSinRespuesta,
  fechaMX,
  intentosEn,
  limpiarSesion,
  pedidoDeListado,
  reintentable,
  reintentableEn,
} from '../../servicios/rappi-portal/lote.mjs';

// El lector (servicios/rappi-portal) convierte el JSON del portal al lote de rappi_importar. Forma del JSON observada
// el 2026-10-29 en un pedido de Namóra (doc 01 §4); cliente anonimizado.
const listado = {
  application_user_full_name: 'Cliente Prueba',
  application_user_id: '123',
  created_at: '2026-10-28T20:28:05.000+00:00',
  dispute_status: '',
  id: 'MX2484221451',
  is_dispute: false,
  order_product_details: [
    {
      base_price: 221,
      comments: null,
      currency: null,
      discount_percentage_by_rappi: 0,
      id: 'MX22835801',
      mark_down: { mark_down: 0, mark_down_by_partner: 0, total_mark_down: 0 },
      product_name: 'Crea tu The Coffee ',
      toppings: [
        {
          currency: null,
          description: ' Croissant relleno de queso y jamón ',
          price: 0,
          topping_category_name: 'Elige Tu Sandwich',
          units: 1,
        },
        {
          currency: null,
          description: 'True White',
          price: 10,
          topping_category_name: 'Elige tu Bebida ',
          units: 1,
        },
        {
          currency: null,
          description: 'Grande 355 ml',
          price: 12,
          topping_category_name: 'Elige el Tamaño ',
          units: 1,
        },
      ],
      total_price: 221,
      total_price_with_partner_discount: 221,
      units: 1,
    },
  ],
  order_product_total_price: 221,
  payment_method: 'Efectivo contraentrega',
  prime: true,
  state: 'pending_review',
  state_name: 'Terminada',
  store_name: 'The Coffee Namóra',
};
const detalle = {
  discount_info: {
    discount_by_support: 0,
    discount_total: 186.6,
    discounts: [{ type_description: 'offer_by_product', value: 39.8, percentage_value: 20 }],
    total_discount_by_partner: 39.8,
  },
};

let db: PGlite;
beforeAll(async () => {
  db = await crearDbLocal();
});
afterAll(async () => db.close());

describe('lote del lector de Rappi', () => {
  it('convierte el pedido sin datos personales y con la hora local tal cual', () => {
    const p = pedidoDeListado(listado, 'MX1930270777', detalle);
    expect(JSON.stringify(p)).not.toMatch(/Cliente Prueba|application_user/);
    expect(p).toMatchObject({
      id: '2484221451',
      creado: '2026-10-28T20:28:05',
      estado: 'pending_review',
      bruto: 221,
      descuento_aliado: 39.8,
      en_disputa: false,
      estado_disputa: null,
    });
    expect(p.productos[0]).toMatchObject({ nombre: 'Crea tu The Coffee', unidades: 1, precio: 221 });
    expect(p.productos[0].opciones[0]).toEqual({
      categoria: 'Elige Tu Sandwich',
      descripcion: 'Croissant relleno de queso y jamón',
      precio: 0,
      unidades: 1,
    });
  });

  it('rappi_importar acepta el lote tal como lo arma el lector', async () => {
    const lote = {
      tipo: 'vivo',
      desde: '2026-10-28',
      hasta: '2026-10-28',
      estado: 'ok',
      mensaje: '',
      tiendas: [
        {
          rappi_tienda_id: 'MX1930270777',
          por_dia: { '2026-10-28': { total_rows: 13, devueltos: 12 } },
          // El lector manda el nombre de la tienda en sus pedidos; rappi_importar lo ignora.
          nombre: 'The Coffee Namóra',
        },
      ],
      pedidos: [pedidoDeListado(listado, 'MX1930270777', detalle)],
    };
    await db.exec('set role service_role');
    const r = (
      await db.query<{ r: Record<string, unknown> }>('select public.rappi_importar($1) r', [
        JSON.stringify(lote),
      ])
    ).rows[0].r;
    await db.exec('reset role');
    expect(r).toMatchObject({ estado: 'ok', nuevos: 1 });
    const fila = (
      await db.query<{ creado_local: string; fecha_local: string }>(
        `select creado_local::text, fecha_local::text from rappi_pedidos where rappi_pedido_id = 2484221451`,
      )
    ).rows[0];
    expect(fila).toEqual({ creado_local: '2026-10-28 20:28:05', fecha_local: '2026-10-28' });
  });

  it('rechaza pedidos incompletos y arma ventanas en hora de México', () => {
    expect(() => pedidoDeListado({ ...listado, order_product_total_price: null }, 'MX1')).toThrow(
      /sin total/,
    );
    expect(() => pedidoDeListado({ ...listado, created_at: 'ayer' }, 'MX1')).toThrow(/fecha ilegible/);
    expect(diasEntre('2026-10-30', '2026-11-02')).toEqual([
      '2026-10-30',
      '2026-10-31',
      '2026-11-01',
      '2026-11-02',
    ]);
    // 2026-10-29 03:00 UTC = 28 de octubre 21:00 en México.
    expect(fechaMX(0, new Date('2026-10-29T03:00:00Z'))).toBe('2026-10-28');
  });

  it('enParalelo: a lo más n a la vez y resultados en el orden de entrada', async () => {
    let corriendo = 0;
    let maximo = 0;
    const r = await enParalelo([30, 5, 20, 1, 10, 2, 8], 3, async (ms) => {
      maximo = Math.max(maximo, ++corriendo);
      await new Promise((ok) => setTimeout(ok, ms));
      corriendo--;
      return ms * 2;
    });
    expect(r).toEqual([60, 10, 40, 2, 20, 4, 16]);
    expect(maximo).toBe(3);
    expect(await enParalelo([], 3, async () => 1)).toEqual([]);
  });

  it('enParalelo: al primer error no toma más y espera a los que corrían antes de lanzarlo', async () => {
    const empezados: number[] = [];
    const terminados: number[] = [];
    const corrida = enParalelo([0, 1, 2, 3, 4, 5], 2, async (i) => {
      empezados.push(i);
      await new Promise((ok) => setTimeout(ok, i === 1 ? 5 : 20));
      if (i === 1) throw new Error('sesión caducada');
      terminados.push(i);
    });
    await expect(corrida).rejects.toThrow('sesión caducada');
    // 0 y 1 empiezan; 1 falla a los 5 ms; 0 termina y ya no se toma ninguno más.
    expect(empezados).toEqual([0, 1]);
    expect(terminados).toEqual([0]);
  });

  it('fetch sin respuesta (16/11 09:07): se reconoce y se reintenta; los demás errores no', () => {
    expect(esFallaSinRespuesta(new Error('page.evaluate: TypeError: Failed to fetch'))).toBe(true);
    expect(
      esFallaSinRespuesta(
        new Error('page.evaluate: Execution context was destroyed, most likely because of a navigation'),
      ),
    ).toBe(true);
    expect(esFallaSinRespuesta(new Error('net::ERR_CONNECTION_RESET'))).toBe(true);
    expect(esFallaSinRespuesta(new Error('SOLO LECTURA: llamada no permitida POST /x'))).toBe(false);
    expect(esFallaSinRespuesta(new Error('Target page, context or browser has been closed'))).toBe(false);
    expect([0, 429, 500, 503].every(reintentable)).toBe(true);
    expect([200, 400, 401, 403, 404].some(reintentable)).toBe(false);
    // Reclamos: Rappi da 400 al azar con el mismo cuerpo (2026-11-24); ahí sí se repite, y con más vueltas.
    expect(reintentableEn('/partners-indicators/indicators/defects', 400)).toBe(true);
    expect(reintentableEn('/partners-indicators/indicators/v2/summary/metrics', 400)).toBe(false);
    expect(reintentableEn('/partners-indicators/indicators/defects', 403)).toBe(false);
    expect(reintentableEn('/api/rest-aliados-state-ms/store-status-detail/retrieve?country=MX', 503)).toBe(
      true,
    );
    expect([intentosEn('/partners-indicators/indicators/defects'), intentosEn('/x/y?country=MX')]).toEqual([
      8, 3,
    ]);
  });
});

describe('limpiarSesion', () => {
  it('quita la analítica sin enviar y los valores enormes, y deja el token y la cookie', () => {
    const estado = {
      cookies: [{ name: 'auth0', value: 'x' }],
      origins: [
        {
          origin: 'https://partners.rappi.com',
          localStorage: [
            { name: 'access_token', value: 't'.repeat(2266) },
            { name: 'expires_at', value: '1796100000000' },
            { name: 'amplitude_unsent_332b87', value: '[]' },
            { name: 'amplitude_unsent_identify_332b87', value: '[]' },
            { name: 'ab.storage.events.c0866b0f', value: '[]' },
            { name: 'SUPPORT_WEB_CHAT', value: 'z'.repeat(200_000) },
          ],
        },
      ],
    };
    const limpia = limpiarSesion(estado);
    expect(limpia.cookies).toEqual(estado.cookies);
    expect(limpia.origins[0].localStorage.map((i: { name: string }) => i.name)).toEqual([
      'access_token',
      'expires_at',
    ]);
  });
  it('sin sesión regresa lo mismo', () => {
    expect(limpiarSesion(null)).toBeNull();
  });
});
