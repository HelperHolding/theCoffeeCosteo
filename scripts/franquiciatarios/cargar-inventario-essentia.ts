// Carga el inventario de Essentia (Excel de la sucursal, conteo del domingo 2026-12-06) — pedido de Carlos, 2026-12-09:
// 1) La lista de insumos de la sucursal (franq_insumos) queda con los 136 artículos del inventario: los 19 que ya
//    estaban se actualizan en su lugar (conservan su liga a Costeo y su historia), «Leche Avena» genérica se da de baja
//    (el inventario trae la Califia) y el resto se da de alta con origen 'importado'. Unidad de conteo = la del Excel
//    (kg, litros, piezas) y su categoría.
// 2) El conteo del 2026-12-06 queda como conteo de APERTURA de ese día (base de Existencias), a nombre de Carlos.
// 3) El costo por unidad de conteo de cada artículo (franq_insumo_costos, fuente 'importado'; solo lo ve la gerencia).
// Fuente revisada: docs/franquiciatarios/datos/inventario-essentia-2026-12-06.csv (ligas a Costeo verificadas).
// Requiere la migración 110 aplicada. En seco por omisión; --aplicar escribe (con respaldo previo). No se aplica dos
// veces: si ya hay conteos del 2026-12-06 o costos importados, se detiene.
//   npx tsx scripts/franquiciatarios/cargar-inventario-essentia.ts [--aplicar]
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import { leerEnvLocal } from '../zoho/cliente';

const COMPANY = 514;
const DIA = '2026-12-06';
const CARLOS = '63e994a6-5cbc-4605-b0d0-78bde4264890';
const NOMBRE = 'Inventario de la sucursal (Excel)';
const CSV = 'docs/franquiciatarios/datos/inventario-essentia-2026-12-06.csv';
const aplicar = process.argv.includes('--aplicar');

type Renglon = {
  no: number;
  categoria: string;
  articulo: string;
  unidad_conteo: string;
  conteo: number;
  costo: number;
  costeo_id: string | null;
};
// CSV propio (sin comas dentro de campos salvo entre comillas): lectura mínima con comillas.
function leerCsv(texto: string): Record<string, string>[] {
  const filas: string[][] = [];
  let campo = '';
  let fila: string[] = [];
  let comillas = false;
  for (let i = 0; i < texto.length; i++) {
    const ch = texto[i];
    if (comillas) {
      if (ch === '"' && texto[i + 1] === '"') ((campo += '"'), i++);
      else if (ch === '"') comillas = false;
      else campo += ch;
    } else if (ch === '"') comillas = true;
    else if (ch === ',') (fila.push(campo), (campo = ''));
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && texto[i + 1] === '\n') i++;
      fila.push(campo);
      if (fila.some((x) => x !== '')) filas.push(fila);
      ((fila = []), (campo = ''));
    } else campo += ch;
  }
  if (campo || fila.length) (fila.push(campo), filas.push(fila));
  const [enc, ...resto] = filas;
  return resto.map((f) => Object.fromEntries(enc.map((k, j) => [k.replace(/^\uFEFF/, ''), f[j] ?? ''])));
}
const renglones: Renglon[] = leerCsv(readFileSync(CSV, 'utf8')).map((r) => ({
  no: Number(r.no),
  categoria: r.categoria,
  articulo: r.articulo,
  unidad_conteo: r.unidad_conteo,
  conteo: Number(r.conteo_2026_12_06),
  costo: Number(r.costo_por_unidad_conteo),
  costeo_id: r.costeo_id || null,
}));
if (renglones.length !== 136 || renglones.some((r) => !r.articulo || !(r.conteo >= 0) || !(r.costo >= 0)))
  throw new Error(`CSV inválido: ${renglones.length} renglones`);

