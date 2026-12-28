import 'server-only';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { sucursalesConfiguradas, type ConfigSucursal } from './config';
import { lineasBi } from '../bi/lineas';
import { esSucursalDeTablero } from './alcance';
import type { DatosConsumo } from './consumo';
import { consumoMesSucursal, type FilaConsumoMes } from './consumo-mes';
import { guardarConsumoDiaServicio, recetasServicio } from './consumo-mes-servidor';
import { conRappi, hoyLocal, leerVentana, type FuenteRappi, type LecturaNormal } from './datos';
import type { CatalogoNombres } from './metricas';
import type { PedidoNormal } from './normalizar';
import type { PedidoRappi } from './rappi-portal';
import { mismaHoraQueRappi, pedidoRappiAPos } from './rappi-pos';
import { resumirDia, type FilaResumen } from './resumen';
import { enZona, sumarDias } from './tiempo';

/**
 * Corte del Tablero de México (docs/sucursales/16): por cada sucursal configurada, lee sus días con las MISMAS
 * funciones que su página (leerVentana y conRappi), los resume (resumirDia) y guarda los totales en
 * sucursales_resumen_dia. Corre en el servidor con la llave de servicio: el usuario nunca escribe aquí.
 * Un día que no se pudo leer no se escribe (queda el corte anterior): nunca se guarda una venta cero por error.
 */

type Servicio = SupabaseClient;

/** Igual que el semáforo de proveedor.ts (4): más lecturas a la vez solo esperarían en su cola. */
const LECTURAS_A_LA_VEZ = 4;

export function clienteServicio(): Servicio | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

/** Nombres del POS de nuestros enlaces → código (igual que leerCatalogoPos, sin pasar por la sesión del usuario). */
export async function catalogoServicio(db: Servicio): Promise<CatalogoNombres | undefined> {
  // PostgREST corta cada respuesta en max-rows (1,000): se pagina, ordenado por la llave única, hasta una página corta.
  const POR_PAGINA = 1000;
  const filas: { codigo: string; nombre_observado: string | null }[] = [];
  for (let desde = 0; ; desde += POR_PAGINA) {
    const r = await db
      .from('producto_codigo_pos')
      .select('codigo, nombre_observado')
      .order('codigo')
      .range(desde, desde + POR_PAGINA - 1);
    if (r.error || !r.data) return undefined;
    filas.push(...(r.data as { codigo: string; nombre_observado: string | null }[]));
    if (r.data.length < POR_PAGINA) break;
  }
  const codigos = new Map<string, Set<string>>();
  for (const e of filas)
    if (e.nombre_observado && e.codigo)
      codigos.set(e.nombre_observado, (codigos.get(e.nombre_observado) ?? new Set<string>()).add(e.codigo));
  return new Map([...codigos].filter(([, cs]) => cs.size === 1).map(([n, cs]) => [n, [...cs][0]]));
}

/**
 * Rappi del portal de una sucursal (los mismos campos que sucursales_rappi_portal, que pide la sesión de un usuario),
 * ya en la forma del POS con pedidoRappiAPos. Solo sucursales con rappiPortal.
 */
