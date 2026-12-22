import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { crearDbLocal } from '../../scripts/db/pglite';
import { crearInsumo, crearProducto } from './fabricas';
import { comoUsuario, crearUsuario } from './utilidades';

// Migración 140: una sucursal que aún no abría no cuenta como si hubiera vendido, consumido o fallado cero.
let db: PGlite;
let u: string;
const VIEJA = 513;
const NUEVA = 805; // Abre el 17-dic-2026.
const T_VIEJA = 'MX1930270777';

const servicio = async <T = Record<string, any>>(sql: string, params: unknown[] = []) => {
  await db.exec('set role service_role');
  try {
    return (await db.query<T>(sql, params)).rows;
  } finally {
    await db.exec('reset role');
  }
};

beforeAll(async () => {
  db = await crearDbLocal();
  u = await crearUsuario(db, 'sucursales');
  await db.query(
    `insert into perfil_modulos (user_id, modulo, nivel) values ($1,'bi','lectura'), ($1,'sucursales','lectura')`,
    [u],
  );
  await db.query('insert into perfil_sucursales (user_id, company_id) values ($1,513),($1,805)', [u]);
  await db.exec(`delete from bi_tiendas;
    insert into bi_tiendas (company_id, store_id, nombre, tipo, fecha_apertura, origen_apertura) values
      (513, 394, 'Namora', 'Sucursales Propias', '2024-03-01', 'crm'),
      (805, 719, 'Kauma', 'Franquicia', '2026-12-17', 'pos'),
      (823, 733, 'Paseo Tabasco', 'Franquicia', '2026-12-22', 'pos')`);
});
afterAll(async () => db.close());

describe('disponibilidad de Rappi', () => {
  let tNueva: string;
  let tNunca: string;
  beforeAll(async () => {
    const [n] = await servicio<{ rappi_tienda_id: string }>(
      'select rappi_tienda_id from rappi_tiendas where company_id = 805',
    );
    tNueva = n.rappi_tienda_id;
    tNunca = 'MX1930301156'; // Turbo de 513, aquí sin activarse nunca.
    const filas: [string, string, number, number][] = [
      [T_VIEJA, '2026-12-15', 100, 5],
      [T_VIEJA, '2026-12-16', 0, 0], // Un día caído de una tienda activa sí cuenta.
      [T_VIEJA, '2026-12-17', 100, 5],
      [tNueva, '2026-12-14', 80, 0], // Prueba en Rappi antes de abrir: no la activa.
      [tNueva, '2026-12-15', 0, 0],
      [tNueva, '2026-12-16', 0, 0],
      [tNueva, '2026-12-17', 90, 3],
      [tNunca, '2026-12-17', 0, 0],
    ];
    for (const [t, f, d, p] of filas)
      await db.query(
        `insert into rappi_servicio_dia (rappi_tienda_id, fecha, disponibilidad, indisponibilidad, pedidos, sin_disp_minutos)
         values ($1, $2, $3, $4, $5, $6)`,
        [t, f, d, 100 - d, p, d ? 0 : 1440],
      );
  });

  it('la vista solo la lee la llave de servicio', async () => {
    await expect(comoUsuario(db, u, () => db.query('select * from rappi_servicio_activo'))).rejects.toThrow(
      /permission denied/,
    );
    expect(await servicio('select 1 from rappi_servicio_activo')).toHaveLength(8);
  });

  it('nacional: los días antes de activarse no entran al promedio; los de una tienda activa, sí', async () => {
    const [{ r }] = await servicio(
      `select sucursales_servicio_nacional_base(array[513,805], '2026-12-15', '2026-12-17') r`,
    );
    const de = (t: string) => r.por_tienda.find((x: { tienda: string }) => x.tienda === t);
    expect(de(tNueva)).toMatchObject({ dias: 3, disp_n: 1, pedidos: 3, sin_disp_minutos: 0 });
    expect(Number(de(tNueva).disp_suma)).toBe(90);
    expect(de(T_VIEJA)).toMatchObject({ disp_n: 3, sin_disp_minutos: 1440 });
    // Una tienda que nunca se ha activado sigue contando en 0 % (decisión pendiente).
    expect(de(tNunca)).toMatchObject({ disp_n: 1 });
    expect(r.por_dia.map((x: { disp_n: number }) => x.disp_n)).toEqual([1, 1, 3]);
  });

  it('una sucursal que aún no abre no cuenta en 0 %, aunque nunca se haya activado', async () => {
    const [t] = await servicio('select rappi_tienda_id id from rappi_tiendas where company_id = 823');
    await db.query(
      `insert into rappi_servicio_dia (rappi_tienda_id, fecha, disponibilidad, pedidos) values
       ($1, '2026-12-21', 0, 0), ($1, '2026-12-22', 0, 0)`,
      [t.id],
    );
    const v = await servicio(
      `select disponibilidad d from rappi_servicio_activo where rappi_tienda_id = $1 order by fecha`,
      [t.id],
    );
    expect(v.map((x) => (x.d === null ? null : Number(x.d)))).toEqual([null, 0]);
  });

  it('una prueba en Rappi antes de abrir no la activa: los días abierta y aún apagada van sin dato', async () => {
    await db.query(`update bi_tiendas set fecha_apertura = '2026-12-15' where company_id = 805`);
    try {
      const v = await servicio(
        `select disponibilidad d from rappi_servicio_activo where rappi_tienda_id = $1 order by fecha`,
        [tNueva],
      );
      // Prueba el 14, abre el 15 y se activa en Rappi hasta el 17.
      expect(v.map((x) => (x.d === null ? null : Number(x.d)))).toEqual([null, null, null, 90]);
    } finally {
      await db.query(`update bi_tiendas set fecha_apertura = '2026-12-17' where company_id = 805`);
    }
  });

  it('por sucursal: esos días llegan sin dato, no en cero', async () => {
    const r = await comoUsuario(
      db,
      u,
      async () =>
        (await db.query<{ r: any }>(`select sucursales_nivel_servicio(805, '2026-12-15', '2026-12-17') r`))
          .rows[0].r,
    );
    expect(r.dias.map((x: { disponibilidad: number | null }) => x.disponibilidad)).toEqual([null, null, 90]);
    expect(r.dias[0]).toMatchObject({ pedidos: 0, indisponibilidad: null, sin_disp_minutos: null });
  });
});

