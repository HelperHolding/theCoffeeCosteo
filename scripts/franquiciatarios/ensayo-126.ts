// Ensayo de la migración 126 (hora de captura de cada conteo) en producción: la corre dentro de BEGIN…ROLLBACK, prueba
// franq_contar con una hora válida y otra del futuro como un usuario de Essentia, y no deja nada.
// Uso: npx tsx scripts/franquiciatarios/ensayo-126.ts
import { readFileSync } from 'node:fs';
import { leerEnvLocal } from '../zoho/cliente';

const migracion = readFileSync('supabase/migrations/20261214000126_franquiciatarios_conteo_hora.sql', 'utf8');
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
-- Como un gestor de Essentia (514): conteo de dos insumos del conteo diario y del resto de la lista.
select set_config('request.jwt.claims', json_build_object('sub', m.user_id, 'role', 'authenticated')::text, true)
from franq_miembros m where m.company_id = 514 and m.rol in ('gerente', 'franquiciatario') limit 1;
set local role authenticated;
select public.franq_contar(514, 'apertura', (
  select jsonb_agg(jsonb_build_object('insumo', i.id, 'cantidad', 1,
    'contado_en', case when i.id = (select min(id) from franq_insumos where company_id = 514 and activo) then to_char(now() at time zone 'utc' - interval '1 minute', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
                       else '2999-01-01T00:00:00Z' end))
  from franq_insumos i where i.company_id = 514 and i.activo), null, 'ensayo 126') n;
reset role;
select count(*) filter (where contado_en < registrado_en) con_hora_previa,
       count(*) filter (where contado_en = registrado_en) con_hora_guardado,
       (select count(*) from franq_conteos where contado_en is null) anteriores_nulos
from franq_conteos where dispositivo = 'ensayo 126';
rollback;`,
  }),
});
console.log(r.status, JSON.stringify(await r.json()));
