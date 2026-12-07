import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { crearDbLocal } from '../../scripts/db/pglite';
import { comoUsuario, crearUsuario } from './utilidades';

// Migración 104: Help Desk v1. Cada quien ve sus tickets; soporte (fila 'soporte' en perfil_modulos) ve y atiende
// todos. Escrituras solo por funciones; avisos en outbox que toma service_role.
type F = Record<string, any>;
let db: PGlite;
let soporte: string; // Carlos: fila soporte edicion
let soporte2: string; // Sebastián: fila soporte edicion
let adminCosteo: string; // admin del portal SIN soporte
let operaciones: string;
let franq: string; // franquiciado con dos sucursales
let tienda: string; // cuenta de baristas con una sucursal
let inactivo: string;

const como = <T>(u: string, fn: () => Promise<T>) => comoUsuario(db, u, fn);
const uno = (u: string, sql: string, p: unknown[] = []) =>
  como(u, async () => (await db.query<F>(sql, p)).rows[0]);
const filas = (u: string, sql: string, p: unknown[] = []) =>
  como(u, async () => (await db.query<F>(sql, p)).rows);
const falla = async (u: string | null, sql: string, p: unknown[] = []) => {
  try {
    if (u) await como(u, () => db.query(sql, p));
    else await db.query(sql, p);
  } catch (e) {
    return (e as Error).message;
  }
  throw new Error(`No falló: ${sql}`);
};
const servicio = async (sql: string, p: unknown[] = []) => {
  await db.exec('set role service_role');
  try {
    return (await db.query<F>(sql, p)).rows;
  } finally {
    await db.exec('reset role');
  }
};
const crear = async (u: string, datos: F = {}) =>
  Number(
    (
      await uno(u, 'select public.crear_ticket($1::jsonb) n', [
        JSON.stringify({
          tipo: 'problema',
          titulo: 'No guarda la foto',
          descripcion: 'Al guardar la caja la foto no sube.',
          seccion: 'Caja',
          ...datos,
        }),
      ])
    ).n,
  );
const ticket = async (n: number) =>
  (await db.query<F>('select * from soporte_tickets where numero=$1', [n])).rows[0];
const cambiar = (u: string, n: number, rev: number, datos: F) =>
  uno(u, 'select public.cambiar_ticket($1,$2,$3::jsonb)', [n, rev, JSON.stringify(datos)]);
const contador = (u: string) => uno(u, 'select * from public.contar_soporte()');
/** Fecha de lectura un minuto atrás: now() es fijo dentro de una transacción y dentro del mismo test. */
const atrasarLecturas = () =>
  db.exec(`update soporte_lecturas set leido_en = leido_en - interval '1 minute' where true`);
const atrasarNovedades = () =>
  db.exec(`update soporte_tickets set novedad_soporte = novedad_soporte - interval '2 minutes',
    novedad_reporta = novedad_reporta - interval '2 minutes' where true`);

beforeAll(async () => {
  db = await crearDbLocal();
  soporte = await crearUsuario(db, 'admin');
  soporte2 = await crearUsuario(db, 'operaciones');
  adminCosteo = await crearUsuario(db, 'admin');
  operaciones = await crearUsuario(db, 'operaciones');
  franq = await crearUsuario(db, 'franquiciado');
  tienda = await crearUsuario(db, 'tienda');
  inactivo = await crearUsuario(db, 'compras');
  await db.query(`update perfiles set activo=false where user_id=$1`, [inactivo]);
  for (const u of [soporte, soporte2])
    await db.query(`insert into perfil_modulos (user_id, modulo, nivel) values ($1,'soporte','edicion')`, [
      u,
    ]);
  await db.query(
    `insert into franq_miembros (user_id, company_id, rol) values ($1,514,'franquiciatario'),($1,532,'franquiciatario'),
     ($2,514,'barista')`,
    [franq, tienda],
  );
  await db.query(`insert into perfil_sucursales (user_id, company_id) values ($1, 612)`, [operaciones]);
  await db.query(
    `update soporte_ajustes set correos=array['carlos@prueba.mx','sebastian@prueba.mx'], responsable_default=$1 where id`,
    [soporte],
  );
});

