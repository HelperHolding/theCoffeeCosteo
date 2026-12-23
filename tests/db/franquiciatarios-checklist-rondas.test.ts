import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { crearDbLocal } from '../../scripts/db/pglite';
import { comoUsuario, crearUsuario, darModulo } from './utilidades';

// Migración 118: sin doble registro en el checklist y «Durante la operación» 2 veces por turno (mañana y tarde).
let db: PGlite;
let gerente: string;
let tienda: string;
let ana: number;
let beto: number;
const E = 514;
type F = Record<string, any>;

const como = <T>(u: string, fn: () => Promise<T>) => comoUsuario(db, u, fn);
const uno = async (u: string, sql: string, p: unknown[] = []) =>
  como(u, async () => (await db.query<F>(sql, p)).rows[0]);
const falla = async (u: string, sql: string, p: unknown[] = []) => {
  try {
    await como(u, () => db.query(sql, p));
  } catch (e) {
    return (e as Error).message;
  }
  throw new Error(`No falló: ${sql}`);
};
const responder = (
  u: string,
  seccion: string,
  punto: number,
  cumple: boolean,
  obs: string | null,
  barista: number | null,
  dato: string | null = null,
) =>
  uno(u, 'select public.franq_responder($1,$2,$3,$4,$5,$6,$7,null,$8) id', [
    E,
    seccion,
    punto,
    cumple,
    obs,
    barista,
    'tablet prueba',
    dato,
  ]);
const responderFalla = (u: string, seccion: string, punto: number, cumple: boolean, obs: string | null) =>
  falla(u, 'select public.franq_responder($1,$2,$3,$4,$5,$6,$7)', [
    E,
    seccion,
    punto,
    cumple,
    obs,
    ana,
    'tablet prueba',
  ]);
const puntosV3 = async (clave: string) =>
  (
    await db.query<F>(
      `select pt.id, pt.actividad, pt.tipo, pt.dato, pt.cada_min, pt.margen_min, pt.veces_turno, pt.estandar
       from franq_plantilla_puntos pt join franq_plantilla_secciones s on s.id = pt.seccion_id
       join franq_plantillas pl on pl.id = s.plantilla_id where pl.version = 3 and s.clave = $1 order by pt.orden`,
      [clave],
    )
  ).rows.map((r) => ({ ...r, id: Number(r.id) }) as F & { id: number });
/** Simula que pasó el tiempo: recorre la hora de los registros de un punto (el registro es de solo inserción). */
const atrasar = async (punto: number, minutos: number) => {
  await db.query(`set session_replication_role = replica`);
  await db.query(
    `update franq_respuestas set registrado_en = registrado_en - make_interval(mins => $2) where punto_id = $1`,
    [punto, minutos],
  );
  await db.query(`set session_replication_role = origin`);
};
const rondas = async (punto: number) =>
  (
    await db.query<F>(
      `select turno, ronda, nombre, corrige_id from franq_respuestas where punto_id = $1 order by id`,
      [punto],
    )
  ).rows;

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
  beto = Number((await uno(gerente, `select public.franq_barista_guardar($1,null,'Beto',true) id`, [E])).id);
});
afterAll(async () => db.close());

describe('migración 118 · plantilla v3', () => {
  it('la v3 es la vigente: igual que la v2 salvo «durante», con sus 6 tareas 2 veces por turno', async () => {
    const pl = await db.query<F>(
      `select version, vigente from franq_plantillas where company_id is null order by version`,
    );
    expect(pl.rows.map((r) => [r.version, r.vigente])).toEqual([
      [1, false],
      [2, false],
      [3, true],
    ]);
    const comparar = await db.query<F>(
      `select s.clave, pl.version, count(pt.id)::int n,
              string_agg(pt.actividad || '|' || pt.tipo || '|' || coalesce(pt.dato, '') || '|' || coalesce(pt.corte, ''),
                         ',' order by pt.orden) firma
       from franq_plantilla_secciones s join franq_plantillas pl on pl.id = s.plantilla_id
       join franq_plantilla_puntos pt on pt.seccion_id = s.id
       where pl.version in (2, 3) group by s.clave, pl.version order by s.clave, pl.version`,
    );
    const por = (clave: string, v: number) => comparar.rows.find((r) => r.clave === clave && r.version === v);
    for (const clave of ['apertura', 'durante', 'medio', 'cierre'])
      expect(por(clave, 3)).toEqual({
        ...por(clave, 2),
        version: 3,
      });
    const durante = await puntosV3('durante');
    expect(durante).toHaveLength(6);
    expect(durante.every((p) => p.veces_turno === 2 && p.cada_min === null && p.margen_min === null)).toBe(
      true,
    );
    expect(durante.find((p) => p.actividad === 'Revisar baños')?.estandar).toBe(
      'Servicio · experiencia de cliente: limpieza, papel y jabón; 2 veces por turno',
    );
    expect(durante.find((p) => p.actividad === 'Hacer preparados')?.dato).toBe('Qué se preparó');
    expect((await puntosV3('medio')).find((p) => p.actividad === 'Conteos')?.veces_turno).toBeNull();
  });
});

