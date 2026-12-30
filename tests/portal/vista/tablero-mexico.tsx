import { BASE } from '../../../lib/ruta';
import '../../../components/sucursales/tablero-mexico.css';
import '../../../components/portal/vitrina.css';
import { Marco } from '../../../components/portal/marco';
import { Encabezado } from '../../../components/portal/piezas';
import { VistasMexico } from '../../../components/sucursales/vistas-mexico';
import { construirServicioNacional } from '../../../lib/sucursales/servicio-nacional';
import { construirMenuNacional } from '../../../lib/sucursales/menu-rappi';
import { menuNacionalSintetico } from './menu-sintetico';
import { servicioNacionalSintetico } from './servicio-sintetico';
import { adsSintetico, soloCuenta } from './ads-sintetico';
import { ordenesSinteticas } from './ordenes-sintetico';
import {
  construirAds,
  lunesDe,
  semanaDe,
  semanaPorOmision,
  SEMANAS_TENDENCIA,
} from '../../../lib/sucursales/ads';
import { sucursalesConfiguradas as configuradas, type ConfigSucursal } from '../../../lib/sucursales/config';
import {
  armarConsumoNacional,
  armarConsumoRango,
  type RpcConsumoNacional,
  type RpcConsumoRango,
} from '../../../lib/sucursales/consumo-nacional';
import { diaLunes } from '../../../lib/sucursales/metricas';
import type { Origen, PedidoNormal } from '../../../lib/sucursales/normalizar';
import { leerConsulta, leerPeriodo, ventanasRango } from '../../../lib/sucursales/tablero-fechas';
import {
  armarProductoCiudad,
  ventanasProducto,
  type RpcProductoCiudad,
} from '../../../lib/sucursales/producto-ciudad';
import {
  armarCosteoCiudad,
  type CosteoCiudadRpc,
  type OrigenCosteo,
} from '../../../lib/sucursales/costeo-mes';
import {
  armarHoy,
  armarPeriodo,
  respuestaRango,
  resumirDia,
  type FilaResumen,
  type RpcHoy,
  type RpcPeriodo,
} from '../../../lib/sucursales/resumen';
import { diasEntre, enZona, sumarDias } from '../../../lib/sucursales/tiempo';
import { armarMeses, leerAnio } from '../../../lib/sucursales/tablero-meses';
import { mesesSinteticos } from './meses-sintetico';

/**
 * Tablero de México con DATOS SINTÉTICOS (?tablero-mexico[&semanas=4|8|12][&vacio=1]): resúmenes armados con
 * resumirDia y sumados como las RPC de la migración 37, en el navegador. Sin red, sin token y sin Auth.
 */
const parametros = new URLSearchParams(window.location.search);
// &completo=1: además, sucursales SINTÉTICAS en las ciudades de los lotes 2 a 6 (doc 15), para ver el mapa lleno.
const CIUDADES_LOTES = [
  'Toluca',
  'Metepec',
  'Pachuca',
  'Puebla',
  'Querétaro',
  'León',
  'San Miguel de Allende',
  'Aguascalientes',
  'Zacatecas',
  'San Luis Potosí',
  'Colima',
  'Puerto Vallarta',
  'Veracruz',
  'Oaxaca',
  'Tuxtla Gutiérrez',
  'Durango',
  'Torreón',
  'Tijuana',
  'Hermosillo',
  'Mérida',
  'Tulum',
  'Monterrey',
  'Morelia',
];
// ?tablero-guadalajara: el tablero de la ciudad (docs/sucursales/19) con sus 11 sucursales y el mapa de Guadalajara.
const esGdl = window.location.search.includes('tablero-guadalajara');
const sucursalesConfiguradas: ConfigSucursal[] = esGdl
  ? configuradas.filter((c) => c.ciudad === 'Guadalajara')
  : parametros.get('completo') === '1'
    ? [
        ...configuradas,
        ...CIUDADES_LOTES.map((ciudad, i) => ({
          ...configuradas[3],
          companyId: 9001 + i,
          lookerStoreId: 9001 + i,
          nombre: `${ciudad} (sintética)`,
          ciudad,
          rappiPortal: i % 3 === 0,
        })),
      ]
    : configuradas;