export function rappiServicio(db: Servicio, cfg: ConfigSucursal): FuenteRappi | undefined {
  if (!cfg.rappiPortal) return undefined;
  return async (desde, hasta) => {
    const otraZona = !mismaHoraQueRappi(cfg.zona, desde) || !mismaHoraQueRappi(cfg.zona, hasta);
    const r = await db
      .from('rappi_pedidos')
      .select(
        'rappi_pedido_id, rappi_tienda_id, creado_local, fecha_local, estado, estado_nombre, en_disputa, estado_disputa, metodo_pago, bruto, descuento_aliado, descuento_venta:rappi_descuento_venta, estado_anterior, revisar, rappi_tiendas(canal), rappi_pedido_productos(linea, nombre, unidades, precio, opciones)',
      )
      .eq('company_id', cfg.companyId)
      // Fecha del portal en hora del centro: fuera de esa zona se lee un día de más a cada lado (ver fuenteRappi).
      .gte('fecha_local', otraZona ? sumarDias(desde, -1) : desde)
      .lte('fecha_local', otraZona ? sumarDias(hasta, 1) : hasta)
      .limit(5000);
    if (r.error || !r.data) return null;
    const pedidos: PedidoNormal[] = [];
    for (const x of r.data as Record<string, unknown>[]) {
      const prods = ((x.rappi_pedido_productos as Record<string, unknown>[]) ?? []).sort(
        (a, b) => Number(a.linea) - Number(b.linea),
      );
      const p = pedidoRappiAPos({
        id: String(x.rappi_pedido_id),
        tienda: String(x.rappi_tienda_id),
        creado: String(x.creado_local),
        fecha: String(x.fecha_local),
        estado: String(x.estado),
        estado_nombre: String(x.estado_nombre),
        en_disputa: Boolean(x.en_disputa),
        estado_disputa: (x.estado_disputa as string | null) ?? null,
        metodo_pago: (x.metodo_pago as string | null) ?? null,
        bruto: Number(x.bruto),
        descuento_aliado: x.descuento_aliado === null ? null : Number(x.descuento_aliado),
        descuento_venta: x.descuento_venta == null ? null : Number(x.descuento_venta),
        estado_anterior: (x.estado_anterior as string | null) ?? null,
        revisar: Boolean(x.revisar),
        cambios: 0,
        productos: prods.map((y) => ({
          nombre: String(y.nombre),
          unidades: Number(y.unidades),
          precio: Number(y.precio),
          opciones: (y.opciones ?? []) as PedidoRappi['productos'][number]['opciones'],
        })),
      } as PedidoRappi, cfg.zona);
      if (p && p.fecha >= desde && p.fecha <= hasta) {
        // Tienda Turbo según rappi_tiendas.canal: el POS no lo distingue, la carga del BI sí.
        const tienda = x.rappi_tiendas as { canal?: string } | { canal?: string }[] | null;
        const canal = Array.isArray(tienda) ? tienda[0]?.canal : tienda?.canal;
        if (canal === 'turbo') p.tipo = 'RAPPI_TURBO';
        pedidos.push(p);
      }
    }
    return pedidos;
  };
}

/**
 * Da de alta en bi_tiendas las sucursales configuradas que faltan (la RPC bi_guardar_dia lanza si la tienda no existe).
 * Una tienda nueva entra como 'Franquicia' sin franquiciatario: si fuera propia, se corrige a mano (docs/bi/02-CARGA.md).
 * Nunca pisa una fila existente. Inserta de una en una: una fila mala (p. ej. store_id repetido) no frena a las demás.
 * Devuelve los company_id dados de alta y las que fallaron; si falla la consulta inicial, lanza.
 */
export async function asegurarTiendasBi(
  db: Servicio,
  sucursales: ConfigSucursal[],
): Promise<{ altas: number[]; fallidos: { companyId: number; fecha: string; motivo: string }[] }> {
  const r = await db.from('bi_tiendas').select('company_id');
  if (r.error || !r.data) throw new Error(r.error?.message ?? 'sin respuesta');
  const existentes = new Set((r.data as { company_id: number }[]).map((x) => x.company_id));
  const faltantes = sucursales.filter((c) => !existentes.has(c.companyId));
  const altas: number[] = [];
  const fallidos: { companyId: number; fecha: string; motivo: string }[] = [];
  for (const c of faltantes) {
    try {
      const alta = await db.from('bi_tiendas').upsert(
        [
          {
            company_id: c.companyId,
            store_id: c.lookerStoreId,
            nombre: c.nombre,
            franquiciatario: null,
            tipo: 'Franquicia',
            // Sin fecha, los números la tratan como abierta desde siempre (migración 140).
            fecha_apertura: c.apertura ?? null,
            origen_apertura: c.apertura ? 'pos' : null,
          },
        ],
        { onConflict: 'company_id', ignoreDuplicates: true },
      );
      if (alta.error)
        fallidos.push({ companyId: c.companyId, fecha: '*', motivo: `alta de tienda: ${alta.error.message}` });
      else altas.push(c.companyId);
    } catch (e) {
      fallidos.push({
        companyId: c.companyId,
        fecha: '*',
        motivo: `alta de tienda: ${e instanceof Error ? e.message : String(e)}`,
      });
    }
  }
  return { altas, fallidos };
}