describe('consumo contra el mes anterior', () => {
  it('solo compara sucursales que ya habían abierto al empezar el mes anterior', async () => {
    const leche = await crearInsumo(db, {
      nombre: 'LECHE PRUEBA 140',
      unidad: 'ml',
      costoPaquete: 20,
      presentacion: 1000,
    });
    const guardar = (mes: string, c: number, cantidad: number | null) =>
      servicio('select sucursales_guardar_consumo_mes($1, $2, $3, $4)', [
        mes,
        c,
        JSON.stringify({
          completa: true,
          recetas_leidas_en: '2026-12-01T12:00:00Z',
          cobertura: {},
          sin_receta: {},
        }),
        JSON.stringify(
          cantidad === null
            ? []
            : [
                {
                  origen: 'mostrador',
                  insumo_id: leche,
                  insumo: 'LECHE PRUEBA 140',
                  unidad: 'ml',
                  categoria: 'LECHE',
                  cantidad,
                },
              ],
        ),
      ]);
    await guardar('2026-11-01', VIEJA, 1000);
    await guardar('2026-11-01', NUEVA, null); // Renglón vacío: aún no abría.
    await guardar('2026-12-01', VIEJA, 1100);
    await guardar('2026-12-01', NUEVA, 500);
    await guardar('2027-01-01', VIEJA, 1200);
    await guardar('2027-01-01', NUEVA, 900);
    await guardar('2027-02-01', VIEJA, 1200);
    await guardar('2027-02-01', NUEVA, 900);
    const de = async (mes: string) =>
      (await servicio(`select sucursales_consumo_nacional_base($1, array[513,805]) r`, [mes]))[0].r;
    const dic = await de('2026-12-01');
    expect(dic.sucursales_anterior).toBe(1);
    expect(Number(dic.actual_comun[0].cantidad)).toBe(1100);
    expect(Number(dic.insumos[0].cantidad)).toBe(1600); // El total del mes sí la incluye.
    expect((await de('2027-01-01')).sucursales_anterior).toBe(1); // Diciembre fue a medias.
    expect((await de('2027-02-01')).sucursales_anterior).toBe(2);
  });
});