const vacio = parametros.get('vacio') === '1';
let semilla = 7;
const azar = () => ((semilla = (semilla * 16807) % 2147483647) - 1) / 2147483646;
const MENU: [string, string, number][] = [
  ['5IL', 'Iced Latte', 8900],
  ['1AM', 'Americano', 6200],
  ['4TW', 'True White', 7900],
  ['6CM', 'Chai Latte', 8500],
  ['3FOOD3', 'Pain au Chocolat', 5500],
  ['CROJAM', 'Croissant jamón y queso', 9900],
  ['PUMIL', 'Pumpkin Iced Latte', 10600],
  ['MATIL', 'Matcha Iced Latte', 9800],
];
let id = 1;
function diaSintetico(companyId: number, fecha: string, hasta: number, rappi: boolean): PedidoNormal[] {
  const fuerza = 0.6 + ((companyId * 37) % 100) / 100;
  const n = Math.round((55 + 40 * azar()) * fuerza);
  const ps: PedidoNormal[] = [];
  for (let i = 0; i < n; i++) {
    const segundo = Math.round((7 + 14 * Math.pow(azar(), 0.9)) * 3600);
    if (segundo > hasta) continue;
    const r = azar();
    const origen: Origen = rappi && r < 0.18 ? 'rappi' : r > 0.9 ? 'app' : 'mostrador';
    const [codigo, nombre, precio] = MENU[Math.floor(azar() * MENU.length)];
    ps.push({
      id: id++,
      fecha,
      segundo,
      hora: '',
      origen,
      ventaCent: precio,
      netoCent: null,
      descuentoCent: 0,
      metodo: origen === 'rappi' ? 'RAPPI' : 'CARTAO',
      tipo: 'EMV',
      lineas: [{ codigo, nombre, importeCent: precio, descuentoPct: 0, customs: [] }],
      numeroPedidoRappi: null,
      cuadra: true,
    });
  }
  return ps;
}

const ahora = enZona(new Date(), 'America/Mexico_City');
const hoy = ahora.fecha;
const filas: FilaResumen[] = [];
if (!vacio)
  for (const cfg of sucursalesConfiguradas)
    for (let i = 0; i <= 13 * 7; i++) {
      const fecha = sumarDias(hoy, -i);
      const corte = i === 0 ? ahora.segundo : 86400;
      filas.push(
        resumirDia({
          companyId: cfg.companyId,
          fecha,
          leidoEn: new Date(),
          corteSegundo: corte,
          // Una sucursal con lectura incompleta hoy, para ver el aviso.
          completa: !(i === 0 && cfg.companyId === 518),
          pedidos: diaSintetico(cfg.companyId, fecha, corte, !!cfg.rappiPortal),
        }),
      );
    }

/**
 * Lo mismo que sucursales_tablero_hoy, con `dia` (hoy por omisión) para todas. Como en la base, los tramos de 10 min
 * de hace más de 8 días ya no están (quedan las horas).
 */
function rpcHoy(dia = hoy): RpcHoy {
  return {
    ultimo_corte: vacio ? null : new Date(Date.now() - 4 * 60_000).toISOString(),
    dias: filas
      .filter((f) => f.fecha === dia || f.fecha === sumarDias(dia, -7))
      .map((f) => ({ ...f, tramos: f.fecha < sumarDias(hoy, -8) ? null : f.tramos, hoy: f.fecha === dia })),
  };
}

/** Lo mismo que sucursales_tablero_periodo. */
function rpcPeriodo(desde: string, hasta: string): RpcPeriodo {
  const en = filas.filter((f) => f.fecha >= desde && f.fecha <= hasta);
  const semanas = new Map<string, RpcPeriodo['semanas'][number]>();
  const dias = new Map<string, RpcPeriodo['dias'][number]>();
  const prods = new Map<string, RpcPeriodo['productos'][number]>();
  const sucursalesDe = new Map<string, Set<number>>();
  for (const f of en) {
    const semana = sumarDias(f.fecha, -diaLunes(f.fecha));
    for (const [o, t] of Object.entries(f.origenes) as [
      Origen,
      NonNullable<FilaResumen['origenes'][Origen]>,
    ][]) {
      const k = `${f.company_id}|${semana}|${o}`;
      const s = semanas.get(k) ?? {
        company_id: f.company_id,
        semana,
        origen: o,
        pedidos: 0,
        venta_cent: 0,
        descuento_cent: 0,
        lineas: 0,
        dias: 0,
      };
      s.pedidos += t.pedidos;
      s.venta_cent += t.venta_cent;
      s.lineas += t.lineas;
      s.dias++;
      semanas.set(k, s);
      const d = dias.get(`${f.fecha}|${o}`) ?? { fecha: f.fecha, origen: o, pedidos: 0, venta_cent: 0 };
      d.pedidos += t.pedidos;
      d.venta_cent += t.venta_cent;
      dias.set(`${f.fecha}|${o}`, d);
    }
    for (const [clave, codigo, nombre, por] of f.productos) {
      (sucursalesDe.get(clave) ?? sucursalesDe.set(clave, new Set()).get(clave)!).add(f.company_id);
      for (const [o, [lineas, importe]] of Object.entries(por) as [Origen, [number, number]][]) {
        const p = prods.get(`${clave}|${o}`) ?? {
          clave,
          codigo,
          nombre,
          origen: o,
          lineas: 0,
          importe_cent: 0,
          sucursales: 0,
        };
        p.lineas += lineas;
        p.importe_cent += importe;
        prods.set(`${clave}|${o}`, p);
      }
    }
  }
  return {
    dias_leidos: en.length,
    incompletos: en.filter((f) => !f.completa).length,
    semanas: [...semanas.values()],
    dias: [...dias.values()],
    productos: [...prods.values()].map((p) => ({ ...p, sucursales: sucursalesDe.get(p.clave)!.size })),
  };
}

