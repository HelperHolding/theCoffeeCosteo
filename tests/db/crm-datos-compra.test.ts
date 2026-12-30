import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { crearDbLocal } from '../../scripts/db/pglite';
import { camposCompra, camposFiscales, camposSucursal } from '../../lib/crm/validacion';
import { comoUsuario, crearUsuario } from './utilidades';

// Migración 148: datos de la compra por sucursal, compra adicional, cascada y contrato de franquicia.
// Todos los nombres, RFC y montos son inventados.
let db: PGlite;
let ventas: string,
  headVentas: string,
  legal: string,
  headLegal: string,
  proyectos: string,
  headProyectos: string;
let finanzas: string, lectorVentas: string, lector: string, headLectura: string, sinCrm: string, dev: string;

const uno = async <T>(u: string, sql: string, p: unknown[] = []) =>
  comoUsuario(db, u, async () => (await db.query<T>(sql, p)).rows[0]);
const base = async <T>(sql: string, p: unknown[] = []) => (await db.query<T>(sql, p)).rows[0];
const etapa = async (tabla: 'crm_franquiciatarios' | 'crm_tiendas', id: string) =>
  (
    await base<{ clave: string }>(
      `select e.clave from ${tabla} c join crm_etapas e on e.id = c.etapa_id where c.id = $1`,
      [id],
    )
  ).clave;

async function usuario(nivel: string | null, area?: string, rol = 'miembro') {
  const id = await crearUsuario(db, 'compras');
  if (nivel)
    await db.query(`insert into perfil_modulos (user_id, modulo, nivel) values ($1, 'crm', $2)`, [id, nivel]);
  if (area)
    await db.query('insert into crm_membresias (user_id, area, rol) values ($1, $2, $3)', [id, area, rol]);
  return id;
}
/** Cliente ya formalizado, como lo deja la carga. */
const cliente = async (nombre = 'Cliente Prueba', responsable: string | null = ventas) =>
  (
    await base<{ id: string }>(
      `insert into crm_franquiciatarios (nombre, correo, telefono, tipo_persona, etapa_id, formalizado_en, responsable_id)
       values ($1, 'cliente@prueba.mx', '55 0000 0000', 'moral', crm_etapa('formalizado'), now(), $2) returning id`,
      [nombre, responsable],
    )
  ).id;
const sucursal = async (franq: string, clave = 'locales', extra: { compra?: string; id?: string } = {}) =>
  (
    await base<{ id: string }>(
      `insert into crm_tiendas (nombre, embudo, etapa_id, franquiciatario_id, franquiciatario, compra_adicional_id, id_expansion)
       values ('Sucursal Prueba', 'general', crm_etapa($2), $1, 'Cliente Prueba', $3, $4) returning id`,
      [franq, clave, extra.compra ?? null, extra.id ?? null],
    )
  ).id;
const comprar = async (c: string, u = ventas, nombre = 'Compra Prueba', ciudad: string | null = 'Pachuca') =>
  (await uno<{ id: string }>(u, 'select crm_crear_compra($1, $2, $3) id', [c, nombre, ciudad])).id;
/** Salta las etapas 1–5 sin requisitos (los candados se prueban en crm-unificado). */
const hastaBienvenida = (f: string) =>
  db.query(
    `with l as (insert into crm_liberaciones (franquiciatario_id, etapa_id, faltantes, motivo, liberado_por)
       values ($1, crm_etapa('bienvenida'), '[]', 'Prueba sin requisitos', $2))
     update crm_franquiciatarios set etapa_id = crm_etapa('bienvenida') where id = $1`,
    [f, headVentas],
  );
const formalizar = async (f: string) => {
  await hastaBienvenida(f);
  const { version } = await base<{ version: number }>(
    'select version from crm_franquiciatarios where id = $1',
    [f],
  );
  return (
    await uno<{ r: { sucursal_id: string } }>(
      ventas,
      `select crm_avanzar('franquiciatario', $1, 'formalizado', $2) r`,
      [f, version],
    )
  ).r.sucursal_id;
};
const MOTIVO = 'Ya no continúa con la compra';
const cascada = (u: string, id: string) =>
  uno<{ n: number }>(u, 'select crm_cancelar_cascada($1, $2) n', [id, MOTIVO]).then((x) => x.n);