describe('metas diarias de una apertura', () => {
  const repartir = async (zoho: string | null) => {
    await servicio(
      `insert into bi_metas (company_id, mes, venta_cent, tickets, ticket_promedio_cent, fecha_apertura)
       values (805, '2026-12-01', 3100000, 310, 10000, $1)
       on conflict (company_id, mes) do update set fecha_apertura = excluded.fecha_apertura`,
      [zoho],
    );
    await servicio(`select bi_recalcular_metas('2026-12-01')`);
    return servicio<{ f: string; v: number }>(
      `select fecha::text f, venta_cent::int v from bi_metas_diarias where company_id = 805 and fecha between '2026-12-01' and '2026-12-31' order by 1`,
    );
  };

  it('si Zoho trae otra fecha, la meta completa se reparte desde el día real', async () => {
    const d = await repartir('2026-12-19');
    expect(d.filter((x) => x.v > 0).map((x) => x.f)[0]).toBe('2026-12-17');
    expect(d.reduce((a, x) => a + x.v, 0)).toBeGreaterThan(3_099_900);
  });

  it('si Zoho no trae fecha, cada día conserva su meta de mes completo y los cerrados valen 0', async () => {
    const d = await repartir(null);
    expect(d.slice(0, 16).every((x) => x.v === 0)).toBe(true);
    expect(d.slice(16).every((x) => x.v === 100_000)).toBe(true);
  });

  it('si la fecha del BI es la primera venta de Zoho (quizá una prueba), manda la más tardía de las dos', async () => {
    const primero = async (zoho: string) => (await repartir(zoho)).filter((x) => x.v > 0)[0].f;
    await db.query(`update bi_tiendas set origen_apertura = 'zoho' where company_id = 805`);
    try {
      expect(await primero('2026-12-19')).toBe('2026-12-19');
      expect(await primero('2026-12-10')).toBe('2026-12-17');
    } finally {
      await db.query(`update bi_tiendas set origen_apertura = 'pos' where company_id = 805`);
    }
    expect(await primero('2026-12-10')).toBe('2026-12-17');
  });

  it('los pedidos de prueba de antes de abrir no cambian el reparto por día de la semana', async () => {
    // Ventana de enero: 805 vende $100 diarios desde el 17-dic; el 15 (martes) solo hubo una prueba de $1.
    const linea = (pedido: string, importe: number) => ({
      pedido,
      linea: 1,
      hora: 9,
      canal: 'mostrador',
      metodo_pago: 'CARTAO',
      tipo_pago: 'EMV',
      smartphone: false,
      opcion_consumo: null,
      codigo: 'LAT',
      nombre: 'Latte',
      unidades: 1,
      importe_cent: importe,
      descuento_cent: 0,
    });
    const dias = ['2026-12-15', ...Array.from({ length: 11 }, (_, i) => `2026-12-${17 + i}`)];
    for (const f of dias)
      await servicio('select bi_guardar_dia($1,$2,$3,true,now(),$4,false)', [
        'pos',
        NUEVA,
        f,
        JSON.stringify([linea(`P${f}`, f === '2026-12-15' ? 100 : 10_000)]),
      ]);
    await servicio(
      `insert into bi_metas (company_id, mes, venta_cent, tickets, ticket_promedio_cent) values (805, '2027-01-01', 3100000, 310, 10000)`,
    );
    await servicio(`select bi_recalcular_metas('2027-01-01')`);
    const d = await servicio<{ v: number }>(
      `select venta_cent::int v from bi_metas_diarias where company_id = 805 and fecha >= '2027-01-01'`,
    );
    expect(d).toHaveLength(31);
    expect(d.every((x) => x.v === 100_000)).toBe(true);
  });
});

describe('ranking del BI', () => {
  it('junta la línea que trae el código con la que solo trae el nombre', async () => {
    const e = { codigo: '4TWX', nombre: 'Café Prueba 140' };
    const receta = await crearProducto(db, { nombre: 'CAFE PRUEBA 140', precios: { Chica: 50 } });
    await db.query(
      `insert into producto_codigo_pos (codigo, receta_id, nombre_observado, evidencia) values ($1, $2, $3, 'prueba')`,
      [e.codigo, receta, e.nombre],
    );
    const linea = (pedido: string, codigo: string, nombre: string) => ({
      pedido,
      linea: 1,
      hora: 9,
      canal: 'mostrador',
      metodo_pago: 'CARTAO',
      tipo_pago: 'EMV',
      smartphone: false,
      opcion_consumo: null,
      codigo,
      nombre,
      unidades: 1,
      importe_cent: 1000,
      descuento_cent: 0,
    });
    await servicio('select bi_guardar_dia($1,$2,$3,true,now(),$4,false)', [
      'pos',
      VIEJA,
      '2026-12-15',
      JSON.stringify([
        linea('A', e.codigo, e.nombre),
        linea('B', e.nombre, e.nombre),
        linea('C', 'Producto sin enlace 140', 'Producto sin enlace 140'),
      ]),
    ]);
    const r = await comoUsuario(
      db,
      u,
      async () =>
        (
          await db.query<{ r: any }>('select bi_tablero($1) r', [
            JSON.stringify({ desde: '2026-12-15', hasta: '2026-12-15', companias: [VIEJA] }),
          ])
        ).rows[0].r,
    );
    expect(r.ranking).toHaveLength(2);
    expect(r.ranking[0]).toMatchObject({ codigo: e.codigo.toUpperCase(), unidades: 2, venta_cent: 2000 });
    expect(r.kpis.venta_cent).toBe(3000);
  });
});
