import 'server-only';
import { abiertaDesde, type ConfigSucursal } from './config';
import type { LecturaInfo, RespuestaRango } from './contratos';
import { conRappi, hoyLocal, leerVentana, sucursalInfo, type FuenteRappi } from './datos';
import {
  etiquetaPago,
  filtrarOrigen,
  pagos,
  variacion,
  type CatalogoNombres,
  type FiltroOrigen,
  type ProductoResumen,
  type Resumen,
} from './metricas';
import type { Origen, PedidoNormal } from './normalizar';
import { anioAntes, ventanasRapido, type IdRapido, type Tramo } from './periodo-rapido';
import { resumirDia } from './resumen';
import { diasEntre, sumarDias } from './tiempo';

/** Respuesta de sucursales_periodo (migración 147): filas compactas de los días cerrados. */
export interface RpcPeriodoSucursal {
  primera: string | null;
  /** Días del periodo sin cierre guardado. */
  abiertos: string[];
  rappi_zoho: string | null;
  /** [fecha, origen, pedidos, venta, descuento, líneas] */
  dias: [string, Origen, number, number, number, number][];
  /** [origen, hora, pedidos, venta] */
  horas: [Origen, number, number, number][];
  /** [clave, código, nombre, origen, líneas, importe]; sin clave, el Rappi de Zoho. */
  productos: [string | null, string | null, string, Origen, number, number][];
  /** [origen, método, pedidos, venta] */
  pagos: [Origen, string, number, number][];
}
export type FuentePeriodo = (
  desde: string,
  hasta: string,
  detalle: boolean,
) => Promise<RpcPeriodoSucursal | null>;

const VACIO: RpcPeriodoSucursal = {
  primera: null,
  abiertos: [],
  rappi_zoho: null,
  dias: [],
  horas: [],
  productos: [],
  pagos: [],
};
/** Hasta cuántos días atrás se lee de la API un día sin cierre: el de ayer, antes de las 5:35, o uno que falló. */
const DIAS_SIN_CIERRE = 3;

/** Un día leído de la API, en las mismas filas que devuelve la base. Exportada para las pruebas y el arnés visual. */
export function filasDelDia(
  cfg: ConfigSucursal,
  fecha: string,
  ps: PedidoNormal[],
  catalogo?: CatalogoNombres,
) {
  const r = resumirDia({
    companyId: cfg.companyId,
    fecha,
    leidoEn: new Date(0),
    corteSegundo: 86400,
    completa: true,
    pedidos: ps,
    catalogo,
  });
  const de = <T>(x: Partial<Record<Origen, T>>) => Object.entries(x) as [Origen, T][];
  return {
    dias: de(r.origenes).map(([o, t]): RpcPeriodoSucursal['dias'][number] => [
      fecha,
      o,
      t.pedidos,
      t.venta_cent,
      t.descuento_cent,
      t.lineas,
    ]),
    horas: de(r.horas).flatMap(([o, [pedidos, venta]]) =>
      pedidos.map((n, h): RpcPeriodoSucursal['horas'][number] => [o, h, n, venta[h]]),
    ),
    productos: r.productos.flatMap(([clave, codigo, nombre, por]) =>
      de(por).map(([o, [lineas, importe]]): RpcPeriodoSucursal['productos'][number] => [
        clave,
        codigo,
        nombre,
        o,
        lineas,
        importe,
      ]),
    ),
    pagos: de(r.origenes).flatMap(([o]) =>
      pagos(filtrarOrigen(ps, o as FiltroOrigen)).map((p): RpcPeriodoSucursal['pagos'][number] => [
        o,
        p.metodo,
        p.pedidos,
        p.ventaCent,
      ]),
    ),
  };
}

const sumar = (a: RpcPeriodoSucursal, bs: ReturnType<typeof filasDelDia>[]): RpcPeriodoSucursal => ({
  ...a,
  dias: [...a.dias, ...bs.flatMap((b) => b.dias)],
  horas: [...a.horas, ...bs.flatMap((b) => b.horas)],
  productos: [...a.productos, ...bs.flatMap((b) => b.productos)],
  pagos: [...a.pagos, ...bs.flatMap((b) => b.pagos)],
});

