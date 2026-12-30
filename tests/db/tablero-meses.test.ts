import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { crearDbLocal } from '../../scripts/db/pglite';
import type { RpcMeses } from '../../lib/sucursales/tablero-meses';
import { comoUsuario, crearUsuario, darModulo } from './utilidades';

/**
 * Migración 144 (docs/sucursales/16): venta por mes. El POS y el Rappi del portal salen del resumen por día; el Rappi de
 * antes, de lo que el BI guardó de Zoho, sin contar dos veces. Lo guardado da lo mismo que sumar al momento.
 */
let db: PGlite;
let conBi: string; // módulos Sucursales y BI, con 545 y 513
let sinBi: string; // solo Sucursales, con 545
let gdl: string; // módulo Sucursales, sin sucursales asignadas: ve la ciudad
const HOY = '2026-11-20';
const CORTE = '2026-11-19';

const dia = (c: number, fecha: string, por: Record<string, [number, number]>, productos: unknown[] = []) =>
  db.query(
    `insert into sucursales_resumen_dia (company_id, fecha, leido_en, corte_segundo, completa, origenes, horas, productos)
     values ($1, $2, now(), 86400, true, $3, '{}', $4)`,
    [
      c,
      fecha,
      JSON.stringify(
        Object.fromEntries(
          Object.entries(por).map(([o, [pedidos, venta_cent]]) => [
            o,
            { pedidos, venta_cent, descuento_cent: 0, lineas: pedidos },
          ]),
        ),
      ),
      JSON.stringify(productos),
    ],
  );
const zoho = async (c: number, fecha: string, lineas: [string, number, string][], rappiEnPos = false) => {
  await db.query(
    `insert into bi_cargas (fuente, company_id, fecha, leido_en, completa, rappi_en_pos, lineas) values
       ('pos', $1, $2, now(), true, $3, 1) on conflict do nothing`,
    [c, fecha, rappiEnPos],
  );
  for (const [i, [pedido, cent, codigo]] of lineas.entries())
    await db.query(
      `insert into bi_lineas (fuente, company_id, fecha, pedido, linea, hora, canal, metodo_pago, tipo_pago, smartphone,
         codigo, nombre, unidades, importe_cent, importe_neto_cent, descuento_cent)
       values ('zoho_rappi', $1, $2, $3, $4, 10, 'rappi', 'RAPPI', 'RAPPI_TURBO', false, $5, $5, 1, $6, $6, 0)`,
      [c, fecha, pedido, i + 1, codigo, cent],
    );
};
const leer = (u: string, sql: string) =>
  comoUsuario(db, u, async () => (await db.query<{ r: RpcMeses }>(`select ${sql} r`)).rows[0].r);
const mexico = (u: string, cs = '{545,513}', anio = 2026) =>
  leer(u, `sucursales_tablero_meses('${cs}', ${anio}, '${HOY}', '${CORTE}')`);