beforeAll(async () => {
  db = await crearDbLocal();
  ventas = await usuario('edicion', 'ventas');
  headVentas = await usuario('edicion', 'ventas', 'head');
  legal = await usuario('edicion', 'legal');
  headLegal = await usuario('edicion', 'legal', 'head');
  proyectos = await usuario('edicion', 'proyectos');
  headProyectos = await usuario('edicion', 'proyectos', 'head');
  finanzas = await usuario('edicion', 'finanzas');
  lectorVentas = await usuario('lectura', 'ventas', 'lectura');
  lector = await usuario('lectura');
  headLectura = await usuario('lectura', 'ventas', 'head');
  sinCrm = await usuario(null);
  dev = await usuario('desarrollador');
}, 60_000);
afterAll(() => db.close());

describe('datos de la compra: quién los ve y quién los captura', () => {
  let s: string;
  beforeAll(async () => {
    s = await sucursal(await cliente());
  });
  const leer = (u: string) =>
    uno<{ n: number }>(u, 'select count(*)::int n from crm_tienda_compra where tienda_id = $1', [s]).then(
      (x) => x.n,
    );
  const guardar = (u: string, tienda = s) =>
    uno<{ version: number; actualizado_por: string }>(
      u,
      `insert into crm_tienda_compra (tienda_id, razon_social, rfc, fee_sin_iva, nota_pago, actualizado_por)
       values ($1, 'Inventada SA', 'XAXX010101000', 380000.50, 'Debe la mitad', $2)
       on conflict (tienda_id) do update set fee_sin_iva = excluded.fee_sin_iva + crm_tienda_compra.version
       returning version, actualizado_por`,
      [tienda, sinCrm],
    );

  it('Ventas, Legal, Finanzas y Dirección capturan; el sello pone al autor real', async () => {
    for (const [i, u] of [ventas, legal, finanzas, dev].entries()) {
      const r = await guardar(u);
      expect(r).toEqual({ version: i + 1, actualizado_por: u });
      expect(await leer(u)).toBe(1);
    }
  });

  it('Proyectos (también su head), lectores sin área y usuarios sin CRM no ven ni escriben', async () => {
    const otra = await sucursal(await cliente());
    for (const u of [proyectos, headProyectos, lector, sinCrm]) {
      expect(await leer(u)).toBe(0);
      await expect(guardar(u, otra)).rejects.toThrow('row-level security');
      expect(
        await uno(u, 'update crm_tienda_compra set rfc = $2 where tienda_id = $1 returning 1', [s, 'X']),
      ).toBeUndefined();
    }
  });

  it('un lector de Ventas la ve pero no la cambia', async () => {
    expect(await leer(lectorVentas)).toBe(1);
    await expect(guardar(lectorVentas, await sucursal(await cliente()))).rejects.toThrow(
      'row-level security',
    );
  });

  it('cerrada a OAuth, a anónimos y al borrado', async () => {
    const n = await comoUsuario(db, ventas, async () => {
      await db.query(`select set_config('request.jwt.claims', '{"client_id":"claude"}', false)`);
      try {
        return (await db.query<{ n: number }>('select count(*)::int n from crm_tienda_compra')).rows[0].n;
      } finally {
        await db.query(`select set_config('request.jwt.claims', '', false)`);
      }
    });
    expect(n).toBe(0);
    const g = await base<{ tabla: boolean; borrar: boolean; compra: boolean }>(
      `select has_table_privilege('anon', 'crm_tienda_compra', 'select,insert,update,delete') tabla,
         has_table_privilege('authenticated', 'crm_tienda_compra', 'delete') borrar,
         has_function_privilege('anon', 'crm_crear_compra(uuid,text,text)', 'execute') compra`,
    );
    expect(g).toEqual({ tabla: false, borrar: false, compra: false });
  });

  it('la bitácora dice qué campo cambió y quién, nunca el valor', async () => {
    const h = await db.query<Record<string, unknown>>(
      `select resumen, cambios, origen, actor_id, franquiciatario_id from crm_historial
       where entidad = 'crm_tienda_compra' and tienda_id = $1 order by id`,
      [s],
    );
    expect(h.rows[0]).toMatchObject({
      resumen: 'Datos de la compra: fee_sin_iva, nota_pago, razon_social, rfc',
      origen: 'crm',
      actor_id: ventas,
    });
    expect(h.rows[0].franquiciatario_id).toBeTruthy();
    const todo = JSON.stringify(h.rows);
    for (const secreto of ['Inventada', 'XAXX', '380000', 'mitad']) expect(todo).not.toContain(secreto);
  });

  it('la carga queda como importación, también en los datos fiscales, y guardar igual no deja evento', async () => {
    const c = await cliente();
    const t = await sucursal(c);
    await db.query(`select set_config('app.origen', 'importacion', false)`);
    await db.query('insert into crm_tienda_compra (tienda_id, paquete) values ($1, $2)', [t, 'Paquete 5']);
    await db.query('insert into crm_franquiciatario_fiscal (franquiciatario_id, rfc) values ($1, $2)', [
      c,
      'XAXX010101000',
    ]);
    await db.query(`select set_config('app.origen', '', false)`);
    await db.query('update crm_tienda_compra set paquete = paquete where tienda_id = $1', [t]);
    const h = await db.query<{ entidad: string; origen: string }>(
      `select entidad, origen from crm_historial where franquiciatario_id = $1
       and entidad in ('crm_tienda_compra', 'crm_franquiciatario_fiscal') order by entidad`,
      [c],
    );
    expect(h.rows).toEqual([
      { entidad: 'crm_franquiciatario_fiscal', origen: 'importacion' },
      { entidad: 'crm_tienda_compra', origen: 'importacion' },
    ]);
  });

  it('la fila no se pasa a otra sucursal ni a otro franquiciatario', async () => {
    const c = await cliente();
    const [t1, t2] = [await sucursal(c), await sucursal(c)];
    await guardar(finanzas, t1);
    await expect(
      uno(finanzas, 'update crm_tienda_compra set tienda_id = $2 where tienda_id = $1', [t1, t2]),
    ).rejects.toThrow('no se pueden pasar a otra card');
    await db.query(`insert into crm_franquiciatario_fiscal (franquiciatario_id, rfc) values ($1, 'X')`, [c]);
    await expect(
      uno(
        finanzas,
        'update crm_franquiciatario_fiscal set franquiciatario_id = $2 where franquiciatario_id = $1',
        [c, await cliente()],
      ),
    ).rejects.toThrow('no se pueden pasar a otra card');
  });

  it('la tabla tiene los mismos largos que el formulario: la carga falla antes que la edición', async () => {
    const t = await sucursal(await cliente());
    for (const [campo, c] of Object.entries(camposCompra)) {
      if (c.tipo !== 'texto') continue;
      const poner = (n: number) =>
        db.query(
          `insert into crm_tienda_compra (tienda_id, ${campo}) values ($1, $2)
           on conflict (tienda_id) do update set ${campo} = excluded.${campo}`,
          [t, 'x'.repeat(n)],
        );
      await poner(c.max);
      await expect(poner(c.max + 1), campo).rejects.toThrow('check');
    }
    const f = await cliente();
    for (const [campo, c] of Object.entries(camposFiscales)) {
      const poner = (n: number) =>
        db.query(
          `insert into crm_franquiciatario_fiscal (franquiciatario_id, ${campo}) values ($1, $2)
           on conflict (franquiciatario_id) do update set ${campo} = excluded.${campo}`,
          [f, 'x'.repeat(n)],
        );
      await poner(c.max);
      await expect(poner(c.max + 1), campo).rejects.toThrow('check');
    }
    for (const campo of ['estado', 'zona'] as const)
      await expect(
        db.query(`update crm_tiendas set ${campo} = $2 where id = $1`, [
          t,
          'x'.repeat(camposSucursal[campo].max + 1),
        ]),
      ).rejects.toThrow('check');
  });

  it('rechaza montos negativos, meses y años imposibles y ligas que no son web', async () => {
    const t = await sucursal(await cliente());
    for (const [campo, valor] of [
      ['fee_sin_iva', -1],
      ['mes_venta', 13],
      ['anio_venta', 26],
    ])
      await expect(
        db.query(`insert into crm_tienda_compra (tienda_id, ${campo}) values ($1, $2)`, [t, valor]),
      ).rejects.toThrow('check');
    await expect(
      db.query(`update crm_tiendas set url_maps = 'javascript:alert(1)' where id = $1`, [t]),
    ).rejects.toThrow('check');
  });
});

