import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { crearDbLocal } from '../../scripts/db/pglite';
import { crearInsumo } from './fabricas';
import { comoUsuario, crearUsuario, darModulo } from './utilidades';

// Migración 133: traspasos entre sucursales del mismo grupo (las 11 propias de GDL, sin Plaza Sania).
let db: PGlite;
let gerE: string, tiendaE: string, gerR: string, tiendaR: string, gerS: string, gerV: string;
let anaR: number;
let cafeE: number, lecheE: number, bolsaE: number, vasoE: number, cafeR: number;
const E = 514; // Essentia
const R = 532; // Rubén Darío
const S = 808; // Plaza Sania (otro dueño)
const V = 384; // Ventura (GDL, ajena a estos traspasos)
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
const ENVIAR = 'select public.franq_traspaso_enviar($1,$2,$3::jsonb,$4,$5,$6) id';
const enviar = (u: string, lineas: unknown[], destino = R, llave = randomUUID(), origen = E) =>
  uno(u, ENVIAR, [origen, destino, JSON.stringify(lineas), null, llave, 'tablet']).then((r) => Number(r.id));
const RECIBIR = 'select public.franq_traspaso_recibir($1,$2,$3::jsonb,$4,$5,$6) id';
const lineasDe = async (t: number) =>
  (
    await db.query<F>(
      `select id, nombre_destino n, unidad_destino u, cantidad::float8 c, factor::float8 f,
              cantidad_destino::float8 cd, alta_destino alta from franq_traspaso_lineas where traspaso_id = $1 order by orden`,
      [t],
    )
  ).rows;
const entradas = async (company: number) =>
  (
    await db.query<F>(
      `select insumo_id, cantidad::float8 c, origen, traspaso_id from franq_entradas where company_id = $1 order by id`,
      [company],
    )
  ).rows.map((x) => [Number(x.insumo_id), x.c, x.origen, Number(x.traspaso_id)]);
const insumo = async (company: number, nombre: string, unidad: string, ligado: string | null, por: string) =>
  Number(
    (
      await db.query<F>(
        `insert into franq_insumos (company_id, insumo_id, nombre, unidad, orden, origen, categoria, creado_por)
         values ($1,$2,$3,$4,1,'manual','CAFÉ',$5) returning id`,
        [company, ligado, nombre, unidad, por],
      )
    ).rows[0].id,
  );

beforeAll(async () => {
  db = await crearDbLocal();
  gerE = await crearUsuario(db, 'franquiciado');
  tiendaE = await crearUsuario(db, 'tienda');
  gerR = await crearUsuario(db, 'franquiciado');
  tiendaR = await crearUsuario(db, 'tienda');
  gerS = await crearUsuario(db, 'franquiciado');
  gerV = await crearUsuario(db, 'franquiciado');
  for (const u of [gerE, tiendaE, gerR, tiendaR, gerS, gerV])
    await darModulo(db, u, 'franquiciatarios', 'lectura');
  await db.query(
    `insert into franq_miembros (user_id, company_id, rol) values ($1,$7,'gerente'),($2,$7,'barista'),
       ($3,$8,'gerente'),($4,$8,'barista'),($5,$9,'gerente'),($6,$10,'franquiciatario')`,
    [gerE, tiendaE, gerR, tiendaR, gerS, gerV, E, R, S, V],
  );
  anaR = Number((await uno(gerR, `select public.franq_barista_guardar($1,null,'Ana',true) id`, [R])).id);
  const cafeC = await crearInsumo(db, { nombre: 'CAFE T133', costoPaquete: 400, presentacion: 1000 });
  const lecheC = await crearInsumo(db, {
    nombre: 'LECHE T133',
    costoPaquete: 30,
    presentacion: 1000,
    unidad: 'ml',
  });
  cafeE = await insumo(E, 'Café grano', 'kg', cafeC, gerE);
  lecheE = await insumo(E, 'Leche entera', 'litro', lecheC, gerE);
  bolsaE = await insumo(E, 'Bolsa kraft', 'pieza', null, gerE);
  vasoE = await insumo(E, 'Vaso 12 oz', 'pieza', null, gerE);
  cafeR = await insumo(R, 'Café en grano', 'gr', cafeC, gerR);
  await insumo(R, 'Vaso 12 oz', 'paquete de 50', null, gerR);
  await db.query(
    `insert into franq_insumo_costos (company_id, insumo_id, costo, fuente, nombre, registrado_por)
     values ($1,$2,380,'manual','Prueba',$3)`,
    [E, cafeE, gerE],
  );
});
afterAll(async () => db.close());

