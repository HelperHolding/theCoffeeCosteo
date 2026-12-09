// Aplica UNA migración del repo en producción por la API de administración, como scripts/crm/aplicar-61.ts: la
// migración y su registro en schema_migrations en una sola transacción (si algo falla, no queda nada), y recarga el
// esquema de PostgREST. Solo con OK de Carlos (la integración de Supabase no está aplicando las del merge).
// No aplica dos veces. Uso: npx tsx scripts/franquiciatarios/aplicar-migracion.ts 20261209000109
import { readdirSync, readFileSync } from 'node:fs';
import { leerEnvLocal } from '../zoho/cliente';

const version = process.argv[2] ?? '';
if (!/^\d{14}$/.test(version)) throw new Error('Uso: aplicar-migracion.ts <versión de 14 dígitos>');
const archivo = readdirSync('supabase/migrations').find((f) => f.startsWith(`${version}_`));
if (!archivo) throw new Error(`No hay migración ${version} en supabase/migrations.`);
const nombre = archivo.slice(15, -4);
const migracion = readFileSync(`supabase/migrations/${archivo}`, 'utf8');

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
  if (!r.ok) throw new Error(JSON.stringify(j).slice(0, 1500));
  return j as Record<string, unknown>[];
};

const [previo] = await sql(
  `select max(version) ultima, count(*) filter (where version = '${version}')::int ya from supabase_migrations.schema_migrations`,
);
if (previo.ya) throw new Error(`La migración ${version} ya está registrada; no se aplica dos veces.`);

const literal = migracion.replace(/'/g, "''");
await sql(`begin;
${migracion}
insert into supabase_migrations.schema_migrations (version, name, statements)
values ('${version}', '${nombre}', array['${literal}']);
commit;`);
await sql(`notify pgrst, 'reload schema';`);
const [despues] = await sql(
  `select count(*) filter (where version = '${version}')::int registrada, max(version) ultima from supabase_migrations.schema_migrations`,
);
console.log(JSON.stringify({ archivo, previo, despues }));
