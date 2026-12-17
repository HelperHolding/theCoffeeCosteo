// Alta de las cuentas de Franquiciatarios de UNA sucursal por invitación (pedido de Carlos, 2026-12-17: Plaza Sania).
// Cada persona recibe la invitación de Supabase Auth (plantilla en español, sale de notificaciones@) y elige su propia
// contraseña: el script no crea ni guarda contraseñas. Las reglas y candados están en cuentas-plan.ts.
//
// Las personas (nombre y correo son datos personales) NO van en el repositorio: se leen de un JSON local, fuera del
// repo, con la forma [{ "nombre": "…", "correo": "…" | null, "rol": "franquiciatario" | "gerente" | "barista" }].
// La cuenta de baristas es una sola, compartida, y su correo tiene que recibir la invitación.
//
//   npx tsx scripts/franquiciatarios/invitar-cuentas.ts <personas.json> --company 808            → solo muestra el plan
//   npx tsx scripts/franquiciatarios/invitar-cuentas.ts <personas.json> --company 808 --aplicar  → invita y da accesos
//
// La sucursal tiene que estar en lib/sucursales/config.ts de ESTE checkout y, para que la cuenta vea algo al entrar,
// también en producción (merge del PR de su alta). Se invita a lo más 10 por corrida (Auth manda 30 correos por hora).
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { configDe } from '../../lib/sucursales/config';
import { revisarSitio } from '../crm/sitio-auth';
import { leerEnvLocal } from '../zoho/cliente';
import {
  normalizarCorreo,
  perfilDeRol,
  planearCuentas,
  validarPersonas,
  type CuentaExistente,
  type PersonaCuenta,
} from './cuentas-plan';

const args = process.argv.slice(2);
const archivo = args.find((a, i) => !a.startsWith('--') && args[i - 1] !== '--company');
const company = Number(args[args.indexOf('--company') + 1]);
const aplicar = args.includes('--aplicar');
if (!archivo) throw new Error('Pasa la ruta del JSON de personas (fuera del repositorio).');
if (!args.includes('--company') || !Number.isInteger(company)) throw new Error('Falta --company <id>.');
const cfg = configDe(company);
if (!cfg) throw new Error(`La sucursal ${company} no está en lib/sucursales/config.ts de este checkout.`);
const MAX_INVITACIONES = 10;

const personas = JSON.parse(readFileSync(archivo, 'utf8')) as PersonaCuenta[];
validarPersonas(personas);

const env = await leerEnvLocal();
const url = env.get('NEXT_PUBLIC_SUPABASE_URL')!;
const ref = new URL(url).hostname.split('.')[0];
const admin = {
  Authorization: `Bearer ${env.get('SUPABASE_ACCESS_TOKEN')}`,
  'Content-Type': 'application/json',
};
const sql = async <T = Record<string, unknown>>(query: string): Promise<T[]> => {
  const r = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
    method: 'POST',
    headers: admin,
    body: JSON.stringify({ query }),
  });
  const j = await r.json();
  if (!r.ok) throw new Error(JSON.stringify(j).slice(0, 500));
  return j as T[];
};
const lit = (v: string) => `'${v.replace(/'/g, "''")}'`;

// Lo que ya existe para esos correos (cuenta, perfil, módulos y membresías), sin imprimir correos.
const correos = personas.filter((p) => p.correo).map((p) => normalizarCorreo(p.correo!));
const filas = correos.length
  ? await sql<{
      correo: string;
      user_id: string;
      perfil: string | null;
      nombre: string | null;
      activo: boolean | null;
      entro: boolean;
      modulos: { modulo: string; nivel: string }[] | null;
      membresias: { companyId: number; rol: string; activo: boolean }[] | null;
    }>(`select lower(u.email) correo, u.id user_id, p.rol perfil, p.nombre, p.activo,
      u.last_sign_in_at is not null entro,
      (select jsonb_agg(jsonb_build_object('modulo', m.modulo, 'nivel', m.nivel))
         from public.perfil_modulos m where m.user_id = u.id) modulos,
      (select jsonb_agg(jsonb_build_object('companyId', f.company_id, 'rol', f.rol, 'activo', f.activo))
         from public.franq_miembros f where f.user_id = u.id) membresias
    from auth.users u left join public.perfiles p on p.user_id = u.id
    where lower(u.email) in (${correos.map(lit).join(', ')})`)
  : [];
const existentes = new Map<string, CuentaExistente>(
  filas.map((f) => [
    f.correo,
    {
      userId: f.user_id,
      perfil: f.perfil,
      nombre: f.nombre,
      activo: f.activo,
      entro: f.entro,
      modulos: f.modulos ?? [],
      membresias: f.membresias ?? [],
    },
  ]),
);

const plan = planearCuentas(company, personas, existentes);
const invitaciones = plan.filter((p) => p.accion === 'invitar').length;

