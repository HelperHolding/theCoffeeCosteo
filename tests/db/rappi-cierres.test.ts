import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { crearDbLocal } from '../../scripts/db/pglite';
import { comoUsuario, crearUsuario } from './utilidades';

// Migración 143: cierres en Rappi con su apertura. Un cierre va de la primera foto cerrada en su horario a la siguiente
// ACTIVE; la hora normal de cierre no lo termina ni lo inicia.
let db: PGlite;
let gdl: string, ajeno: string, soloModulo: string;

const NAMORA = 'MX1930270777'; // 513
const NAMORA_TURBO = 'MX1930301156'; // 513
const ESSENTIA = 'MX1930270836'; // 514
const CONEXION = 'Cerrado por problemas de conectividad';
const FUERA = 'Se encuentra fuera de horario regular';

type Cierre = {
  company_id: number;
  canal: string;
  motivo: string | null;
  desde: string;
  hasta: string | null;
  minutos: number;
  fuera_ahora: boolean;
};
const ahora = Date.now();
const hace = (min: number) => new Date(ahora - min * 60_000).toISOString();
/** Tramos seguidos: [estado, motivo, hace cuántos minutos empezó]; el último queda abierto. */
async function tramos(tienda: string, lista: [string, string | null, number][]) {
  for (const [i, [estado, motivo, min]] of lista.entries()) {
    const fin = i < lista.length - 1 ? hace(lista[i + 1][2]) : null;
    await db.query(
      `insert into rappi_conectividad (rappi_tienda_id, estado, motivo, desde, visto, hasta) values ($1, $2, $3, $4, $5, $6)`,
      [tienda, estado, motivo, hace(min), fin ?? hace(0), fin],
    );
  }
}
const DESDE = `(now() at time zone 'America/Mexico_City')::date - 6`;
const leer = async (u: string, sql: string) =>
  comoUsuario(db, u, async () => (await db.query<{ r: Cierre[] }>(`select ${sql} r`)).rows[0].r);
const minutosAtras = (iso: string | null) => iso && Math.round((ahora - new Date(iso).getTime()) / 60_000);

beforeAll(async () => {
  db = await crearDbLocal();
  gdl = await crearUsuario(db, 'sucursales');
  ajeno = await crearUsuario(db, 'sucursales');
  soloModulo = await crearUsuario(db, 'sucursales');
  for (const u of [gdl, ajeno, soloModulo])
    await db.query(
      `insert into perfil_modulos (user_id, modulo, nivel) values ($1, 'sucursales', 'lectura')`,
      [u],
    );
  await db.query(
    'insert into perfil_sucursales (user_id, company_id) values ($1, 513), ($1, 514), ($2, 384)',
    [gdl, ajeno],
  );
  // Namóra: 20 días antes un cierre fuera del periodo; luego una noche normal, un cierre que cambia de motivo y abre, y
  // otro que llega a su hora de cierre sin encender.
  await tramos(NAMORA, [
    ['ACTIVE', null, 30_000],
    ['ON_HOLD', CONEXION, 28_800],
    ['ACTIVE', null, 28_700],
    ['ON_HOLD', FUERA, 3000],
    ['ACTIVE', null, 2400],
    ['ON_HOLD', CONEXION, 2000],
    ['ON_HOLD', null, 1980],
    ['ACTIVE', null, 1950],
    ['ON_HOLD', CONEXION, 300],
    ['ON_HOLD', FUERA, 200],
  ]);
  // Turbo cerrada desde antes del periodo, noche incluida: conserva su inicio.
  await tramos(NAMORA_TURBO, [
    ['ACTIVE', null, 20_100],
    ['ON_HOLD', FUERA, 20_050],
    ['ON_HOLD', CONEXION, 20_000],
    ['ON_HOLD', FUERA, 19_900],
    ['ON_HOLD', CONEXION, 19_000],
  ]);
  await tramos(ESSENTIA, [
    ['ACTIVE', null, 5000],
    ['ON_HOLD', FUERA, 100],
  ]);
});
afterAll(async () => db.close());

describe('sucursales_rappi_cierres', () => {
  it('junta los tramos de cada cierre y deja fuera las noches normales y lo anterior al periodo', async () => {
    const r = await leer(gdl, `sucursales_rappi_cierres('{513,514}', ${DESDE})`);
    expect(
      r.map((c) => [
        c.canal,
        minutosAtras(c.desde),
        minutosAtras(c.hasta),
        c.minutos,
        c.motivo,
        c.fuera_ahora,
      ]),
    ).toEqual([
      ['normal', 300, null, 100, CONEXION, true],
      ['normal', 2000, 1950, 50, null, false],
      ['turbo', 20_000, null, 19_100, CONEXION, false],
    ]);
  });

  it('cada quien ve sus sucursales; por ciudad, las de la ciudad', async () => {
    expect(await leer(ajeno, `sucursales_rappi_cierres('{513,514}', ${DESDE})`)).toEqual([]);
    expect(await leer(soloModulo, `sucursales_rappi_cierres('{513}', ${DESDE})`)).toEqual([]);
    const ciudad = `sucursales_ciudad_rappi_cierres('guadalajara', '{513,384}', ${DESDE})`;
    const r = await leer(soloModulo, ciudad);
    expect(new Set(r.map((c) => c.company_id))).toEqual(new Set([513]));
  });

  it('máximo 31 días y la base no se llama desde el portal', async () => {
    await expect(leer(gdl, `sucursales_rappi_cierres('{513}', ${DESDE} - 40)`)).rejects.toThrow(
      /máximo 31 días/,
    );
    await expect(leer(gdl, `sucursales_rappi_cierres_base('{513}', ${DESDE})`)).rejects.toThrow(
      /permission denied/,
    );
  });
});