/**
 * Totales del periodo. Lo que no se guarda por día (pedidos con descuento, promociones que paga Rappi, saldo de la app)
 * queda en cero y la pantalla no lo muestra (`rapido` en la respuesta).
 */
function resumenDe(dias: RpcPeriodoSucursal['dias']): Resumen {
  let ventaCent = 0;
  let pedidos = 0;
  let descuentoCent = 0;
  let lineas = 0;
  for (const [, , p, v, d, l] of dias) {
    pedidos += p;
    ventaCent += v;
    descuentoCent += d;
    lineas += l;
  }
  const lista = ventaCent + descuentoCent;
  return {
    ventaCent,
    pedidos,
    ticketCent: pedidos ? Math.round(ventaCent / pedidos) : null,
    descuentoCent,
    tasaDescuento: lista > 0 ? descuentoCent / lista : null,
    pedidosConDescuento: 0,
    lineas,
    netoCent: null,
    // Solo se muestra en Rappi: ahí la venta completa es la neta más el descuento que paga la tienda.
    brutoCent: lista,
    descuentoRappiCent: 0,
    saldoAppCent: 0,
  };
}

const nombreComun = (n: string) => n.trim().replace(/\s+/g, ' ').toLocaleLowerCase('es');

/**
 * Productos del periodo. Una fila sin código (o el Rappi de Zoho, que solo trae nombre) se une al código del mismo
 * nombre si en el periodo ese nombre tiene uno solo, como en `identificador`; si no, queda aparte.
 */
export function productosDe(
  filas: RpcPeriodoSucursal['productos'],
  cuenta: (o: Origen) => boolean,
  catalogo?: CatalogoNombres,
): ProductoResumen[] {
  const codigos = new Map<string, Set<string>>();
  const anotar = (nombre: string, codigo: string) => {
    const n = nombreComun(nombre);
    codigos.set(n, (codigos.get(n) ?? new Set<string>()).add(codigo));
  };
  for (const [clave, codigo, nombre] of filas) if (clave?.startsWith('codigo:')) anotar(nombre, codigo!);
  // El catálogo solo ayuda con los nombres que no se vendieron con código.
  const vendidos = new Set(codigos.keys());
  for (const [nombre, codigo] of catalogo ?? [])
    if (!vendidos.has(nombreComun(nombre))) anotar(nombre, codigo);
  const m = new Map<
    string,
    { codigo: string; sinCodigo: boolean; nombres: Map<string, number>; lineas: number; cent: number }
  >();
  let total = 0;
  for (const [clave, codigo, nombre, origen, lineas, cent] of filas) {
    if (!cuenta(origen)) continue;
    total += cent;
    const vistos = clave?.startsWith('codigo:') ? null : codigos.get(nombreComun(nombre));
    const unico = clave?.startsWith('codigo:') ? codigo! : vistos?.size === 1 ? [...vistos][0] : null;
    const k = unico !== null ? `codigo:${unico}` : `nombre:${nombreComun(nombre)}`;
    const x = m.get(k) ?? {
      codigo: unico ?? nombre,
      sinCodigo: unico === null,
      nombres: new Map<string, number>(),
      lineas: 0,
      cent: 0,
    };
    x.lineas += lineas;
    x.cent += cent;
    x.nombres.set(nombre, (x.nombres.get(nombre) ?? 0) + lineas);
    m.set(k, x);
  }
  return [...m]
    .map(([clave, x]) => ({
      clave,
      codigo: x.codigo,
      ...(x.sinCodigo ? { sinCodigo: true as const } : {}),
      nombre: [...x.nombres].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0][0],
      importeCent: x.cent,
      extraCustomsCent: 0,
      lineas: x.lineas,
      pedidos: 0,
      participacion: total > 0 ? x.cent / total : null,
      tamanos: [],
      customs: [],
    }))
    .sort((a, b) => b.importeCent - a.importeCent || a.clave.localeCompare(b.clave));
}

