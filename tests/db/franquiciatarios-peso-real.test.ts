import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { crearDbLocal } from '../../scripts/db/pglite';
import { comoUsuario, crearUsuario, darModulo } from './utilidades';

// Migración 113: peso real al recibir. Lo recibido (ticket o pedido) es lo que se paga; lo que pesó en báscula es lo
// que entra al inventario. La diferencia de peso no exige observación y queda en la entrada (cantidad_nominal).
let db: PGlite;
let gerente: string;
let tienda: string;
let ana: number;
let jitomate: number;
let leche: number;
let pan: number;
let prov: number;
const E = 514;
const P1 = '04598135-cfcd-428c-96f8-4f9e8627bab4';
type F = Record<string, any>;

const como = <T>(u: string, fn: () => Promise<T>) => comoUsuario(db, u, fn);
const uno = async (u: string, sql: string, p: unknown[] = []) =>
  como(u, async () => (await db.query<F>(sql, p)).rows[0]);
const filas = async (u: string, sql: string, p: unknown[] = []) =>
  como(u, async () => (await db.query<F>(sql, p)).rows);
const falla = async (u: string, sql: string, p: unknown[] = []) => {
  try {
    await como(u, () => db.query(sql, p));
  } catch (e) {
    return (e as Error).message;
  }
  throw new Error(`No falló: ${sql}`);
};
const crear = (lineas: unknown[]) =>
  uno(gerente, 'select public.franq_compra_crear($1,$2,null,null,$3::jsonb,null) id', [
    E,
    prov,
    JSON.stringify(lineas),
  ]).then((r) => Number(r.id));
const lineasDe = async (compra: number) =>
  (
    await db.query<F>('select id from franq_compra_lineas where compra_id = $1 order by orden', [compra])
  ).rows.map((x) => Number(x.id));
const recibir = (compra: number, recibido: unknown[], obs: string | null = null) =>
  uno(tienda, 'select public.franq_recibir_compra($1,$2,$3::jsonb,$4,$5,null) id', [
    E,
    compra,
    JSON.stringify(recibido),
    obs,
    ana,
  ]);
const ultimaEntrada = async (insumo: number) =>
  (
    await db.query<F>(
      `select cantidad::float8 c, cantidad_nominal::float8 n, origen from franq_entradas
       where company_id = $1 and insumo_id = $2 order by id desc limit 1`,
      [E, insumo],
    )
  ).rows[0];

beforeAll(async () => {
  db = await crearDbLocal();
  gerente = await crearUsuario(db, 'franquiciado');
  tienda = await crearUsuario(db, 'tienda');
  for (const u of [gerente, tienda]) await darModulo(db, u, 'franquiciatarios', 'lectura');
  await db.query(
    `insert into franq_miembros (user_id, company_id, rol) values ($1,$3,'gerente'),($2,$3,'barista')`,
    [gerente, tienda, E],
  );
  ana = Number((await uno(gerente, `select public.franq_barista_guardar($1,null,'Ana',true) id`, [E])).id);
  jitomate = Number(
    (await uno(gerente, `select public.franq_insumo_guardar($1,null,'Jitomate saladet','kg',1,true) id`, [E]))
      .id,
  );
  leche = Number(
    (await uno(gerente, `select public.franq_insumo_guardar($1,null,'Leche entera','litros',2,true) id`, [E]))
      .id,
  );
  pan = Number(
    (await uno(gerente, `select public.franq_insumo_guardar($1,null,'Croissant','piezas',3,true) id`, [E]))
      .id,
  );
  prov = Number(
    (
      await uno(
        gerente,
        `select public.franq_proveedor_guardar($1,null,'Mercado',null,null,null,null,true) id`,
        [E],
      )
    ).id,
  );
});
afterAll(async () => db.close());