/** Lo mismo que sucursales_ciudad_producto (migración 129) sobre los renglones sintéticos. */
function rpcProducto(
  companias: number[],
  desde: string,
  hasta: string,
  pedida: string | null,
  c: { desde: string; hasta: string; baseDesde: string; baseHasta: string } | null,
): RpcProductoCiudad {
  const de = (a: string, b: string) => filas.filter((f) => companias.includes(f.company_id) && f.fecha >= a && f.fecha <= b);
  const periodo = rpcPeriodo(desde, hasta);
  const productos = periodo.productos;
  const porImporte = new Map<string, number>();
  for (const p of productos) porImporte.set(p.clave, (porImporte.get(p.clave) ?? 0) + p.importe_cent);
  const clave = pedida ?? [...porImporte].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  const lineas: RpcProductoCiudad['lineas'] = [];
  for (const f of [...de(desde, hasta), ...(c ? de(c.baseDesde, c.baseHasta) : [])])
    for (const [k, , , por] of f.productos)
      if (k === clave)
        for (const [o, [l, imp]] of Object.entries(por) as [Origen, [number, number]][])
          lineas.push({ company_id: f.company_id, fecha: f.fecha, origen: o, lineas: l, importe_cent: imp });
  const cuenta = (id: number, a: string, b: string) => de(a, b).filter((f) => f.company_id === id).length;
  return {
    clave,
    productos,
    dias: companias.map((id) => ({
      company_id: id,
      dias: cuenta(id, desde, hasta),
      incompletos: de(desde, hasta).filter((f) => f.company_id === id && !f.completa).length,
      comp: c ? cuenta(id, c.desde, c.hasta) : null,
      base: c ? cuenta(id, c.baseDesde, c.baseHasta) : null,
    })),
    lineas,
  };
}