const dentro = (f: string, t: Tramo) => f >= t.desde && f <= t.hasta;

/**
 * Esta semana, Este mes, Mes anterior o Este año de una sucursal. Los días cerrados salen de la base; hoy (y su par en la
 * comparación, para cortarlo a la misma hora) se leen de la API. Devuelve null si la base no contesta.
 */
export async function construirPeriodoRapido(
  cfg: ConfigSucursal,
  origen: FiltroOrigen,
  id: IdRapido,
  fuentes: { leer: FuentePeriodo; catalogo?: CatalogoNombres | null; rappi?: FuenteRappi },
): Promise<RespuestaRango | null> {
  const hoy = hoyLocal(cfg);
  const v = ventanasRapido(id, hoy.fecha);
  const { periodo } = v;
  const catalogo = fuentes.catalogo ?? undefined;
  const incluyeHoy = periodo.hasta >= hoy.fecha;
  const cerradoHasta = incluyeHoy ? sumarDias(hoy.fecha, -1) : periodo.hasta;
  const baseHasta = v.parDeHoy ? sumarDias(v.parDeHoy, -1) : v.base.hasta;
  const { rappi } = fuentes;
  const sinRappi = new Set<string>();
  const leerDia = (f: string) =>
    leerVentana(cfg, f, f).then((l) =>
      conRappi(
        l,
        rappi &&
          (async (d, h) => {
            const x = await rappi(d, h);
            if (!x) sinRappi.add(f);
            return x;
          }),
      ),
    );
  const [guardado, guardadoBase, lecturaHoy, lecturaPar] = await Promise.all([
    periodo.desde <= cerradoHasta ? fuentes.leer(periodo.desde, cerradoHasta, true) : VACIO,
    v.base.desde <= baseHasta ? fuentes.leer(v.base.desde, baseHasta, false) : VACIO,
    incluyeHoy ? leerDia(hoy.fecha) : null,
    v.parDeHoy ? leerDia(v.parDeHoy) : null,
  ]);
  if (!guardado || !guardadoBase) return null;

  // ——— Periodo ———
  const primera = guardado.primera ?? guardadoBase.primera;
  const conHistorial = (f: string) => (primera === null || f >= primera) && abiertaDesde(cfg, f);
  // Con fecha de apertura, un día sin guardar desde que abrió falta de verdad; sin ella, antes de `primera` no hay historial.
  const sinCierre = guardado.abiertos.filter((f) => (cfg.apertura ? abiertaDesde(cfg, f) : conHistorial(f)));
  const porLeer = sinCierre.filter((f) => diasEntre(f, hoy.fecha) <= DIAS_SIN_CIERRE);
  const leidos = await Promise.all(porLeer.map(leerDia));
  const vivos = [
    ...leidos.map((l) => ({ l, fecha: l.desde })),
    ...(lecturaHoy ? [{ l: lecturaHoy, fecha: hoy.fecha }] : []),
  ];
  /** Días sin leer (no suman) o leídos a medias. */
  const incompletos = new Map<string, 'sin-lectura' | 'parcial'>(
    sinCierre.filter((f) => !porLeer.includes(f)).map((f) => [f, 'sin-lectura']),
  );
  for (const { l, fecha } of vivos)
    if (l.estado !== 'completa')
      incompletos.set(
        fecha,
        // Con el filtro de Rappi, un día al que solo le faltó Rappi no tiene nada que mostrar.
        l.estado === 'error' || (origen === 'rappi' && sinRappi.has(fecha)) ? 'sin-lectura' : 'parcial',
      );
  const faltan = [...incompletos].filter(([f, x]) => x === 'sin-lectura' && f !== hoy.fecha).length;
  const avisos: string[] = [];
  if (faltan) avisos.push(`${faltan} ${faltan === 1 ? 'día' : 'días'} sin lectura completa: no se suman.`);
  if (lecturaHoy?.estado === 'error') avisos.push('No se pudo leer hoy: se muestran los días cerrados.');
  for (const { l } of vivos) if (l.estado === 'parcial') avisos.push(...l.avisos);
  const datos = sumar(
    guardado,
    vivos
      .filter(({ l }) => l.estado !== 'error')
      .map(({ l, fecha }) =>
        filasDelDia(
          cfg,
          fecha,
          // Un pedido con hora posterior a la actual (reloj del punto de venta adelantado) todavía no cuenta.
          l.pedidos.filter((p) => fecha !== hoy.fecha || p.segundo <= hoy.segundo),
          catalogo,
        ),
      ),
  );
  const completa = !incompletos.size;
  // Hoy no siempre entra en el cambio: si solo falla hoy, el cambio de los días cerrados sigue valiendo.
  const comparableCompleto = !!v.comparable && ![...incompletos.keys()].some((f) => dentro(f, v.comparable!));
  // Sin una sola venta y con días sin leer no se sabe si vendió: es un error, no venta cero.
  const nDias = diasEntre(periodo.desde, periodo.hasta) + 1;
  const sinLeer = [...incompletos.values()].filter((x) => x === 'sin-lectura').length;
  const nadaLeido = sinLeer > 0 && (!datos.dias.length || sinLeer === nDias);

  // ——— Periodo con el que se compara ———
  const base = sumar(
    guardadoBase,
    lecturaPar && lecturaPar.estado !== 'error'
      ? [
          filasDelDia(
            cfg,
            v.parDeHoy!,
            lecturaPar.pedidos.filter((p) => p.segundo <= hoy.segundo),
          ),
        ]
      : [],
  );
  const faltanBase = new Set(guardadoBase.abiertos.filter(conHistorial));
  const baseCompleta = !faltanBase.size && (!lecturaPar || lecturaPar.estado === 'completa');
  const sinBase: NonNullable<RespuestaRango['rapido']>['sinBase'] = !abiertaDesde(cfg, v.base.desde)
    ? { motivo: 'apertura', fecha: cfg.apertura! }
    : primera !== null && v.base.desde < primera
      ? { motivo: 'historial', fecha: primera }
      : !v.comparable
        ? { motivo: 'primer-dia', fecha: hoy.fecha }
        : null;

  // ——— Con el filtro de origen ———
  const cuenta = (o: Origen) => origen === 'todos' || o === origen;
  const dias = datos.dias.filter((d) => cuenta(d[1]));
  const diasBase = base.dias.filter((d) => cuenta(d[1]));
  const kpis = resumenDe(dias);
  const kpisBase = baseCompleta && !sinBase ? resumenDe(diasBase) : null;
  const iguales = v.comparable ? resumenDe(dias.filter((d) => dentro(d[0], v.comparable!))) : null;
  const porFecha = (xs: RpcPeriodoSucursal['dias']) => {
    const m = new Map<string, { pedidos: number; ventaCent: number }>();
    for (const [f, , pedidos, venta] of xs) {
      const x = m.get(f) ?? { pedidos: 0, ventaCent: 0 };
      m.set(f, { pedidos: x.pedidos + pedidos, ventaCent: x.ventaCent + venta });
    }
    return m;
  };
  const suma = porFecha(dias);
  const sumaBase = porFecha(diasBase);
  const cero = { pedidos: 0, ventaCent: 0 };
  const baseLeida = (fb: string) =>
    fb <= v.base.hasta &&
    conHistorial(fb) &&
    !faltanBase.has(fb) &&
    (fb !== v.parDeHoy || lecturaPar?.estado === 'completa');
  /** El día que le toca en la base; null si no tiene par o ese día no está leído. */
  const parDe = (f: string, i: number) => {
    // Hoy a medias solo se compara con un día cortado a la misma hora; el 29 de febrero no tiene par en el año anterior.
    if ((f === hoy.fecha && !v.parDeHoy) || (id === 'anio' && f.endsWith('-02-29'))) return null;
    const fb = id === 'anio' ? anioAntes(f) : sumarDias(v.base.desde, i);
    return baseLeida(fb) ? { fecha: fb, ...(sumaBase.get(fb) ?? cero) } : null;
  };
  const porDia = Array.from({ length: nDias }, (_, i) => {
    const fecha = sumarDias(periodo.desde, i);
    const incompleto = incompletos.get(fecha);
    return {
      fecha,
      ...(suma.get(fecha) ?? cero),
      base: parDe(fecha, i),
      ...(incompleto ? { incompleto } : {}),
    };
  });
  /** El año, mes por mes. Un mes tiene base si todos sus días cerrados se leyeron, igual que los mismos del año anterior. */
  const mesesDelAnio = () => {
    const meses = new Map<string, typeof porDia>();
    for (const d of porDia) {
      const mes = d.fecha.slice(0, 7);
      meses.set(mes, [...(meses.get(mes) ?? []), d]);
    }
    return [...meses].map(([mes, ds]) => {
      const cerrados = ds.filter((d) => d.fecha !== hoy.fecha);
      const desde = anioAntes(`${mes}-01`);
      // Un mes ya cerrado va contra el mes entero; el que está en curso, hasta el par de ayer.
      const siguiente = sumarDias(`${mes}-28`, 4).slice(0, 7);
      const fin = sumarDias(anioAntes(`${siguiente}-01`), -1);
      const par = cerrados.length ? anioAntes(cerrados.at(-1)!.fecha) : null;
      const hasta = !par ? null : hoy.fecha.startsWith(mes) ? par : fin < v.base.hasta ? fin : v.base.hasta;
      const diasPar = hasta
        ? Array.from({ length: diasEntre(desde, hasta) + 1 }, (_, i) => sumarDias(desde, i))
        : [];
      const conBase = diasPar.length > 0 && cerrados.every((d) => !d.incompleto) && diasPar.every(baseLeida);
      const sumarDe = (xs: { pedidos: number; ventaCent: number }[]) => ({
        pedidos: xs.reduce((s, x) => s + x.pedidos, 0),
        ventaCent: xs.reduce((s, x) => s + x.ventaCent, 0),
      });
      return {
        mes,
        ...sumarDe(ds),
        sinLeer: ds.filter((d) => d.incompleto === 'sin-lectura').length,
        sinLectura: ds.every((d) => d.incompleto === 'sin-lectura'),
        base: conBase
          ? { desde, hasta: hasta!, ...sumarDe(diasPar.map((f) => sumaBase.get(f) ?? cero)) }
          : null,
      };
    });
  };
  const horas = (xs: RpcPeriodoSucursal['horas']) => {
    const h = Array.from({ length: 24 }, () => ({ pedidos: 0, ventaCent: 0 }));
    for (const [o, hora, pedidos, venta] of xs)
      if (cuenta(o)) {
        h[hora].pedidos += pedidos;
        h[hora].ventaCent += venta;
      }
    return h;
  };
  const totalOrigenes = datos.dias.reduce((s, d) => s + d[3], 0);
  const productos = productosDe(datos.productos, cuenta, catalogo);
  const productosCent = productos.reduce((s, p) => s + p.importeCent, 0);
  const lectura = (
    t: Tramo,
    estado: LecturaInfo['estado'],
    leidoEn: number,
    pedidos: number,
    notas: string[],
  ): LecturaInfo => ({
    ...t,
    leidoEn,
    estado,
    error: estado === 'error' ? 'No se pudo leer el periodo.' : null,
    avisos: notas,
    totalDeclarado: null,
    pedidos,
  });
  const ahora = Date.now();
  return {
    sucursal: sucursalInfo(cfg),
    origen,
    periodo: { ...periodo, dias: nDias, incluyeHoy },
    base: v.base,
    generadoEn: ahora,
    lecturas: {
      periodo: lectura(
        periodo,
        nadaLeido ? 'error' : completa ? 'completa' : 'parcial',
        lecturaHoy?.leidoEn ?? ahora,
        kpis.pedidos,
        [...new Set(avisos)],
      ),
      base: lectura(
        v.base,
        baseCompleta ? 'completa' : 'parcial',
        lecturaPar?.leidoEn ?? ahora,
        kpisBase?.pedidos ?? 0,
        baseCompleta ? [] : ['Le faltan días por leer: no se compara.'],
      ),
    },
    kpis,
    kpisBase,
    comparativo: sinBase
      ? { venta: null, pedidos: null, ticket: null }
      : comparableCompleto && kpisBase && iguales
        ? {
            venta: variacion(iguales.ventaCent, kpisBase.pedidos ? kpisBase.ventaCent : null),
            pedidos: variacion(iguales.pedidos, kpisBase.pedidos || null),
            ticket: iguales.ticketCent === null ? null : variacion(iguales.ticketCent, kpisBase.ticketCent),
          }
        : null,
    porDia,
    porHora: { periodo: horas(datos.horas), base: kpisBase ? horas(base.horas) : null },
    origenes: (['mostrador', 'app', 'rappi', 'desconocido'] as Origen[])
      .map((o) => {
        const t = resumenDe(datos.dias.filter((d) => d[1] === o));
        return {
          origen: o,
          pedidos: t.pedidos,
          ventaCent: t.ventaCent,
          participacion: totalOrigenes > 0 ? t.ventaCent / totalOrigenes : null,
        };
      })
      .filter((o) => o.pedidos > 0),
    productosTop: productos.slice(0, 10),
    pagos: pagosDe(
      datos.pagos.filter((p) => cuenta(p[0])),
      kpis,
    ),
    conciliacion: {
      ventaCent: kpis.ventaCent,
      productosCent,
      diferenciaCent: kpis.ventaCent - productosCent,
      pedidosNoCuadran: 0,
      // La API redondea hasta 1 centavo por pedido.
      soloRedondeo: Math.abs(kpis.ventaCent - productosCent) <= kpis.pedidos,
      rappiSinNumeroOrden: 0,
    },
    rapido: {
      id,
      sinBase,
      comparable: v.comparable,
      rappiZohoHasta: cuenta('rappi') ? datos.rappi_zoho : null,
      baseSinDescuentos: cuenta('rappi') && !!base.rappi_zoho,
      porMes: id === 'anio' ? mesesDelAnio() : null,
    },
  };
}

