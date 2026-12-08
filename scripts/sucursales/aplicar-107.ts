// Migración 107 (docs/rappi-portal/10 §Pantalla: Tablero de México → Ads) en producción por la API de administración de
// Supabase, solo con OK de Carlos. La integración de Supabase en main falla, así que se aplica a mano. Antes comprueba que
// la 106 (tablas de RappiAds, de «n8n thecoffee») ya esté aplicada y que la 107 no:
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
const VERSION = '20261208000107';
const NOMBRE = 'sucursales_ads_nacional';
const migracion = readFileSync(`supabase/migrations/${VERSION}_${NOMBRE}.sql`, 'utf8');

const [previo] = await sql(
  `select max(version) ultima,
     count(*) filter (where version like '%000106')::int con_106,
     count(*) filter (where version = '${VERSION}' or version like '%000107')::int ya,
     (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and c.relname in ('rappi_ads_inversiones', 'rappi_ads_desempeno',
          'rappi_ads_desempeno_marca', 'rappi_ads_corridas', 'rappi_ads_inversion_tiendas'))::int tablas,
     (select count(*) from pg_proc where proname = 'sucursales_modulo_lectura')::int modulo,
     (select count(*) from pg_proc where proname = 'sucursales_ads_nacional')::int funcion
   from supabase_migrations.schema_migrations`,
);
console.log('antes:', JSON.stringify(previo));
if (previo.ya || previo.funcion)
  throw new Error('La 107 ya está registrada o la función ya existe; no se aplica dos veces.');
if (!previo.con_106 || previo.tablas !== 5)
  throw new Error('Falta la 106 (tablas de RappiAds): se aplica primero, desde «n8n thecoffee».');
if (!previo.modulo) throw new Error('Falta sucursales_modulo_lectura (migración 99).');

const verificar = `select (select count(*) from pg_proc where proname = 'sucursales_ads_nacional')::int funcion,
    has_function_privilege('authenticated',
      'public.sucursales_ads_nacional(date, date, date, bigint[])', 'execute') authenticated,
    has_function_privilege('anon', 'public.sucursales_ads_nacional(date, date, date, bigint[])', 'execute') anon,
    (select count(*) from supabase_migrations.schema_migrations where version = '${VERSION}')::int registrada`;

if (modo === 'ensayo') {
  // Si algo falla, la API devuelve error y no queda nada; si no, el rollback lo deshace todo.
  await sql(`begin;\n${migracion}\nrollback;`);
  const [despues] = await sql(
    `select count(*)::int funcion from pg_proc where proname = 'sucursales_ads_nacional'`,
  );
  console.log('ensayo sin errores; después del rollback (debe ser 0):', JSON.stringify(despues));
} else {
  const literal = migracion.replace(/'/g, "''");
  await sql(`begin;
${migracion}
insert into supabase_migrations.schema_migrations (version, name, statements)
values ('${VERSION}', '${NOMBRE}', array['${literal}']);
commit;`);
  await sql(`notify pgrst, 'reload schema';`);
  const [ok] = await sql(verificar);
  console.log('aplicada (anon debe ser false):', JSON.stringify(ok));
}