describe('migración 133 · la regla de GDL', () => {
  it('los destinos son las otras 10 de GDL; Plaza Sania no traspasa ni recibe', async () => {
    const d = (await uno(gerE, 'select public.franq_traspaso_destinos($1) d', [E])).d;
    expect(d).toEqual([384, 457, 459, 477, 513, 515, 518, 532, 567, 631]);
    expect((await uno(tiendaE, 'select public.franq_traspaso_destinos($1) d', [E])).d).toHaveLength(10);
    expect((await uno(gerS, 'select public.franq_traspaso_destinos($1) d', [S])).d).toEqual([]);
    expect((await uno(gerS, 'select public.franq_traspaso_destinos($1) d', [E])).d).toEqual([]);
    expect(
      await falla(gerE, ENVIAR, [E, S, '[{"insumo":1,"cantidad":1}]', null, randomUUID(), null]),
    ).toMatch(/Guadalajara/);
    expect(
      await falla(gerS, ENVIAR, [S, E, '[{"insumo":1,"cantidad":1}]', null, randomUUID(), null]),
    ).toMatch(/Guadalajara/);
    await db.query(`insert into franq_traspaso_grupos (company_id, grupo) values (808, 'gdl')`);
    expect((await uno(gerS, 'select public.franq_traspaso_destinos($1) d', [S])).d).toContain(E);
    await db.query('delete from franq_traspaso_grupos where company_id = 808');
    expect(await falla(gerE, 'select * from franq_traspaso_grupos')).toMatch(/permission denied/);
  });

  it('la cuenta de baristas no envía', async () => {
    expect(
      await falla(tiendaE, ENVIAR, [E, R, `[{"insumo":${cafeE},"cantidad":1}]`, null, randomUUID(), null]),
    ).toMatch(/Solo el gerente/);
  });
});