beforeEach(async () => {
  await db.exec('delete from soporte_avisos where true; delete from soporte_tickets where true');
});

describe('alta', () => {
  it('un problema que bloquea es Alta, guarda rol, marca, sucursal y responsable, y encola un aviso por correo', async () => {
    const n = await crear(operaciones, { bloquea: 'true', ruta_origen: '/sucursales/612' });
    const t = await ticket(n);
    expect(t).toMatchObject({
      prioridad: 'alta',
      bloquea: true,
      rol_creador: 'operaciones',
      marca: 'holding',
      company_id: 612,
      responsable: soporte,
      estado: 'nuevo',
      ruta_origen: '/sucursales/612',
    });
    const avisos = await db.query<F>('select evento, para, estado from soporte_avisos order by para');
    expect(avisos.rows).toEqual([
      { evento: 'nuevo', para: 'carlos@prueba.mx', estado: 'pendiente' },
      { evento: 'nuevo', para: 'sebastian@prueba.mx', estado: 'pendiente' },
    ]);
    const h = await db.query<F>('select campo, despues from soporte_historial where ticket_id=$1', [t.id]);
    expect(h.rows).toEqual([{ campo: 'creado', despues: 'nuevo' }]);
  });

  it('prioridad inicial: Problema Media, Mejora Baja (una mejora no bloquea)', async () => {
    expect((await ticket(await crear(operaciones))).prioridad).toBe('media');
    const m = await ticket(await crear(operaciones, { tipo: 'mejora', bloquea: 'true' }));
    expect(m).toMatchObject({ prioridad: 'baja', bloquea: false });
  });

  it('externos: marca The Coffee; sucursal única o la pedida si es suya', async () => {
    expect(await ticket(await crear(tienda))).toMatchObject({
      marca: 'thecoffee',
      company_id: 514,
      rol_creador: 'tienda',
    });
    expect((await ticket(await crear(franq))).company_id).toBeNull(); // tiene dos y no pidió
    expect((await ticket(await crear(franq, { company_id: 532 }))).company_id).toBe(532);
    expect((await ticket(await crear(franq, { company_id: 999 }))).company_id).toBeNull(); // no es suya
    expect((await ticket(await crear(soporte))).company_id).toBeNull();
  });

  it('valida campos, captura y usuario activo', async () => {
    expect(await falla(operaciones, `select public.crear_ticket('{"tipo":"x"}')`)).toMatch(
      /problema o una mejora/,
    );
    expect(
      await falla(operaciones, `select public.crear_ticket('{"tipo":"mejora","titulo":"abc"}')`),
    ).toMatch(/título/);
    expect(
      await falla(
        operaciones,
        `select public.crear_ticket('{"tipo":"mejora","titulo":"Bastante bien","descripcion":"corta"}')`,
      ),
    ).toMatch(/10 a 4000/);
    expect(await falla(operaciones, `select public.crear_ticket('{"otro":1}')`)).toMatch(/inválidos/);
    expect(await falla(inactivo, `select public.crear_ticket('{}')`)).toMatch(/no está activo/);
    const ajena = `${franq}/${randomUUID()}.png`;
    await expect(crear(operaciones, { captura: ajena })).rejects.toThrow(/captura no es válida/);
    await expect(crear(operaciones, { captura: `${operaciones}/../x.png` })).rejects.toThrow(/captura/);
    const propia = `${operaciones}/${randomUUID()}.webp`;
    expect((await ticket(await crear(operaciones, { captura: propia }))).captura).toBe(propia);
  });

  it('una ruta de origen insegura queda en null', async () => {
    for (const ruta of ['//evil.com', '/\\evil', '/a\u0001b', 'http://x'])
      expect((await ticket(await crear(operaciones, { ruta_origen: ruta }))).ruta_origen).toBeNull();
  });
});