describe('ID de Expansión y contrato de franquicia', () => {
  it('el ID es único y ningún usuario lo pone ni lo cambia', async () => {
    const c = await cliente();
    const s = await sucursal(c, 'locales', { id: 'TC-900' });
    await expect(sucursal(c, 'locales', { id: 'TC-900' })).rejects.toThrow('unique');
    await uno(headVentas, `update crm_tiendas set id_expansion = 'TC-901', zona = 'Centro' where id = $1`, [
      s,
    ]);
    expect(await base('select id_expansion, zona from crm_tiendas where id = $1', [s])).toEqual({
      id_expansion: 'TC-900',
      zona: 'Centro',
    });
    const vieja = await uno<{ id_expansion: string | null }>(
      ventas,
      `insert into crm_tiendas (nombre, embudo, etapa_id, id_expansion) values ('Vieja', 'tiendas',
         (select id from crm_etapas where embudo = 'tiendas' order by orden limit 1), 'TC-902') returning id_expansion`,
    );
    expect(vieja.id_expansion).toBeNull();
  });

  it('firma, vencimiento y estatus los captura Legal; ubicación, cualquier editor', async () => {
    const s = await sucursal(await cliente());
    const poner = (u: string, set: string) => uno(u, `update crm_tiendas set ${set} where id = $1`, [s]);
    for (const set of [
      `fecha_firma_franquicia = '2026-01-15'`,
      `fecha_vencimiento_franquicia = '2031-01-15'`,
      `estatus_contrato_franquicia = 'Firmado Digital'`,
    ]) {
      await expect(poner(ventas, set)).rejects.toThrow('Este dato lo captura Legal');
      await expect(poner(proyectos, set)).rejects.toThrow('Este dato lo captura Legal');
      await poner(legal, set);
    }
    await poner(headProyectos, `estatus_contrato_franquicia = 'Pendiente'`);
    await poner(proyectos, `estado = 'Hidalgo', zona = 'Centro', url_maps = 'https://maps.app.goo.gl/x'`);
  });
});