/** Consumo nacional sintético: 20 insumos de 4 categorías, tres meses, una sucursal incompleta. */
const MESES_CONSUMO = ['2026-10-01', '2026-09-01', '2026-08-01'];
const INSUMOS_CONSUMO: [string, string, string, string, number | null, number][] = [
  ['LECHE ENTERA', 'ml', 'PERECEDEROS', 'le', 1000, 42000],
  ['LECHE DESLACTOSADA', 'ml', 'PERECEDEROS', 'ld', 1000, 15000],
  ['LECHE DE AVENA', 'ml', 'PERECEDEROS', 'la', 946, 9000],
  ['CREMA PARA BATIR', 'ml', 'PERECEDEROS', 'cb', 1000, 3200],
  ['CROISSANT CONGELADO', 'pza', 'PERECEDEROS', 'cc', 24, 520],
  ['CAFÉ HOUSE BLEND', 'gr', 'CAFÉ', 'ch', 1000, 18000],
  ['CAFÉ DESCAFEINADO', 'gr', 'CAFÉ', 'cd', 1000, 2200],
  ['CAFÉ ESPECIAL DEL MES', 'gr', 'CAFÉ', 'ce', 500, 3100],
  ['CAFÉ PARA FILTRADO', 'gr', 'CAFÉ', 'cf', 1000, 4800],
  ['VASO 12 OZ', 'pza', 'DESECHABLES', 'v12', 1000, 3400],
  ['VASO 16 OZ', 'pza', 'DESECHABLES', 'v16', 1000, 5200],
  ['TAPA 12 OZ', 'pza', 'DESECHABLES', 't12', 1000, 3400],
  ['TAPA 16 OZ', 'pza', 'DESECHABLES', 't16', 1000, 5200],
  ['POPOTE', 'pza', 'DESECHABLES', 'po', 500, 4100],
  ['SERVILLETA', 'pza', 'DESECHABLES', 'se', 2000, 9800],
  ['JARABE DE VAINILLA', 'ml', 'POLVOS Y JARABES', 'jv', 750, 3900],
  ['JARABE DE CARAMELO', 'ml', 'POLVOS Y JARABES', 'jc', 750, 2800],
  ['POLVO DE MATCHA', 'gr', 'POLVOS Y JARABES', 'pm', 500, 1900],
  ['POLVO DE CHAI', 'gr', 'POLVOS Y JARABES', 'pc', 1000, 3600],
  ['CACAO EN POLVO', 'gr', 'POLVOS Y JARABES', 'ca', null, 1500],
];
const PESOS_CONSUMO = new Map(
  sucursalesConfiguradas.map((c, i) => [c.companyId, 0.6 + ((i * 37) % 100) / 100]),
);
const sumaPesos = [...PESOS_CONSUMO.values()].reduce((a, b) => a + b, 0);
const factorMes = (mes: string) => (mes === '2026-10-01' ? 1 : mes === '2026-09-01' ? 0.92 : 0.85);
const CUOTA_ORIGEN = { mostrador: 0.72, rappi: 0.2, app: 0.08 } as const;
const ORIGENES_CONSUMO = Object.keys(CUOTA_ORIGEN) as (keyof typeof CUOTA_ORIGEN)[];
function rpcConsumo(mes: string): RpcConsumoNacional {
  const anterior = MESES_CONSUMO[MESES_CONSUMO.indexOf(mes) + 1];
  return {
    meses: MESES_CONSUMO,
    sucursales_anterior: anterior ? sucursalesConfiguradas.length : 0,
    sucursales: sucursalesConfiguradas.map((c, i) => ({
      company_id: c.companyId,
      calculado_en: '2026-11-01T06:00:00Z',
      recetas_leidas_en: '2026-11-01T05:00:00Z',
      completa: c.companyId !== 518,
      cobertura: {
        mostrador: {
          lineas: 400 + i * 10,
          incluidas: 372 + i * 10,
          generico: 4,
          sinCodigo: 6,
          sinEnlace: 18,
        },
      },
      sin_receta: {
        mostrador: [
          { nombre: 'Sandwich del día', unidades: 14 + i, sinCodigo: false },
          { nombre: 'Galleta especial', unidades: 6, sinCodigo: true },
        ],
      },
    })),
    insumos: INSUMOS_CONSUMO.flatMap(([insumo, unidad, categoria, clave, presentacion, base]) =>
      ORIGENES_CONSUMO.map((origen) => ({
        insumo_id: clave,
        insumo,
        unidad,
        categoria,
        presentacion,
        origen,
        cantidad: Math.round(base * factorMes(mes) * CUOTA_ORIGEN[origen]),
      })),
    ),
    // Todas las sucursales tienen ambos meses: lo actual comparable es lo actual completo.
    actual_comun: anterior
      ? INSUMOS_CONSUMO.flatMap(([, , , clave, , base]) =>
          ORIGENES_CONSUMO.map((origen) => ({
            insumo_id: clave,
            origen,
            cantidad: Math.round(base * factorMes(mes) * CUOTA_ORIGEN[origen]),
          })),
        )
      : [],
    anterior: anterior
      ? INSUMOS_CONSUMO.flatMap(([, , , clave, , base]) =>
          ORIGENES_CONSUMO.map((origen) => ({
            insumo_id: clave,
            origen,
            cantidad: Math.round(
              base * factorMes(anterior) * CUOTA_ORIGEN[origen] * (clave === 'ce' ? 1.4 : 1),
            ),
          })),
        )
      : [],
  };
}

