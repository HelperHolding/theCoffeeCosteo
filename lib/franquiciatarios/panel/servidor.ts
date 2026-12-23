import 'server-only';
import type { ConfigSucursal } from '../../sucursales/config';
import { clienteServicio } from '../../sucursales/corte-servidor';
import { CacheTtl } from '../../sucursales/cache';
import { armarHoy, type RpcHoy } from '../../sucursales/resumen';
import { enZona, sumarDias } from '../../sucursales/tiempo';
import type { CosteoResumen } from '../../sucursales/costeo';
import { armarDia, diaOperacion, plantillaVigente } from '../dia';
import type { Db } from '../servidor';
import { leerTraspasos } from '../traspasos-servidor';
import { leerDesde, periodoDe, type EntradaVista, type OperacionSucursal, type RappiDia } from './calculos';
import { UMBRALES, type ClavePeriodo, type SucursalBase } from './tipos';

/**
 * Lecturas de la vista del franquiciatario. Las sucursales salen SOLO de la sesión (contextoFranquiciatario en ../pagina): con ellas
 * se leen las tablas cerradas (ventas, metas, Rappi, costeo) con la llave de servicio filtrando por esos ids, igual que
 * «Mis sucursales» y el P&L. La operación (checklist y conteos) va con la sesión del usuario (RLS de franq_*).
 * Una consulta por fuente para todas las sucursales (sin N+1); las que pasan de 1,000 filas se paginan.
 */

const POR_PAGINA = 1000;

/** Todas las filas de una consulta (PostgREST corta en max-rows): `armar(desde, hasta)` arma la página ordenada. */
async function todas<T>(
  que: string,
  armar: (
    desde: number,
    hasta: number,
  ) => PromiseLike<{ data: unknown[] | null; error: { message: string } | null }>,
): Promise<T[]> {
  const filas: T[] = [];
  for (let p = 0; p < 50; p++) {
    const r = await armar(p * POR_PAGINA, (p + 1) * POR_PAGINA - 1);
    if (r.error) throw new Error(`No se pudo leer ${que}. Intenta de nuevo.`);
    filas.push(...((r.data ?? []) as T[]));
    if ((r.data ?? []).length < POR_PAGINA) return filas;
  }
  // Más de 50 páginas: mejor fallar que mostrar cifras cortadas sin decirlo.
  throw new Error(`Demasiadas filas al leer ${que}.`);
}

const trozos = <T>(xs: T[], n: number) =>
  Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));

