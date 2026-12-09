// Control previo de la migración 111 (antes 110; renombrada por choque con oc_lineas_facturada) (categoría y costos de la lista de insumos) por la API de administración, como
// ensayo-109.ts: estado previo, ensayo del archivo EXACTO dentro de BEGIN con una excepción a propósito al final
// (aborta siempre) y verificación en una consulta nueva. Dentro del ensayo, como Carlos en Essentia: alta con
// categoría, edición de categoría y captura de costo; los insumos existentes siguen cumpliendo el origen.
// No aplica nada. Uso: npx tsx scripts/franquiciatarios/ensayo-109.ts
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { leerEnvLocal } from '../zoho/cliente';

const VERSION = '20261209000111';
const ARCHIVO = `supabase/migrations/${VERSION}_franquiciatarios_inventario_categorias_costos.sql`;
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
  to_regclass('public.franq_insumo_costos') is not null tabla,
  (select count(*)::int from public.franq_insumos) entradas`);
// La 109 (PR #264) puede no estar aplicada todavía: la 110 no depende de ella.
if (
  !['20261209000108', '20261209000109'].includes(String(previo.ultima)) ||
  previo.registrada ||
  previo.tabla
)
  throw new Error(`Estado previo inesperado: ${JSON.stringify(previo)}`);

let dentro: unknown = null;
try {
  await sql(`begin;
${migracion}
do $ensayo$
declare v jsonb; v_id bigint; v_ins bigint;
begin
  perform set_config('request.jwt.claims', jsonb_build_object('sub', '${CARLOS}', 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', '${CARLOS}', true);
  execute 'set local role authenticated';
  select id into v_ins from public.franq_insumos where company_id = ${ESSENTIA} and activo order by orden limit 1;
  v_id := public.franq_insumo_guardar(${ESSENTIA}, null, 'Insumo de ensayo', 'kg', 999, true, 'perecederos');
  perform public.franq_insumo_guardar(${ESSENTIA}, v_ins, (select nombre from public.franq_insumos where id = v_ins),
    (select unidad from public.franq_insumos where id = v_ins), null, true, 'cafe');
  perform public.franq_insumo_costo_guardar(${ESSENTIA}, v_id, 123.45);
  execute 'reset role';
  select jsonb_build_object(
    'categoria_nueva', (select categoria from public.franq_insumos where id = v_id),
    'categoria_editada', (select categoria from public.franq_insumos where id = v_ins),
    'costos', (select count(*) from public.franq_insumo_costos),
    'rls', (select relrowsecurity from pg_class where relname = 'franq_insumo_costos'),
    'politicas', (select count(*) from pg_policies where tablename = 'franq_insumo_costos'),
    'insumos_previos_ok', (select count(*) from public.franq_insumos where origen in ('sugerido', 'manual')))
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
  to_regclass('public.franq_insumo_costos') is not null tabla,
  (select count(*)::int from public.franq_insumos) entradas`);

console.log(JSON.stringify({ archivo: ARCHIVO, sha256: sha, previo, dentro, despues }, null, 1));
