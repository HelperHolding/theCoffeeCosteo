import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { crearDbLocal } from '../../scripts/db/pglite';
import { comoUsuario, crearUsuario, darModulo } from './utilidades';

// Migración 125: factura (foto o PDF) de cada recepción. Se sube a la carpeta propia de la sucursal en el bucket
// privado franq-facturas y se liga con franq_factura_registrar; la lee la gerencia de la sucursal y quien la subió.
let db: PGlite;
let gerente: string;
let tienda: string;
let otro: string;
let ana: number;
let pan: number;
let prov: number;
const E = 514;
const OTRA = 459;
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
const ruta = (company: number, u: string, ext = 'jpg') => `${company}/${u}/${randomUUID()}.${ext}`;
const subir = (u: string, nombre: string) =>
  como(u, () =>
    db.query(`insert into storage.objects (bucket_id, name) values ('franq-facturas', $1)`, [nombre]),
  );
const archivo = (r: string, tipo = 'image/jpeg') => ({
  ruta: r,
  nombre: 'factura.jpg',
  tipo,
  tamano: 120_000,
});
const registrar = (u: string, tipo: string, id: number, archivos: unknown[], barista: number | null = null) =>
  uno(u, 'select public.franq_factura_registrar($1,$2,$3,$4::jsonb,$5,null) n', [
    E,
    tipo,
    id,
    JSON.stringify(archivos),
    barista,
  ]);

let recepcion: number;

beforeAll(async () => {
  db = await crearDbLocal();
  gerente = await crearUsuario(db, 'franquiciado');
  tienda = await crearUsuario(db, 'tienda');
  otro = await crearUsuario(db, 'franquiciado');
  for (const u of [gerente, tienda, otro]) await darModulo(db, u, 'franquiciatarios', 'lectura');
  await db.query(
    `insert into franq_miembros (user_id, company_id, rol) values ($1,$4,'gerente'),($2,$4,'barista'),($3,$5,'gerente')`,
    [gerente, tienda, otro, E, OTRA],
  );
  ana = Number((await uno(gerente, `select public.franq_barista_guardar($1,null,'Ana',true) id`, [E])).id);
  pan = Number(
    (await uno(gerente, `select public.franq_insumo_guardar($1,null,'Croissant','piezas',3,true) id`, [E]))
      .id,
  );
  prov = Number(
    (
      await uno(
        gerente,
        `select public.franq_proveedor_guardar($1,null,'Panadería Luna',null,null,null,null,true) id`,
        [E],
      )
    ).id,
  );
  recepcion = Number(
    (
      await uno(tienda, 'select public.franq_recibir($1,$2,$3,$4::jsonb,$5,$6,$7) id', [
        E,
        P1,
        '#CMS3245',
        '[]',
        null,
        ana,
        'tablet',
      ])
    ).id,
  );
});
afterAll(async () => db.close());