describe('visibilidad', () => {
  it('cada quien ve solo lo suyo, aunque sea admin de Costeo; soporte ve todo', async () => {
    await crear(operaciones);
    await crear(tienda);
    const ver = async (u: string) =>
      (await filas(u, 'select creado_por from public.tickets_visibles()')).length;
    expect(await ver(operaciones)).toBe(1);
    expect(await ver(tienda)).toBe(1);
    expect(await ver(adminCosteo)).toBe(0);
    expect(await ver(soporte)).toBe(2);
    expect((await filas(adminCosteo, 'select id from soporte_tickets')).length).toBe(0);
    expect((await filas(operaciones, 'select id from soporte_tickets')).length).toBe(1);
    expect((await filas(soporte, 'select id from soporte_tickets')).length).toBe(2);
    expect((await filas(operaciones, 'select id from soporte_avisos')).length).toBe(0);
    expect((await filas(adminCosteo, 'select id from soporte_ajustes')).length).toBe(0);
    expect(await falla(operaciones, `insert into soporte_tickets (tipo) values ('mejora')`)).toMatch(
      /permission denied/,
    );
  });

  it('un token OAuth no es soporte ni ve tickets', async () => {
    await crear(operaciones);
    await db.query(`select set_config('request.jwt.claims', '{"client_id":"x"}', false)`);
    try {
      expect((await filas(soporte, 'select id from public.tickets_visibles()')).length).toBe(0);
      expect((await uno(soporte, 'select public.soporte_es_soporte() s')).s).toBe(false);
    } finally {
      await db.query(`select set_config('request.jwt.claims', '', false)`);
    }
  });

  it('soporte inactivo deja de ser soporte', async () => {
    await db.query('update perfiles set activo=false where user_id=$1', [soporte2]);
    try {
      expect((await uno(soporte2, 'select public.soporte_es_soporte() s')).s).toBe(false);
    } finally {
      await db.query('update perfiles set activo=true where user_id=$1', [soporte2]);
    }
  });
});

