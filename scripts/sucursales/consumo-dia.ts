import { createClient } from '@supabase/supabase-js';
import { leerEnvLocal } from '../zoho/cliente';
import { sucursalesConfiguradas } from '../../lib/sucursales/config';
import { esSucursalDeTablero } from '../../lib/sucursales/alcance';
import { reponerConsumoDias } from '../../lib/sucursales/corte-servidor';
import { diasEntre, sumarDias } from '../../lib/sucursales/tiempo';

/**
 * Consumo por día de las sucursales con tablero de ciudad (migración 128): repone días ya cerrados con la MISMA lectura
 * y cálculo que el corte, de 7 en 7. Volver a correrlo reemplaza esos días. Desde que se despliega, el corte de Vercel
 * guarda cada día solo; esto es para el historial. Escribe en la base de NEXT_PUBLIC_SUPABASE_URL con
 * SUPABASE_SECRET_KEY de .env.local: solo con OK de Carlos.
 *
 *   npx.cmd tsx --conditions=react-server scripts/sucursales/consumo-dia.ts --desde 2026-10-01 --hasta 2026-12-15
 *     [--companias 513,384]
 */
const args = process.argv.slice(2);
const opcion = (n: string) => (args.includes(n) ? args[args.indexOf(n) + 1] : undefined);
const desde = opcion('--desde') ?? '';
const hasta = opcion('--hasta') ?? '';
if (!/^\d{4}-\d{2}-\d{2}$/.test(desde) || !/^\d{4}-\d{2}-\d{2}$/.test(hasta) || desde > hasta)
  throw new Error('Faltan --desde y --hasta (AAAA-MM-DD)');
const ids = (opcion('--companias') ?? '').split(',').filter(Boolean).map(Number);
const sucursales = sucursalesConfiguradas
  .filter(esSucursalDeTablero)
  .filter((s) => !ids.length || ids.includes(s.companyId));
if (!sucursales.length) throw new Error('Ninguna sucursal con tablero de ciudad coincide con --companias');

const env = await leerEnvLocal();
process.env.THECOFFEE_API_TOKEN = env.get('THECOFFEE_API_TOKEN');
const db = createClient(env.get('NEXT_PUBLIC_SUPABASE_URL')!, env.get('SUPABASE_SECRET_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const n = diasEntre(desde, hasta) + 1;
let total = 0;
const pendientes = new Set<string>();
for (let i = 0; i < n; i += 7) {
  const fechas = Array.from({ length: Math.min(7, n - i) }, (_, j) => sumarDias(desde, i + j));
  const r = await reponerConsumoDias(db, { fechas, sucursales });
  total += r.guardados;
  for (const f of [...r.fallidos, ...r.incompletos]) pendientes.add(`${f.companyId} ${f.fecha}`);
  console.log(
    `${fechas[0]}…${fechas.at(-1)}: ${r.guardados} días guardados de ${sucursales.length} sucursales en ${Math.round(r.ms / 1000)} s` +
      (r.incompletos.length
        ? `; incompletos: ${r.incompletos.map((f) => `${f.companyId} ${f.fecha}`).join(', ')}`
        : '') +
      (r.fallidos.length
        ? `; sin guardar: ${r.fallidos.map((f) => `${f.companyId} ${f.fecha} (${f.motivo})`).join(', ')}`
        : ''),
  );
}
console.log(
  `\nTotal: ${total} días guardados.${pendientes.size ? ` Por repetir: ${[...pendientes].join(', ')}` : ''}`,
);