const fetchNavegador = window.fetch.bind(window);
window.fetch = async (entrada, init) => {
  const url = new URL(String(entrada), window.location.origin);
  // El portal pide con el prefijo (lib/ruta.ts, `publica`); aquí se compara sin él.
  if (url.pathname.startsWith(`${BASE}/`)) url.pathname = url.pathname.slice(BASE.length);
  if (url.pathname === '/api/sucursales/ordenes') {
    // &lento=1500: cada día tarda eso. &falla=AAAA-MM-DD: ese día no se puede leer.
    await new Promise((r) => setTimeout(r, Number(parametros.get('lento') ?? 250)));
    if (parametros.get('falla') === url.searchParams.get('fecha'))
      return Response.json({ error: 'La API The Coffee tardó demasiado en responder.' }, { status: 504 });
    const elegidas = (url.searchParams.get('sucursal') ?? '').split(',');
    return Response.json(
      ordenesSinteticas(
        url.searchParams.get('solo') === '1'
          ? configuradas.filter((s) => elegidas.includes(String(s.companyId)))
          : configuradas,
        url.searchParams,
      ),
    );
  }
  if (url.pathname === '/api/sucursales/costeo-ciudad') {
    await new Promise((r) => setTimeout(r, 250));
    const origen = (url.searchParams.get('origen') ?? 'todos') as OrigenCosteo;
    return Response.json(
      armarCosteoCiudad(costeoSintetico(url.searchParams.get('mes')), sucursalesConfiguradas, origen),
    );
  }
  if (url.pathname === '/api/sucursales/ads-nacional') {
    await new Promise((r) => setTimeout(r, 250));
    const hoyMx = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City' }).format(new Date());
    const pedida = url.searchParams.get('semana');
    const semana = pedida ? semanaDe(lunesDe(pedida)) : semanaPorOmision(hoyMx);
    const tendencia = sumarDias(semana.desde, -7 * (SEMANAS_TENDENCIA - 1));
    // &ads-vacio=1: antes de la primera lectura.
    const rpc =
      parametros.get('ads-vacio') === '1'
        ? {
            leido_en: null,
            dias_hasta: null,
            marca_dia: [],
            tipos: [],
            prime: [],
            tiendas: [],
            tiendas_anterior: [],
            inversiones: [],
          }
        : adsSintetico(sucursalesConfiguradas, semana.desde, semana.hasta, tendencia, hoyMx);
    const cuenta = url.searchParams.get('cuenta');
    return Response.json(
      construirAds(
        cuenta === 'normal' || cuenta === 'turbo' ? soloCuenta(rpc, cuenta) : rpc,
        semana,
        hoyMx,
        sucursalesConfiguradas,
        cuenta === 'normal' || cuenta === 'turbo' ? 1 : 2,
      ),
    );
  }
  if (url.pathname === '/api/sucursales/menu-nacional') {
    await new Promise((r) => setTimeout(r, 200));
    return Response.json(
      construirMenuNacional(
        // &menu=compartido: los apagados del menú compartido de Rappi, para ver el aviso.
        menuNacionalSintetico(
          sucursalesConfiguradas,
          Date.now(),
          new URLSearchParams(window.location.search).get('menu') === 'compartido',
        ),
        sucursalesConfiguradas.map((s) => ({ ...s, rappiPortal: !!s.rappiPortal })),
      ),
    );
  }
  if (url.pathname === '/api/sucursales/servicio-nacional') {
    await new Promise((r) => setTimeout(r, 200));
    const hoyMx = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City' }).format(new Date());
    // Como en producción: Rappi publica con retraso (aquí, hasta ayer) y ?ultimo=1 abre en ese día.
    const publicadoHasta = sumarDias(hoyMx, -1);
    const ultimoDia = url.searchParams.get('ultimo') === '1';
    const desde = ultimoDia ? publicadoHasta : (url.searchParams.get('desde') ?? hoyMx);
    const hasta = ultimoDia ? publicadoHasta : (url.searchParams.get('hasta') ?? desde);
    const corte = publicadoHasta < hasta ? publicadoHasta : hasta;
    const rpc = servicioNacionalSintetico(sucursalesConfiguradas, desde, corte < desde ? hasta : corte, hoyMx);
    return Response.json({
      ...construirServicioNacional(
        corte < desde ? { ...rpc, por_tienda: [], por_dia: [], reclamos: [] } : rpc,
        desde,
        hasta,
        sucursalesConfiguradas,
      ),
      publicadoHasta,
      indicadoresHasta: corte < desde ? null : corte,
    });
  }
  if (url.pathname === '/api/sucursales/consumo-nacional/desglose') {
    await new Promise((r) => setTimeout(r, 150));
    const insumoId = url.searchParams.get('insumo');
    const mes = `${url.searchParams.get('mes')}-01`;
    const filas = rpcConsumo(mes).insumos.filter((i) => !insumoId || i.insumo_id === insumoId);
    return Response.json({
      mes,
      filas: filas.flatMap((i) =>
        sucursalesConfiguradas.map((c) => ({
          companyId: c.companyId,
          insumoId: i.insumo_id,
          origen: i.origen,
          cantidad: Math.round((Number(i.cantidad) * PESOS_CONSUMO.get(c.companyId)!) / sumaPesos),
        })),
      ),
    });
  }
  // Rango de fechas de la ciudad (migración 128): el consumo de octubre repartido por día entre las de la ciudad, con
  // consumo por día desde el 1 de octubre (antes no hay) y una sucursal sin el último día.
  // Venta por producto del tablero de ciudad (migración 129), con las mismas fechas que la ruta.
  if (url.pathname === '/api/sucursales/producto-ciudad') {
    await new Promise((r) => setTimeout(r, 250));
    const consulta = leerConsulta(url.searchParams, sumarDias(hoy, -1), hoy);
    if ('error' in consulta) return Response.json({ error: consulta.error }, { status: 400 });
    const v = ventanasProducto(consulta, hoy);
    const ciudad = sucursalesConfiguradas.filter((c) => c.ciudad === 'Guadalajara');
    const rpc = rpcProducto(
      ciudad.map((c) => c.companyId),
      v.desde,
      v.hasta,
      url.searchParams.get('clave'),
      v.comparacion,
    );
    return Response.json(armarProductoCiudad(rpc, v, ciudad, new Date().toISOString()));
  }
  if (url.pathname === '/api/sucursales/consumo-nacional/rango') {
    await new Promise((r) => setTimeout(r, 250));
    const desde = url.searchParams.get('desde')!;
    const hasta = url.searchParams.get('hasta')!;
    const ciudad = sucursalesConfiguradas.filter((c) => c.ciudad === 'Guadalajara');
    const PRIMER = '2026-10-01';
    const diasCon = (d: string, h: string) => (h < PRIMER ? 0 : diasEntre(d < PRIMER ? PRIMER : d, h) + 1);
    const n = diasEntre(desde, hasta) + 1;
    const dias = diasCon(desde, hasta);
    const peso = (c: ConfigSucursal) => PESOS_CONSUMO.get(c.companyId)! / sumaPesos;
    const base = rpcConsumo(MESES_CONSUMO[0]);
    const desglose = base.insumos.flatMap((i) =>
      ciudad.map((c) => ({
        company_id: c.companyId,
        insumo_id: i.insumo_id,
        origen: i.origen,
        cantidad: Math.round(
          ((Number(i.cantidad) * dias) / 31) *
            peso(c) *
            (c.companyId === 518 ? (dias - 1) / Math.max(dias, 1) : 1),
        ),
      })),
    );
    const suma = (xs: typeof desglose) =>
      [
        ...xs.reduce(
          (m, x) =>
            m.set(`${x.insumo_id}|${x.origen}`, (m.get(`${x.insumo_id}|${x.origen}`) ?? 0) + x.cantidad),
          new Map<string, number>(),
        ),
      ].map(([k, cantidad]) => ({ insumo_id: k.split('|')[0], origen: k.split('|')[1] as Origen, cantidad }));
    const totales = suma(desglose);
    const conAnterior = diasCon(sumarDias(desde, -n), sumarDias(desde, -1)) === n && dias === n;
    const comunes = desglose.filter((x) => x.company_id !== 518);
    const rpc: RpcConsumoRango = {
      meses: [],
      primer_dia: PRIMER,
      sucursales: dias
        ? ciudad.map((c, i) => ({
            ...base.sucursales.find((s) => s.company_id === c.companyId)!,
            calculado_en: new Date().toISOString(),
            completa: c.companyId !== 518 && dias === n,
            dias: c.companyId === 518 ? dias - 1 : dias,
            sin_receta: {
              mostrador: [{ nombre: 'Sandwich del día', unidades: (3 + i) * dias, sinCodigo: false }],
            },
          }))
        : [],
      insumos: totales.map((t) => {
        const [insumo, unidad, categoria, , presentacion] = INSUMOS_CONSUMO.find(
          (x) => x[3] === t.insumo_id,
        )!;
        return { ...t, insumo, unidad, categoria, presentacion };
      }),
      desglose,
      anterior: conAnterior
        ? suma(comunes).map((x) => ({ ...x, cantidad: Math.round(x.cantidad * 0.94) }))
        : [],
      actual_comun: conAnterior ? suma(comunes) : [],
      sucursales_anterior: conAnterior ? ciudad.length - 1 : 0,
    };
    return Response.json(armarConsumoRango(rpc, desde, hasta, ciudad, new Date().toISOString()));
  }
  if (url.pathname === '/api/sucursales/consumo-nacional') {
    await new Promise((r) => setTimeout(r, 250));
    const generadoEn = new Date().toISOString();
    if (parametros.get('consumo-vacio') === '1') {
      const vacioRpc: RpcConsumoNacional = {
        meses: [],
        sucursales: [],
        insumos: [],
        anterior: [],
        actual_comun: [],
        sucursales_anterior: 0,
      };
      return Response.json(armarConsumoNacional(vacioRpc, null, sucursalesConfiguradas, generadoEn));
    }
    const pedido = url.searchParams.get('mes');
    const mes = pedido ? `${pedido}-01` : MESES_CONSUMO[0];
    return Response.json(armarConsumoNacional(rpcConsumo(mes), mes, sucursalesConfiguradas, generadoEn));
  }
  // «Por mes» (migración 144): un año inventado, con las aperturas de la config.
  if (url.pathname === '/api/sucursales/tablero-meses') {
    await new Promise((r) => setTimeout(r, 250));
    const anio = leerAnio(url.searchParams, hoy);
    if (typeof anio !== 'number') return Response.json({ error: anio.error }, { status: 400 });
    const corte = sumarDias(hoy, -1);
    const lista =
      url.searchParams.get('ciudad') === 'guadalajara'
        ? sucursalesConfiguradas.filter((c) => c.ciudad === 'Guadalajara')
        : sucursalesConfiguradas;
    return Response.json(
      armarMeses(
        mesesSinteticos(lista, anio, hoy, corte),
        { anio, hoy, corte, generadoEn: new Date().toISOString() },
        lista,
      ),
    );
  }
  if (url.pathname !== '/api/sucursales/tablero') return fetchNavegador(entrada, init);
  await new Promise((r) => setTimeout(r, 250));
  const semanas = Number(url.searchParams.get('semanas') ?? 8);
  // Un día o un rango, y el periodo de abajo, igual que la ruta (lib/sucursales/tablero-fechas).
  const consulta = leerConsulta(url.searchParams, sumarDias(hoy, -1), hoy);
  if ('error' in consulta) return Response.json({ error: consulta.error }, { status: 400 });
  const pr = leerPeriodo(url.searchParams, sumarDias(hoy, -1), hoy);
  if (pr && 'error' in pr) return Response.json({ error: pr.error }, { status: 400 });
  const lunes = sumarDias(hoy, -diaLunes(hoy));
  const hasta = pr ? pr.hasta : sumarDias(lunes, -1);
  const desde = pr ? pr.desde : sumarDias(lunes, -7 * semanas);
  const base = {
    generadoEn: new Date().toISOString(),
    semanas,
    periodo: armarPeriodo(rpcPeriodo(desde, hasta), desde, hasta, sucursalesConfiguradas),
  };
  if (consulta.modo === 'rango') {
    // Las mismas lecturas que la ruta.
    const v = ventanasRango(consulta);
    const leer = (w: [string, string] | null) =>
      w ? armarPeriodo(rpcPeriodo(w[0], w[1]), w[0], w[1], sucursalesConfiguradas) : null;
    return Response.json({
      ...base,
      ...respuestaRango(
        consulta,
        leer([consulta.desde, consulta.hasta])!,
        leer(v.barras)!,
        leer(v.base),
        leer(v.cerrados),
        sucursalesConfiguradas,
      ),
    });
  }
  if (consulta.modo === 'dia')
    return Response.json({
      ...base,
      modo: 'dia',
      fecha: consulta.dia,
      hoy: armarHoy(rpcHoy(consulta.dia), sucursalesConfiguradas),
    });
  return Response.json({ ...base, hoy: armarHoy(rpcHoy(), sucursalesConfiguradas) });
};