describe('hilo, comentarios y contador', () => {
  it('comentario de quien reporta avisa a soporte; el de soporte da novedad a quien reporta', async () => {
    const n = await crear(operaciones, { tipo: 'mejora' });
    await atrasarLecturas();
    await db.exec('delete from soporte_avisos where true');
    expect(await contador(soporte)).toEqual({ pendientes: 1, urgente: false }); // Nuevo
    await uno(operaciones, 'select public.comentar_ticket($1, $2)', [n, 'Pasa también en la tarde']);
    const av = await db.query<F>('select evento from soporte_avisos');
    expect(av.rows.map((r) => r.evento)).toEqual(['comentario', 'comentario']);
    await uno(soporte, 'select public.comentar_ticket($1, $2)', [n, 'Lo revisamos hoy']);
    await atrasarNovedades();
    expect((await db.query<F>('select count(*)::int c from soporte_avisos')).rows[0].c).toBe(2); // soporte no avisa
    await atrasarLecturas();
    await db.exec(`update soporte_tickets set novedad_reporta = now() where true`);
    expect(await contador(operaciones)).toEqual({ pendientes: 1, urgente: false });
    await uno(operaciones, 'select public.marcar_ticket_leido($1)', [n]);
    expect(await contador(operaciones)).toEqual({ pendientes: 0, urgente: false });
  });

  it('urgente si hay un Problema Alta en Nuevo; el segundo de soporte no se infla con lecturas del primero', async () => {
    await crear(operaciones, { bloquea: 'true' });
    expect(await contador(soporte)).toEqual({ pendientes: 1, urgente: true });
    expect(await contador(soporte2)).toEqual({ pendientes: 1, urgente: true });
    expect(await contador(adminCosteo)).toEqual({ pendientes: 0, urgente: false });
    expect(await contador(inactivo)).toEqual({ pendientes: 0, urgente: false });
  });

  it('notas internas: solo soporte las escribe y las ve; no avisan ni dan novedad', async () => {
    const n = await crear(operaciones);
    await db.exec('delete from soporte_avisos where true');
    expect(await falla(operaciones, 'select public.comentar_ticket($1,$2,true)', [n, 'secreto'])).toMatch(
      /Solo soporte/,
    );
    await uno(soporte, 'select public.comentar_ticket($1,$2,true)', [n, 'Parece del POS']);
    expect((await ticket(n)).novedad_reporta).toBeNull();
    expect((await db.query<F>('select count(*)::int c from soporte_avisos')).rows[0].c).toBe(0);
    const delReporta = await filas(operaciones, 'select * from public.hilo_ticket($1) where tipo=$2', [
      n,
      'comentario',
    ]);
    expect(delReporta).toEqual([]);
    expect((await filas(operaciones, 'select id from soporte_comentarios')).length).toBe(0);
    const deSoporte = await filas(
      soporte,
      'select interna, texto from public.hilo_ticket($1) where tipo=$2',
      [n, 'comentario'],
    );
    expect(deSoporte).toEqual([{ interna: true, texto: 'Parece del POS' }]);
  });

  it('hilo: nombres, etiqueta de soporte y prioridad oculta a quien reporta', async () => {
    const n = await crear(operaciones);
    await cambiar(soporte, n, 1, { prioridad: 'baja', responsable: soporte2 });
    const deReporta = await filas(operaciones, 'select campo from public.hilo_ticket($1) where tipo=$2', [
      n,
      'cambio',
    ]);
    expect(deReporta.map((r) => r.campo)).toEqual(['creado', 'responsable']);
    const deSoporte = await filas(
      soporte,
      'select campo, despues from public.hilo_ticket($1) where tipo=$2',
      [n, 'cambio'],
    );
    expect(deSoporte.map((r) => r.campo).sort()).toEqual(['creado', 'prioridad', 'responsable']);
    expect(deSoporte.find((r) => r.campo === 'responsable')!.despues).toBe('Usuario operaciones');
    expect(await filas(adminCosteo, 'select * from public.hilo_ticket($1)', [n])).toEqual([]);
  });

  it('la prioridad no se ve fuera de soporte: ni en tickets_visibles, ni en la tabla, ni en el historial', async () => {
    const n = await crear(operaciones);
    await cambiar(soporte, n, 1, { prioridad: 'baja' });
    expect(
      (await uno(operaciones, 'select prioridad from public.tickets_visibles($1)', [n])).prioridad,
    ).toBeNull();
    expect((await uno(soporte, 'select prioridad from public.tickets_visibles($1)', [n])).prioridad).toBe(
      'baja',
    );
    expect(await falla(operaciones, 'select prioridad from soporte_tickets')).toMatch(/permission denied/);
    expect(await falla(soporte, 'select * from soporte_tickets')).toMatch(/permission denied/);
    expect((await uno(operaciones, 'select numero from soporte_tickets')).numero).toBe(n);
    const campos = await filas(operaciones, 'select campo from soporte_historial');
    expect(campos.map((r) => r.campo)).not.toContain('prioridad');
    expect((await filas(soporte, 'select campo from soporte_historial')).map((r) => r.campo)).toContain(
      'prioridad',
    );
  });

  it('tope por hora: 20 tickets y 60 comentarios por persona (soporte no tiene tope al comentar)', async () => {
    await db.query(
      `insert into soporte_tickets (tipo, prioridad, titulo, descripcion, seccion, creado_por, rol_creador, marca)
       select 'mejora', 'baja', 'Relleno ' || g, 'Relleno del tope por hora', 'Caja', $1, 'tienda', 'thecoffee'
       from generate_series(1, 20) g`,
      [tienda],
    );
    expect(await falla(tienda, 'select public.crear_ticket($1::jsonb)', [JSON.stringify({})])).toMatch(
      /muchos tickets/,
    );
    const n = await crear(operaciones);
    const t = await ticket(n);
    await db.query(
      `insert into soporte_comentarios (ticket_id, autor_id, es_soporte, texto)
       select $1, $2, false, 'relleno' from generate_series(1, 60)`,
      [t.id, operaciones],
    );
    expect(await falla(operaciones, 'select public.comentar_ticket($1, $2)', [n, 'uno más'])).toMatch(
      /muchos comentarios/,
    );
    await uno(soporte, 'select public.comentar_ticket($1, $2)', [n, 'respuesta']);
  });

  it('un responsable que dejó soporte se conserva al guardar otros cambios, pero no se puede asignar de nuevo', async () => {
    const ex = await crearUsuario(db, 'operaciones');
    await db.query(`insert into perfil_modulos (user_id, modulo, nivel) values ($1,'soporte','edicion')`, [
      ex,
    ]);
    const n = await crear(operaciones);
    await cambiar(soporte, n, 1, { responsable: ex });
    await db.query(`delete from perfil_modulos where user_id=$1`, [ex]);
    await cambiar(soporte, n, 2, { estado: 'en_revision', responsable: ex });
    expect((await ticket(n)).responsable).toBe(ex);
    await cambiar(soporte, n, 3, { responsable: '' });
    expect(
      await falla(soporte, 'select public.cambiar_ticket($1,4,$2::jsonb)', [
        n,
        JSON.stringify({ responsable: ex }),
      ]),
    ).toMatch(/no puede ser responsable/);
  });

  it('personas_soporte: solo para soporte y solo personas con la fila', async () => {
    expect(
      (await filas(soporte, 'select id from public.personas_soporte()')).map((r) => r.id).sort(),
    ).toEqual([soporte, soporte2].sort());
    expect(await filas(adminCosteo, 'select id from public.personas_soporte()')).toEqual([]);
  });
});