console.log(`Sucursal ${company} · ${cfg.nombre} · ${aplicar ? 'APLICAR' : 'solo plan'}`);
console.table(
  plan.map((p) => ({ nombre: p.persona.nombre, rol: p.persona.rol, accion: p.accion, motivo: p.motivo })),
);
if (plan.some((p) => p.persona.rol === 'barista' && (p.accion === 'invitar' || p.accion === 'dar-acceso')))
  console.log(
    'Ojo: la cuenta de baristas no registra nada hasta que el franquiciatario o el gerente den de alta los nombres en «Baristas».',
  );
if (invitaciones > MAX_INVITACIONES)
  throw new Error(`Son ${invitaciones} invitaciones; el límite por corrida es ${MAX_INVITACIONES}.`);
if (!aplicar) process.exit(0);

// La sucursal tiene que estar ya en main (= producción): si no, la cuenta entraría a una pantalla vacía.
execFileSync('git', ['fetch', '-q', 'origin', 'main'], { stdio: 'inherit' });
const enMain = execFileSync('git', ['show', 'origin/main:lib/sucursales/config.ts'], { encoding: 'utf8' });
if (!new RegExp(`\\(\\s*${company}\\s*,`).test(enMain))
  throw new Error(
    `La sucursal ${company} todavía no está en main (producción); primero el merge de su alta.`,
  );

// Sin la Site URL correcta los enlaces de la invitación no abren el portal.
if (invitaciones) {
  const auth = await fetch(`https://api.supabase.com/v1/projects/${ref}/config/auth`, { headers: admin });
  if (!auth.ok) throw new Error(`No se pudo leer la configuración de Auth: HTTP ${auth.status}`);
  revisarSitio(((await auth.json()) as { site_url?: string }).site_url);
}
// La llave de servicio se pide a la API de administración en cada corrida y no se guarda ni se imprime.
let servicio: string | undefined;
if (invitaciones) {
  const r = await fetch(`https://api.supabase.com/v1/projects/${ref}/api-keys?reveal=true`, {
    headers: admin,
  });
  if (!r.ok) throw new Error(`No se pudieron leer las llaves del proyecto: HTTP ${r.status}`);
  const llaves = (await r.json()) as { name: string; api_key: string }[];
  servicio = llaves.find((k) => k.name === 'service_role')?.api_key;
  if (!servicio) throw new Error('No se encontró la llave de servicio del proyecto.');
}

const hecho: Record<string, string>[] = [];
for (const paso of plan) {
  if (paso.accion !== 'invitar' && paso.accion !== 'dar-acceso') continue;
  const p = paso.persona;
  let id = paso.userId;
  if (paso.accion === 'invitar') {
    const r = await fetch(`${url}/auth/v1/invite`, {
      method: 'POST',
      headers: { apikey: servicio!, Authorization: `Bearer ${servicio}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: normalizarCorreo(p.correo!), data: { nombre: p.nombre } }),
    });
    const j = await r.json();
    if (!r.ok)
      throw new Error(`Invitación a ${p.nombre}: HTTP ${r.status} ${JSON.stringify(j).slice(0, 200)}`);
    id = j.id as string;
  }
  // Perfil, módulo y membresía en una transacción; nada se sobrescribe (los candados ya revisaron lo existente).
  // Si falla después de invitar, volver a correr: la cuenta sale como «dar-acceso» y la invitación ya salió.
  await sql(`begin;
insert into public.perfiles (user_id, nombre, rol, activo)
  values (${lit(id!)}, ${lit(p.nombre.trim())}, ${lit(perfilDeRol(p.rol))}, true)
  on conflict (user_id) do nothing;
insert into public.perfil_modulos (user_id, modulo, nivel) values (${lit(id!)}, 'franquiciatarios', 'lectura')
  on conflict (user_id, modulo) do nothing;
insert into public.franq_miembros (user_id, company_id, rol, activo) values (${lit(id!)}, ${company}, ${lit(p.rol)}, true)
  on conflict (user_id, company_id) do nothing;
commit;`).catch((e: Error) => {
    throw new Error(
      `Accesos de ${p.nombre}${paso.accion === 'invitar' ? ' (la invitación YA salió)' : ''}: ${e.message}. ` +
        'Vuelve a correr el script para terminar.',
    );
  });
  hecho.push({
    nombre: p.nombre,
    rol: p.rol,
    estado: paso.accion === 'invitar' ? 'invitado' : 'acceso dado',
  });
}
console.table(hecho);

// Cómo quedó la sucursal (sin correos).
console.table(
  await sql(`select p.nombre, f.rol, p.rol perfil, f.activo,
      (select array_agg(m.modulo || ':' || m.nivel) from public.perfil_modulos m where m.user_id = p.user_id) modulos,
      (select count(*) from public.franq_miembros x where x.user_id = p.user_id and x.activo)::int sucursales,
      u.invited_at is not null invitado, u.last_sign_in_at is not null entro
    from public.franq_miembros f join public.perfiles p using (user_id) join auth.users u on u.id = p.user_id
    where f.company_id = ${company} order by f.rol, p.nombre`),
);