describe('migración 118 · durante la operación por turno', () => {
  it('mañana: 2 registros por tarea, con 30 minutos entre uno y otro; el tercero se rechaza', async () => {
    const barra = (await puntosV3('durante')).find((p) => p.actividad === 'Reabastecer barra')!;
    await responder(tienda, 'durante', barra.id, true, null, ana);
    expect(await responderFalla(tienda, 'durante', barra.id, true, null)).toMatch(
      /Ya se registró a las \d\d:\d\d; la siguiente vez se registra desde las \d\d:\d\d/,
    );
    await atrasar(barra.id, 31);
    await responder(tienda, 'durante', barra.id, false, 'No llegó la leche', beto);
    await atrasar(barra.id, 31);
    expect(await responderFalla(tienda, 'durante', barra.id, true, null)).toMatch(
      /ya se registró 2 veces en el turno de la mañana/,
    );
    expect(await rondas(barra.id)).toEqual([
      { turno: 'manana', ronda: 1, nombre: 'Ana', corrige_id: null },
      { turno: 'manana', ronda: 2, nombre: 'Beto', corrige_id: null },
    ]);
  });

  it('el gerente corrige una ronda y la corrección conserva turno y número', async () => {
    const barra = (await puntosV3('durante')).find((p) => p.actividad === 'Reabastecer barra')!;
    const r2 = (
      await db.query<F>(`select id from franq_respuestas where punto_id = $1 and ronda = 2`, [barra.id])
    ).rows[0];
    await uno(gerente, `select public.franq_corregir($1,true,null,'Sí llegó, era otra','x') id`, [r2.id]);
    expect((await rondas(barra.id)).at(-1)).toMatchObject({ turno: 'manana', ronda: 2 });
    expect(await responderFalla(tienda, 'durante', barra.id, true, null)).toMatch(/turno de la mañana/);
  });

  it('la tarde empieza al firmar «Entrega» del medio turno y tiene sus propios 2 registros', async () => {
    const barra = (await puntosV3('durante')).find((p) => p.actividad === 'Reabastecer barra')!;
    expect((await db.query<F>('select public.franq_turno_actual($1) t', [E])).rows[0].t).toBe('manana');
    for (const p of await puntosV3('medio'))
      await responder(tienda, 'medio', p.id, true, null, ana, p.dato ? 'ok' : null);
    await uno(tienda, `select public.franq_firmar($1,'medio','entrega',$2,'x') id`, [E, ana]);
    expect((await db.query<F>('select public.franq_turno_actual($1) t', [E])).rows[0].t).toBe('tarde');
    await responder(tienda, 'durante', barra.id, true, null, beto);
    expect((await rondas(barra.id)).at(-1)).toMatchObject({ turno: 'tarde', ronda: 1, nombre: 'Beto' });
    expect(await responderFalla(tienda, 'durante', barra.id, true, null)).toMatch(/siguiente vez/);
  });

  it('el índice no deja dos rondas vigentes con el mismo número', async () => {
    const r = (await db.query<F>(`select * from franq_respuestas where ronda = 1 limit 1`)).rows[0];
    await expect(
      db.query(
        `insert into franq_respuestas (checklist_id, company_id, punto_id, cumple, nombre, registrado_por, turno, ronda)
         values ($1,$2,$3,true,'x',$4,$5,1)`,
        [r.checklist_id, r.company_id, r.punto_id, r.registrado_por, r.turno],
      ),
    ).rejects.toThrow(/franq_respuestas_ronda/);
  });
});

describe('migración 118 · punto único sin doble registro', () => {
  it('el barista registra una vez; repetir lo mismo no duplica y cambiarlo se rechaza', async () => {
    const [equipos] = await puntosV3('apertura');
    const a = await responder(tienda, 'apertura', equipos.id, true, null, ana);
    expect((await responder(tienda, 'apertura', equipos.id, true, null, ana)).id).toBe(a.id);
    expect(await responderFalla(tienda, 'apertura', equipos.id, false, 'Se apagó la máquina')).toMatch(
      /ya está registrada; si algo cambió, pide al gerente/,
    );
    const c = await responder(gerente, 'apertura', equipos.id, false, 'Se apagó la máquina', null);
    expect(
      (await uno(gerente, 'select corrige_id from franq_respuestas where id = $1', [c.id])).corrige_id,
    ).toBe(a.id);
  });
});