describe('estados', () => {
  it('transiciones válidas, cierre con comentario, reabrir y bloqueo optimista', async () => {
    const n = await crear(operaciones);
    expect(
      await falla(operaciones, 'select public.cambiar_ticket($1,1,$2)', [n, '{"estado":"en_revision"}']),
    ).toMatch(/Solo soporte/);
    expect(
      await falla(adminCosteo, 'select public.cambiar_ticket($1,1,$2)', [n, '{"estado":"en_revision"}']),
    ).toMatch(/no encontrado/);
    await cambiar(soporte, n, 1, { estado: 'en_progreso' });
    expect(
      await falla(soporte2, 'select public.cambiar_ticket($1,1,$2)', [n, '{"estado":"en_revision"}']),
    ).toMatch(/cambió mientras/);
    expect(
      await falla(soporte, 'select public.cambiar_ticket($1,2,$2)', [
        n,
        '{"estado":"resuelto","comentario":"ok"}',
      ]),
    ).toMatch(/al menos 5/);
    expect(await falla(soporte, 'select public.cambiar_ticket($1,2,$2)', [n, '{"estado":"nuevo"}'])).toMatch(
      /cambio de estado/,
    );
    expect(await falla(soporte, 'select public.cambiar_ticket($1,2,$2)', [n, '{}'])).toMatch(
      /No hay cambios/,
    );
    expect(
      await falla(soporte, 'select public.cambiar_ticket($1,2,$2)', [n, `{"responsable":"${adminCosteo}"}`]),
    ).toMatch(/no puede ser responsable/);
    await cambiar(soporte, n, 2, { estado: 'resuelto', comentario: 'Ya quedó, era el permiso de cámara.' });
    const t = await ticket(n);
    expect(t.estado).toBe('resuelto');
    expect(t.cerrado_en).not.toBeNull();
    // Un comentario de quien reporta en Resuelto no lo reabre.
    await uno(operaciones, 'select public.comentar_ticket($1,$2)', [n, 'Me vuelve a pasar']);
    expect((await ticket(n)).estado).toBe('resuelto');
    await cambiar(soporte, n, 3, { estado: 'en_progreso' });
    expect((await ticket(n)).cerrado_en).toBeNull();
    await cambiar(soporte, n, 4, { estado: 'descartado', comentario: 'Duplicado de HD-1.' });
    expect(await falla(operaciones, 'select public.comentar_ticket($1,$2)', [n, 'Hola'])).toMatch(
      /descartado/,
    );
    await cambiar(soporte, n, 5, { estado: 'en_revision' });
    const comentarios = await db.query<F>('select es_soporte from soporte_comentarios where ticket_id=$1', [
      t.id,
    ]);
    expect(comentarios.rows.filter((c) => c.es_soporte).length).toBe(2);
  });

  it('solo pasan las transiciones de la arquitectura', async () => {
    const validas = new Set([
      'nuevo>en_revision',
      'nuevo>en_progreso',
      'nuevo>resuelto',
      'nuevo>descartado',
      'en_revision>en_progreso',
      'en_revision>resuelto',
      'en_revision>descartado',
      'en_progreso>en_revision',
      'en_progreso>resuelto',
      'en_progreso>descartado',
      'resuelto>en_progreso',
      'descartado>en_revision',
    ]);
    const estados = ['nuevo', 'en_revision', 'en_progreso', 'resuelto', 'descartado'];
    for (const de of estados)
      for (const a of estados) {
        if (de === a) continue;
        const n = await crear(operaciones);
        await db.query(
          `update soporte_tickets set estado=$2::estado_ticket, cerrado_en = case when $2::text in ('resuelto','descartado') then now() end
           where numero=$1`,
          [n, de],
        );
        const r = (await ticket(n)).revision;
        const intento = como(soporte, () =>
          db.query('select public.cambiar_ticket($1,$2,$3::jsonb)', [
            n,
            r,
            JSON.stringify({ estado: a, comentario: 'Listo, revisado.' }),
          ]),
        );
        if (validas.has(`${de}>${a}`)) await expect(intento).resolves.toBeDefined();
        else await expect(intento).rejects.toThrow(/cambio de estado/);
      }
  });
});

