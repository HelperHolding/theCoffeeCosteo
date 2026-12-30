import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { crearDbLocal } from '../../scripts/db/pglite';
import { comoUsuario, crearUsuario, num } from './utilidades';

// Migración 28: pedidos de Rappi desde el portal de Partners (docs/rappi-portal). Escribe n8n (service_role) con
// rappi_importar; lee quien ve la sucursal con sucursales_rappi_portal.
let db: PGlite;
let gdl: string, ajeno: string;

const NORMAL = 'MX1930270777';
const TURBO = 'MX1930301156';

const pedido = (id: string, o: Record<string, unknown> = {}) => ({
  id,
  tienda: NORMAL,
  creado: '2026-10-27T07:43:02',
  estado: 'pending_review',
  estado_nombre: 'Terminada',
  en_disputa: false,
  estado_disputa: '',
  metodo_pago: 'Tarjeta de Crédito',
  prime: false,
  bruto: 221,
  descuento_aliado: null,
  descuentos: null,
  productos: [
    {
      linea: 1,
      rappi_producto_id: 'MX22835801',
      nombre: 'Crea tu The Coffee',
      unidades: 1,
      precio: 221,
      precio_con_desc_aliado: 221,
      descuento_rappi_pct: 0,
      opciones: [
        { categoria: 'Elige tu Bebida', descripcion: 'True White', precio: 10, unidades: 1 },
        { categoria: 'Leche.', descripcion: 'Entera', precio: 0, unidades: 1 },
      ],
    },
  ],
  ...o,
});

const lote = (pedidos: unknown[], o: Record<string, unknown> = {}) => ({
  tipo: 'vivo',
  desde: '2026-10-27',
  hasta: '2026-10-27',
  estado: 'ok',
  tiendas: [
    { rappi_tienda_id: NORMAL, por_dia: { '2026-10-27': { total_rows: 3, devueltos: 2 } } },
    { rappi_tienda_id: TURBO, por_dia: { '2026-10-27': { total_rows: 1, devueltos: 1 } } },
  ],
  pedidos,
  ...o,
});

async function importar(l: unknown) {
  await db.exec('set role service_role');
  try {
    return (
      await db.query<{ r: Record<string, unknown> }>('select public.rappi_importar($1) r', [
        JSON.stringify(l),
      ])
    ).rows[0].r;
  } finally {
    await db.exec('reset role');
  }
}
const leer = (u: string, c = 513, desde = '2026-10-27', hasta = '2026-10-27') =>
  comoUsuario(
    db,
    u,
    async () =>
      (
        await db.query<{ r: Record<string, unknown> | null }>(
          'select public.sucursales_rappi_portal($1, $2, $3) r',
          [c, desde, hasta],
        )
      ).rows[0].r,
  );
const fila = async (id: string) =>
  (await db.query<Record<string, unknown>>('select * from rappi_pedidos where rappi_pedido_id = $1', [id]))
    .rows[0];

beforeAll(async () => {
  db = await crearDbLocal();
  gdl = await crearUsuario(db, 'sucursales');
  ajeno = await crearUsuario(db, 'sucursales');
  for (const u of [gdl, ajeno])
    await db.query(
      `insert into perfil_modulos (user_id, modulo, nivel) values ($1, 'sucursales', 'lectura')`,
      [u],
    );
  await db.query('insert into perfil_sucursales (user_id, company_id) values ($1, 513), ($2, 384)', [
    gdl,
    ajeno,
  ]);
});
afterAll(async () => db.close());

