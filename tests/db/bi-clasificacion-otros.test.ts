import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { crearDbLocal } from '../../scripts/db/pglite';
import { crearUsuario } from './utilidades';

// Migraciones 108 y 109: productos que caían en «Otros» (con las categorías de Zoho) y respaldo por nombre para los
// códigos RAPPI: / RAPPI-COMBO:.
let db: PGlite;
let u: string;
const L = (pedido: string, codigo: string) => ({
  pedido, linea: 1, hora: 9, canal: 'mostrador', metodo_pago: 'CARTAO', tipo_pago: 'EMV', smartphone: false,
  opcion_consumo: null, codigo, nombre: codigo, unidades: 1, importe_cent: 10000, importe_neto_cent: 10000,
  descuento_cent: 0,
});
// bi_lineas_filtradas es interna (sin grant): se llama como dueño, con el usuario solo para bi_acceso.
const clasif = async () => {
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [u]);
  return Object.fromEntries(
    (
      await db.query<{ codigo: string; grupo: string; categoria_master: string; contiene_cafe: string | null }>(
        `select codigo, grupo, categoria_master, contiene_cafe
         from public.bi_lineas_filtradas($1, '2026-12-01', '2026-12-01', false)`,
        [JSON.stringify({ companias: [384] })],
      )
    ).rows.map((r) => [r.codigo, [r.grupo, r.categoria_master, r.contiene_cafe]]),
  );
};

beforeAll(async () => {
  db = await crearDbLocal();
  u = await crearUsuario(db, 'sucursales');
  await db.query(`insert into perfil_modulos (user_id, modulo, nivel) values ($1, 'bi', 'lectura')`, [u]);
  await db.query('insert into perfil_sucursales (user_id, company_id) values ($1, 384)', [u]);
  const codigos = [
    'PEPMOLAPP', 'PEPIMLAPP', 'TERSTAAPP', 'COOCARAPP', 'SPOBISAPP', 'GIBRNAAPP', 'TRIPLE FRAP',
    'RAPPI-COMBO:Crea tu The Coffee', 'RAPPI:Kouign Amann', 'RAPPI-COMBO:The Perfect Match',
    'RAPPI:Gingerbread Latte', 'RAPPI:Producto Desconocido', 'RAPPI:Croissant con crema de matcha',
  ];
  await db.exec('set role service_role');
  try {
    await db.query('select public.bi_guardar_dia($1,$2,$3,true,now(),$4,false)', [
      'pos', 384, '2026-12-01', JSON.stringify(codigos.map((c, i) => L(String(i), c))),
    ]);
  } finally {
    await db.exec('reset role');
  }
});
afterAll(async () => db.close());

describe('migración 108: clasificación de lo que caía en Otros', () => {
  it('clasifica los códigos nuevos y corrige los que la semilla dejó en Otros', async () => {
    const c = await clasif();
    expect(c['PEPMOLAPP']).toEqual(['Bebida', 'Seasonal', 'Sí']);
    expect(c['PEPIMLAPP']).toEqual(['Bebida', 'Seasonal', 'No']);
    expect(c['TERSTAAPP']).toEqual(['Merch', 'Merch', 'No']);
    expect(c['COOCARAPP']).toEqual(['Comida', 'Panadería Dulce', 'No']);
    expect(c['SPOBISAPP']).toEqual(['Comida', 'Navidad', 'No']);
    expect(c['GIBRNAAPP']).toEqual(['Comida', 'Navidad', 'No']);
    expect(c['TRIPLE FRAP']).toEqual(['Bebida', 'Fraps', 'Sí']);
  });

  it('un código RAPPI sin clasificación propia toma la del nombre sin prefijo', async () => {
    const c = await clasif();
    expect(c['RAPPI-COMBO:CREA TU THE COFFEE']).toEqual(['Combo', 'Combo con Sandwich', 'Sí']);
    expect(c['RAPPI:KOUIGN AMANN']).toEqual(['Comida', 'Panadería Dulce', 'No']);
    expect(c['RAPPI-COMBO:THE PERFECT MATCH']).toEqual(['Combo', 'Combo con Panadería Dulce', 'Sí']);
    // Migración 109: Navidad como en Zoho.
    expect(c['RAPPI:GINGERBREAD LATTE']).toEqual(['Bebida', 'Navidad', 'Sí']);
    expect(c['RAPPI:CROISSANT CON CREMA DE MATCHA']).toEqual(['Comida', 'Panadería Dulce', 'No']);
    expect(c['RAPPI:PRODUCTO DESCONOCIDO']).toEqual(['Otros', 'Sin clasificar', null]);
  });
});