beforeAll(async () => {
  db = await crearDbLocal();
  conBi = await crearUsuario(db, 'sucursales');
  sinBi = await crearUsuario(db, 'sucursales');
  gdl = await crearUsuario(db, 'sucursales');
  for (const u of [conBi, sinBi, gdl]) await darModulo(db, u, 'sucursales', 'lectura');
  await darModulo(db, conBi, 'bi', 'lectura');
  await db.query(
    'insert into perfil_sucursales (user_id, company_id) values ($1, 545), ($1, 513), ($2, 545)',
    [conBi, sinBi],
  );
  const codigo = (
    await db.query<{ codigo: string }>(
      `select codigo from bi_clasificacion_producto where grupo = 'Bebida' and vigente_desde <= '2026-08-01' limit 1`,
    )
  ).rows[0].codigo;
  // Agosto de 2026 (lunes 3 y martes 4): POS y Rappi de Zoho, con dos líneas del mismo pedido.
  await dia(545, '2026-08-03', { mostrador: [2, 20000], app: [1, 5000] }, [
    ['a', codigo, 'Latte', { mostrador: [2, 20000] }],
    ['b', 'NO-EXISTE', 'Raro', { app: [1, 5000] }],
  ]);
  await dia(545, '2026-08-04', { mostrador: [1, 10000] });
  await zoho(545, '2026-08-03', [
    ['R1', 3000, codigo],
    ['R1', 4000, codigo],
    ['R2', 1000, 'NO-EXISTE'],
  ]);
  // Ese día el POS ya trae Rappi: el de Zoho no se suma.
  await zoho(545, '2026-08-04', [['R9', 99900, codigo]], true);
  // Octubre: Rappi del portal; el de Zoho del mismo día no se suma.
  await dia(545, '2026-10-05', { mostrador: [1, 8000], rappi: [1, 2000] });
  await zoho(545, '2026-10-05', [['R8', 77700, codigo]]);
  // Mes en curso: un día cerrado y hoy; en octubre, un día fuera de la ventana comparable.
  await dia(545, '2026-11-05', { mostrador: [2, 12000] });
  await dia(545, HOY, { mostrador: [1, 500] });
  await dia(545, '2026-10-25', { mostrador: [1, 7000] });
  await dia(513, '2026-10-05', { mostrador: [1, 1100] });
  // Año pasado.
  await dia(545, '2025-11-05', { mostrador: [1, 6000] });
  await db.query(
    `insert into bi_metas (company_id, mes, venta_cent, tickets, ticket_promedio_cent) values
       (545, '2026-11-01', 100000, 10, 10000), (545, '2026-10-01', 50000, 5, 10000)`,
  );
  await db.query('select sucursales_mes_refrescar()');
});
afterAll(async () => db.close());

const mes = (r: RpcMeses, c: number, m: string) =>
  Object.fromEntries(r.meses.filter((x) => x[0] === c && x[1] === m).map((x) => [x[2], x.slice(3)]));