describe('migración 133 · enviar, recibir y resolver', () => {
  let t1: number;
  it('envía con conversión (kg → gr), da de alta lo que falta y fija el costo', async () => {
    const llave = randomUUID();
    t1 = await enviar(
      gerE,
      [
        { insumo: cafeE, cantidad: 2 },
        { insumo: lecheE, cantidad: 3 },
        { insumo: bolsaE, cantidad: 10 },
      ],
      R,
      llave,
    );
    expect(await enviar(gerE, [{ insumo: cafeE, cantidad: 2 }], R, llave)).toBe(t1);
    expect((await db.query<F>('select count(*)::int n from franq_traspasos')).rows[0].n).toBe(1);
    const l = await lineasDe(t1);
    expect(l.map((x) => [x.n, x.u, x.c, x.f, x.cd, x.alta])).toEqual([
      ['Café en grano', 'gr', 2, 1000, 2000, false],
      ['Leche entera', 'litro', 3, 1, 3, true],
      ['Bolsa kraft', 'pieza', 10, 1, 10, true],
    ]);
    const altas = await db.query<F>(
      `select nombre, origen, categoria from franq_insumos where company_id = $1 and origen = 'traspaso' order by id`,
      [R],
    );
    expect(altas.rows).toEqual([
      { nombre: 'Leche entera', origen: 'traspaso', categoria: 'CAFÉ' },
      { nombre: 'Bolsa kraft', origen: 'traspaso', categoria: 'CAFÉ' },
    ]);
    const k = await filas(
      gerR,
      `select costo_unitario::float8 c, fuente from franq_traspaso_costos k
       join franq_traspaso_lineas l on l.id = k.linea_id order by l.orden`,
    );
    expect(k).toEqual([
      { c: 380, fuente: 'sucursal' },
      { c: 30, fuente: 'costeo' },
      { c: null, fuente: 'sin-costo' },
    ]);
  });

  it('lo ven las dos sucursales (costos solo la gerencia); otra GDL no', async () => {
    expect(await filas(tiendaR, 'select id from franq_traspaso_lineas')).toHaveLength(3);
    expect(await filas(tiendaR, 'select * from franq_traspaso_costos')).toEqual([]);
    expect(await filas(tiendaE, 'select * from franq_traspaso_costos')).toEqual([]);
    expect(await filas(gerV, 'select * from franq_traspasos')).toEqual([]);
    expect(await filas(gerV, 'select * from franq_traspaso_lineas')).toEqual([]);
  });

  it('recibe la cuenta de baristas de la que recibe, con cada renglón y observación si hay diferencia', async () => {
    const [c, le, b] = await lineasDe(t1);
    const r = (x: unknown[]) => JSON.stringify(x);
    expect(await falla(gerE, RECIBIR, [E, t1, r([]), null, null, null])).toMatch(/no es para esta sucursal/);
    expect(await falla(tiendaR, RECIBIR, [R, t1, r([]), null, null, null])).toMatch(/Elige tu nombre/);
    expect(
      await falla(tiendaR, RECIBIR, [R, t1, r([{ linea: c.id, recibido: 2000 }]), null, anaR, null]),
    ).toMatch(/cada renglón/);
    expect(
      await falla(tiendaR, RECIBIR, [
        R,
        t1,
        r([
          { linea: c.id, recibido: 2500 },
          { linea: le.id, recibido: 3 },
          { linea: b.id, recibido: 10 },
        ]),
        null,
        anaR,
        null,
      ]),
    ).toMatch(/más de lo que se envió/);
    const todo = r([
      { linea: c.id, recibido: 1500 },
      { linea: le.id, recibido: 3 },
      { linea: b.id, recibido: 10 },
    ]);
    expect(await falla(tiendaR, RECIBIR, [R, t1, todo, null, anaR, null])).toMatch(/Explica/);
    await uno(tiendaR, RECIBIR, [R, t1, todo, 'Se rompió una bolsa de café', anaR, 'tablet']);
    expect(await falla(tiendaR, RECIBIR, [R, t1, todo, 'otra vez', anaR, null])).toMatch(/ya se recibió/);
    const ent = await entradas(R);
    expect(ent.map((x) => [x[1], x[2], x[3]])).toEqual([
      [1500, 'traspaso', t1],
      [3, 'traspaso', t1],
      [10, 'traspaso', t1],
    ]);
    expect(ent[0][0]).toBe(cafeR);
    const rec = await uno(
      gerE,
      'select completo, nombre from franq_traspaso_recepciones where traspaso_id = $1',
      [t1],
    );
    expect(rec).toEqual({ completo: false, nombre: 'Ana' });
  });

  it('no se cancela ya recibido; la diferencia la resuelve solo la gerencia que envía', async () => {
    const [c, le] = await lineasDe(t1);
    expect(
      await falla(gerE, 'select public.franq_traspaso_cancelar($1,$2,$3,null)', [E, t1, 'ya no']),
    ).toMatch(/ya se recibió/);
    const RES = 'select public.franq_traspaso_resolver($1,$2,$3,$4,null)';
    expect(await falla(tiendaE, RES, [E, c.id, 'regreso', null])).toMatch(/Solo el gerente/);
    expect(await falla(gerR, RES, [R, c.id, 'regreso', null])).toMatch(/no lo envió/);
    expect(await falla(gerE, RES, [E, le.id, 'regreso', null])).toMatch(/completo/);
    await uno(gerE, RES, [E, c.id, 'regreso', 'Lo trajo el chofer']);
    expect(await falla(gerE, RES, [E, c.id, 'perdida', null])).toMatch(/ya se resolvió/);
    expect(await entradas(E)).toEqual([[cafeE, 0.5, 'traspaso', t1]]);
  });

  it('cancelar antes de recibir regresa lo enviado; después ya no se recibe', async () => {
    const t2 = await enviar(gerE, [{ insumo: cafeE, cantidad: 1 }]);
    expect(await falla(gerE, 'select public.franq_traspaso_cancelar($1,$2,$3,null)', [E, t2, 'x'])).toMatch(
      /por qué/,
    );
    expect(await falla(gerR, 'select public.franq_traspaso_cancelar($1,$2,$3,null)', [R, t2, 'no'])).toMatch(
      /no lo envió/,
    );
    await uno(gerE, 'select public.franq_traspaso_cancelar($1,$2,$3,null)', [
      E,
      t2,
      'Se equivocó de sucursal',
    ]);
    expect((await entradas(E)).at(-1)).toEqual([cafeE, 1, 'traspaso', t2]);
    const [l] = await lineasDe(t2);
    expect(
      await falla(tiendaR, RECIBIR, [
        R,
        t2,
        JSON.stringify([{ linea: l.id, recibido: 1000 }]),
        null,
        anaR,
        null,
      ]),
    ).toMatch(/se canceló/);
  });

  it('«se perdió» no regresa nada al inventario (ya se descontó al enviar)', async () => {
    const t3 = await enviar(gerE, [{ insumo: cafeE, cantidad: 1 }]);
    const [l] = await lineasDe(t3);
    await uno(gerR, RECIBIR, [R, t3, JSON.stringify([{ linea: l.id, recibido: 0 }]), 'No llegó', null, null]);
    const antes = (await entradas(E)).length;
    await uno(gerE, 'select public.franq_traspaso_resolver($1,$2,$3,$4,null)', [E, l.id, 'perdida', null]);
    expect((await entradas(E)).length).toBe(antes);
    const res = await uno(
      gerR,
      'select resultado, cantidad::float8 c from franq_traspaso_resoluciones where linea_id = $1',
      [l.id],
    );
    expect(res).toEqual({ resultado: 'perdida', c: 1 });
  });

  it('una entrada de traspaso no se corrige desde Existencias', async () => {
    const id = (
      await db.query<F>(
        `select id from franq_entradas where company_id = $1 and origen = 'traspaso' limit 1`,
        [R],
      )
    ).rows[0].id;
    expect(
      await falla(gerR, 'select public.franq_registrar_entrada($1,$2,$3,$4,null,null,null,$5,false,$6)', [
        R,
        cafeR,
        1,
        'Prov',
        id,
        'corrijo',
      ]),
    ).toMatch(/Traspasos/);
  });

  it('valida renglones: repetidos y unidades que no se convierten', async () => {
    expect(
      await falla(gerE, ENVIAR, [
        E,
        R,
        JSON.stringify([
          { insumo: bolsaE, cantidad: 1 },
          { insumo: bolsaE, cantidad: 2 },
        ]),
        null,
        randomUUID(),
        null,
      ]),
    ).toMatch(/dos veces/);
    expect(
      await falla(gerE, ENVIAR, [
        E,
        R,
        JSON.stringify([{ insumo: vasoE, cantidad: 1 }]),
        null,
        randomUUID(),
        null,
      ]),
    ).toMatch(/no se pueden convertir/);
    expect(
      await falla(gerE, ENVIAR, [E, R, JSON.stringify([{ insumo: bolsaE }]), null, randomUUID(), null]),
    ).toMatch(/artículo y cantidad/);
    // Un envío fallido no deja nada a medias.
    expect((await db.query<F>('select count(*)::int n from franq_traspasos')).rows[0].n).toBe(3);
  });
});