describe('rappi_importar', () => {
  it('solo la llave de servicio importa; las tablas no se leen desde el portal', async () => {
    await expect(
      comoUsuario(db, gdl, () => db.query('select public.rappi_importar($1)', [JSON.stringify(lote([]))])),
    ).rejects.toThrow(/permission denied/);
    await expect(comoUsuario(db, gdl, () => db.query('select * from rappi_pedidos'))).rejects.toThrow(
      /permission denied/,
    );
  });

  it('inserta pedidos y productos, y reprocesar el mismo lote no cambia nada', async () => {
    const l = lote([pedido('2483792428'), pedido('2483799559', { tienda: TURBO, bruto: 135 })]);
    const r1 = await importar(l);
    expect(r1).toMatchObject({ estado: 'ok', leidos: 2, nuevos: 2, cambiados: 0, desaparecidos: 0 });
    const r2 = await importar(l);
    expect(r2).toMatchObject({ leidos: 2, nuevos: 0, cambiados: 0, desaparecidos: 0 });
    const p = await fila('2483792428');
    expect(p).toMatchObject({ company_id: 513, estado: 'pending_review', revisar: false });
    expect(String(p.fecha_local)).toContain('2026');
    const prods = (
      await db.query<{ n: number }>(
        `select count(*) n from rappi_pedido_productos where rappi_pedido_id = 2483792428`,
      )
    ).rows[0];
    expect(num(prods.n)).toBe(1);
    const conteo = (
      await db.query<{ total_rows: number; devueltos: number }>(
        `select total_rows, devueltos from rappi_conteos where rappi_tienda_id = $1`,
        [NORMAL],
      )
    ).rows[0];
    expect(conteo).toEqual({ total_rows: 3, devueltos: 2 });
  });

  it('un cambio de estado actualiza el pedido, guarda el anterior y deja bitácora', async () => {
    const r = await importar(
      lote([
        pedido('2483792428', { estado: 'canceled', estado_nombre: 'Cancelada' }),
        pedido('2483799559', {
          tienda: TURBO,
          bruto: 135,
        }),
      ]),
    );
    expect(r).toMatchObject({ nuevos: 0, cambiados: 1 });
    expect((r.cambios as unknown[])[0]).toMatchObject({
      id: 2483792428,
      de: 'pending_review',
      a: 'canceled',
    });
    expect(await fila('2483792428')).toMatchObject({ estado: 'canceled', estado_anterior: 'pending_review' });
    const cambios = (
      await db.query<{ campo: string; antes: string; despues: string }>(
        `select campo, antes, despues from rappi_pedido_cambios where rappi_pedido_id = 2483792428`,
      )
    ).rows;
    expect(cambios).toEqual([{ campo: 'estado', antes: 'pending_review', despues: 'canceled' }]);
  });

  it('un cambio de productos los reemplaza (no se acumulan) y queda como cambio de productos', async () => {
    const otro = pedido('2483799559', {
      tienda: TURBO,
      bruto: 135,
      productos: [{ linea: 1, nombre: 'Pumpkin Iced Latte', unidades: 1, precio: 135, opciones: [] }],
    });
    const r = await importar(
      lote([pedido('2483792428', { estado: 'canceled', estado_nombre: 'Cancelada' }), otro]),
    );
    expect(r).toMatchObject({ cambiados: 1 });
    const prods = (
      await db.query<{ nombre: string }>(
        `select nombre from rappi_pedido_productos where rappi_pedido_id = 2483799559`,
      )
    ).rows;
    expect(prods).toEqual([{ nombre: 'Pumpkin Iced Latte' }]);
    const campos = (
      await db.query<{ campo: string }>(
        `select campo from rappi_pedido_cambios where rappi_pedido_id = 2483799559`,
      )
    ).rows;
    expect(campos).toEqual([{ campo: 'productos' }]);
  });

  it('el descuento del detalle se conserva aunque una corrida posterior no lo traiga', async () => {
    const con = pedido('2483792428', {
      estado: 'canceled',
      estado_nombre: 'Cancelada',
      descuento_aliado: 39.8,
      descuentos: [{ type_description: 'offer_by_product', value: 39.8 }],
    });
    const otro = pedido('2483799559', {
      tienda: TURBO,
      bruto: 135,
      productos: [{ linea: 1, nombre: 'Pumpkin Iced Latte', unidades: 1, precio: 135, opciones: [] }],
    });
    await importar(lote([con, otro]));
    const r = await importar(lote([{ ...con, descuento_aliado: null, descuentos: null }, otro]));
    expect(r).toMatchObject({ cambiados: 0 });
    expect(num((await fila('2483792428')).descuento_aliado)).toBe(39.8);
  });

  it('un pedido que ya no aparece se marca para revisión, no se borra; si vuelve, se desmarca', async () => {
    const otro = pedido('2483799559', {
      tienda: TURBO,
      bruto: 135,
      productos: [{ linea: 1, nombre: 'Pumpkin Iced Latte', unidades: 1, precio: 135, opciones: [] }],
    });
    const r = await importar(lote([otro]));
    expect(r).toMatchObject({ desaparecidos: 1 });
    expect(await fila('2483792428')).toMatchObject({ revisar: true });
    await importar(lote([pedido('2483792428', { estado: 'canceled', estado_nombre: 'Cancelada' }), otro]));
    expect(await fila('2483792428')).toMatchObject({ revisar: false });
  });

  it('una corrida fallida solo deja constancia y no toca pedidos', async () => {
    const r = await importar({
      tipo: 'vivo',
      desde: '2026-10-27',
      hasta: '2026-10-27',
      estado: 'sesion_expirada',
      mensaje: 'Rappi cerró la sesión',
      tiendas: [],
      pedidos: [],
    });
    expect(r).toMatchObject({ estado: 'sesion_expirada' });
    expect(await fila('2483792428')).toMatchObject({ revisar: false });
  });

  it('rechaza tiendas que no están registradas', async () => {
    // «The Coffee Ventura (copy)»: está en la cuenta del portal pero no se da de alta (PR #83, doc 05).
    await expect(
      importar(lote([], { tiendas: [{ rappi_tienda_id: 'MX1930455612', por_dia: {} }] })),
    ).rejects.toThrow(/no registrada/);
  });
});

