import 'server-only';
import type { ConfigSucursal } from '../../sucursales/config';
import { clienteServicio } from '../../sucursales/corte-servidor';
import { armarHoy, type RpcHoy } from '../../sucursales/resumen';
import { enZona, sumarDias } from '../../sucursales/tiempo';
import type { CosteoResumen } from '../../sucursales/costeo';
import { armarDia, diaOperacion, plantillaVigente } from '../dia';
import type { Db } from '../servidor';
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
): Promise<OperacionSucursal[]> {
  const desdeOp = [desde, sumarDias(hoy, -(UMBRALES.diasPlataforma - 1))].sort()[0];
  const diaHoy = diaOperacion();
  const [plantillas, checklists, conteos, incidencias] = await Promise.all([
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
  ]);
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
    };
  });
}

/**
 * Todo lo que necesitan el panel, el rendimiento y la comparativa, de una vez: ventas desde el inicio del periodo
 * anterior (o 14 días / el mes, lo que sea antes) hasta hoy, metas, costeo, Rappi, menú y operación.
 */
export async function leerEntradaVista(
  db: Db,
  sucursales: SucursalBase[],
  cfgs: ConfigSucursal[],
  /** Periodo que se va a mostrar (para leer desde su periodo anterior); sin él, el mes en curso. */
  clave: ClavePeriodo = 'mes',
): Promise<EntradaVista> {
  const servicio = clienteServicio();
  if (!servicio) throw new Error('Falta la llave de servicio para leer las ventas.');
  const ids = sucursales.map((s) => s.companyId);
  const hoy = enZona(new Date(), cfgs[0].zona).fecha;
  const desde = leerDesde(hoy, periodoDe(clave, hoy));
  const mesDesde = `${sumarDias(`${desde.slice(0, 7)}-01`, -1).slice(0, 7)}-01`;

  const tiendasP = servicio
    .from('rappi_tiendas')
    .select('rappi_tienda_id,company_id')
    .in('company_id', ids)
    .eq('activa', true);
  const [hoyRpc, dias, metas, metasDiarias, costeo, tiendas, menu, operacion] = await Promise.all([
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
        .lte('fecha', hoy)
        .order('company_id')
        .order('fecha')
        .range(a, b),
    ),
    servicio
      .from('sucursales_costeo_mes_sucursal')
      .select('company_id,mes,completa,resumen')
      .in('company_id', ids)
      .gte('mes', mesDesde),
    tiendasP,
    servicio.rpc('sucursales_menu_nacional_base', { p_companias: ids }),
    leerOperacion(db, ids, desde, hoy),
  ]);
  if (hoyRpc.error || metas.error || costeo.error || tiendas.error)
    throw new Error('No se pudieron leer las ventas o las metas. Intenta de nuevo.');

  const tiendaDe = new Map(
    ((tiendas.data ?? []) as { rappi_tienda_id: string; company_id: number }[]).map((t) => [
      t.rappi_tienda_id,
      t.company_id,
    ]),
  );
  const rappi = tiendaDe.size
    ? await todas<Omit<RappiDia, 'company_id' | 'tienda'> & { rappi_tienda_id: string }>('Rappi', (a, b) =>
        servicio
          .from('rappi_servicio_dia')
          .select('*')
          .in('rappi_tienda_id', [...tiendaDe.keys()])
          .gte('fecha', desde)
          .lte('fecha', hoy)
          .order('rappi_tienda_id')
          .order('fecha')
          .range(a, b),
      )
    : [];

  // Menú de Rappi por sucursal: productos (el mayor de sus tiendas) y los apagados de cualquiera de ellas.
  type Menu = {
    por_tienda?: { tienda: string; productos: number }[];
    apagados?: { tienda: string; tipo: string; nombre: string; nombre_norm: string }[];
  } | null;
  const menuDe = new Map<number, EntradaVista['menu'][number]>();
  const fila = (id: number) => {
    const x = menuDe.get(id) ?? { company_id: id, productos: 0, apagados: [] };
    menuDe.set(id, x);
    return x;
  };
  if (menu.error) console.error('[franquiciatarios/panel] menú de Rappi:', menu.error.message);
  else {
    const m = menu.data as Menu;
    for (const t of m?.por_tienda ?? []) {
      const id = tiendaDe.get(t.tienda);
      if (id !== undefined) fila(id).productos = Math.max(fila(id).productos, Number(t.productos));
    }
    for (const x of m?.apagados ?? []) {
      const id = tiendaDe.get(x.tienda);
      if (id !== undefined && x.tipo === 'producto')
        fila(id).apagados.push({ clave: x.nombre_norm, nombre: x.nombre });
    }
  }

  return {
    hoy,
    diaOperacion: diaOperacion(),
    sucursales,
    tablero: armarHoy(hoyRpc.data as RpcHoy, cfgs).sucursales,
    dias,
    metas: (metas.data ?? []) as EntradaVista['metas'],
    metasDiarias,
    costeo: (
      (costeo.data ?? []) as {
        company_id: number;
        mes: string;
        completa: boolean;
        resumen: Record<string, CosteoResumen>;
      }[]
    ).map((c) => {
      const r = c.resumen?.todos?.completo;
      return {
        company_id: c.company_id,
        mes: c.mes,
        completa: c.completa,
        margen: r && r.ventaSinIvaCent > 0 ? r.margenCent / r.ventaSinIvaCent : null,
      };
    }),
    rappi: rappi.map((r) => ({
      ...r,
      tienda: r.rappi_tienda_id,
      company_id: tiendaDe.get(r.rappi_tienda_id)!,
    })),
    conRappi: [...new Set(tiendaDe.values())],
    menu: [...menuDe.values()],
    operacion,
  };
}
