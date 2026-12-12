import { readFileSync } from 'node:fs';
import { beforeAll, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { crearDbLocal } from '../../scripts/db/pglite';
import { crearUsuario } from './utilidades';

// Migración 124: 'rh' como módulo de perfil_modulos y acceso inicial de los 4 desarrolladores por user_id.
let db: PGlite;
beforeAll(async () => {
  db = await crearDbLocal();
});

it("acepta la fila 'rh' y sigue rechazando módulos desconocidos", async () => {
  const u = await crearUsuario(db, 'admin');
  await db.query(`insert into perfil_modulos (user_id, modulo, nivel) values ($1, 'rh', 'desarrollador')`, [
    u,
  ]);
  await expect(
    db.query(`insert into perfil_modulos (user_id, modulo, nivel) values ($1, 'nomina', 'lectura')`, [u]),
  ).rejects.toThrow(/perfil_modulos_modulo_check/);
});

it('el alta inicial solo toca perfiles que existen (en una base sin ellos no inserta nada) y es idempotente', async () => {
  const carlos = '63e994a6-5cbc-4605-b0d0-78bde4264890';
  await db.query('insert into auth.users (id, email) values ($1, $2)', [carlos, 'c@prueba.mx']);
  await db.query(`insert into perfiles (user_id, nombre, rol) values ($1, 'Carlos', 'admin')`, [carlos]);
  const alta = readFileSync('supabase/migrations/20261211000124_rh_modulo.sql', 'utf8')
    .split('-- 2.')[1]
    .replace(/^[^\n]*\n/, '');
  await db.exec(alta);
  await db.exec(alta);
  const { rows } = await db.query<{ user_id: string; nivel: string }>(
    `select user_id, nivel from perfil_modulos where modulo = 'rh' and user_id = $1`,
    [carlos],
  );
  expect(rows).toEqual([{ user_id: carlos, nivel: 'desarrollador' }]);
});