describe('outbox de avisos (service_role)', () => {
  it('toma hasta 10 sin duplicar, cierra, reintenta y queda fallido al quinto intento', async () => {
    for (let i = 0; i < 6; i++) await crear(operaciones); // 12 avisos (2 correos)
    expect(await falla(operaciones, 'select * from public.soporte_tomar_avisos(10)')).toMatch(
      /permission denied/,
    );
    const lote = await servicio('select * from public.soporte_tomar_avisos(50)');
    expect(lote.length).toBe(10);
    expect(lote[0]).toMatchObject({
      evento: 'nuevo',
      marca: 'holding',
      company_id: 612,
      creador: 'Usuario operaciones',
    });
    const segundo = await servicio('select * from public.soporte_tomar_avisos(10)');
    expect(segundo.length).toBe(2);
    expect(new Set([...lote, ...segundo].map((a) => a.aviso_id)).size).toBe(12);
    expect(await servicio('select * from public.soporte_tomar_avisos(10)')).toEqual([]);
    const id = lote[0].aviso_id;
    await servicio('select public.soporte_resultado_aviso($1, true, null)', [id]);
    // Repetido o tardío: no cambia nada ni truena (n8n puede reintentar el POST).
    await servicio('select public.soporte_resultado_aviso($1, true, null)', [id]);
    await servicio(`select public.soporte_resultado_aviso($1, false, 'tarde')`, [id]);
    expect((await db.query<F>('select estado from soporte_avisos where id=$1', [id])).rows[0].estado).toBe(
      'enviado',
    );
    // Uno que falla siempre: pendiente hasta el quinto intento.
    const malo = lote[1].aviso_id;
    await db.query(`update soporte_avisos set estado='enviado' where id <> $1 and estado <> 'enviado'`, [
      malo,
    ]);
    await servicio(`select public.soporte_resultado_aviso($1, false, 'SMTP 550')`, [malo]);
    for (let i = 2; i <= 5; i++) {
      const t = await servicio('select * from public.soporte_tomar_avisos(10)');
      expect(t.map((a) => a.aviso_id)).toEqual([malo]);
      await servicio(`select public.soporte_resultado_aviso($1, false, '')`, [malo]);
    }
    const f = (
      await db.query<F>('select estado, intentos, ultimo_error from soporte_avisos where id=$1', [malo])
    ).rows[0];
    expect(f).toEqual({ estado: 'fallido', intentos: 5, ultimo_error: 'Error sin detalle.' });
    // Soporte lo vuelve a la cola desde Ajustes.
    expect(await falla(operaciones, 'select public.reintentar_aviso_soporte($1)', [malo])).toMatch(
      /Solo soporte/,
    );
    await uno(soporte, 'select public.reintentar_aviso_soporte($1)', [malo]);
    expect((await db.query<F>('select estado from soporte_avisos where id=$1', [malo])).rows[0].estado).toBe(
      'pendiente',
    );
  });

  it('lo atorado más de 10 minutos vuelve a la cola; el lote mínimo es 1', async () => {
    await crear(operaciones);
    const [a] = await servicio('select * from public.soporte_tomar_avisos(0)');
    expect(a).toBeDefined();
    await db.query(`update soporte_avisos set tomado_en = now() - interval '11 minutes' where id=$1`, [
      a.aviso_id,
    ]);
    const t = await servicio('select * from public.soporte_tomar_avisos(10)');
    expect(t.map((x) => x.aviso_id)).toContain(a.aviso_id);
    const fila = (
      await db.query<F>('select ultimo_error, intentos from soporte_avisos where id=$1', [a.aviso_id])
    ).rows[0];
    expect(fila).toEqual({ ultimo_error: 'n8n no reportó el resultado.', intentos: 2 });
  });
});