export interface ResultadoCorte {
  fechas: string;
  sucursales: number;
  escritas: number;
  completas: number;
  fallidas: { companyId: number; fecha: string; motivo: string }[];
  ms: number;
  /** Guardado de las líneas del BI (docs/bi/01-BASE.md): una falla aquí nunca detiene el corte. */
  bi: { guardados: number; fallidos: { companyId: number; fecha: string; motivo: string }[]; altas: number[] };
  /** Consumo por día de las sucursales con tablero de ciudad (migración 128): tampoco detiene el corte. */
  consumo: { guardados: number; fallidos: { companyId: number; fecha: string; motivo: string }[] };
}

type Fallo = { companyId: number; fecha: string; motivo: string };
const motivoDe = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** El consumo de un día leído (mismo cálculo que la sección Consumo); la fecha del día va en `mes`. */
function consumoDelDia(
  cfg: ConfigSucursal,
  fecha: string,
  l: LecturaNormal,
  recetas: DatosConsumo,
  cat: CatalogoNombres | undefined,
): FilaConsumoMes {
  return consumoMesSucursal({
    mes: fecha,
    companyId: cfg.companyId,
    lectura: l,
    datos: recetas,
    catalogo: cat,
    piloto: !!cfg.rappiPortal,
  });
}

/**
 * Guarda los consumos del día de LECTURAS_A_LA_VEZ en LECTURAS_A_LA_VEZ, cada uno con tiempo límite; pasado el
 * presupuesto (contado desde `inicio`) ya no lanza más. Un día que no se guarda conserva lo anterior y el corte de las
 * 5:30 lo repite (vuelve a cortar los 7 días cerrados anteriores).
 */
async function guardarConsumos(
  db: Servicio,
  filas: FilaConsumoMes[],
  { inicio, timeoutMs, presupuestoMs }: { inicio: number; timeoutMs: number; presupuestoMs: number },
): Promise<{ guardados: number; fallidos: Fallo[] }> {
  const guardar = guardarConsumoDiaServicio(db);
  const fallidos: Fallo[] = [];
  let guardados = 0;
  let siguiente = 0;
  await Promise.all(
    Array.from({ length: Math.min(LECTURAS_A_LA_VEZ, filas.length) }, async () => {
      while (siguiente < filas.length) {
        const f = filas[siguiente++];
        if (Date.now() - inicio >= presupuestoMs) {
          fallidos.push({ companyId: f.companyId, fecha: f.mes, motivo: 'sin tiempo' });
          continue;
        }
        try {
          await guardar(f, AbortSignal.timeout(timeoutMs));
          guardados++;
        } catch (e) {
          fallidos.push({ companyId: f.companyId, fecha: f.mes, motivo: motivoDe(e) });
        }
      }
    }),
  );
  return { guardados, fallidos };
}

/** Recetas para el consumo del día; sin ellas (o si fallan) no se calcula consumo y se anota. */
async function recetasDelCorte(
  cargar: () => Promise<DatosConsumo | null>,
  fallidos: Fallo[],
): Promise<DatosConsumo | null> {
  try {
    const r = await cargar();
    if (!r) fallidos.push({ companyId: 0, fecha: '*', motivo: 'recetas sin leer' });
    return r;
  } catch (e) {
    fallidos.push({ companyId: 0, fecha: '*', motivo: `recetas: ${motivoDe(e)}` });
    return null;
  }
}

/** Tiempo límite de cada guardado del BI: una base lenta no puede dejar colgado el corte. */
export const BI_TIMEOUT_MS = 15_000;
/** Pasados estos ms desde el inicio del corte no se lanzan más guardados del BI (Vercel corta a los 300 s). */
export const BI_PRESUPUESTO_MS = 240_000;

/**
 * Corta `dias` días por sucursal: hoy (en su zona) y los anteriores. Hoy queda hasta la hora del corte; los demás,
 * cerrados (86400). Con `fechas`, esas fechas exactas (reposición del historial).
 * Orden: 1) lecturas, 2) resumen y limpieza de tramos, 3) guardados del BI (con tiempo límite y presupuesto),
 * 4) fila de sucursales_cortes. El BI va después del resumen para que un BI lento nunca lo pierda.
 */