describe('sucursales_tablero_meses', () => {
  it('suma por mes y origen, con el Rappi de Zoho donde el portal no tiene y sin duplicarlo', async () => {
    const r = await mexico(conBi);
    expect(mes(r, 545, '2026-08')).toEqual({
      mostrador: [3, 30000, 2],
      app: [1, 5000, 1],
      rappi: [2, 8000, 1],
    });
    expect(mes(r, 545, '2026-10')).toEqual({ mostrador: [2, 15000, 2], rappi: [1, 2000, 1] });
    // El mes en curso incluye hoy, y viene el año anterior para comparar.
    expect(mes(r, 545, '2026-11')).toEqual({ mostrador: [3, 12500, 2] });
    expect(mes(r, 545, '2025-11')).toEqual({ mostrador: [1, 6000, 1] });
  });

  it('agrupa por día de la semana sin el día en curso', async () => {
    const r = await mexico(conBi, '{545}');
    expect(r.semana.filter((x) => x[0] === '2026-08')).toEqual([
      ['2026-08', 'app', 1, 1, 5000],
      ['2026-08', 'mostrador', 1, 2, 20000],
      ['2026-08', 'mostrador', 2, 1, 10000],
      ['2026-08', 'rappi', 1, 2, 8000],
    ]);
    // 20 de noviembre (viernes, hoy) no está; el 5 fue jueves.
    expect(r.semana.filter((x) => x[0] === '2026-11')).toEqual([['2026-11', 'mostrador', 4, 2, 12000]]);
  });

  it('agrupa por categoría; un código sin clasificar va en Otros', async () => {
    const r = await mexico(conBi, '{545}');
    expect(r.grupos.filter((x) => x[0] === '2026-08')).toEqual([
      ['2026-08', 'app', 'Otros', 1, 5000],
      ['2026-08', 'mostrador', 'Bebida', 2, 20000],
      ['2026-08', 'rappi', 'Bebida', 2, 7000],
      ['2026-08', 'rappi', 'Otros', 1, 1000],
    ]);
  });

  it('clasifica igual que el BI los códigos que llegan en minúsculas o con prefijo de Rappi', async () => {
    const { codigo } = (
      await db.query<{ codigo: string }>(
        `select codigo from bi_clasificacion_producto where grupo = 'Combo' and codigo ~ '^[A-Z ]+$' limit 1`,
      )
    ).rows[0];
    await db.exec('begin');
    try {
      await dia(545, '2026-07-01', { rappi: [2, 3000] }, [
        ['x', `RAPPI-COMBO:${codigo.toLowerCase()}`, 'Combo', { rappi: [1, 2000] }],
        ['y', ` ${codigo.toLowerCase()} `, 'Combo', { rappi: [1, 1000] }],
      ]);
      const r = await db.query<{ grupos: unknown }>(
        `select grupos from sucursales_mes_sumar('{545}', '2026-07-01', '2026-07-31', null)`,
      );
      expect(r.rows).toEqual([{ grupos: { Combo: [2, 3000] } }]);
    } finally {
      await db.exec('rollback');
    }
  });

  it('a fin de marzo compara los días que tuvo febrero', async () => {
    await db.exec('begin');
    try {
      for (const f of ['2026-02-28', '2026-03-28', '2026-03-29']) await dia(545, f, { mostrador: [1, 1000] });
      const r = await db.query<{ r: RpcMeses }>(
        `select sucursales_tablero_meses_base('{545}', '{}', 2026, '2026-03-30', '2026-03-29') r`,
      );
      expect(r.rows[0].r.al_dia.map((x) => [x[0], x[4]])).toEqual([
        ['actual', 1000],
        ['cerrado', 2000],
        ['previo', 1000],
      ]);
    } finally {
      await db.exec('rollback');
    }
  });

  it('el mes en curso trae sus días cerrados y los mismos días de antes', async () => {
    const r = await mexico(conBi, '{545}');
    expect(r.al_dia).toEqual([
      ['actual', 545, 'mostrador', 2, 12000],
      ['anio', 545, 'mostrador', 1, 6000],
      ['cerrado', 545, 'mostrador', 2, 12000],
      ['previo', 545, 'mostrador', 1, 8000],
      ['previo', 545, 'rappi', 1, 2000],
    ]);
    expect((await mexico(conBi, '{545}', 2025)).al_dia).toEqual([]);
  });

  it('lo guardado da lo mismo que sumar al momento', async () => {
    const q = async (sql: string) => (await db.query(sql)).rows;
    const campos = 'company_id, mes::text, origen, pedidos, venta_cent, dias, semana, grupos';
    expect(await q(`select ${campos} from sucursales_mes order by 1, 2, 3`)).toEqual(
      await q(
        `select ${campos} from sucursales_mes_sumar('{545,513}', '2025-10-01', '2026-12-31', null) order by 1, 2, 3`,
      ),
    );
    // Volver a correrlo no duplica.
    const antes = await q('select count(*)::int n from sucursales_mes');
    await db.query('select sucursales_mes_refrescar()');
    expect(await q('select count(*)::int n from sucursales_mes')).toEqual(antes);
  });

  it('solo las sucursales del usuario, y la meta solo con acceso al BI', async () => {
    const r = await mexico(sinBi);
    expect([...new Set(r.meses.map((x) => x[0]))]).toEqual([545]);
    expect(r.metas).toEqual([]);
    const c = await mexico(conBi);
    expect(c.metas.map((x) => x.slice(0, 3))).toEqual([
      [545, '2026-10', 50000],
      [545, '2026-11', 100000],
    ]);
    // La de ciudad: las de Guadalajara, aunque no las tenga asignadas; nunca Polanco.
    const g = await leer(
      gdl,
      `sucursales_ciudad_tablero_meses('guadalajara', '{545,513}', 2026, '${HOY}', '${CORTE}')`,
    );
    expect([...new Set(g.meses.map((x) => x[0]))]).toEqual([513]);
    expect((await mexico(gdl)).meses).toEqual([]);
  });

  it('rechaza años y fechas que no corresponden', async () => {
    await expect(mexico(conBi, '{545}', 1999)).rejects.toThrow('inválidas');
    await expect(
      leer(conBi, `sucursales_tablero_meses('{545}', 2026, '2026-11-20', '2026-10-01')`),
    ).rejects.toThrow('inválidas');
  });
});
