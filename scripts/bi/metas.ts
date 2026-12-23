import { readFile } from 'node:fs/promises';
import { createClient } from '@supabase/supabase-js';
import { leerEnvLocal } from '../zoho/cliente';
import { exportarAnalytics } from '../../lib/bi/zoho-analytics';
import { TABLA_METAS } from '../../lib/bi/metas-sincronizar';
import {
  cruzarTiendas,
  decodificar,
  leerCsv,
  leerMetas,
  leerPuntoEquilibrio,
  type MetaMensual,
  type PuntoEquilibrio,
} from '../../lib/bi/metas';

/**
 * Metas y punto de equilibrio del BI (F5). Sin --aplicar solo muestra lo que haría (no escribe nada).
 *
 *   npx.cmd tsx --conditions=react-server scripts/bi/metas.ts metas [--csv archivo.csv] [--mes AAAA-MM] [--aplicar]
 *     Lee «Metas Mensuales 2026 (Ventas Tickets TP)» de Zoho Analytics (o el CSV con las mismas columnas), cruza la
 *     sucursal por nombre con bi_tiendas, guarda bi_metas y reparte cada mes por día (bi_recalcular_metas).
 *   npx.cmd tsx --conditions=react-server scripts/bi/metas.ts pe --csv archivo.csv [--aplicar]
 *     CSV con columnas tienda, mes (AAAA-MM) y pe (pesos). Guarda bi_punto_equilibrio.
 *   npx.cmd tsx --conditions=react-server scripts/bi/metas.ts recalcular --mes 2026-11 [--aplicar]
 *     Vuelve a repartir un mes (después de recargar historia del POS, por ejemplo).
 *
 * Zoho: solo lectura (export por SQL), con el token de Analytics. Nunca imprime tokens.
 */
const args = process.argv.slice(2);
const accion = args[0];
const opcion = (n: string) => (args.includes(n) ? args[args.indexOf(n) + 1] : undefined);
const aplicar = args.includes('--aplicar');

const env = await leerEnvLocal();
const db = createClient(env.get('NEXT_PUBLIC_SUPABASE_URL')!, env.get('SUPABASE_SECRET_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

async function tiendas() {
  const r = await db.from('bi_tiendas').select('company_id, nombre').order('company_id');
  if (r.error) throw r.error;
  return r.data as { company_id: number; nombre: string }[];
}

async function recalcular(meses: string[]) {
  for (const mes of [...new Set(meses)].sort()) {
    if (!aplicar) {
      console.log(`  (prueba) repartiría ${mes.slice(0, 7)} por día`);
      continue;
    }
    const r = await db.rpc('bi_recalcular_metas', { p_mes: mes });
    if (r.error) throw r.error;
    console.log(`  ${mes.slice(0, 7)}: ${r.data} días de tienda con meta`);
  }
}

function resumen<T extends { mes: string }>(filas: T[], sinTienda: string[]) {
  const porMes = new Map<string, number>();
  for (const f of filas) porMes.set(f.mes, (porMes.get(f.mes) ?? 0) + 1);
  for (const [mes, n] of [...porMes].sort()) console.log(`  ${mes.slice(0, 7)}: ${n} tiendas`);
  if (sinTienda.length) console.log(`  Sin tienda en bi_tiendas (no se cargan): ${sinTienda.join(', ')}`);
}

async function cargarMetas() {
  const texto = opcion('--csv')
    ? decodificar(await readFile(opcion('--csv')!))
    : await exportarAnalytics(`select * from "${TABLA_METAS}"`, (k) => env.get(k));
  // --mes AAAA-MM: solo ese mes (no reescribe ni vuelve a repartir los meses ya cargados).
  const soloMes = opcion('--mes');
  if (soloMes && !/^\d{4}-\d{2}$/.test(soloMes)) throw new Error('--mes va como AAAA-MM');
  const metas = leerMetas(leerCsv(texto)).filter((m) => !soloMes || m.mes.startsWith(soloMes));
  // Zoho a veces entrega un export vacío: nunca se toma como «sin metas».
  if (metas.length === 0)
    throw new Error('El archivo de metas llegó vacío; no se guardó nada. Vuelve a intentarlo.');
  const { cruzadas, sinTienda } = cruzarTiendas<MetaMensual>(metas, await tiendas());
  console.log(`Metas: ${metas.length} filas, ${cruzadas.length} con tienda.`);
  resumen(cruzadas, sinTienda);
  const filas = cruzadas.map((m) => ({
    company_id: m.companyId,
    mes: m.mes,
    venta_cent: m.ventaCent,
    tickets: m.tickets,
    ticket_promedio_cent: m.ticketPromedioCent,
    fecha_apertura: m.fechaApertura,
    actualizado_en: new Date().toISOString(),
  }));
  if (aplicar) {
    const r = await db.from('bi_metas').upsert(filas, { onConflict: 'company_id,mes' });
    if (r.error) throw r.error;
    console.log(`Guardadas ${filas.length} metas.`);
  } else console.log('(prueba) No se guardó nada. Agrega --aplicar para guardar.');
  await recalcular(cruzadas.map((m) => m.mes));
}

async function cargarPe() {
  const archivo = opcion('--csv');
  if (!archivo) throw new Error('Falta --csv (columnas tienda, mes AAAA-MM y pe)');
  const pe = leerPuntoEquilibrio(leerCsv(decodificar(await readFile(archivo))));
  if (pe.length === 0) throw new Error('El CSV de P.E. no trae filas; no se guardó nada.');
  const { cruzadas, sinTienda } = cruzarTiendas<PuntoEquilibrio>(pe, await tiendas());
  console.log(`P.E.: ${pe.length} filas, ${cruzadas.length} con tienda.`);
  resumen(cruzadas, sinTienda);
  if (!aplicar) return console.log('(prueba) No se guardó nada. Agrega --aplicar para guardar.');
  const r = await db.from('bi_punto_equilibrio').upsert(
    cruzadas.map((p) => ({
      company_id: p.companyId,
      mes: p.mes,
      pe_cent: p.peCent,
      actualizado_en: new Date().toISOString(),
    })),
    { onConflict: 'company_id,mes' },
  );
  if (r.error) throw r.error;
  console.log(`Guardados ${cruzadas.length} P.E.`);
}

if (accion === 'metas') await cargarMetas();
else if (accion === 'pe') await cargarPe();
else if (accion === 'recalcular') {
  const mes = opcion('--mes');
  if (!mes || !/^\d{4}-\d{2}$/.test(mes)) throw new Error('Falta --mes AAAA-MM');
  await recalcular([`${mes}-01`]);
} else {
  console.log('Uso: scripts/bi/metas.ts metas|pe|recalcular … [--aplicar]');
  process.exitCode = 1;
}