describe('ajustes', () => {
  it('solo soporte; normaliza correos y exige responsable de soporte', async () => {
    expect(
      await falla(adminCosteo, `select public.guardar_ajustes_soporte(null, array['a@b.mx'], true, true)`),
    ).toMatch(/Solo soporte/);
    expect(
      await falla(soporte, `select public.guardar_ajustes_soporte(null, array['malo'], true, true)`),
    ).toMatch(/no es válido/);
    expect(
      await falla(soporte, `select public.guardar_ajustes_soporte(null, array[]::text[], true, false)`),
    ).toMatch(/al menos un correo/);
    expect(
      await falla(soporte, `select public.guardar_ajustes_soporte($1, array['a@b.mx'], true, true)`, [
        adminCosteo,
      ]),
    ).toMatch(/no puede ser responsable/);
    await uno(
      soporte,
      `select public.guardar_ajustes_soporte($1, array[' B@x.mx','b@x.mx','a@x.mx',''], true, false)`,
      [soporte2],
    );
    const a = (await db.query<F>('select * from soporte_ajustes')).rows[0];
    expect(a).toMatchObject({
      correos: ['a@x.mx', 'b@x.mx'],
      responsable_default: soporte2,
      avisar_comentarios: false,
    });
    const n = await crear(operaciones);
    expect((await ticket(n)).responsable).toBe(soporte2);
    await db.exec('delete from soporte_avisos where true');
    await uno(operaciones, 'select public.comentar_ticket($1,$2)', [n, 'Sigue igual']);
    expect((await db.query<F>('select count(*)::int c from soporte_avisos')).rows[0].c).toBe(0);
    await db.query(
      `update soporte_ajustes set correos=array['carlos@prueba.mx','sebastian@prueba.mx'], responsable_default=$1,
       avisar_comentarios=true where id`,
      [soporte],
    );
  });
});

describe('capturas en Storage', () => {
  it('sube solo a su carpeta, lee la dueña o soporte, borra solo huérfanas', async () => {
    const propia = `${operaciones}/${randomUUID()}.png`;
    const subir = (u: string, nombre: string) =>
      como(u, () =>
        db.query(`insert into storage.objects (bucket_id, name) values ('soporte', $1)`, [nombre]),
      );
    await subir(operaciones, propia);
    await expect(subir(operaciones, `${franq}/${randomUUID()}.png`)).rejects.toThrow();
    await expect(subir(inactivo, `${inactivo}/${randomUUID()}.png`)).rejects.toThrow();
    const leer = async (u: string) =>
      (await filas(u, `select name from storage.objects where bucket_id='soporte' and name=$1`, [propia]))
        .length;
    expect(await leer(operaciones)).toBe(1);
    expect(await leer(soporte)).toBe(1);
    expect(await leer(adminCosteo)).toBe(0);
    await crear(operaciones, { captura: propia });
    await como(operaciones, () => db.query(`delete from storage.objects where name=$1`, [propia]));
    expect((await db.query('select 1 from storage.objects where name=$1', [propia])).rows.length).toBe(1); // ligada
  });
});

describe('estática', () => {
  it('ningún UPDATE ni DELETE sin WHERE en la migración', () => {
    const sql = readFileSync('supabase/migrations/20261207000104_soporte.sql', 'utf8');
    const sentencias = sql.split(';').filter((s) => /^\s*(update|delete)\b/im.test(s.replace(/--.*$/gm, '')));
    for (const s of sentencias)
      if (/\b(update\s+public\.soporte_|delete\s+from)/i.test(s) && !/\bon conflict\b/i.test(s))
        expect(s, s).toMatch(/\bwhere\b/i);
  });
});