/** Checklist (completo por día y avisos de hoy) y conteos de las sucursales, con la sesión del usuario. */
async function leerOperacion(
  db: Db,
  ids: number[],
  desde: string,
  hoy: string,
  /** Día de operación (corte 4:00) con el que se arma «hoy»: el mismo de la clave de la caché. */
  diaHoy: string,
): Promise<OperacionSucursal[]> {
  const desdeOp = [desde, sumarDias(hoy, -(UMBRALES.diasPlataforma - 1))].sort()[0];
  const [plantillas, checklists, conteos, incidencias, traspasos] = await Promise.all([
    db.from('franq_plantillas').select('id,company_id,version,vigente'),
    todas<{ id: number; company_id: number; dia: string; seccion: string; seccion_id: number }>(
      'los checklists',
      (a, b) =>
        db
          .from('franq_checklists')
          .select('id,company_id,dia,seccion,seccion_id')
          .in('company_id', ids)
          .gte('dia', desdeOp)
          .order('id')
          .range(a, b),
    ),
    todas<{ company_id: number; dia: string }>('los conteos', (a, b) =>
      db
        .from('franq_conteos')
        .select('company_id,dia')
        .in('company_id', ids)
        .gte('dia', desdeOp)
        .order('id')
        .range(a, b),
    ),
    db.from('franq_incidencias').select('*').in('company_id', ids).eq('dia', diaHoy),
    // Traspasos (migración 133): sin costos; si no se pueden leer, el panel sigue sin ese hallazgo.
    leerTraspasos(db, ids, { hoy: diaHoy, costos: false }).catch(() => null),
  ]);
  const traspasosDe = (id: number) => {
    if (!traspasos) return undefined;
    const ayer = sumarDias(diaHoy, -1);
    return {
      transito: traspasos.filter((t) => t.origen === id).reduce((s, t) => s + t.pendientes, 0),
      sinRecibir: traspasos.filter((t) => t.destino === id && t.estado === 'enviado' && t.dia < ayer).length,
    };
  };
  if (plantillas.error || incidencias.error)
    throw new Error('No se pudo leer el checklist. Intenta de nuevo.');
  const chIds = checklists.map((c) => c.id);
  const seccionIds = [...new Set(checklists.map((c) => c.seccion_id))];
  const vigentes = new Map(ids.map((id) => [id, plantillaVigente(plantillas.data ?? [], id)]));
  const plantillaIds = [...new Set([...vigentes.values()].filter((x): x is number => x !== null))];
  const [secciones, respuestas, firmas] = await Promise.all([
    seccionIds.length || plantillaIds.length
      ? db
          .from('franq_plantilla_secciones')
          .select('*')
          .or(
            [
              plantillaIds.length ? `plantilla_id.in.(${plantillaIds.join(',')})` : null,
              seccionIds.length ? `id.in.(${seccionIds.join(',')})` : null,
            ]
              .filter(Boolean)
              .join(','),
          )
      : Promise.resolve({ data: [], error: null }),
    Promise.all(
      trozos(chIds, 150).map((t) =>
        todas<Record<string, unknown>>('las respuestas', (a, b) =>
          db.from('franq_respuestas').select('*').in('checklist_id', t).order('id').range(a, b),
        ),
      ),
    ).then((x) => x.flat()),
    Promise.all(
      trozos(chIds, 150).map((t) =>
        todas<Record<string, unknown>>('las firmas', (a, b) =>
          db.from('franq_firmas').select('*').in('checklist_id', t).order('id').range(a, b),
        ),
      ),
    ).then((x) => x.flat()),
  ]);
  if (secciones.error) throw new Error('No se pudo leer el checklist. Intenta de nuevo.');
  const sids = (secciones.data ?? []).map((s) => s.id);
  const puntos = sids.length
    ? await todas<Record<string, unknown>>('los puntos', (a, b) =>
        db.from('franq_plantilla_puntos').select('*').in('seccion_id', sids).order('id').range(a, b),
      )
    : [];

  // Respuestas y firmas por checklist, una vez (armarDia corre por sucursal y día).
  const porChecklist = <T extends Record<string, unknown>>(xs: T[]) => {
    const m = new Map<number, T[]>();
    for (const x of xs) {
      const k = Number(x.checklist_id);
      m.set(k, [...(m.get(k) ?? []), x]);
    }
    return m;
  };
  const respuestasDe = porChecklist(respuestas);
  const firmasDe = porChecklist(firmas);

  return ids.map((id): OperacionSucursal => {
    const propios = checklists.filter((c) => c.company_id === id);
    const dias = [...new Set(propios.map((c) => c.dia))].sort();
    const conteoDias = [...new Set(conteos.filter((c) => c.company_id === id).map((c) => c.dia))].sort();
    const armar = (dia: string) => {
      const ch = propios.filter((c) => c.dia === dia);
      const cids = new Set(ch.map((c) => c.id));
      return armarDia({
        dia,
        secciones: (secciones.data ?? []) as never,
        puntos: puntos as never,
        checklists: ch as never,
        respuestas: [...cids].flatMap((c) => respuestasDe.get(c) ?? []) as never,
        firmas: [...cids].flatMap((c) => firmasDe.get(c) ?? []) as never,
        incidencias:
          dia === diaHoy ? ((incidencias.data ?? []).filter((i) => i.company_id === id) as never) : [],
        vigente: vigentes.get(id) ?? null,
        ahora: dia === diaHoy ? new Date() : undefined,
      });
    };
    const avance = (dia: string) => {
      const d = armar(dia);
      const t = d.secciones.reduce((s, x) => ({ h: s.h + x.avance.hechos, t: s.t + x.avance.total }), {
        h: 0,
        t: 0,
      });
      return t.t > 0 ? Math.min(1, t.h / t.t) : 0;
    };
    const ultimo =
      [dias.at(-1), conteoDias.at(-1)]
        .filter((x): x is string => !!x)
        .sort()
        .at(-1) ?? null;
    let hoyOp: OperacionSucursal['hoy'] = null;
    if (dias.includes(diaHoy)) {
      const d = armar(diaHoy);
      const t = d.secciones.reduce((s, x) => ({ h: s.h + x.avance.hechos, t: s.t + x.avance.total }), {
        h: 0,
        t: 0,
      });
      hoyOp = {
        secciones: d.secciones.map((x) => ({
          clave: x.clave,
          nombre: x.nombre,
          hechos: x.avance.hechos,
          total: x.avance.total,
          noes: x.noes,
          atrasos: x.atrasos,
        })),
        avisos: d.secciones.reduce((s, x) => s + x.noes, 0) + d.incidencias.length,
        avance: t.t ? Math.min(1, t.h / t.t) : 0,
      };
    }
    return {
      company_id: id,
      ultimoRegistro: ultimo,
      checklist: dias.filter((d) => d !== diaHoy).map((dia) => ({ dia, avance: avance(dia) })),
      conteos: conteoDias,
      hoy: hoyOp,
      traspasos: traspasosDe(id),
    };
  });
}

