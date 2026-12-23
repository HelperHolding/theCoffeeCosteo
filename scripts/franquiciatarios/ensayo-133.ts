// Ensayo de la migración 133 (traspasos entre sucursales de GDL) en producción, dentro de BEGIN…ROLLBACK: la gerencia
// de Essentia (514) envía 3 artículos a Rubén Darío (532), Rubén Darío recibe con una diferencia y Essentia marca que
// regresó. Reporta la regla, los renglones, los costos, las altas y las entradas de las dos sucursales. No deja nada.
// Uso: npx tsx scripts/franquiciatarios/ensayo-133.ts
import { readFileSync } from 'node:fs';
import { leerEnvLocal } from '../zoho/cliente';

const migracion = readFileSync('supabase/migrations/20261221000133_franquiciatarios_traspasos.sql', 'utf8');
const env = await leerEnvLocal();
const ref = new URL(env.get('NEXT_PUBLIC_SUPABASE_URL')!).hostname.split('.')[0];
const como = (company: number) => `reset role;
select set_config('request.jwt.claims', json_build_object('sub', m.user_id, 'role', 'authenticated')::text, true)
from franq_miembros m where m.company_id = ${company} and m.activo and m.rol in ('gerente', 'franquiciatario')
order by m.rol desc limit 1;
set local role authenticated;`;
const r = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
  method: 'POST',
  headers: {
    Authorization: `Bearer ${env.get('SUPABASE_ACCESS_TOKEN')}`,
    'Content-Type': 'application/json',
  },
  body: JSON.stringify({
    query: `begin;
${migracion}
${como(514)}
select public.franq_traspaso_enviar(514, 532, (
  select jsonb_agg(jsonb_build_object('insumo', x.id, 'cantidad', 1))
  from (select id from franq_insumos where company_id = 514 and activo order by (insumo_id is null), orden, id limit 3) x),
  'ensayo 133', gen_random_uuid(), 'ensayo 133');
${como(532)}
select public.franq_traspaso_recibir(532, t.id, (
  select jsonb_agg(jsonb_build_object('linea', l.id, 'recibido', case when l.orden = 1 then 0 else l.cantidad_destino end))
  from franq_traspaso_lineas l where l.traspaso_id = t.id), 'ensayo: no llegó el primero', null, 'ensayo 133')
from franq_traspasos t where t.dispositivo = 'ensayo 133';
${como(514)}
select public.franq_traspaso_resolver(514, l.id, 'regreso', 'ensayo', 'ensayo 133')
from franq_traspaso_lineas l join franq_traspasos t on t.id = l.traspaso_id
where t.dispositivo = 'ensayo 133' and l.orden = 1;
reset role;
select json_build_object(
  'grupo_gdl', (select array_agg(company_id order by company_id) from franq_traspaso_grupos),
  'renglones', (select json_agg(json_build_object('orden', l.orden, 'nombre', l.nombre, 'unidad', l.unidad,
                  'destino', l.nombre_destino, 'unidad_destino', l.unidad_destino, 'factor', l.factor,
                  'alta', l.alta_destino, 'costo', k.costo_unitario, 'fuente', k.fuente) order by l.orden)
                from franq_traspaso_lineas l join franq_traspasos t on t.id = l.traspaso_id
                join franq_traspaso_costos k on k.linea_id = l.id where t.dispositivo = 'ensayo 133'),
  'recepcion', (select json_build_object('completo', r.completo, 'nombre', r.nombre)
                from franq_traspaso_recepciones r join franq_traspasos t on t.id = r.traspaso_id
                where t.dispositivo = 'ensayo 133'),
  'entradas', (select json_agg(json_build_object('company', e.company_id, 'cantidad', e.cantidad, 'nota', e.nota))
               from franq_entradas e join franq_traspasos t on t.id = e.traspaso_id where t.dispositivo = 'ensayo 133'),
  'altas_532', (select count(*) from franq_insumos where company_id = 532 and origen = 'traspaso'),
  'entradas_previas_ok', (select count(*) from franq_entradas where origen <> 'traspaso')
) resultado;
rollback;`,
  }),
});
console.log(r.status, JSON.stringify(await r.json(), null, 1));
