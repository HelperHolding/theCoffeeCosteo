// Control previo de la migración 113 (peso real al recibir) por la API de administración, como ensayo-112.ts: el
// archivo EXACTO dentro de BEGIN y una excepción a propósito al final que lleva los resultados (aborta siempre).
// Además del esquema, hace el flujo completo como el gerente de Essentia (rol authenticated con sus claims): da de alta
// un proveedor, una compra de jitomate de 2 kg y la recibe pesando 1.85 kg; luego una entrada directa pesada. Todo se
// deshace; solo avanzan los contadores de identidad. Uso: npx tsx scripts/franquiciatarios/ensayo-113.ts
import { readFileSync } from 'node:fs';
import { leerEnvLocal } from '../zoho/cliente';

const VERSION = '20261209000113';
const ARCHIVO = `supabase/migrations/${VERSION}_franquiciatarios_peso_real.sql`;
const GERENTE_ESSENTIA = '2d2c76aa-1d0f-4572-93e2-c4c2f2b76137';
const E = 514;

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
  return { ok: r.ok, j: await r.json() };
};

const [previo] = (
  await sql(`select (select max(version) from supabase_migrations.schema_migrations) ultima,
    (select count(*)::int from information_schema.columns where table_name = 'franq_entradas' and column_name = 'cantidad_nominal') col,
    (select count(*)::int from public.franq_entradas) entradas,
    (select count(*)::int from public.franq_compra_recibido) recibido`)
).j;
if (previo.ultima !== '20261209000112' || previo.col)
  throw new Error(`Estado previo inesperado: ${JSON.stringify(previo)}`);
console.log('Antes:', JSON.stringify(previo));

const r = await sql(`begin;
${readFileSync(ARCHIVO, 'utf8')}
-- Flujo como el gerente de Essentia.
create temp table ensayo (k text primary key, v jsonb);
grant all on ensayo to authenticated;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"${GERENTE_ESSENTIA}","role":"authenticated"}', true);
do $f$
declare prov bigint; ins bigint; comp bigint; lin bigint; dir bigint;
begin
  prov := public.franq_proveedor_guardar(${E}, null, 'ENSAYO 113 Mercado', null, null, null, null, true);
  select id into ins from public.franq_insumos where company_id = ${E} and activo and unidad = 'kg' order by id limit 1;
  comp := public.franq_compra_crear(${E}, prov, null, 'ensayo', jsonb_build_array(jsonb_build_object('insumo', ins, 'cantidad', 2, 'precio', 30)), 'ensayo');
  select id into lin from public.franq_compra_lineas where compra_id = comp;
  perform public.franq_recibir_compra(${E}, comp, jsonb_build_array(jsonb_build_object('linea', lin, 'recibido', 2, 'pesado', 1.85)), null, null, 'ensayo');
  insert into ensayo values ('compra', (select jsonb_build_object('cantidad', cantidad, 'nominal', cantidad_nominal, 'origen', origen)
    from public.franq_entradas where company_id = ${E} and insumo_id = ins order by id desc limit 1));
  insert into ensayo values ('vista', (select x->'lineas' from jsonb_array_elements(public.franq_compras_recepcion(${E}, '2000-01-01')) x where (x->>'id')::bigint = comp));
  dir := public.franq_entrada_directa(${E}, prov, jsonb_build_array(jsonb_build_object('insumo', ins, 'cantidad', 1, 'pesado', 0.93)), null, null, 'ensayo');
  insert into ensayo values ('directa', (select jsonb_build_object('cantidad', cantidad, 'nominal', cantidad_nominal)
    from public.franq_entradas where company_id = ${E} and insumo_id = ins order by id desc limit 1));
  insert into ensayo values ('insumo', to_jsonb((select nombre from public.franq_insumos where id = ins)));
end $f$;
do $e$ begin raise exception 'ENSAYO_OK %', (select jsonb_object_agg(k, v) from ensayo)::text; end $e$;`);
const msg = JSON.stringify(r.j);
const m = msg.match(/ENSAYO_OK (\{.*?\})\\n/) ?? msg.match(/ENSAYO_OK (\{.*\})/);
if (!m) throw new Error(`El ensayo no llegó al final: ${msg.slice(0, 3000)}`);
console.log(JSON.stringify(JSON.parse(m[1].replace(/\\"/g, '"')), null, 1));
const [despues] = (
  await sql(`select (select count(*)::int from information_schema.columns where table_name = 'franq_entradas' and column_name = 'cantidad_nominal') col,
    (select count(*)::int from public.franq_entradas) entradas,
    (select count(*)::int from public.franq_compra_recibido) recibido,
    (select count(*)::int from public.franq_proveedores where nombre like 'ENSAYO%') proveedores`)
).j;
console.log('Nada persistió:', JSON.stringify(despues));