/** Columnas de Rappi que usa sumar() de Nivel de servicio (no todo el renglón). */
const COLUMNAS_RAPPI =
  'fecha,pedidos,rech_cbpi,rech_cbpr,rech_tienda_cerrada,rech_sin_stock,rech_demora,finalizados,recl_mal_estado,' +
  'recl_faltante,recl_incorrecto,disponibilidad,indisponibilidad,cocina_pedidos,cocina_demorada,sin_disp_minutos,' +
  'espera_repartidor,rappi_tienda_id';

/**
 * Ventana fija de lectura: alcanza para cualquier periodo (30 días y sus 30 anteriores, el mes y el mismo tramo del
 * mes pasado) y la tendencia de 14 días. Así Panel, Rendimiento y Comparativa comparten la misma lectura en caché.
 */
export function ventanaLectura(hoy: string) {
  const desde = (['mes', '7d', '30d'] as ClavePeriodo[])
    .map((c) => leerDesde(hoy, periodoDe(c, hoy)))
    .sort()[0];
  // Operación: solo el periodo actual más largo (30 días o el mes) y los 14 días de «usa la plataforma».
  const desdeOp = [sumarDias(hoy, -31), `${hoy.slice(0, 7)}-01`].sort()[0];
  return { desde, desdeOp };
}

type Servicio = NonNullable<ReturnType<typeof clienteServicio>>;
type Lectura = Omit<EntradaVista, 'operacion' | 'sucursales' | 'diaOperacion'>;
/** Lecturas a las que les faltó el menú de Rappi: duran poco en la caché para reintentar pronto. */
const parciales = new WeakSet<Lectura>();
const TTL_PARCIAL = 10_000;

/**
 * Caché en memoria por sucursales + día: las tablas cerradas cambian con el corte (cada ~10 min); 2 minutos de vida
 * hace que pasar del Panel a Rendimiento o Comparativa (o cambiar de periodo) no vuelva a leer. Solo se llama
 * después de autorizar las sucursales: la clave no lleva datos de sesión.
 */
const cacheVentas = new CacheTtl<Lectura>(20);
const cacheOperacion = new CacheTtl<OperacionSucursal[]>(20);
const TTL_VENTAS = 120_000;
const TTL_OPERACION = 60_000;

