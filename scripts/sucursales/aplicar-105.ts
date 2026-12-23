// Migración 105 (docs/rappi-portal/09 §Por canal: apagados del Menú) en producción por la API de administración de
// Supabase, solo con OK de Carlos. La integración de Supabase en main falla, así que se aplica a mano. Antes comprueba que
// la función que reemplaza (sucursales_menu_nacional_base, de la 99) siga igual en prod que en el repo:
//   --ensayo   la corre dentro de una transacción y hace ROLLBACK (no cambia nada); comprueba que no truene.
//   --aplicar  migración + registro en schema_migrations en una sola transacción, y recarga el esquema.
import { readFileSync } from 'node:fs';
import { leerEnvLocal } from '../zoho/cliente';

const modo = process.argv.includes('--aplicar')
  ? 'aplicar'
  : process.argv.includes('--ensayo')
    ? 'ensayo'
    : null;
if (!modo) throw new Error('Usa --ensayo o --aplicar');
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
  if (!r.ok) throw new Error(JSON.stringify(j).slice(0, 800));
  return j as Record<string, unknown>[];
};
const VERSION = '20261207000105';
const NOMBRE = 'menu_presencia_canal';
const migracion = readFileSync(`supabase/migrations/${VERSION}_${NOMBRE}.sql`, 'utf8');

const [previo] = await sql(
  `select max(version) ultima, count(*) filter (where version = '${VERSION}' or version like '%000105')::int ya,
     (select prosrc from pg_proc where proname = 'sucursales_menu_nacional_base') cuerpo
   from supabase_migrations.schema_migrations`,
);
console.log('antes:', JSON.stringify({ ultima: previo.ultima, ya: previo.ya }));
if (previo.ya) throw new Error('La 105 ya está registrada; no se aplica dos veces.');
const norm = (x: string) => x.replace(/\s+/g, ' ').trim();
const repo99 = readFileSync(
  'supabase/migrations/20261127000099_sucursales_tablero_ciudad.sql',
  'utf8',
).replace(/\r\n/g, '\n');
const i = repo99.indexOf('create function public.sucursales_menu_nacional_base(');
const desde = repo99.indexOf('$$', i) + 2;
const cuerpo99 = repo99.slice(desde, repo99.indexOf('$$', desde));
if (norm(String(previo.cuerpo ?? '')) !== norm(cuerpo99))
  throw new Error('sucursales_menu_nacional_base en prod no es la de la 99: revisar antes de reemplazarla.');
console.log('la función de prod es igual a la del repo (99)');

if (modo === 'ensayo') {
  // Si algo falla, la API devuelve error y no queda nada; si no, el rollback lo deshace todo.
  await sql(`begin;\n${migracion}\nrollback;`);
  const [despues] = await sql(
    `select position('presencia_canal' in prosrc) > 0 nueva from pg_proc where proname = 'sucursales_menu_nacional_base'`,
  );
  console.log('ensayo sin errores; después del rollback (debe ser false):', JSON.stringify(despues));
} else {
  const literal = migracion.replace(/'/g, "''");
  await sql(`begin;
${migracion}
insert into supabase_migrations.schema_migrations (version, name, statements)
values ('${VERSION}', '${NOMBRE}', array['${literal}']);
commit;`);
  await sql(`notify pgrst, 'reload schema';`);
  const [ok] = await sql(
    `select (select position('presencia_canal' in prosrc) > 0 from pg_proc
         where proname = 'sucursales_menu_nacional_base') nueva,
       (select count(*) from supabase_migrations.schema_migrations where version = '${VERSION}')::int registrada`,
  );
  console.log('aplicada:', JSON.stringify(ok));
}
