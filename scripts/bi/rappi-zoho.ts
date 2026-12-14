import { readFile } from 'node:fs/promises';
import { createClient } from '@supabase/supabase-js';
import { leerEnvLocal } from '../zoho/cliente';
import { aHorasTienda, leerFilasRappiZoho, lineasRappiZoho, ZONA_ZOHO } from '../../lib/bi/rappi-zoho';
import { configDe } from '../../lib/sucursales/config';
import { diasEntre, sumarDias } from '../../lib/sucursales/tiempo';

/**
 * F3 · Rappi de Zoho para UNA tienda (docs/bi/06-RAPPI-ZOHO.md). Lee el PSV extraído de «Looker Sucursales» y guarda
 * cada día del periodo con bi_guardar_dia(fuente 'zoho_rappi'): los días sin filas se guardan vacíos (cargados, sin
 * Rappi). Solo antes del portal de Rappi de la tienda: desde ese día el BI ignora el Rappi de Zoho (rappi_en_pos).
 *
 * Sin --guardar solo imprime los totales por día (vista previa). Con --guardar escribe en la base de .env.local.
 *
 *   npx.cmd tsx --conditions=react-server scripts/bi/rappi-zoho.ts --company 384 --archivo <psv> \
 *     --desde 2026-04-01 --hasta 2026-04-30 [--guardar]
 */
const args = process.argv.slice(2);
const opcion = (n: string) => (args.includes(n) ? args[args.indexOf(n) + 1] : undefined);
const company = Number(opcion('--company'));
const archivo = opcion('--archivo');
const desde = opcion('--desde') ?? '';
const hasta = opcion('--hasta') ?? '';
const guardar = args.includes('--guardar');
if (!Number.isInteger(company) || company <= 0) throw new Error('Falta --company');
if (!archivo) throw new Error('Falta --archivo');
if (!/^\d{4}-\d{2}-\d{2}$/.test(desde) || !/^\d{4}-\d{2}-\d{2}$/.test(hasta) || desde > hasta)
  throw new Error('Faltan --desde y --hasta (AAAA-MM-DD)');

const env = await leerEnvLocal();
const db = createClient(env.get('NEXT_PUBLIC_SUPABASE_URL')!, env.get('SUPABASE_SECRET_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

// Desde el primer pedido del portal, el BI ya trae el Rappi en la fuente 'pos' e ignora el de Zoho.
const portal = await db
  .from('rappi_pedidos')
  .select('fecha_local')
  .eq('company_id', company)
  .order('fecha_local')
  .limit(1);
if (portal.error) throw new Error(`rappi_pedidos: ${portal.error.message}`);
const inicioPortal = (portal.data?.[0] as { fecha_local: string } | undefined)?.fecha_local ?? null;
if (inicioPortal && hasta >= inicioPortal)
  throw new Error(
    `El portal de Rappi de ${company} empieza el ${inicioPortal}: usa --hasta antes de esa fecha.`,
  );

// «Date» de Zoho está en hora del centro: se pasa a la zona de la tienda antes de agrupar por día.
const zona = configDe(company)?.zona ?? ZONA_ZOHO;
const filas = aHorasTienda(leerFilasRappiZoho(await readFile(archivo, 'utf8')), zona);
const fuera = filas.filter((f) => f.fecha < desde || f.fecha > hasta);
if (fuera.length)
  throw new Error(
    `${fuera.length} filas fuera del periodo (p. ej. ${fuera[0].fecha}): revisa la extracción.`,
  );

const leidoEn = new Date().toISOString();
let tot = { pedidos: 0, lineas: 0, netoCent: 0 };
for (let i = 0; i <= diasEntre(desde, hasta); i++) {
  const fecha = sumarDias(desde, i);
  const lineas = lineasRappiZoho(filas.filter((f) => f.fecha === fecha));
  const pedidos = new Set(lineas.map((l) => l.pedido)).size;
  const netoCent = lineas.reduce((a, l) => a + l.importe_neto_cent, 0);
  tot = {
    pedidos: tot.pedidos + pedidos,
    lineas: tot.lineas + lineas.length,
    netoCent: tot.netoCent + netoCent,
  };
  let nota = 'vista previa';
  if (guardar) {
    const r = await db.rpc('bi_guardar_dia', {
      p_fuente: 'zoho_rappi',
      p_company: company,
      p_fecha: fecha,
      p_completa: true,
      p_leido_en: leidoEn,
      p_lineas: lineas,
    });
    if (r.error) throw new Error(`${fecha}: ${r.error.message}`);
    nota = `guardado (${r.data} líneas)`;
  }
  console.log(
    `${fecha}: ${pedidos} pedidos, ${lineas.length} líneas, $${(netoCent / 100).toFixed(2)} · ${nota}`,
  );
}
console.log(
  `Total ${company} ${desde}…${hasta}: ${tot.pedidos} pedidos, ${tot.lineas} líneas, $${(tot.netoCent / 100).toFixed(2)}${guardar ? '' : ' (sin guardar)'}`,
);
