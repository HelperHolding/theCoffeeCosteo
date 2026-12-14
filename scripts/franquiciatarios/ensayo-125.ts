// Ensayo de la migración 125 (facturas de recepciones) en producción: la corre dentro de BEGIN…ROLLBACK y revisa que
// queden el bucket, la tabla, las políticas y la función. No deja nada. Uso: npx tsx scripts/franquiciatarios/ensayo-125.ts
import { readFileSync } from 'node:fs';
import { leerEnvLocal } from '../zoho/cliente';

const migracion = readFileSync('supabase/migrations/20261214000125_franquiciatarios_facturas.sql', 'utf8');
const env = await leerEnvLocal();
const ref = new URL(env.get('NEXT_PUBLIC_SUPABASE_URL')!).hostname.split('.')[0];
const r = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
  method: 'POST',
  headers: {
    Authorization: `Bearer ${env.get('SUPABASE_ACCESS_TOKEN')}`,
    'Content-Type': 'application/json',
  },
  body: JSON.stringify({
    query: `begin;
${migracion}
select (select count(*) from storage.buckets where id = 'franq-facturas') bucket,
       (select count(*) from pg_policies where schemaname = 'storage' and policyname like 'franq_facturas_%') politicas,
       (select count(*) from information_schema.tables where table_name = 'franq_facturas') tabla,
       (select count(*) from pg_proc where proname = 'franq_factura_registrar') funcion,
       (select count(*) from supabase_migrations.schema_migrations where version = '20261214000125') registrada;
rollback;`,
  }),
});
console.log(r.status, JSON.stringify(await r.json()));
