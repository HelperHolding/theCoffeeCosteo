import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { crearDbLocal } from '../../scripts/db/pglite';
import { agregarLinea, crearInsumo, crearProducto, crearSubreceta } from './fabricas';
import { comoUsuario, crearUsuario, darModulo, num } from './utilidades';

// Migración 112: conteo diario acotado (vasos, leche y café) y costeo de Sucursales con los precios de la sucursal
// (o de la base de su ciudad: Guadalajara = Essentia, 514).
let db: PGlite;
let costeo: string, gerente: string;
let latte: string, leche: string, cafe: string, azucar: string;
const E = 514;
type F = Record<string, any>;
type Datos = {
  costos: { receta_id: string; tamano: string; costo: number }[];
  lineas: { receta_id: string; tamano: string; insumo_id: string; costo_unitario: number }[];
  costeo_sucursal?: { base: number; insumos: number };
};

const datos = (c: number) =>
  comoUsuario(
    db,
    costeo,
    async () =>
      (await db.query<{ r: Datos | null }>('select public.sucursales_datos_costeo($1) r', [c])).rows[0].r!,
  );
const chica = (d: Datos) => num(d.costos.find((c) => c.receta_id === latte && c.tamano === 'Chica')!.costo);
const como = <T>(u: string, fn: () => Promise<T>) => comoUsuario(db, u, fn);
const uno = async (u: string, sql: string, p: unknown[] = []) =>
  como(u, async () => (await db.query<F>(sql, p)).rows[0]);

async function insumoEssentia(nombre: string, unidad: string, ligado: string | null, costo: number) {
  const r = await db.query<{ id: number }>(
    `insert into franq_insumos (company_id, insumo_id, nombre, unidad, orden, origen, categoria, creado_por)
     values ($1, $2, $3, $4, 1, 'importado', 'PRUEBA', $5) returning id`,
    [E, ligado, nombre, unidad, gerente],
  );
  await db.query(
    `insert into franq_insumo_costos (company_id, insumo_id, costo, fuente, nombre, registrado_por)
     values ($1, $2, $3, 'importado', 'Prueba', $4)`,
    [E, r.rows[0].id, costo, gerente],
  );
}

beforeAll(async () => {
  db = await crearDbLocal();
  costeo = await crearUsuario(db, 'sucursales');
  gerente = await crearUsuario(db, 'franquiciado');
  for (const m of ['sucursales', 'sucursales_costeo'])
    await db.query(`insert into perfil_modulos (user_id, modulo, nivel) values ($1, $2, 'lectura')`, [
      costeo,
      m,
    ]);
  for (const c of [384, E, 612])
    await db.query('insert into perfil_sucursales (user_id, company_id) values ($1, $2)', [costeo, c]);
  await darModulo(db, gerente, 'franquiciatarios', 'lectura');
  await db.query(`insert into franq_miembros (user_id, company_id, rol) values ($1, $2, 'gerente')`, [
    gerente,
    E,
  ]);

  leche = await crearInsumo(db, { nombre: 'LECHE P112', costoPaquete: 30, presentacion: 1000, unidad: 'ml' });
  cafe = await crearInsumo(db, { nombre: 'CAFE P112', costoPaquete: 400, presentacion: 1000 });
  azucar = await crearInsumo(db, { nombre: 'AZUCAR P112', costoPaquete: 20, presentacion: 1000 });
  const mix = await crearSubreceta(db, { nombre: 'Jarabe P112', rendimiento: 500 });
  await agregarLinea(db, mix, { insumoId: azucar, cantidades: 250 });
  latte = await crearProducto(db, { nombre: 'Latte P112', precios: { Chica: 70, Grande: 80 } });
  await agregarLinea(db, latte, { insumoId: leche, cantidades: { Chica: 200, Grande: 300 } });
  await agregarLinea(db, latte, { insumoId: cafe, cantidades: { Chica: 18, Grande: 18 } });
  await agregarLinea(db, latte, { subrecetaId: mix, cantidades: { Chica: 20, Grande: 30 } });
  await db.query(
    `insert into producto_codigo_pos (codigo, receta_id, nombre_observado, evidencia) values ('LAT112', $1, 'Latte', 'prueba')`,
    [latte],
  );
});
afterAll(async () => db.close());