describe('migración 125 · factura de cada recepción', () => {
  it('cada quien sube solo a su carpeta dentro de su sucursal', async () => {
    await subir(tienda, ruta(E, tienda));
    await subir(gerente, ruta(E, gerente, 'pdf'));
    await expect(subir(tienda, ruta(E, gerente))).rejects.toThrow(); // carpeta ajena
    await expect(subir(gerente, ruta(OTRA, gerente))).rejects.toThrow(); // sucursal ajena
    await expect(subir(otro, ruta(E, otro))).rejects.toThrow();
  });

  it('el barista liga la factura al pedido recibido; la ve la gerencia y no otra sucursal', async () => {
    const r = ruta(E, tienda);
    await subir(tienda, r);
    const leer = async (u: string) =>
      (await filas(u, `select name from storage.objects where bucket_id='franq-facturas' and name=$1`, [r]))
        .length;
    expect(await leer(tienda)).toBe(1); // sin ligar: quien la subió la ve (para poder borrarla si falla)
    expect((await registrar(tienda, 'pedido', recepcion, [archivo(r)], ana)).n).toBe(1);
    const f = await uno(gerente, 'select recepcion_id, nombre, tipo from franq_facturas where archivo = $1', [
      r,
    ]);
    expect({ ...f, recepcion_id: Number(f.recepcion_id) }).toEqual({
      recepcion_id: recepcion,
      nombre: 'Ana',
      tipo: 'image/jpeg',
    });
    expect(await leer(gerente)).toBe(1); // gerencia
    // Ligada, la cuenta compartida de baristas ya no la abre (lleva precios).
    expect(await leer(tienda)).toBe(0);
    expect(await leer(otro)).toBe(0);
    expect(await filas(otro, 'select id from franq_facturas')).toEqual([]);
  });

  it('compra a proveedor (llegó sin solicitud): se liga por el id de la compra', async () => {
    const compra = Number(
      (
        await uno(tienda, 'select public.franq_entrada_directa($1,$2,$3::jsonb,null,$4,null) id', [
          E,
          prov,
          JSON.stringify([{ insumo: pan, cantidad: 24 }]),
          ana,
        ])
      ).id,
    );
    const a = ruta(E, tienda);
    const b = ruta(E, tienda, 'pdf');
    await subir(tienda, a);
    await subir(tienda, b);
    expect(
      (await registrar(tienda, 'compra', compra, [archivo(a), archivo(b, 'application/pdf')], ana)).n,
    ).toBe(2);
    const n = await uno(
      gerente,
      `select count(*)::int n from franq_facturas f join franq_compra_recepciones r on r.id = f.compra_recepcion_id
       where r.compra_id = $1`,
      [compra],
    );
    expect(n.n).toBe(2);
  });

  it('rechaza archivos que no se subieron, ajenos, repetidos o de más', async () => {
    const noSubida = ruta(E, tienda);
    expect(
      await falla(tienda, 'select public.franq_factura_registrar($1,$2,$3,$4::jsonb,$5,null)', [
        E,
        'pedido',
        recepcion,
        JSON.stringify([archivo(noSubida)]),
        ana,
      ]),
    ).toMatch(/no se subió bien/);
    const deGerente = ruta(E, gerente);
    await subir(gerente, deGerente);
    expect(
      await falla(tienda, 'select public.franq_factura_registrar($1,$2,$3,$4::jsonb,$5,null)', [
        E,
        'pedido',
        recepcion,
        JSON.stringify([archivo(deGerente)]),
        ana,
      ]),
    ).toMatch(/no se subió bien/);
    const r = ruta(E, gerente);
    await subir(gerente, r);
    await registrar(gerente, 'pedido', recepcion, [archivo(r)]);
    expect(
      await falla(gerente, 'select public.franq_factura_registrar($1,$2,$3,$4::jsonb,null,null)', [
        E,
        'pedido',
        recepcion,
        JSON.stringify([archivo(r)]),
      ]),
    ).toMatch(/ya está ligado/);
    expect(
      await falla(gerente, 'select public.franq_factura_registrar($1,$2,$3,$4::jsonb,null,null)', [
        E,
        'pedido',
        recepcion,
        '[]',
      ]),
    ).toMatch(/de 1 a 10/);
    // Un PDF no se registra como foto, ni con un tamaño que no es entero.
    const pdf = ruta(E, gerente, 'pdf');
    await subir(gerente, pdf);
    for (const malo of [archivo(pdf, 'image/jpeg'), { ...archivo(pdf, 'application/pdf'), tamano: 1.5 }])
      expect(
        await falla(gerente, 'select public.franq_factura_registrar($1,$2,$3,$4::jsonb,null,null)', [
          E,
          'pedido',
          recepcion,
          JSON.stringify([malo]),
        ]),
      ).toMatch(/no se subió bien/);
    const muchas = [];
    for (let i = 0; i < 9; i++) {
      const x = ruta(E, gerente);
      await subir(gerente, x);
      muchas.push(archivo(x));
    }
    expect(
      await falla(gerente, 'select public.franq_factura_registrar($1,$2,$3,$4::jsonb,null,null)', [
        E,
        'pedido',
        recepcion,
        JSON.stringify(muchas),
      ]),
    ).toMatch(/hasta 10/);
    expect(
      await falla(gerente, 'select public.franq_factura_registrar($1,$2,$3,$4::jsonb,null,null)', [
        E,
        'pedido',
        999999,
        JSON.stringify([muchas[0]]),
      ]),
    ).toMatch(/no es de esta sucursal/);
    expect(
      await falla(otro, 'select public.franq_factura_registrar($1,$2,$3,$4::jsonb,null,null)', [
        E,
        'pedido',
        recepcion,
        JSON.stringify([muchas[0]]),
      ]),
    ).not.toBe('');
  });

  it('solo inserción, sin escritura directa; solo se borra un archivo propio sin ligar', async () => {
    expect(
      await falla(
        gerente,
        `insert into franq_facturas (company_id, recepcion_id, archivo, tipo, nombre,
      registrado_por) values (514, ${recepcion}, '514/x/y.jpg', 'image/jpeg', 'x', '${gerente}')`,
      ),
    ).toMatch(/permission denied/);
    const [f] = await filas(gerente, 'select id, archivo from franq_facturas limit 1');
    await expect(
      db.query('update franq_facturas set nombre = $1 where id = $2', ['x', f.id]),
    ).rejects.toThrow();
    const huerfana = ruta(E, gerente);
    await subir(gerente, huerfana);
    await como(gerente, () => db.query('delete from storage.objects where name = $1', [huerfana]));
    expect((await db.query('select 1 from storage.objects where name = $1', [huerfana])).rows.length).toBe(0);
    const ligada = (
      await db.query<F>(`select archivo from franq_facturas where registrado_por = $1 limit 1`, [gerente])
    ).rows[0].archivo;
    await como(gerente, () => db.query('delete from storage.objects where name = $1', [ligada]));
    expect((await db.query('select 1 from storage.objects where name = $1', [ligada])).rows.length).toBe(1);
  });
});