describe('migración 113 · peso real en compras a proveedores', () => {
  it('pesó menos: entra al inventario lo de la báscula, se paga lo del ticket y no exige observación', async () => {
    const compra = await crear([
      { insumo: jitomate, cantidad: 2, precio: 30 },
      { descripcion: 'Bolsas', unidad: 'paquete', cantidad: 1, precio: 20 },
    ]);
    const [l1, l2] = await lineasDe(compra);
    await recibir(compra, [
      { linea: l1, recibido: 2, pesado: 1.85 },
      { linea: l2, recibido: 1 },
    ]);
    expect(await ultimaEntrada(jitomate)).toEqual({ c: 1.85, n: 2, origen: 'compra' });
    const r = await uno(
      gerente,
      `select c.completo, x.recibido::float8 rec, x.pesado::float8 peso from franq_compra_recepciones c
       join franq_compra_recibido x on x.recepcion_id = c.id where c.compra_id = $1 and x.linea_id = $2`,
      [compra, l1],
    );
    expect(r).toEqual({ completo: true, rec: 2, peso: 1.85 }); // el P&L sigue con lo recibido (2 kg pagados)
    const vista = await uno(tienda, 'select public.franq_compras_recepcion($1, $2::date) j', [
      E,
      '2000-01-01',
    ]);
    const linea = (vista.j as F[]).find((c) => c.id === compra)!.lineas[0];
    expect(linea).toMatchObject({ recibido: 2, pesado: 1.85 });
    expect(JSON.stringify(vista.j)).not.toMatch(/precio/);
  });

  it('pesó lo mismo o no se pesó: entra lo recibido, sin cantidad nominal', async () => {
    const compra = await crear([{ insumo: jitomate, cantidad: 3, precio: 30 }]);
    const [l] = await lineasDe(compra);
    await recibir(compra, [{ linea: l, recibido: 3, pesado: 3 }]);
    expect(await ultimaEntrada(jitomate)).toEqual({ c: 3, n: null, origen: 'compra' });
    const otra = await crear([{ insumo: jitomate, cantidad: 4, precio: 30 }]);
    const [m] = await lineasDe(otra);
    await recibir(otra, [{ linea: m, recibido: 4, pesado: null }]);
    expect(await ultimaEntrada(jitomate)).toEqual({ c: 4, n: null, origen: 'compra' });
  });

  it('pesó más y llegó distinto a lo pedido: la diferencia contra el pedido sí exige observación', async () => {
    const compra = await crear([{ insumo: jitomate, cantidad: 2, precio: 30 }]);
    const [l] = await lineasDe(compra);
    await expect(recibir(compra, [{ linea: l, recibido: 1.5, pesado: 1.62 }])).rejects.toThrow(/Explica/);
    await recibir(compra, [{ linea: l, recibido: 1.5, pesado: 1.62 }], 'Solo traían kilo y medio');
    expect(await ultimaEntrada(jitomate)).toEqual({ c: 1.62, n: 1.5, origen: 'compra' });
  });

  it('el peso no va en renglones sin inventario, en lo que no llegó ni con valores inválidos', async () => {
    const compra = await crear([
      { insumo: jitomate, cantidad: 2, precio: 30 },
      { descripcion: 'Bolsas', unidad: 'paquete', cantidad: 1, precio: 20 },
    ]);
    const [l1, l2] = await lineasDe(compra);
    await expect(
      recibir(compra, [
        { linea: l1, recibido: 2 },
        { linea: l2, recibido: 1, pesado: 0.5 },
      ]),
    ).rejects.toThrow(/solo va en lo que llegó/);
    await expect(
      recibir(
        compra,
        [
          { linea: l1, recibido: 0, pesado: 1 },
          { linea: l2, recibido: 1 },
        ],
        'No llegó',
      ),
    ).rejects.toThrow(/solo va en lo que llegó/);
    for (const pesado of [0, -1, '1.8', 200000])
      await expect(
        recibir(compra, [
          { linea: l1, recibido: 2, pesado },
          { linea: l2, recibido: 1 },
        ]),
      ).rejects.toThrow(/peso en báscula/);
    // Nada quedó a medias: la compra sigue por recibir.
    expect(
      await filas(gerente, 'select 1 from franq_compra_recepciones where compra_id = $1', [compra]),
    ).toEqual([]);
  });
});

describe('migración 113 · peso real en entrada directa', () => {
  it('llegó sin solicitud y se pesó: entra lo de la báscula', async () => {
    await uno(tienda, 'select public.franq_entrada_directa($1,$2,$3::jsonb,null,$4,null) id', [
      E,
      prov,
      JSON.stringify([
        { insumo: jitomate, cantidad: 1, pesado: 0.93 },
        { insumo: leche, cantidad: 6 },
      ]),
      ana,
    ]);
    expect(await ultimaEntrada(jitomate)).toEqual({ c: 0.93, n: 1, origen: 'compra' });
    expect(await ultimaEntrada(leche)).toEqual({ c: 6, n: null, origen: 'compra' });
    await expect(
      uno(tienda, 'select public.franq_entrada_directa($1,$2,$3::jsonb,null,$4,null) id', [
        E,
        prov,
        JSON.stringify([{ descripcion: 'Hielo', unidad: 'bolsa', cantidad: 2, pesado: 9 }]),
        ana,
      ]),
    ).rejects.toThrow(/solo va en lo que llegó y se cuenta/);
  });
});