describe('compra adicional', () => {
  it('la crea Ventas con los datos del cliente y arranca en la etapa 1', async () => {
    const c = await cliente();
    await db.query(
      `insert into crm_franquiciatario_fiscal (franquiciatario_id, rfc, razon_social) values ($1, 'XAXX010101000', 'Inventada SA')`,
      [c],
    );
    const f = await comprar(c, headVentas);
    expect(
      await base(
        `select nombre, correo, telefono, tipo_persona, ciudad_interes, origen, territorio, cliente_id, responsable_id, creado_por,
           formalizado_en, prospecto_id, muestra from crm_franquiciatarios where id = $1`,
        [f],
      ),
    ).toEqual({
      nombre: 'Compra Prueba',
      correo: 'cliente@prueba.mx',
      telefono: '55 0000 0000',
      tipo_persona: 'moral',
      ciudad_interes: 'Pachuca',
      origen: 'Compra adicional',
      territorio: null,
      cliente_id: c,
      responsable_id: ventas,
      creado_por: headVentas,
      formalizado_en: null,
      prospecto_id: null,
      muestra: false,
    });
    expect(await etapa('crm_franquiciatarios', f)).toBe('recepcion');
    expect(
      await base('select rfc, razon_social from crm_franquiciatario_fiscal where franquiciatario_id = $1', [
        f,
      ]),
    ).toEqual({ rfc: 'XAXX010101000', razon_social: 'Inventada SA' });
  });

  it('el vendedor siempre es de Ventas: el del cliente, quien la crea o nadie', async () => {
    const de = async (f: string) =>
      (
        await base<{ responsable_id: string | null }>(
          'select responsable_id from crm_franquiciatarios where id = $1',
          [f],
        )
      ).responsable_id;
    expect(await de(await comprar(await cliente('A', proyectos), ventas))).toBe(ventas);
    expect(await de(await comprar(await cliente('B', null), ventas))).toBe(ventas);
    expect(await de(await comprar(await cliente('C', proyectos), headProyectos))).toBeNull();
  });

  it('no la crean otras áreas, lectores ni un head con acceso de solo lectura', async () => {
    const c = await cliente();
    for (const u of [legal, proyectos, finanzas, lectorVentas, lector, headLectura, sinCrm])
      await expect(comprar(c, u)).rejects.toThrow('Las compras adicionales las crea Ventas');
  });

  it('solo de un cliente formalizado, vigente y que no sea a su vez una compra', async () => {
    const c = await cliente();
    const f = await comprar(c);
    await expect(comprar(f)).rejects.toThrow('no ser una compra adicional');
    await expect(comprar('00000000-0000-0000-0000-000000000001')).rejects.toThrow('no existe');
    const lead = await uno<{ id: string }>(
      ventas,
      `insert into crm_franquiciatarios (nombre) values ('Lead Prueba') returning id`,
    );
    await expect(comprar(lead.id)).rejects.toThrow('formalizado');
    const d = await cliente();
    await cascada(headVentas, d);
    await expect(comprar(d)).rejects.toThrow('formalizado');
    // También para la carga (sin sesión).
    await expect(
      db.query(
        `insert into crm_franquiciatarios (nombre, etapa_id, cliente_id) values ('X', crm_etapa('recepcion'), $1)`,
        [f],
      ),
    ).rejects.toThrow('no ser una compra adicional');
  });

  it('por la API no se liga ni se cambia de cliente', async () => {
    const c = await cliente();
    const f = await comprar(c);
    await expect(
      uno(ventas, `insert into crm_franquiciatarios (nombre, cliente_id) values ('X', $1)`, [c]),
    ).rejects.toThrow('Nueva compra');
    for (const u of [ventas, headVentas, dev]) {
      await expect(
        uno(u, 'update crm_franquiciatarios set cliente_id = null where id = $1', [f]),
      ).rejects.toThrow('Nueva compra');
      await expect(
        uno(u, 'update crm_franquiciatarios set cliente_id = $2 where id = $1', [await cliente(), c]),
      ).rejects.toThrow('Nueva compra');
    }
    await uno(ventas, `update crm_franquiciatarios set telefono = '55 1111 1111' where id = $1`, [f]);
  });

  it('al formalizarla, la sucursal queda a nombre del cliente y recuerda la compra', async () => {
    const c = await cliente('Cliente Dueño');
    const f = await comprar(c);
    await uno(
      ventas,
      `insert into crm_franquiciatario_fiscal (franquiciatario_id, rfc, razon_social) values ($1, 'XEXX010101000', 'Otra Inventada SA')`,
      [f],
    );
    const s = await formalizar(f);
    expect(
      await base(
        `select t.franquiciatario_id, t.franquiciatario, t.compra_adicional_id, t.ciudad, x.rfc, x.razon_social
         from crm_tiendas t left join crm_tienda_compra x on x.tienda_id = t.id where t.id = $1`,
        [s],
      ),
    ).toEqual({
      franquiciatario_id: c,
      franquiciatario: 'Cliente Dueño',
      compra_adicional_id: f,
      ciudad: 'Pachuca',
      rfc: 'XEXX010101000',
      razon_social: 'Otra Inventada SA',
    });
    // La compra cuenta qué sucursal creó y el cliente, qué compra se abrió (además del alta de la sucursal).
    const eventos = async (franq: string) =>
      (
        await db.query<{ resumen: string; actor_id: string }>(
          `select resumen, actor_id from crm_historial where franquiciatario_id = $1 and origen = 'crm' order by id`,
          [franq],
        )
      ).rows;
    expect((await eventos(f)).at(-1)).toMatchObject({ actor_id: ventas });
    expect((await eventos(f)).map((x) => x.resumen)).toContain('Sucursal creada: Cliente Dueño · Pachuca');
    expect((await eventos(c)).map((x) => x.resumen)).toContain('Compra adicional creada: Compra Prueba');
    // Segunda unidad de la misma compra, y una sucursal de la compra inicial del cliente.
    const s2 = await uno<{ id: string }>(ventas, `select crm_crear_sucursal($1, 'Segunda') id`, [f]);
    const s3 = await uno<{ id: string }>(ventas, `select crm_crear_sucursal($1, 'Inicial') id`, [c]);
    const liga = (id: string) =>
      base('select franquiciatario_id, compra_adicional_id from crm_tiendas where id = $1', [id]);
    expect(await liga(s2.id)).toEqual({ franquiciatario_id: c, compra_adicional_id: f });
    expect(await liga(s3.id)).toEqual({ franquiciatario_id: c, compra_adicional_id: null });
  });

  it('una sucursal nunca cuelga de la compra ni lleva la compra de otro cliente', async () => {
    const c = await cliente();
    const f = await comprar(c);
    await expect(sucursal(f)).rejects.toThrow('a nombre del cliente');
    await expect(sucursal(await cliente(), 'locales', { compra: f })).rejects.toThrow(
      'no es de ese franquiciatario',
    );
    await expect(
      uno(
        ventas,
        `insert into crm_tiendas (nombre, embudo, etapa_id, franquiciatario_id) values ('Vieja', 'tiendas',
           (select id from crm_etapas where embudo = 'tiendas' order by orden limit 1), $1)`,
        [f],
      ),
    ).rejects.toThrow('a nombre del cliente');
    // Un usuario no la cambia: el sello conserva el valor anterior.
    const s = await sucursal(c, 'locales', { compra: f });
    await uno(headVentas, 'update crm_tiendas set compra_adicional_id = null where id = $1', [s]);
    expect(await base('select compra_adicional_id from crm_tiendas where id = $1', [s])).toEqual({
      compra_adicional_id: f,
    });
  });

  it('aparece una sola vez en los candados, como card de franquiciatario', async () => {
    const f = await comprar(await cliente());
    const r = await db.query('select tipo_card, total, listos from crm_v_candados where card_id = $1', [f]);
    // Con lo que copia del cliente solo falta el resultado territorial.
    expect(r.rows).toEqual([{ tipo_card: 'franquiciatario', total: 5, listos: 4 }]);
  });
});

