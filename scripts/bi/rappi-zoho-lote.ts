import { readFile } from 'node:fs/promises';
import { createClient } from '@supabase/supabase-js';
import { leerEnvLocal } from '../zoho/cliente';
import {
  aHorasTienda,
  leerFilasRappiZoho,
  lineasRappiZoho,
  ZONA_ZOHO,
  type FilaRappiZoho,
} from '../../lib/bi/rappi-zoho';
import { configDe } from '../../lib/sucursales/config';

/**
 * F3 · Rappi de Zoho por lotes (docs/bi/06-RAPPI-ZOHO.md): varias tiendas a la vez, con cotejo integrado.
 *
 *   --filas    PSV con el Store ID delante: storeId|fecha|hora|orden|codigo|producto|cantidad|neto|metodo
 *   --control  PSV con el total diario de Zoho: storeId|fecha|pedidos|neto|productos (solo Rappi)
 *
 * Solo toca los días que el BI ya tiene del POS (carga 'pos'), sin Rappi en el POS y antes del portal de la tienda:
 * los días sin carga 'pos' se saltan (el Rappi solo no es un día). Cada día se coteja contra el control (pedidos y
 * productos exactos, neto ±$1); si un día de una tienda no cuadra, esa tienda no se guarda. Sin --guardar no escribe.
 *
 *   npx.cmd tsx --conditions=react-server scripts/bi/rappi-zoho-lote.ts --filas <psv> --control <psv> \
 *     --desde 2026-05-01 --hasta 2026-05-31 [--companias 384,545] [--guardar]
 */
const args = process.argv.slice(2);
const opcion = (n: string) => (args.includes(n) ? args[args.indexOf(n) + 1] : undefined);
const archivoFilas = opcion('--filas');
const archivoControl = opcion('--control');
const desde = opcion('--desde') ?? '';
const hasta = opcion('--hasta') ?? '';
const soloCompanias = (opcion('--companias') ?? '').split(',').filter(Boolean).map(Number);
const guardar = args.includes('--guardar');
if (!archivoFilas || !archivoControl) throw new Error('Faltan --filas y --control');
if (!/^\d{4}-\d{2}-\d{2}$/.test(desde) || !/^\d{4}-\d{2}-\d{2}$/.test(hasta) || desde > hasta)
  throw new Error('Faltan --desde y --hasta (AAAA-MM-DD)');