export async function cortar(
  db: Servicio,
  {
    dias = 1,
    fechas,
    sucursales = sucursalesConfiguradas,
    leer = async (cfg, fecha, corte) =>
      conRappi(await leerVentana(cfg, fecha, fecha, { forzar: corte < 86400 }), rappiServicio(db, cfg)),
    biTimeoutMs = BI_TIMEOUT_MS,
    biPresupuestoMs = BI_PRESUPUESTO_MS,
    recetas: cargarRecetas = () => recetasServicio(db),
  }: {
    dias?: number;
    fechas?: string[];
    sucursales?: ConfigSucursal[];
    /** Lectura de un día; se inyecta en las pruebas. Por omisión, la misma que la página de la sucursal. */
    leer?: (cfg: ConfigSucursal, fecha: string, corte: number) => Promise<LecturaNormal>;
    /** Tiempo límite de cada guardado del BI y presupuesto total del corte; se inyectan en las pruebas. */
    biTimeoutMs?: number;
    biPresupuestoMs?: number;
    /** Recetas del consumo del día (solo si hay sucursales con tablero de ciudad); se inyecta en las pruebas. */
    recetas?: () => Promise<DatosConsumo | null>;
  } = {},
): Promise<ResultadoCorte> {
  const inicio = new Date();
  // Interruptor: BI_CARGA=0 apaga toda escritura del BI sin revertir el despliegue.
  const biActivo = process.env.BI_CARGA !== '0';
  const cat = await catalogoServicio(db);
  // Consumo por día (migración 128): solo las sucursales con tablero de ciudad, con la misma lectura del resumen.
  const consumoFallidos: Fallo[] = [];
  const recetas = sucursales.some(esSucursalDeTablero)
    ? await recetasDelCorte(cargarRecetas, consumoFallidos)
    : null;
  const consumos: FilaConsumoMes[] = [];
  const filas: FilaResumen[] = [];
  const fallidas: ResultadoCorte['fallidas'] = [];
  const biFallidos: ResultadoCorte['bi']['fallidos'] = [];
  let biGuardados = 0;
  let altas: number[] = [];
  if (biActivo) {
    try {
      const a = await asegurarTiendasBi(db, sucursales);
      altas = a.altas;
      biFallidos.push(...a.fallidos);
    } catch (e) {
      // El BI de este corte se intenta igual: la base lanzará por cada tienda que falte.
      biFallidos.push({
        companyId: 0,
        fecha: '*',
        motivo: `consulta de tiendas: ${e instanceof Error ? e.message : String(e)}`,
      });
    }
  }
  // Primera fecha con pedidos del portal de Rappi por tienda: antes de ella el POS no trae Rappi y el de Zoho cuenta.
  const portalDesde = new Map<number, string | null>();
  if (biActivo) {
    await Promise.all(
      sucursales
        .filter((c) => c.rappiPortal)
        .map(async (c) => {
          try {
            const r = await db
              .from('rappi_pedidos')
              .select('fecha_local')
              .eq('company_id', c.companyId)
              .order('fecha_local')
              .limit(1);
            if (r.error || !r.data) throw new Error(r.error?.message ?? 'sin respuesta');
            portalDesde.set(c.companyId, (r.data as { fecha_local: string }[])[0]?.fecha_local ?? null);
          } catch (e) {
            // Sin saberlo se manda false: el Rappi de Zoho cuenta y no se pierde nada.
            portalDesde.set(c.companyId, null);
            biFallidos.push({
              companyId: c.companyId,
              fecha: '*',
              motivo: `inicio del portal de Rappi: ${e instanceof Error ? e.message : String(e)}`,
            });
          }
        }),
    );
  }
  // Lo leído que falta guardar en el BI, en memoria hasta después del resumen.
  const pendientesBi: {
    cfg: ConfigSucursal;
    fecha: string;
    completa: boolean;
    leidoEn: Date;
    lineas: ReturnType<typeof lineasBi>;
  }[] = [];
  const trabajos = sucursales.flatMap((cfg) => {
    const ahora = hoyLocal(cfg);
    const fs = fechas ?? Array.from({ length: dias }, (_, i) => sumarDias(ahora.fecha, -i));
    return fs
      .filter((f) => f <= ahora.fecha)
      .map((fecha) => ({ cfg, fecha, corte: fecha === ahora.fecha ? ahora.segundo : 86400 }));
  });
  // De LECTURAS_A_LA_VEZ en LECTURAS_A_LA_VEZ, como el semáforo del proveedor: si se lanzan todas juntas, cada
  // lectura cuenta su presupuesto de 25 s mientras espera turno y muchas se agotan (historial del 2026-11-03: 35 de 161
  // días sin leer en el primer bloque).
  const cortarUno = async ({ cfg, fecha, corte }: (typeof trabajos)[number]) => {
    let leidoEn = new Date();
    let corteSegundo = corte;
    const l = await leer(cfg, fecha, corte);
    // Hoy puede venir de una lectura de hace menos de un minuto (lectura.ts): el corte es a la hora en que se leyó.
    const lectura = enZona(new Date(l.leidoEn), cfg.zona);
    if (corte < 86400 && lectura.fecha === fecha && lectura.segundo < corte) {
      leidoEn = new Date(l.leidoEn);
      corteSegundo = lectura.segundo;
    }
    if (l.estado === 'error') {
      fallidas.push({ companyId: cfg.companyId, fecha, motivo: l.error ?? 'error' });
      return;
    }
    filas.push(
      resumirDia({
        companyId: cfg.companyId,
        fecha,
        leidoEn,
        corteSegundo,
        completa: l.estado === 'completa',
        pedidos: l.pedidos,
        catalogo: cat,
      }),
    );
    if (biActivo)
      pendientesBi.push({ cfg, fecha, completa: l.estado === 'completa', leidoEn, lineas: lineasBi(l.pedidos) });
    if (recetas && esSucursalDeTablero(cfg))
      try {
        consumos.push(consumoDelDia(cfg, fecha, l, recetas, cat));
      } catch (e) {
        consumoFallidos.push({ companyId: cfg.companyId, fecha, motivo: motivoDe(e) });
      }
  };
  let siguiente = 0;
  await Promise.all(
    Array.from({ length: Math.min(LECTURAS_A_LA_VEZ, trabajos.length) }, async () => {
      while (siguiente < trabajos.length) await cortarUno(trabajos[siguiente++]);
    }),
  );
  for (let i = 0; i < filas.length; i += 50) {
    const r = await db.from('sucursales_resumen_dia').upsert(filas.slice(i, i + 50));
    if (r.error) throw new Error(`No se pudo guardar el resumen: ${r.error.message}`);
  }
  // Los tramos de 10 min solo hacen falta para comparar con la semana pasada.
  const hoy = hoyLocal(sucursales[0] ?? sucursalesConfiguradas[0]).fecha;
  await db
    .from('sucursales_resumen_dia')
    .update({ tramos: null })
    .lt('fecha', sumarDias(hoy, -8))
    .not('tramos', 'is', null);
  // Guardados del BI, ya con el resumen a salvo: de 4 en 4, cada uno con tiempo límite y todos con presupuesto.
  const guardarBi = async (p: (typeof pendientesBi)[number]) => {
    if (Date.now() - inicio.getTime() >= biPresupuestoMs) {
      biFallidos.push({ companyId: p.cfg.companyId, fecha: p.fecha, motivo: 'sin tiempo' });
      return;
    }
    const desde = portalDesde.get(p.cfg.companyId) ?? null;
    try {
      const r = await db
        .rpc('bi_guardar_dia', {
          p_fuente: 'pos',
          p_company: p.cfg.companyId,
          p_fecha: p.fecha,
          p_completa: p.completa,
          p_leido_en: p.leidoEn.toISOString(),
          p_lineas: p.lineas,
          p_rappi_portal: !!p.cfg.rappiPortal && desde !== null && p.fecha >= desde,
        })
        .abortSignal(AbortSignal.timeout(biTimeoutMs));
      if (r.error) biFallidos.push({ companyId: p.cfg.companyId, fecha: p.fecha, motivo: r.error.message });
      else biGuardados++;
    } catch (e) {
      biFallidos.push({
        companyId: p.cfg.companyId,
        fecha: p.fecha,
        motivo: e instanceof Error ? e.message : String(e),
      });
    }
  };
  let siguienteBi = 0;
  await Promise.all(
    Array.from({ length: Math.min(LECTURAS_A_LA_VEZ, pendientesBi.length) }, async () => {
      while (siguienteBi < pendientesBi.length) await guardarBi(pendientesBi[siguienteBi++]);
    }),
  );
  // Al final, después del BI (que tiene prioridad), con el mismo tiempo límite y presupuesto.
  const consumo = await guardarConsumos(db, consumos, {
    inicio: inicio.getTime(),
    timeoutMs: biTimeoutMs,
    presupuestoMs: biPresupuestoMs,
  });
  consumo.fallidos.unshift(...consumoFallidos);
  const completas = filas.filter((f) => f.completa).length;
  const resultado: ResultadoCorte = {
    fechas: fechas ? `${fechas[0]}…${fechas.at(-1)}` : `hoy y ${dias - 1} días antes`,
    sucursales: sucursales.length,
    escritas: filas.length,
    completas,
    fallidas,
    ms: Date.now() - inicio.getTime(),
    bi: { guardados: biGuardados, fallidos: biFallidos, altas },
    consumo,
  };
  const detalle = (f: { companyId: number; fecha: string; motivo: string }) => `${f.companyId} ${f.fecha} (${f.motivo})`;
  const mensajes = [
    fallidas.length ? `Sin leer: ${fallidas.map(detalle).join(', ')}`.slice(0, 500) : null,
    biFallidos.length ? `BI sin guardar: ${biFallidos.map(detalle).join(', ')}`.slice(0, 500) : null,
    consumo.fallidos.length
      ? `Consumo sin guardar: ${consumo.fallidos.map(detalle).join(', ')}`.slice(0, 500)
      : null,
  ].filter(Boolean);
  await db.from('sucursales_cortes').insert({
    inicio: inicio.toISOString(),
    fechas: resultado.fechas,
    sucursales: resultado.sucursales,
    completas,
    mensaje: mensajes.length ? mensajes.join(' | ') : null,
  });
  return resultado;
}