/** Costeo de un mes por sucursal (sintético): margen entre 52 % y 72 %, cobertura alta y 14 productos. */
const PRODUCTOS_COSTEO: [string, number, number][] = [
  ['Iced Latte', 8900, 0.71],
  ['Americano', 5200, 0.82],
  ['Latte', 7400, 0.69],
  ['Matcha Latte', 9200, 0.58],
  ['Frappé Moka', 9900, 0.55],
  ['Croissant', 6400, 0.42],
  ['Cold Brew', 7800, 0.77],
  ['Chai Latte', 8400, 0.61],
  ['Focaccia', 15600, 0.39],
  ['Brownie', 5800, 0.48],
  ['Cookie Triple Chocolate', 4500, 0.35],
  ['Espresso Tonic', 8800, 0.66],
  ['Açai Bowl', 13900, 0.31],
  ['Cappuccino', 6900, 0.7],
];
const vacioParcial = () => ({
  lineas: 0,
  importeCent: 0,
  motivos: { tamano: 0, personalizacion: 0, costo: 0 },
});
function resumenSintetico(venta: number, pct: number, cob: number) {
  const importe = Math.round(venta * 1.16);
  const total = Math.round(importe / cob);
  const generico = Math.round(total * 0.02);
  return {
    leidoEn: '2026-11-27T12:00:00.000Z',
    iva: 0.16,
    cobertura: {
      totalCent: total,
      genericoCent: generico,
      identificableCent: total - generico,
      sinCodigoCent: 0,
      sinEnlaceCent: total - generico - importe,
      conRecetaCent: importe,
      sobreTotal: importe / total,
      sobreIdentificable: importe / (total - generico),
    },
    completo: {
      lineas: Math.round(venta / 8000),
      importeCent: importe,
      ventaSinIvaCent: venta,
      costoCent: Math.round(venta * (1 - pct)),
      margenCent: Math.round(venta * pct),
      margenPct: pct,
    },
    parcial: vacioParcial(),
  };
}
function costeoSintetico(pedido: string | null): CosteoCiudadRpc {
  const meses = ['2026-10-01', '2026-09-01'];
  const mes = pedido ? `${pedido}-01` : meses[0];
  return {
    mes,
    meses,
    // Chapu 67 todavía sin calcular: el aviso de «sin costeo» también se ve.
    sucursales: sucursalesConfiguradas
      .filter((c) => c.companyId !== 515)
      .map((c, i) => {
        const venta = 30_000_000 + ((c.companyId * 7919) % 45) * 1_000_000;
        const pct = 0.52 + ((c.companyId * 31) % 20) / 100;
        return {
          company_id: c.companyId,
          calculado_en: '2026-11-27T13:00:00Z',
          costos_leidos_en: '2026-11-27T12:00:00Z',
          completa: i !== 3,
          resumen: {
            todos: resumenSintetico(venta, pct, 0.9),
            mostrador: resumenSintetico(Math.round(venta * 0.55), pct + 0.02, 0.92),
            app: resumenSintetico(Math.round(venta * 0.2), pct + 0.01, 0.9),
            rappi: resumenSintetico(Math.round(venta * 0.25), pct - 0.06, 0.86),
          },
          productos: PRODUCTOS_COSTEO.map(([nombre, precio, margen], k) => {
            const lineas = 40 + ((c.companyId + k * 37) % 400);
            const v = Math.round((lineas * precio) / 1.16);
            return {
              clave: `codigo:${k}`,
              codigo: String(k),
              nombre,
              sinCodigo: false,
              importeCent: lineas * precio,
              lineas,
              costeo: {
                recetaId: String(k),
                receta: nombre,
                completo: {
                  lineas,
                  importeCent: lineas * precio,
                  ventaSinIvaCent: v,
                  costoCent: Math.round(v * (1 - margen)),
                  margenCent: Math.round(v * margen),
                },
                parcial: vacioParcial(),
              },
            };
          }),
        };
      }),
  };
}