describe('migración 112 · costeo de la sucursal', () => {
  it('sin precios propios ni de su ciudad, el costo es el del Costeo general', async () => {
    // 200 ml × 0.03 + 18 g × 0.4 + 20 ml × (250 g × 0.02 / 500 ml)
    expect(chica(await datos(384))).toBeCloseTo(13.4, 6);
    expect((await datos(384)).costeo_sucursal).toBeUndefined();
  });

  it('Guadalajara toma los precios de Essentia (convertidos a la unidad de Costeo); fuera de la ciudad, no', async () => {
    await insumoEssentia('Leche entera', 'litros', leche, 40); // 0.04 por ml
    await insumoEssentia('Azúcar', 'kg', azucar, 50); // 0.05 por g, dentro de la sub-receta
    await insumoEssentia('Café en grano', 'piezas', cafe, 999); // unidad incompatible (pza contra gr): no se usa
    await insumoEssentia('Arugula', 'kg', null, 120); // solo en la sucursal: no toca recetas
    // 200 × 0.04 + 18 × 0.4 + 20 × (250 × 0.05 / 500)
    for (const c of [E, 384]) {
      const d = await datos(c);
      expect(chica(d)).toBeCloseTo(8 + 7.2 + 0.5, 6);
      expect(d.costeo_sucursal).toEqual({ base: E, insumos: 2 });
      const l = d.lineas.find((x) => x.receta_id === latte && x.tamano === 'Chica' && x.insumo_id === leche)!;
      expect(num(l.costo_unitario)).toBeCloseTo(0.04, 6);
    }
    expect(chica(await datos(612))).toBeCloseTo(13.4, 6);
  });

  it('el último costo capturado manda', async () => {
    const id = (await db.query<{ id: number }>(`select id from franq_insumos where nombre = 'Leche entera'`))
      .rows[0].id;
    await uno(gerente, 'select public.franq_insumo_costo_guardar($1,$2,30)', [E, id]);
    expect(chica(await datos(384))).toBeCloseTo(6 + 7.2 + 0.5, 6);
  });
});

describe('migración 112 · conteo diario', () => {
  it('regla: café, leche y vasos sí; lo demás no; sin categoría (lista sugerida) sí', async () => {
    const r = await db.query<F>(
      `select public.franq_conteo_diario_regla('CAFÉ','Grano') a, public.franq_conteo_diario_regla('leche','x') b,
              public.franq_conteo_diario_regla('DESECHABLE','Vaso Frío 14 oz') c,
              public.franq_conteo_diario_regla('DESECHABLE','Portavasos') d,
              public.franq_conteo_diario_regla('PERECEDEROS','Arugula') e,
              public.franq_conteo_diario_regla(null,'Hielo') f`,
    );
    expect(r.rows[0]).toEqual({ a: true, b: true, c: true, d: false, e: false, f: true });
  });

  it('el alta aplica la regla, la gerencia la cambia y el conteo solo exige los del conteo diario', async () => {
    await db.query('update franq_insumos set activo = false where company_id = $1', [E]);
    const alta = async (nombre: string, cat: string) =>
      Number(
        (
          await uno(gerente, `select public.franq_insumo_guardar($1,null,$2,'piezas',null,true,$3) id`, [
            E,
            nombre,
            cat,
          ])
        ).id,
      );
    const vaso = await alta('Vaso 12 oz', 'DESECHABLE');
    const pan = await alta('Croissant', 'PANADERIA');
    const diario = async (id: number) =>
      (await uno(gerente, 'select conteo_diario from franq_insumos where id = $1', [id])).conteo_diario;
    expect([await diario(vaso), await diario(pan)]).toEqual([true, false]);
    const contar = (conteos: unknown[]) =>
      uno(gerente, `select public.franq_contar($1,'apertura',$2::jsonb,null,'prueba') n`, [
        E,
        JSON.stringify(conteos),
      ]);
    expect((await contar([{ insumo: vaso, cantidad: 120 }])).n).toBe(1);
    await uno(gerente, `select public.franq_insumo_guardar($1,$2,'Croissant','piezas',null,true,null,true)`, [
      E,
      pan,
    ]);
    expect(await diario(pan)).toBe(true);
    await expect(contar([{ insumo: vaso, cantidad: 118 }])).rejects.toThrow(/Faltan 1 insumos/);
  });

  it('la cuenta de baristas guarda el inventario completo (también lo que no es diario) y no lee cantidades ni costos', async () => {
    const tienda = await crearUsuario(db, 'tienda');
    await darModulo(db, tienda, 'franquiciatarios', 'lectura');
    await db.query(`insert into franq_miembros (user_id, company_id, rol) values ($1, $2, 'barista')`, [
      tienda,
      E,
    ]);
    const ana = (await uno(gerente, `select public.franq_barista_guardar($1,null,'Ana',true) id`, [E])).id;
    await uno(gerente, `select public.franq_insumo_guardar($1,null,'Arugula','kg',null,true,'PERECEDEROS')`, [
      E,
    ]);
    const lista = await como(
      tienda,
      async () =>
        (
          await db.query<F>('select id, conteo_diario from franq_insumos where company_id = $1 and activo', [
            E,
          ])
        ).rows,
    );
    expect(lista.some((i) => !i.conteo_diario)).toBe(true);
    const r = await uno(tienda, `select public.franq_contar($1,'apertura',$2::jsonb,$3,'prueba') n`, [
      E,
      JSON.stringify(lista.map((i) => ({ insumo: Number(i.id), cantidad: 2 }))),
      ana,
    ]);
    expect(r.n).toBe(lista.length);
    const estado = await uno(
      tienda,
      `select nombre, insumos from public.franq_conteo_estado($1, public.franq_dia_operacion())`,
      [E],
    );
    expect(estado).toEqual({ nombre: 'Ana', insumos: lista.length });
    expect((await uno(tienda, 'select count(*)::int n from franq_conteos')).n).toBe(0);
    expect((await uno(tienda, 'select count(*)::int n from franq_insumo_costos')).n).toBe(0);
  });
});
