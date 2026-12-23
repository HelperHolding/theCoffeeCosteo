// Aplica la migración 124 (módulo RH) en producción por la API de administración (con OK de Carlos, 2026-12-11):
// migración + registro en schema_migrations en una transacción; verifica el check y los 4 accesos.
import { readFileSync } from 'node:fs';
import { leerEnvLocal } from '../zoho/cliente';

const env = await leerEnvLocal();
const ref = new URL(env.get('NEXT_PUBLIC_SUPABASE_URL')!).hostname.split('.')[0];
const sql = async (q: string) => {
  const r = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.get('SUPABASE_ACCESS_TOKEN')}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ query: q }),
  });
  const j = await r.json();
  if (!r.ok) throw new Error(JSON.stringify(j).slice(0, 500));
  return j;
};
const VERSION = '20261211000124';
const NOMBRE = 'rh_modulo';
const migracion = readFileSync(`supabase/migrations/${VERSION}_${NOMBRE}.sql`, 'utf8');

const [previo] = await sql(
  `select max(version) ultima, count(*) filter (where version = '${VERSION}')::int ya from supabase_migrations.schema_migrations`,
);
if (previo.ya) throw new Error('La migración 124 ya está registrada; no se aplica dos veces.');
if (previo.ultima !== '20261210000123')
  throw new Error(`La última registrada es ${previo.ultima}, se esperaba la 123.`);

const literal = migracion.replace(/'/g, "''");
await sql(`begin;
${migracion}
insert into supabase_migrations.schema_migrations (version, name, statements)
values ('${VERSION}', '${NOMBRE}', array['${literal}']);
commit;`);
await sql(`notify pgrst, 'reload schema';`);

const accesos = await sql(
  `select p.nombre, m.nivel from perfil_modulos m join perfiles p using (user_id) where m.modulo = 'rh' order by p.nombre`,
);
const [registro] = await sql(`select max(version) ultima from supabase_migrations.schema_migrations`);
console.log(JSON.stringify({ accesos, registro }));