async function leerVentas(
  servicio: Servicio,
  ids: number[],
  cfgs: ConfigSucursal[],
  hoy: string,
): Promise<Lectura> {
  const { desde, desdeOp } = ventanaLectura(hoy);
  const mesDesde = `${sumarDias(`${desde.slice(0, 7)}-01`, -1).slice(0, 7)}-01`;
  const finMes = sumarDias(`${sumarDias(`${hoy.slice(0, 7)}-01`, 31).slice(0, 7)}-01`, -1);
  let menuFallo = false;
  const [hoyRpc, dias, metas, metasDiarias, costeo, rappi, apagados, conTienda, conMenu] = await Promise.all([
    servicio.rpc('sucursales_tablero_hoy_base', { p_companias: ids, p_hoys: ids.map(() => hoy) }),
    todas<EntradaVista['dias'][number]>('las ventas', (a, b) =>
      servicio
        .from('sucursales_resumen_dia')
        .select('company_id,fecha,origenes')
        .in('company_id', ids)
        .gte('fecha', desde)
        .lte('fecha', hoy)
        .order('company_id')
        .order('fecha')
        .range(a, b),
    ),
    servicio.from('bi_metas').select('company_id,mes,venta_cent').in('company_id', ids).gte('mes', mesDesde),
    todas<EntradaVista['metasDiarias'][number]>('las metas', (a, b) =>
      servicio
        .from('bi_metas_diarias')
        .select('company_id,fecha,venta_cent')
        .in('company_id', ids)
        .gte('fecha', desde)
        .lte('fecha', finMes) // El mes completo: su suma es la meta del mes.
        .order('company_id')
        .order('fecha')
        .range(a, b),
    ),
    // Solo el margen del costeo (no el resumen completo por origen).
    servicio
      .from('sucursales_costeo_mes_sucursal')
      .select('company_id,mes,completa,completo:resumen->todos->completo')
      .in('company_id', ids)
      .gte('mes', mesDesde),
    // Rappi en una sola consulta (con la sucursal de su tienda), sin esperar la lista de tiendas.
    todas<
      Omit<RappiDia, 'company_id' | 'tienda'> & {
        rappi_tienda_id: string;
        rappi_tiendas: { company_id: number };
      }
    >('Rappi', (a, b) =>
      servicio
        // Vista (migración 140): los días antes de activarse en Rappi van sin disponibilidad, no en 0 %.
        .from('rappi_servicio_activo')
        .select(`${COLUMNAS_RAPPI},rappi_tiendas!inner(company_id)`)
        .in('rappi_tiendas.company_id', ids)
        .eq('rappi_tiendas.activa', true)
        .gte('fecha', desdeOp) // Rappi solo se usa en el periodo actual (≤ 31 días)
        .lte('fecha', hoy)
        .order('rappi_tienda_id')
        .order('fecha')
        .range(a, b),
    ),
    // Del menú solo hacen falta los apagados (la función del menú nacional arma todo y tarda segundos).
    todas<{
      rappi_tienda_id: string;
      nombre: string;
      nombre_norm: string;
      rappi_tiendas: { company_id: number };
    }>('el menú de Rappi', (a, b) =>
      servicio
        .from('rappi_menu_productos')
        .select('rappi_tienda_id,nombre,nombre_norm,rappi_tiendas!inner(company_id)')
        .in('rappi_tiendas.company_id', ids)
        .eq('rappi_tiendas.activa', true)
        .eq('activo', true)
        .is('eliminado_en', null)
        .eq('disponible', false)
        .order('rappi_tienda_id')
        .order('producto_id')
        .range(a, b),
    ).catch((e) => {
      // Sin menú el panel sigue (solo faltan los apagados).
      console.error('[franquiciatarios/panel] menú de Rappi:', e instanceof Error ? e.message : e);
      menuFallo = true;
      return [];
    }),
    servicio.from('rappi_tiendas').select('company_id').in('company_id', ids).eq('activa', true),
    // Sucursales con menú leído (al menos un producto activo), una consulta de 1 renglón por sucursal.
    Promise.all(
      ids.map((id) =>
        servicio
          .from('rappi_menu_productos')
          .select('rappi_tienda_id,rappi_tiendas!inner(company_id)')
          .eq('rappi_tiendas.company_id', id)
          .eq('rappi_tiendas.activa', true)
          .eq('activo', true)
          .is('eliminado_en', null)
          .limit(1)
          .then((r) => {
            if (r.error) throw new Error(r.error.message);
            return r.data.length ? id : null;
          }),
      ),
    ).catch((e) => {
      console.error(
        '[franquiciatarios/panel] menú de Rappi (cobertura):',
        e instanceof Error ? e.message : e,
      );
      menuFallo = true;
      return [] as (number | null)[];
    }),
  ]);
  if (hoyRpc.error || metas.error || costeo.error || conTienda.error)
    throw new Error('No se pudieron leer las ventas o las metas. Intenta de nuevo.');

  const menuDe = new Map<number, EntradaVista['menu'][number]>();
  // Toda sucursal con menú leído entra, aunque no tenga apagados: es el denominador del 80 % «de la marca».
  for (const id of conMenu) if (id !== null) menuDe.set(id, { company_id: id, apagados: [] });
  for (const x of apagados) {
    const id = x.rappi_tiendas.company_id;
    const m = menuDe.get(id) ?? { company_id: id, apagados: [] };
    m.apagados.push({ clave: x.nombre_norm, nombre: x.nombre });
    menuDe.set(id, m);
  }
  const lectura: Lectura = {
    hoy,
    tablero: armarHoy(hoyRpc.data as RpcHoy, cfgs).sucursales,
    dias,
    metas: (metas.data ?? []) as EntradaVista['metas'],
    metasDiarias,
    costeo: (
      (costeo.data ?? []) as unknown as {
        company_id: number;
        mes: string;
        completa: boolean;
        completo: CosteoResumen['completo'] | null;
      }[]
    ).map((c) => ({
      company_id: c.company_id,
      mes: c.mes,
      completa: c.completa,
      margen:
        c.completo && Number(c.completo.ventaSinIvaCent) > 0
          ? Number(c.completo.margenCent) / Number(c.completo.ventaSinIvaCent)
          : null,
    })),
    rappi: rappi.map(({ rappi_tiendas, ...r }) => ({
      ...r,
      tienda: r.rappi_tienda_id,
      company_id: rappi_tiendas.company_id,
    })),
    conRappi: [
      ...new Set(((conTienda.data ?? []) as { company_id: number }[]).map((t) => Number(t.company_id))),
    ],
    menu: menuFallo ? [] : [...menuDe.values()],
  };
  if (menuFallo) parciales.add(lectura);
  return lectura;
}