describe('cancelar en cascada', () => {
  it('de una compra: solo ella y sus sucursales; el cliente y lo demás siguen', async () => {
    const c = await cliente();
    const propia = await sucursal(c, 'operando');
    const f = await comprar(c);
    const s = await formalizar(f);
    await uno(ventas, `select crm_crear_sucursal($1, 'Segunda')`, [f]);
    expect(await cascada(headVentas, f)).toBe(2);
    expect(await etapa('crm_franquiciatarios', f)).toBe('descartada');
    expect(await etapa('crm_tiendas', s)).toBe('cancelada');
    expect(await etapa('crm_franquiciatarios', c)).toBe('formalizado');
    expect(await etapa('crm_tiendas', propia)).toBe('operando');
    await expect(uno(ventas, `select crm_crear_sucursal($1, 'Tercera')`, [f])).rejects.toThrow(
      'ya no está formalizado',
    );
  });

  it('de un cliente: también sus compras; devuelve solo las sucursales', async () => {
    const c = await cliente();
    const s = await sucursal(c, 'obra');
    const enProceso = await comprar(c);
    const formal = await comprar(c);
    const s2 = await formalizar(formal);
    expect(await cascada(headVentas, c)).toBe(2);
    for (const id of [c, enProceso, formal])
      expect(await etapa('crm_franquiciatarios', id)).toBe('descartada');
    for (const id of [s, s2]) expect(await etapa('crm_tiendas', id)).toBe('cancelada');
  });

  it('no procede con sucursales operando, y no cambia nada', async () => {
    const c = await cliente();
    await sucursal(c, 'operando');
    const s = await sucursal(c, 'locales');
    await expect(cascada(headVentas, c)).rejects.toThrow('sucursales operando');
    expect(await etapa('crm_franquiciatarios', c)).toBe('formalizado');
    expect(await etapa('crm_tiendas', s)).toBe('locales');
  });

  it('una sucursal operando archivada también la detiene: se podría restaurar después', async () => {
    const c = await cliente();
    const s = await sucursal(c, 'operando');
    await db.query('update crm_tiendas set archivado_en = now() where id = $1', [s]);
    await expect(cascada(headVentas, c)).rejects.toThrow('sucursales operando');
  });

  it('una fila del tablero viejo no la bloquea; solo un head con edición la hace', async () => {
    const c = await cliente();
    await uno(
      proyectos,
      `insert into crm_tiendas (nombre, embudo, etapa_id, franquiciatario_id) values ('Vieja', 'tiendas',
         (select id from crm_etapas where embudo = 'tiendas' order by orden limit 1), $1)`,
      [c],
    );
    for (const u of [ventas, headLectura, sinCrm])
      await expect(cascada(u, c)).rejects.toThrow('Solo un head');
    await expect(uno(headLectura, `select crm_crear_sucursal($1, 'X')`, [c])).rejects.toThrow('Ventas');
    expect(await cascada(headLegal, c)).toBe(0);
    expect(await etapa('crm_franquiciatarios', c)).toBe('descartada');
  });
});