describe('tiendas de Rappi (migraciones 29, 36, 51 a 54, 56 a 58, 86, 100, 101, 103, 127, 132, 139 y 145)', () => {
  it('Guadalajara (11), lote 1 (9, sin Roma Sur) lote 2 (10), lote 3 (10), lote 4 (9, sin Tepatitlán) lote 5 (7, sin Fluvial ni Aeropuerto Chiapas) lote 6 (5, sin Mayab ni Tulum) lote 7 (10), Juárez y Bonampak, lote 8 (4), Costera Acapulco, San Felipe, Calle 47 Turbo, Vía San Ángel, Parque las Antenas y aperturas de diciembre (Sonata, Kauma, Sania, Mercado Romina, Paseo Tabasco, Campestre Morelia): normal y Turbo, salvo las que no tienen Turbo en el portal', async () => {
    const r = await db.query<{ company_id: number; canales: string }>(
      `select company_id, string_agg(canal, ',' order by canal) canales from public.rappi_tiendas group by 1 order by 1`,
    );
    expect(r.rows.map((x) => x.company_id)).toEqual([
      384, 457, 459, 460, 463, 466, 477, 478, 506, 507, 509, 513, 514, 515, 518, 519, 520, 532, 545, 546, 547,
      549, 550, 551, 552, 553, 558, 567, 582, 583, 590, 593, 601, 606, 607, 608, 610, 611, 612, 613, 614, 615,
      616, 625, 626, 631, 632, 642, 643, 644, 645, 646, 655, 664, 670, 674, 679, 681, 690, 705, 715, 716, 717,
      718, 719, 721, 733, 734, 735, 743, 754, 761, 763, 770, 771, 777, 790, 795, 797, 800, 802, 805, 808, 814,
      823, 843,
    ]);
    const soloNormal = r.rows.filter((x) => x.canales !== 'normal,turbo');
    expect(soloNormal).toEqual([
      { company_id: 463, canales: 'normal' },
      { company_id: 466, canales: 'normal' },
      { company_id: 478, canales: 'normal' },
      { company_id: 547, canales: 'normal' },
      { company_id: 551, canales: 'normal' },
      { company_id: 553, canales: 'normal' },
      { company_id: 582, canales: 'normal' },
      { company_id: 590, canales: 'normal' },
      { company_id: 593, canales: 'normal' },
      { company_id: 612, canales: 'normal' },
      { company_id: 613, canales: 'normal' },
      { company_id: 614, canales: 'normal' },
      { company_id: 615, canales: 'normal' },
      { company_id: 616, canales: 'normal' },
      { company_id: 632, canales: 'normal' },
      { company_id: 643, canales: 'normal' },
      { company_id: 645, canales: 'normal' },
      { company_id: 646, canales: 'normal' },
      { company_id: 655, canales: 'normal' },
      { company_id: 664, canales: 'normal' },
      { company_id: 674, canales: 'normal' },
      { company_id: 679, canales: 'normal' },
      { company_id: 681, canales: 'normal' },
      { company_id: 690, canales: 'normal' },
      { company_id: 705, canales: 'normal' },
      { company_id: 715, canales: 'normal' },
      { company_id: 716, canales: 'normal' },
      { company_id: 717, canales: 'normal' },
      { company_id: 718, canales: 'normal' },
      { company_id: 721, canales: 'normal' },
      { company_id: 733, canales: 'normal' },
      { company_id: 734, canales: 'normal' },
      { company_id: 735, canales: 'normal' },
      { company_id: 743, canales: 'normal' },
      { company_id: 761, canales: 'normal' },
      { company_id: 763, canales: 'normal' },
      { company_id: 771, canales: 'normal' },
      { company_id: 777, canales: 'normal' },
      { company_id: 790, canales: 'normal' },
      { company_id: 795, canales: 'normal' },
      { company_id: 797, canales: 'normal' },
      { company_id: 800, canales: 'normal' },
      { company_id: 802, canales: 'normal' },
      { company_id: 805, canales: 'normal' },
      { company_id: 808, canales: 'normal' },
      { company_id: 814, canales: 'normal' },
      { company_id: 823, canales: 'normal' },
      { company_id: 843, canales: 'normal' },
    ]);
  });
});