/**
 * Todo lo que necesitan el panel, el rendimiento y la comparativa: ventas, metas, costeo, Rappi y menú (servicio, en
 * caché) y la operación (checklist y conteos, con la sesión del usuario), en paralelo.
 */
export async function leerEntradaVista(
  db: Db,
  sucursales: SucursalBase[],
  cfgs: ConfigSucursal[],
): Promise<EntradaVista> {
  const servicio = clienteServicio();
  if (!servicio) throw new Error('Falta la llave de servicio para leer las ventas.');
  const ids = sucursales.map((s) => s.companyId).sort((a, b) => a - b);
  const hoy = enZona(new Date(), cfgs[0].zona).fecha;
  const clave = `${ids.join(',')}|${hoy}`;
  // Una sola lectura del día de operación (cambia a las 4:00) para la clave, la operación y los cálculos.
  const diaOp = diaOperacion();
  const [ventas, operacion] = await Promise.all([
    cacheVentas.obtener(
      clave,
      () => leerVentas(servicio, ids, cfgs, hoy),
      (v) => (parciales.has(v) ? TTL_PARCIAL : TTL_VENTAS),
    ),
    cacheOperacion.obtener(
      `${clave}|${diaOp}`,
      () => leerOperacion(db, ids, ventanaLectura(hoy).desdeOp, hoy, diaOp),
      () => TTL_OPERACION,
    ),
  ]);
  return { ...ventas, diaOperacion: diaOp, sucursales, operacion };
}