/**
 * Reposición del consumo por día (scripts/sucursales/consumo-dia.ts): lee los días con la MISMA lectura que el corte y
 * guarda solo el consumo (no toca el resumen ni el BI). Solo sucursales con tablero de ciudad.
 */
export async function reponerConsumoDias(
  db: Servicio,
  {
    fechas,
    sucursales,
    leer = async (cfg, fecha) => conRappi(await leerVentana(cfg, fecha, fecha), rappiServicio(db, cfg)),
    recetas: cargarRecetas = () => recetasServicio(db),
  }: {
    fechas: string[];
    sucursales: ConfigSucursal[];
    leer?: (cfg: ConfigSucursal, fecha: string) => Promise<LecturaNormal>;
    recetas?: () => Promise<DatosConsumo | null>;
  },
): Promise<{ guardados: number; incompletos: Fallo[]; fallidos: Fallo[]; ms: number }> {
  const inicio = Date.now();
  const fallidos: Fallo[] = [];
  const incompletos: Fallo[] = [];
  const elegidas = sucursales.filter(esSucursalDeTablero);
  const recetas = await recetasDelCorte(cargarRecetas, fallidos);
  if (!recetas || !elegidas.length) return { guardados: 0, incompletos, fallidos, ms: Date.now() - inicio };
  const cat = await catalogoServicio(db);
  if (!cat) throw new Error('No se pudo leer el catálogo POS (producto_codigo_pos).');
  const trabajos = elegidas.flatMap((cfg) =>
    fechas.filter((f) => f < hoyLocal(cfg).fecha).map((fecha) => ({ cfg, fecha })),
  );
  const filas: FilaConsumoMes[] = [];
  let siguiente = 0;
  await Promise.all(
    Array.from({ length: Math.min(LECTURAS_A_LA_VEZ, trabajos.length) }, async () => {
      while (siguiente < trabajos.length) {
        const { cfg, fecha } = trabajos[siguiente++];
        try {
          const l = await leer(cfg, fecha);
          if (l.estado === 'error') {
            fallidos.push({ companyId: cfg.companyId, fecha, motivo: l.error ?? 'error' });
            continue;
          }
          if (l.estado !== 'completa')
            incompletos.push({ companyId: cfg.companyId, fecha, motivo: 'parcial' });
          filas.push(consumoDelDia(cfg, fecha, l, recetas, cat));
        } catch (e) {
          fallidos.push({ companyId: cfg.companyId, fecha, motivo: motivoDe(e) });
        }
      }
    }),
  );
  const g = await guardarConsumos(db, filas, {
    inicio,
    timeoutMs: BI_TIMEOUT_MS,
    presupuestoMs: Number.POSITIVE_INFINITY,
  });
  return {
    guardados: g.guardados,
    incompletos,
    fallidos: [...fallidos, ...g.fallidos],
    ms: Date.now() - inicio,
  };
}