describe('migración 133 · candados de la revisión', () => {
  const lista = (lineas: unknown[]) => JSON.stringify(lineas);

  it('no envía artículos de otra sucursal, ni a un artículo de una tercera, ni reusa la llave en otro destino', async () => {
    expect(
      await falla(gerE, ENVIAR, [E, R, lista([{ insumo: cafeR, cantidad: 1 }]), null, randomUUID(), null]),
    ).toMatch(/no está en la lista de esta sucursal/);
    const ajeno = await insumo(V, 'Café Ventura', 'kg', null, gerV);
    expect(
      await falla(gerE, ENVIAR, [
        E,
        R,
        lista([{ insumo: bolsaE, cantidad: 1, destino: ajeno }]),
        null,
        randomUUID(),
        null,
      ]),
    ).toMatch(/sucursal que recibe/);
    const llave = randomUUID();
    await enviar(gerE, [{ insumo: bolsaE, cantidad: 1 }], R, llave);
    expect(
      await falla(gerE, ENVIAR, [E, V, lista([{ insumo: bolsaE, cantidad: 1 }]), null, llave, null]),
    ).toMatch(/Traspaso inválido/);
  });

  it('otra GDL ni la cuenta de baristas envían, cancelan o resuelven por Essentia; costos solo para las dos gerencias', async () => {
    const l = lista([{ insumo: bolsaE, cantidad: 1 }]);
    expect(await falla(gerV, ENVIAR, [E, R, l, null, randomUUID(), null])).toMatch(/Solo el gerente/);
    const t = await enviar(gerE, [{ insumo: bolsaE, cantidad: 1 }]);
    const CANCELAR = 'select public.franq_traspaso_cancelar($1,$2,$3,null)';
    expect(await falla(gerV, CANCELAR, [E, t, 'no es mío'])).toMatch(/Solo el gerente/);
    expect(await falla(tiendaE, CANCELAR, [E, t, 'quiero cancelar'])).toMatch(/Solo el gerente/);
    expect(await falla(gerV, RECIBIR, [V, t, '[]', null, null, null])).toMatch(/no es para esta sucursal/);
    expect(await filas(gerV, 'select * from franq_traspaso_costos')).toEqual([]);
    expect(await filas(gerS, 'select * from franq_traspaso_costos')).toEqual([]);
    expect((await filas(gerR, 'select * from franq_traspaso_costos')).length).toBeGreaterThan(0);
    await uno(gerE, CANCELAR, [E, t, 'Era de prueba']);
  });

  it('rango en la unidad de la otra sucursal y unidades que no se adivinan (caja ≠ pieza)', async () => {
    expect(
      await falla(gerE, ENVIAR, [E, R, lista([{ insumo: cafeE, cantidad: 120 }]), null, randomUUID(), null]),
    ).toMatch(/100,000/);
    const tapaC = await crearInsumo(db, {
      nombre: 'TAPA T133',
      costoPaquete: 1,
      presentacion: 1,
      unidad: 'pza',
    });
    const cajaE = await insumo(E, 'Tapa 12 oz', 'caja', tapaC, gerE);
    await insumo(R, 'Tapa 12 oz', 'pieza', tapaC, gerR);
    expect(
      await falla(gerE, ENVIAR, [E, R, lista([{ insumo: cajaE, cantidad: 2 }]), null, randomUUID(), null]),
    ).toMatch(/no se pueden convertir/);
  });

  it('cancelar deshace las altas que nadie usó; lo que llega entra aunque se haya dado de baja', async () => {
    const servE = await insumo(E, 'Servilleta T133', 'pieza', null, gerE);
    const t = await enviar(gerE, [{ insumo: servE, cantidad: 5 }]);
    const [l] = await lineasDe(t);
    expect(l.alta).toBe(true);
    const activo = async () =>
      (
        await db.query<F>(
          `select activo from franq_insumos where company_id = $1 and nombre = 'Servilleta T133'`,
          [R],
        )
      ).rows[0].activo;
    expect(await activo()).toBe(true);
    await uno(gerE, 'select public.franq_traspaso_cancelar($1,$2,$3,null)', [E, t, 'Mejor no']);
    expect(await activo()).toBe(false);
    // Se vuelve a mandar: el destino la recupera (sin duplicar) y, si la dan de baja en el camino, entra al recibir.
    const t2 = await enviar(gerE, [{ insumo: servE, cantidad: 5 }]);
    const [l2] = await lineasDe(t2);
    expect(Number(l2.id)).toBeGreaterThan(0);
    expect(await activo()).toBe(true);
    await db.query(
      `update franq_insumos set activo = false where company_id = $1 and nombre = 'Servilleta T133'`,
      [R],
    );
    await uno(gerR, RECIBIR, [R, t2, lista([{ linea: l2.id, recibido: 5 }]), null, null, null]);
    expect(await activo()).toBe(true);
  });

  it('el costo de ciudad sale de la base (Essentia) aunque la que envía tenga otros costos propios', async () => {
    const otro = await insumo(R, 'Popote T133', 'pieza', null, gerR);
    await db.query(
      `insert into franq_insumo_costos (company_id, insumo_id, costo, fuente, nombre, registrado_por)
       values ($1,$2,1,'manual','Prueba',$3)`,
      [R, otro, gerR],
    );
    const t = Number(
      (await uno(gerR, ENVIAR, [R, E, lista([{ insumo: cafeR, cantidad: 100 }]), null, randomUUID(), null]))
        .id,
    );
    const k = await filas(
      gerR,
      `select costo_unitario::float8 c, fuente from franq_traspaso_costos k
       join franq_traspaso_lineas l on l.id = k.linea_id where l.traspaso_id = $1`,
      [t],
    );
    expect(k).toEqual([{ c: 0.38, fuente: 'ciudad' }]);
  });
});