describe('sucursales_rappi_portal', () => {
  it('quien ve la sucursal recibe tiendas, conteos y pedidos con productos; otro recibe null', async () => {
    const r = await leer(gdl);
    expect(r?.tiendas).toEqual([
      { id: NORMAL, nombre: 'The Coffee Namóra', canal: 'normal' },
      { id: TURBO, nombre: 'The Coffee Namóra - Turbo', canal: 'turbo' },
    ]);
    const pedidos = r?.pedidos as { id: string; productos: { nombre: string; opciones: unknown[] }[] }[];
    expect(pedidos.map((p) => p.id).sort()).toEqual(['2483792428', '2483799559']);
    expect(pedidos.find((p) => p.id === '2483792428')?.productos[0].opciones).toHaveLength(2);
    expect((r?.conteos as unknown[]).length).toBe(2);
    expect((r?.ultima_corrida as { estado: string }).estado).toBe('sesion_expirada');
    expect(await leer(ajeno)).toBeNull();
  });

  it('descuento_venta: el descuento del aliado sin las recompensas que paga Rappi (order_discount), entre 0 y el bruto', async () => {
    const d = (type_description: string, value: unknown) => ({ type_description, value });
    await importar(
      lote([
        pedido('2485177707', {
          bruto: 211,
          descuento_aliado: 161.64,
          descuentos: [
            d('charge.fast_lane', 26.9),
            d('offer_by_product', 39.8),
            d('offer_by_product', 39.8),
            d('shipping', 20),
            d('order_discount', 121.84),
            d('service_fee', 6.9),
          ],
        }),
        pedido('2485177708', { bruto: 100, descuento_aliado: 250, descuentos: [d('offer_by_product', 250)] }),
        pedido('2485177709', { bruto: 100, descuento_aliado: 10, descuentos: [d('order_discount', '30')] }),
      ]),
    );
    const pedidos = (await leer(gdl))?.pedidos as { id: string; descuento_venta: number }[];
    const dv = (id: string) => num(pedidos.find((p) => p.id === id)?.descuento_venta);
    expect(dv('2485177707')).toBeCloseTo(39.8, 2);
    expect(dv('2485177708')).toBe(100);
    expect(dv('2485177709')).toBe(0);
    expect(dv('2483799559')).toBe(0);
    // La función sola es de la llave de servicio (columna calculada del corte); el portal la ve por la RPC.
    await expect(
      comoUsuario(db, gdl, () =>
        db.query('select public.rappi_descuento_venta(p) from rappi_pedidos p limit 1'),
      ),
    ).rejects.toThrow(/permission denied/);
  });

  it('descuento_venta: solo quita las promociones que vienen dentro del descuento del aliado (migración 135)', async () => {
    const d = (type_description: string, value: unknown, description: string | null, type = '7') => ({
      type,
      type_description,
      value,
      description,
    });
    const oferta = (v: number) => d('offer_by_product', v, 'Disfruta este descuento en tu pedido');
    const casos: [string, number, number, unknown[], number][] = [
      // Pro Rewards viene dentro del total: se resta.
      [
        '2485177711',
        211,
        161.64,
        [
          oferta(39.8),
          oferta(39.8),
          d('order_discount', 121.84, 'Pro Rewards - Premio The Coffee - $198', '6'),
        ],
        39.8,
      ],
      // «Te descontamos $80» no viene dentro: el descuento de la tienda queda completo (antes daba 0).
      [
        '2485177712',
        142,
        23.4,
        [oferta(23.4), oferta(23.4), d('order_discount', 80, 'Te descontamos $80 en The Coffee', '6')],
        23.4,
      ],
      [
        '2485177713',
        110,
        44,
        [oferta(44), oferta(22), d('order_discount', 44, 'Te descontamos $80 en toda la tienda', '6')],
        44,
      ],
      // Con cupón de la tienda (tipo 17), que también paga la tienda.
      [
        '2485177714',
        122,
        31.2,
        [
          oferta(18.4),
          d('percentage', 12.8, '15% Off The Coffee Turbo GDL', '17'),
          d('order_discount', 80, 'Te descontamos $80 en The Coffee', '6'),
        ],
        31.2,
      ],
      // Sin nombre: dentro solo si la oferta no alcanza a explicar el total.
      ['2485177715', 199, 159.2, [oferta(39.8), oferta(39.8), d('order_discount', 119.4, null, '6')], 39.8],
      [
        '2485177716',
        196,
        33,
        [oferta(11), oferta(11), oferta(22), oferta(22), d('order_discount', 100, null, '6')],
        33,
      ],
      // Las dos a la vez: solo se resta Pro Rewards.
      [
        '2485177717',
        211,
        154.6,
        [
          oferta(39.8),
          d('order_discount', 114.8, 'Pro Rewards - Premio The Coffee', '6'),
          d('order_discount', 56.4, 'Te descontamos $80 en The Coffee', '6'),
        ],
        39.8,
      ],
    ];
    await importar(
      lote(
        casos.map(([id, bruto, descuento_aliado, descuentos]) =>
          pedido(id, { bruto, descuento_aliado, descuentos }),
        ),
      ),
    );
    const pedidos = (await leer(gdl))?.pedidos as { id: string; descuento_venta: number }[];
    for (const [id, , , , esperado] of casos)
      expect(num(pedidos.find((p) => p.id === id)?.descuento_venta), id).toBeCloseTo(esperado, 2);
  });

  it('el periodo es de 62 días como máximo', async () => {
    await expect(leer(gdl, 513, '2026-08-01', '2026-10-27')).rejects.toThrow(/Periodo inválido/);
  });
});