describe('migración 113 · candados de la base', () => {
  it('el peso solo va en insumos en kg, gramos, litros o ml', async () => {
    const compra = await crear([{ insumo: pan, cantidad: 12, precio: 18 }]);
    const [l] = await lineasDe(compra);
    await expect(recibir(compra, [{ linea: l, recibido: 12, pesado: 12.5 }])).rejects.toThrow(
      /kg, gramos, litros o ml/,
    );
    await expect(
      uno(tienda, 'select public.franq_entrada_directa($1,$2,$3::jsonb,null,$4,null) id', [
        E,
        prov,
        JSON.stringify([{ insumo: pan, cantidad: 10, pesado: 11 }]),
        ana,
      ]),
    ).rejects.toThrow(/kg, gramos, litros o ml/);
  });

  it('un peso de mil veces (coma de miles mal leída) o de la mitad o menos no entra', async () => {
    const compra = await crear([{ insumo: jitomate, cantidad: 2, precio: 30 }]);
    const [l] = await lineasDe(compra);
    for (const pesado of [0.002, 0.99, 3.01, 2000])
      await expect(recibir(compra, [{ linea: l, recibido: 2, pesado }])).rejects.toThrow(/muy lejos/);
    await recibir(compra, [{ linea: l, recibido: 2, pesado: 1 }]); // la mitad exacta sí entra
    expect(await ultimaEntrada(jitomate)).toEqual({ c: 1, n: 2, origen: 'compra' });
  });

  it('pedido: el nominal solo en insumos que se pesan y en rango', async () => {
    const llamar = (pedido: string, entradas: unknown[]) =>
      uno(tienda, 'select public.franq_recibir($1,$2,$3,$4::jsonb,null,$5,null,$6::jsonb) id', [
        E,
        pedido,
        'CMS9',
        '[]',
        ana,
        JSON.stringify(entradas),
      ]);
    await expect(
      llamar('2b4f6a1e-3c5d-4e7f-8a9b-0c1d2e3f4a5b', [{ insumo: pan, cantidad: 5, nominal: 500 }]),
    ).rejects.toThrow(/kg, gramos, litros o ml/);
    await expect(
      llamar('2b4f6a1e-3c5d-4e7f-8a9b-0c1d2e3f4a5b', [{ insumo: jitomate, cantidad: 0.005, nominal: 5 }]),
    ).rejects.toThrow(/muy lejos/);
  });

  it('corregir o anular una entrada pesada conserva lo que decía el ticket', async () => {
    const compra = await crear([{ insumo: jitomate, cantidad: 2, precio: 30 }]);
    const [l] = await lineasDe(compra);
    await recibir(compra, [{ linea: l, recibido: 2, pesado: 1.8 }]);
    const [e] = await filas(
      gerente,
      `select id from franq_entradas where company_id = $1 and insumo_id = $2 order by id desc limit 1`,
      [E, jitomate],
    );
    await uno(gerente, 'select public.franq_registrar_entrada($1,$2,1.75,null,null,null,null,$3,false,$4)', [
      E,
      jitomate,
      e.id,
      'Se volvió a pesar',
    ]);
    expect(await ultimaEntrada(jitomate)).toEqual({ c: 1.75, n: 2, origen: 'compra' });
    const [c] = await filas(
      gerente,
      `select id from franq_entradas where company_id = $1 and insumo_id = $2 order by id desc limit 1`,
      [E, jitomate],
    );
    await uno(gerente, 'select public.franq_registrar_entrada($1,$2,null,null,null,null,null,$3,true,$4)', [
      E,
      jitomate,
      c.id,
      'Prueba',
    ]);
    const anulada = (
      await db.query<F>(
        'select anulada, cantidad_nominal::float8 n from franq_entradas where corrige_id = $1',
        [c.id],
      )
    ).rows[0];
    expect(anulada).toEqual({ anulada: true, n: 2 });
  });
});

describe('migración 113 · peso real en pedidos de la Comercializadora', () => {
  it('la entrada guarda lo que pesó y lo que daba el pedido', async () => {
    await uno(tienda, 'select public.franq_recibir($1,$2,$3,$4::jsonb,null,$5,null,$6::jsonb) id', [
      E,
      P1,
      'CMS1',
      '[]',
      ana,
      JSON.stringify([
        { insumo: jitomate, cantidad: 4.7, nominal: 5, sku: 'JIT5' },
        { insumo: leche, cantidad: 12, nominal: 12, sku: 'LEC1' },
      ]),
    ]);
    expect(await ultimaEntrada(jitomate)).toEqual({ c: 4.7, n: 5, origen: 'pedido' });
    expect(await ultimaEntrada(leche)).toEqual({ c: 12, n: null, origen: 'pedido' });
    await expect(
      uno(tienda, 'select public.franq_recibir($1,$2,$3,$4::jsonb,null,$5,null,$6::jsonb) id', [
        E,
        '1f48253a-28bf-4f73-9ef3-9b52cf3d89a7',
        'CMS2',
        '[]',
        ana,
        JSON.stringify([{ insumo: jitomate, cantidad: 1, nominal: 'cinco' }]),
      ]),
    ).rejects.toThrow(/Cada entrada/);
  });
});
