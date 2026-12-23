// Control previo de la migración 112 (conteo diario y costeo de la sucursal) por la API de administración, como
// ensayo-111.ts: el archivo EXACTO dentro de BEGIN y una excepción a propósito al final que lleva los resultados
// (aborta siempre). Mide: cuántos insumos de Essentia quedan en el conteo diario y el costo de productos de
// Guadalajara (384 sin precios propios, 514 Essentia) y de una sucursal fuera (612) antes y después.
// No aplica nada. Uso: npx tsx scripts/franquiciatarios/ensayo-112.ts
import { readFileSync } from 'node:fs';
import { leerEnvLocal } from '../zoho/cliente';

const VERSION = '20261209000112';
const ARCHIVO = `supabase/migrations/${VERSION}_franquiciatarios_conteo_diario_costeo_sucursal.sql`;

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
  return { ok: r.ok, j };
};

const [previo] = (
  await sql(`select (select max(version) from supabase_migrations.schema_migrations) ultima,
    (select count(*)::int from information_schema.columns where table_name = 'franq_insumos' and column_name = 'conteo_diario') col`)
).j;
if (previo.ultima !== '20261209000111' || previo.col)
  throw new Error(`Estado previo inesperado: ${JSON.stringify(previo)}`);

// Costo total de las recetas ligadas (suma de costos) por sucursal, con la base general.
const resumen = `(select jsonb_build_object(
    'diarios', (select jsonb_agg(nombre order by nombre) from public.franq_insumos where company_id = 514 and activo and conteo_diario),
    'precios_gdl', (select count(*) from public.sucursales_costeo_precios(384)),
    'precios_612', (select count(*) from public.sucursales_costeo_precios(612)),
    'general', (select round(sum((c->>'costo')::numeric), 2) from jsonb_array_elements(public.sucursales_datos_costeo_datos()->'costos') c),
    'c384', (select round(sum((c->>'costo')::numeric), 2) from jsonb_array_elements(public.sucursales_datos_costeo_sucursal(384)->'costos') c),
    'c514', (select round(sum((c->>'costo')::numeric), 2) from jsonb_array_elements(public.sucursales_datos_costeo_sucursal(514)->'costos') c),
    'c612', (select round(sum((c->>'costo')::numeric), 2) from jsonb_array_elements(public.sucursales_datos_costeo_sucursal(612)->'costos') c),
    'meta', public.sucursales_datos_costeo_sucursal(514)->'costeo_sucursal',
    'mayores', (select jsonb_agg(x) from (
      select r.nombre, g->>'tamano' tamano, round((g->>'costo')::numeric, 2) general, round((s->>'costo')::numeric, 2) gdl
      from jsonb_array_elements(public.sucursales_datos_costeo_datos()->'costos') g
      join jsonb_array_elements(public.sucursales_datos_costeo_sucursal(384)->'costos') s
        on s->>'receta_id' = g->>'receta_id' and s->>'tamano' = g->>'tamano'
      join public.recetas r on r.id::text = g->>'receta_id'
      order by abs((s->>'costo')::numeric - (g->>'costo')::numeric) desc limit 8) x))::text)`;

const r = await sql(`begin;
${readFileSync(ARCHIVO, 'utf8')}
do $e$ begin raise exception 'ENSAYO_OK %', ${resumen}; end $e$;`);
const msg = JSON.stringify(r.j);
const m = msg.match(/ENSAYO_OK (\{.*?\})\\n/) ?? msg.match(/ENSAYO_OK (\{.*\})/);
if (!m) throw new Error(`El ensayo no llegó al final: ${msg.slice(0, 3000)}`);
console.log(JSON.stringify(JSON.parse(m[1].replace(/\\"/g, '"')), null, 1));
const [despues] = (
  await sql(`select (select count(*)::int from information_schema.columns where table_name = 'franq_insumos' and column_name = 'conteo_diario') col,
    to_regclass('public.sucursales_costeo_base') is not null tabla`)
).j;
console.log('Nada persistió:', JSON.stringify(despues));