export function VistaTableroGuadalajara() {
  return (
    <Marco
      perfil={{ nombre: 'Usuario Prueba', rol: 'admin' }}
      seccion="sucursales"
      visibles={['costeo', 'crm', 'sucursales']}
    >
      <div className="vitrina space-y-7">
        <p className="aviso">
          PRUEBA VISUAL · DATOS SINTÉTICOS · Sin Auth, sin token y sin conexión a la API
        </p>
        <Encabezado
          area="Sucursales"
          titulo="Tablero Guadalajara"
          descripcion={`La venta (se actualiza cada 10 minutos), el costeo y el consumo por mes o por fechas y el nivel de servicio en Rappi de las ${sucursalesConfiguradas.length} sucursales de Guadalajara.`}
        />
        <VistasMexico
          vistaInicial={
            (['costeo', 'consumo', 'servicio'] as const).find((v) => v === parametros.get('vista')) ??
            'ventas'
          }
          ciudad={{ clave: 'guadalajara', nombre: 'Guadalajara' }}
          puedeCostear={parametros.get('sin-costeo') !== '1'}
          // Como un usuario con solo dos de ellas asignadas: solo Namóra y Essentia abren su página.
          asignadas={[513, 514]}
        />
      </div>
    </Marco>
  );
}

export function VistaTableroMexico() {
  return (
    <Marco
      perfil={{ nombre: 'Usuario Prueba', rol: 'admin' }}
      seccion="sucursales"
      visibles={['costeo', 'crm', 'sucursales']}
    >
      <div className="vitrina space-y-7">
        <p className="aviso">
          PRUEBA VISUAL · DATOS SINTÉTICOS · Sin Auth, sin token y sin conexión a la API
        </p>
        <Encabezado
          area="Sucursales"
          titulo="Tablero de México"
          descripcion={`La venta (se actualiza cada 10 minutos) y el consumo por mes de las ${sucursalesConfiguradas.length} sucursales.`}
        />
        <VistasMexico
          vistaInicial={
            (['consumo', 'servicio', 'ads', 'ordenes'] as const).find((v) => v === parametros.get('vista')) ??
            'ventas'
          }
          sucursales={configuradas.map(({ companyId, nombre }) => ({ companyId, nombre }))}
        />
      </div>
    </Marco>
  );
}