const env = await leerEnvLocal();
const db = createClient(env.get('NEXT_PUBLIC_SUPABASE_URL')!, env.get('SUPABASE_SECRET_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

// Filas por Store ID (el resto del renglón lo valida leerFilasRappiZoho, con su número de renglón por tienda).
const textoPorTienda = new Map<number, string[]>();
for (const r of (await readFile(archivoFilas, 'utf8')).split(/\r?\n/)) {
  if (!r.trim()) continue;
  const i = r.indexOf('|');
  const s = Number(r.slice(0, i));
  if (!Number.isInteger(s) || s <= 0) throw new Error(`Store ID inválido en «${r.slice(0, 40)}»`);
  textoPorTienda.set(s, [...(textoPorTienda.get(s) ?? []), r.slice(i + 1)]);
}
const control = new Map<string, { pedidos: number; netoCent: number; productos: number }>();
for (const r of (await readFile(archivoControl, 'utf8')).split(/\r?\n/)) {
  if (!r.trim()) continue;
  const [s, f, o, v, u] = r.split('|');
  control.set(`${Number(s)}|${f}`, {
    pedidos: Number(o),
    netoCent: Math.round(Number(v) * 100),
    productos: Number(u),
  });
}

const tiendas = (await db.from('bi_tiendas').select('company_id,store_id,nombre')).data as {
  company_id: number;
  store_id: number;
  nombre: string;
}[];
const porStore = new Map(tiendas.map((t) => [t.store_id, t]));
const sinTienda = [...textoPorTienda.keys()].filter((s) => !porStore.has(s));
if (sinTienda.length)
  console.log(`Store ID de Zoho sin tienda en bi_tiendas (se saltan): ${sinTienda.join(', ')}`);

const cargas: { company_id: number; fecha: string; rappi_en_pos: boolean }[] = [];
for (let i = 0; ; i += 1000) {
  const r = await db
    .from('bi_cargas')
    .select('company_id,fecha,rappi_en_pos')
    .eq('fuente', 'pos')
    .gte('fecha', desde)
    .lte('fecha', hasta)
    .order('company_id')
    .order('fecha')
    .range(i, i + 999);
  if (r.error) throw new Error(`bi_cargas: ${r.error.message}`);
  cargas.push(...(r.data as typeof cargas));
  if (r.data!.length < 1000) break;
}

const leidoEn = new Date().toISOString();
const tot = { tiendas: 0, dias: 0, pedidos: 0, netoCent: 0, rechazadas: 0, saltados: 0, movidas: 0 };
for (const t of tiendas.sort((a, b) => a.nombre.localeCompare(b.nombre))) {
  if (soloCompanias.length && !soloCompanias.includes(t.company_id)) continue;
  const portal = await db
    .from('rappi_pedidos')
    .select('fecha_local')
    .eq('company_id', t.company_id)
    .order('fecha_local')
    .limit(1);
  if (portal.error) throw new Error(`rappi_pedidos: ${portal.error.message}`);
  const inicioPortal = (portal.data?.[0] as { fecha_local: string } | undefined)?.fecha_local ?? null;
  const dias = cargas
    .filter(
      (c) => c.company_id === t.company_id && !c.rappi_en_pos && !(inicioPortal && c.fecha >= inicioPortal),
    )
    .map((c) => c.fecha);
  const objetivo = new Set(dias);
  const filasZoho: FilaRappiZoho[] = leerFilasRappiZoho((textoPorTienda.get(t.store_id) ?? []).join('\n'));
  const fuera = filasZoho.filter((f) => f.fecha < desde || f.fecha > hasta);
  if (fuera.length)
    throw new Error(`${t.nombre}: ${fuera.length} filas fuera del periodo (p. ej. ${fuera[0].fecha})`);

  // Cotejo de la extracción contra el control, por día de Zoho (hora del centro), en TODOS los días del archivo.
  const diasZoho = new Set(filasZoho.map((f) => f.fecha));
  for (const k of control.keys())
    if (k.startsWith(`${t.store_id}|`)) diasZoho.add(k.slice(k.indexOf('|') + 1));
  const porDia = [...diasZoho].sort().map((fecha) => {
    const lineas = lineasRappiZoho(filasZoho.filter((f) => f.fecha === fecha));
    const pedidos = new Set(lineas.map((l) => l.pedido)).size;
    const netoCent = lineas.reduce((a, l) => a + l.importe_neto_cent, 0);
    const c = control.get(`${t.store_id}|${fecha}`) ?? { pedidos: 0, netoCent: 0, productos: 0 };
    const cuadra =
      c.pedidos === pedidos && c.productos === lineas.length && Math.abs(c.netoCent - netoCent) <= 100;
    return { fecha, lineas, pedidos, netoCent, c, cuadra };
  });
  const malos = porDia.filter((d) => !d.cuadra);
  if (malos.length) {
    tot.rechazadas++;
    console.log(
      `✗ ${t.nombre} (${t.company_id}): ${malos.length} días no cuadran; no se guarda. ` +
        malos
          .slice(0, 3)
          .map(
            (d) =>
              `${d.fecha} BI ${d.pedidos}/${d.lineas.length}/$${d.netoCent / 100} Zoho ${d.c.pedidos}/${d.c.productos}/$${d.c.netoCent / 100}`,
          )
          .join('; '),
    );
    continue;
  }
  // Días de la tienda en su zona: las filas pasan de la hora del centro a la de la tienda antes de agruparse.
  const zona = configDe(t.company_id)?.zona ?? ZONA_ZOHO;
  const filas = aHorasTienda(filasZoho, zona);
  const movidas = filas.filter((f) => f.fecha < desde || f.fecha > hasta).length;
  const saltadas = new Set(filas.filter((f) => !objetivo.has(f.fecha)).map((f) => f.fecha));
  tot.saltados += saltadas.size;
  tot.movidas += movidas;
  const aGuardar = dias.map((fecha) => {
    const lineas = lineasRappiZoho(filas.filter((f) => f.fecha === fecha));
    return {
      fecha,
      lineas,
      pedidos: new Set(lineas.map((l) => l.pedido)).size,
      netoCent: lineas.reduce((a, l) => a + l.importe_neto_cent, 0),
    };
  });
  for (const d of aGuardar) {
    if (!guardar) continue;
    const r = await db.rpc('bi_guardar_dia', {
      p_fuente: 'zoho_rappi',
      p_company: t.company_id,
      p_fecha: d.fecha,
      p_completa: true,
      p_leido_en: leidoEn,
      p_lineas: d.lineas,
    });
    if (r.error) throw new Error(`${t.nombre} ${d.fecha}: ${r.error.message}`);
  }
  const pedidos = aGuardar.reduce((a, d) => a + d.pedidos, 0);
  const netoCent = aGuardar.reduce((a, d) => a + d.netoCent, 0);
  tot.tiendas++;
  tot.dias += aGuardar.length;
  tot.pedidos += pedidos;
  tot.netoCent += netoCent;
  console.log(
    `✓ ${t.nombre} (${t.company_id}, ${zona}): ${aGuardar.length} días, ${pedidos} pedidos, $${(netoCent / 100).toFixed(2)}` +
      `${saltadas.size ? `; ${saltadas.size} días de Zoho sin carga pos o con portal (saltados)` : ''}` +
      `${guardar ? ' · guardado' : ' · vista previa'}`,
  );
}
console.log(
  `Total ${desde}…${hasta}: ${tot.tiendas} tiendas, ${tot.dias} días, ${tot.pedidos} pedidos, ` +
    `$${(tot.netoCent / 100).toFixed(2)}; ${tot.rechazadas} tiendas rechazadas por cotejo; ` +
    `${tot.saltados} días de Zoho saltados; ${tot.movidas} filas que al pasar a la zona de la tienda caen fuera del periodo${guardar ? '' : ' (sin guardar)'}`,
);