const env = await leerEnvLocal();
const db = createClient(env.get('NEXT_PUBLIC_SUPABASE_URL')!, env.get('SUPABASE_SECRET_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const lista = await db.from('franq_insumos').select('*').eq('company_id', COMPANY).order('id');
if (lista.error) throw lista.error;
const migracion110 = await db.from('franq_insumos').select('categoria').limit(1);
const ya = await db
  .from('franq_conteos')
  .select('id', { count: 'exact', head: true })
  .eq('company_id', COMPANY)
  .eq('dia', DIA);
if (ya.error) throw ya.error;

// Plan: actualizar los que ya están (por liga a Costeo), dar de baja los que no vienen, dar de alta el resto.
const actuales = lista.data ?? [];
const porLiga = new Map(actuales.filter((f) => f.insumo_id).map((f) => [f.insumo_id as string, f]));
const actualizar = renglones.flatMap((r) => {
  const f = r.costeo_id ? porLiga.get(r.costeo_id) : undefined;
  return f ? [{ fila: f, r }] : [];
});
const usados = new Set(actualizar.map((x) => x.fila.id));
const baja = actuales.filter((f) => f.activo && !usados.has(f.id));
const alta = renglones.filter((r) => !actualizar.some((x) => x.r.no === r.no));

const resumen = {
  modo: aplicar ? 'APLICAR' : 'en seco',
  migracion110: !migracion110.error,
  conteosDelDia: ya.count ?? 0,
  listaActual: actuales.length,
  actualizar: actualizar.length,
  darDeBaja: baja.map((f) => f.nombre),
  alta: alta.length,
  ligadosEnAlta: alta.filter((r) => r.costeo_id).length,
  conteos: renglones.length,
  valor: Math.round(renglones.reduce((s, r) => s + r.conteo * r.costo, 0) * 100) / 100,
};
console.log(JSON.stringify(resumen, null, 1));
if (!aplicar) process.exit(0);
if (!resumen.migracion110) throw new Error('Falta la migración 110 (franq_insumos.categoria).');
if (resumen.conteosDelDia > 0) throw new Error(`Ya hay conteos del ${DIA}: no se vuelve a cargar.`);
const importados = await db
  .from('franq_insumo_costos')
  .select('id', { count: 'exact', head: true })
  .eq('company_id', COMPANY)
  .eq('fuente', 'importado');
if (importados.error) throw importados.error;
if ((importados.count ?? 0) > 0) throw new Error('Ya hay costos importados: no se vuelve a cargar.');

// Respaldo de la lista actual antes de escribir.
const carpeta = 'C:/Users/carlo/Respaldos/thecoffee-supabase';
mkdirSync(carpeta, { recursive: true });
const respaldo = `${carpeta}/${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}-franq-insumos-essentia-antes.json`;
writeFileSync(respaldo, JSON.stringify(actuales));
console.log(`Respaldo: ${respaldo}`);

const ahora = new Date().toISOString();
// 1) Bajas primero (libera nombres) y actualizaciones en su lugar.
for (const f of baja) {
  const r = await db
    .from('franq_insumos')
    .update({ activo: false, actualizado_por: CARLOS, actualizado_en: ahora })
    .eq('id', f.id);
  if (r.error) throw r.error;
}
for (const { fila, r } of actualizar) {
  const u = await db
    .from('franq_insumos')
    .update({
      nombre: r.articulo,
      unidad: r.unidad_conteo,
      categoria: r.categoria,
      orden: r.no,
      activo: true,
      actualizado_por: CARLOS,
      actualizado_en: ahora,
    })
    .eq('id', fila.id);
  if (u.error) throw new Error(`Actualizar ${r.articulo}: ${u.error.message}`);
}
// 2) Altas.
const nuevos = await db
  .from('franq_insumos')
  .insert(
    alta.map((r) => ({
      company_id: COMPANY,
      insumo_id: r.costeo_id,
      nombre: r.articulo,
      unidad: r.unidad_conteo,
      categoria: r.categoria,
      orden: r.no,
      activo: true,
      origen: 'importado',
      creado_por: CARLOS,
    })),
  )
  .select('id,nombre');
if (nuevos.error) throw new Error(`Altas: ${nuevos.error.message}`);
const idDe = new Map<number, number>();
for (const { fila, r } of actualizar) idDe.set(r.no, fila.id);
for (const r of alta) idDe.set(r.no, nuevos.data!.find((n) => n.nombre === r.articulo)!.id);
// 3) Conteo de apertura del 2026-12-06 y 4) costos por unidad de conteo.
const conteos = await db.from('franq_conteos').insert(
  renglones.map((r) => ({
    company_id: COMPANY,
    dia: DIA,
    momento: 'apertura',
    insumo_id: idDe.get(r.no)!,
    cantidad: r.conteo,
    barista_id: null,
    nombre: NOMBRE,
    registrado_por: CARLOS,
    registrado_en: `${DIA}T13:00:00Z`,
    dispositivo: 'carga-inventario-excel',
  })),
);
if (conteos.error) throw new Error(`Conteos: ${conteos.error.message}`);
const costos = await db.from('franq_insumo_costos').insert(
  renglones.map((r) => ({
    company_id: COMPANY,
    insumo_id: idDe.get(r.no)!,
    costo: r.costo,
    fuente: 'importado',
    nombre: NOMBRE,
    registrado_por: CARLOS,
  })),
);
if (costos.error) throw new Error(`Costos: ${costos.error.message}`);

const despues = await db
  .from('franq_insumos')
  .select('id', { count: 'exact', head: true })
  .eq('company_id', COMPANY)
  .eq('activo', true);
console.log(
  JSON.stringify({
    listo: true,
    activos: despues.count,
    conteos: renglones.length,
    costos: renglones.length,
  }),
);
