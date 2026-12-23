// Control previo de la migración 109 (proveedores, compras y recepciones de compras) por la API de administración,
// como ensayo-92.ts: estado previo, ensayo del archivo EXACTO dentro de BEGIN con una excepción a propósito al final
// (aborta siempre) y verificación en una consulta nueva. Dentro del ensayo, como Carlos (admin del módulo) en
// Essentia: alta de proveedor, compra, recepción con diferencias, entrada directa y precio; se cuentan las entradas que
// generan. También comprueba que las entradas existentes siguen cumpliendo las restricciones nuevas.
// No aplica nada. Uso: npx tsx scripts/franquiciatarios/ensayo-109.ts
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { leerEnvLocal } from '../zoho/cliente';

const VERSION = '20261209000109';
const ARCHIVO = `supabase/migrations/${VERSION}_franquiciatarios_compras_proveedores.sql`;
const CARLOS = '63e994a6-5cbc-4605-b0d0-78bde4264890';
const ESSENTIA = 514;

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
  if (!r.ok) throw new Error(JSON.stringify(j).slice(0, 6000));
  return j as Record<string, unknown>[];
};

const migracion = readFileSync(ARCHIVO, 'utf8');
const sha = createHash('sha256').update(migracion).digest('hex');

const [previo] = await sql(`select
  (select max(version) from supabase_migrations.schema_migrations) ultima,
  (select count(*)::int from supabase_migrations.schema_migrations where version = '${VERSION}') registrada,
  to_regclass('public.franq_compras') is not null tabla,
  (select count(*)::int from public.franq_entradas) entradas`);
if (previo.ultima !== '20261209000108' || previo.registrada || previo.tabla)
  throw new Error(`Estado previo inesperado: ${JSON.stringify(previo)}`);

let dentro: unknown = null;
try {
  await sql(`begin;
${migracion}
do $ensayo$
declare v jsonb; v_prov bigint; v_compra bigint; v_directa bigint; v_insumo bigint; l1 bigint;
begin
  perform set_config('request.jwt.claims', jsonb_build_object('sub', '${CARLOS}', 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', '${CARLOS}', true);
  execute 'set local role authenticated';
  select id into v_insumo from public.franq_insumos where company_id = ${ESSENTIA} and activo order by orden limit 1;
  v_prov := public.franq_proveedor_guardar(${ESSENTIA}, null, 'Proveedor de ensayo', null, null, null, null, true);
  v_compra := public.franq_compra_crear(${ESSENTIA}, v_prov, null, null,
    jsonb_build_array(jsonb_build_object('insumo', v_insumo, 'cantidad', 5, 'precio', 10),
                      jsonb_build_object('descripcion', 'Bolsas', 'unidad', 'paquete', 'cantidad', 2, 'precio', 45)),
    'ensayo');
  select id into l1 from public.franq_compra_lineas where compra_id = v_compra order by orden limit 1;
  perform public.franq_recibir_compra(${ESSENTIA}, v_compra,
    (select jsonb_agg(jsonb_build_object('linea', id, 'recibido', case when id = l1 then 4 else cantidad end))
     from public.franq_compra_lineas where compra_id = v_compra), 'Falto 1', null, 'ensayo');
  v_directa := public.franq_entrada_directa(${ESSENTIA}, v_prov,
    jsonb_build_array(jsonb_build_object('insumo', v_insumo, 'cantidad', 3)), null, null, 'ensayo');
  perform public.franq_compra_precio(${ESSENTIA},
    (select id from public.franq_compra_lineas where compra_id = v_directa limit 1), 12);
  execute 'reset role';
  select jsonb_build_object(
    'tablas_con_rls', (select count(*) from pg_class where relname in ('franq_proveedores', 'franq_compras',
      'franq_compra_lineas', 'franq_compra_precios', 'franq_compra_cancelaciones', 'franq_compra_recepciones',
      'franq_compra_recibido') and relrowsecurity),
    'politicas', (select count(*) from pg_policies where tablename like 'franq_compra%' or tablename = 'franq_proveedores'),
    'recepcion_completa', (select completo from public.franq_compra_recepciones where compra_id = v_compra),
    'entradas_compra', (select count(*) from public.franq_entradas where origen = 'compra'),
    'entradas_previas_ok', (select count(*) from public.franq_entradas where origen <> 'compra'),
    'precio_completado', (select precio from public.franq_compra_precios order by id desc limit 1),
    'insumo_essentia', v_insumo is not null)
  into v;
  raise exception 'ENSAYO_OK %', v;
end $ensayo$;`);
  throw new Error('El ensayo no terminó con ENSAYO_OK: revisar (la transacción pudo no abortarse).');
} catch (e) {
  const m = /ENSAYO_OK (\{.*?\})(?:\\n|\s*CONTEXT|"\})/.exec(
    String((e as Error).message).replace(/\\"/g, '"'),
  );
  if (!m) throw e;
  dentro = JSON.parse(m[1]);
} finally {
  await sql('rollback').catch(() => {});
}

const [despues] = await sql(`select
  (select count(*)::int from supabase_migrations.schema_migrations where version = '${VERSION}') registrada,
  to_regclass('public.franq_compras') is not null tabla,
  (select count(*)::int from public.franq_entradas) entradas`);

console.log(JSON.stringify({ archivo: ARCHIVO, sha256: sha, previo, dentro, despues }, null, 1));