/** Formas de pago; si a algún día le falta el detalle, la diferencia va como «Sin dato» y no se reparte. */
function pagosDe(filas: RpcPeriodoSucursal['pagos'], kpis: Resumen): RespuestaRango['pagos'] {
  const m = new Map<string, { pedidos: number; ventaCent: number }>();
  const agregar = (metodo: string, pedidos: number, ventaCent: number) => {
    const x = m.get(metodo) ?? { pedidos: 0, ventaCent: 0 };
    m.set(metodo, { pedidos: x.pedidos + pedidos, ventaCent: x.ventaCent + ventaCent });
  };
  for (const [, metodo, pedidos, venta] of filas)
    agregar(metodo === 'SIN_DATO' ? '' : metodo, pedidos, venta);
  const suma = [...m.values()].reduce((s, x) => s + x.ventaCent, 0);
  const resto = kpis.ventaCent - suma;
  if (resto > kpis.pedidos) {
    const contados = [...m.values()].reduce((s, x) => s + x.pedidos, 0);
    agregar('', Math.max(0, kpis.pedidos - contados), resto);
  }
  const total = [...m.values()].reduce((s, x) => s + x.ventaCent, 0);
  return [...m]
    .map(([metodo, x]) => ({
      metodo,
      etiqueta: etiquetaPago(metodo),
      ...x,
      participacion: total > 0 ? x.ventaCent / total : null,
    }))
    .sort((a, b) => b.ventaCent - a.ventaCent);
}
