import { describe, expect, it } from 'vitest';
import type {
  Conciliacion,
  LecturaInfo,
  PedidoVista,
  RespuestaPedidos,
  RespuestaProductos,
  RespuestaRango,
  RespuestaTendencias,
  RespuestaVivo,
  SucursalInfo,
} from '../../lib/sucursales/contratos';
import type { ProductoResumen, Resumen } from '../../lib/sucursales/metricas';
import type { RappiPortalVista, TotalesRappi } from '../../lib/sucursales/rappi-portal';
import {
  filtrosPedidos,
  filtrosProductos,
  filtrosRappiPortal,
  filtrosTendencias,
  filtrosVivo,
  hojasPedidos,
  hojasProductos,
  hojasRango,
  hojasRappiPortal,
  hojasTendencias,
  hojasVivo,
} from '../../components/sucursales/ventas-sucursal-excel';

const sucursal: SucursalInfo = {
  companyId: 532,
  nombre: 'Plaza Norte',
  ciudad: 'Guadalajara',
  moneda: 'MXN',
  zona: 'America/Mexico_City',
  alcance: 'Mostrador + App',
  rappi: true,
  rappiPortal: true,
  sonidoVenta: null,
};
const lectura = (desde: string, hasta = desde): LecturaInfo => ({
  desde,
  hasta,
  leidoEn: 0,
  estado: 'completa',
  error: null,
  avisos: [],
  totalDeclarado: null,
  pedidos: 3,
});
const kpis = (ventaCent: number, pedidos: number): Resumen => ({
  ventaCent,
  pedidos,
  ticketCent: pedidos ? Math.round(ventaCent / pedidos) : null,
  descuentoCent: 1000,
  tasaDescuento: 0.05,
  pedidosConDescuento: 1,
  lineas: pedidos * 2,
  netoCent: null,
  brutoCent: ventaCent + 1000,
  descuentoRappiCent: 0,
  saldoAppCent: 0,
});
const conciliacion: Conciliacion = {
  ventaCent: 45000,
  productosCent: 45000,
  diferenciaCent: 0,
  pedidosNoCuadran: 0,
  soloRedondeo: true,
  rappiSinNumeroOrden: 0,
};
/** 12 productos: la pantalla muestra los primeros; el Excel debe traerlos todos. */
const productos: ProductoResumen[] = Array.from({ length: 12 }, (_, i) => ({
  clave: `codigo:P${i}`,
  codigo: `P${i}`,
  nombre: `Producto ${i}`,
  importeCent: (12 - i) * 1000,
  extraCustomsCent: i === 0 ? 1500 : 0,
  lineas: 2,
  pedidos: 2,
  participacion: 0.1,
  tamanos: i === 0 ? [{ nombre: 'Grande', lineas: 2 }] : [],
  customs: i === 0 ? [{ nombre: 'Leche de avena', veces: 2, importeCent: 1500 }] : [],
}));
const pedido: PedidoVista = {
  id: 9001,
  fecha: '2026-12-13',
  hora: '09:15:00',
  ventaCent: 15550,
  descuentoCent: 0,
  origen: 'mostrador',
  pago: 'Tarjeta',
  metodo: 'CARTAO',
  numeroPedidoRappi: null,
  lineas: [
    {
      codigo: 'P0',
      nombre: 'Latte',
      importeCent: 8500,
      descuentoPct: 0,
      customs: [{ codigo: 'C1', nombre: 'Leche de avena', importeCent: 1500, descuentoPct: 0 }],
    },
    { codigo: 'P1', nombre: 'Croissant', importeCent: 5550, descuentoPct: 0, customs: [] },
  ],
};
const porHora = Array.from({ length: 24 }, (_, h) => ({
  pedidos: h === 9 ? 3 : 0,
  ventaCent: h === 9 ? 45000 : 0,
}));
const hoja = (hs: { nombre: string; filas: Record<string, unknown>[] }[], nombre: string) => {
  const h = hs.find((x) => x.nombre === nombre);
  if (!h) throw new Error(`Falta la hoja ${nombre}`);
  return h.filas;
};

describe('Excel de En vivo', () => {
  const d: RespuestaVivo = {
    sucursal,
    origen: 'mostrador',
    corte: { fecha: '2026-12-13', segundo: 36000, hora: '10:00:00', generadoEn: 0, cerrado: false },
    base: { fecha: '2026-12-06', dia: 'sábado' },
    lecturas: { hoy: lectura('2026-12-13'), base: lectura('2026-12-06') },
    kpis: kpis(45000, 3),
    kpisBase: kpis(40000, 2),
    comparativo: { venta: 0.125, pedidos: 0.5, ticket: -0.25 },
    curva: { hoy: Array.from({ length: 24 }, (_, h) => (h < 9 ? 0 : h <= 10 ? 45000 : null)), base: null },
    porHora: { hoy: porHora, base: null },
    origenes: [{ origen: 'mostrador', pedidos: 3, ventaCent: 45000, participacion: 1 }],
    ritmo: { ultimos15: 1, ultimos60: 3 },
    ultimoPedido: { hora: '09:15:00', haceSeg: 2700 },
    posterioresAlCorte: 0,
    productosTop: productos,
    ultimosPedidos: [pedido],
    pagos: [{ metodo: 'CARTAO', etiqueta: 'Tarjeta', pedidos: 3, ventaCent: 45000, participacion: 1 }],
    insights: [{ id: 'x', texto: 'La venta va arriba de la semana pasada.', tono: 'ok' }],
    conciliacion,
  };
  const hs = hojasVivo(d);

  it('trae las hojas de la pestaña, con pesos y porcentajes como números', () => {
    expect(hs.map((h) => h.nombre)).toEqual([
      'Resumen',
      'Por hora',
      'Lo más vendido',
      'Tamaños y personalizaciones',
      'Formas de pago',
      'Origen del pedido',
      'Últimos pedidos',
      'Últimos pedidos: productos',
    ]);
    const r = hoja(hs, 'Resumen');
    expect(r.find((f) => f.Dato === 'Venta cobrada')?.Valor).toBe(450);
    expect(r.find((f) => String(f.Dato).startsWith('Cambio de venta'))?.Valor).toBe(12.5);
    expect(r.some((f) => f.Valor === 'La venta va arriba de la semana pasada.')).toBe(true);
  });
  it('trae todas las horas y todos los productos, no solo el top de la pantalla', () => {
    expect(hoja(hs, 'Por hora')).toHaveLength(24);
    expect(hoja(hs, 'Por hora')[9]).toMatchObject({ Hora: '09:00 a 10:00', Pedidos: 3, 'Venta (MXN)': 450 });
    expect(hoja(hs, 'Lo más vendido')).toHaveLength(12);
    expect(hoja(hs, 'Tamaños y personalizaciones')).toEqual([
      expect.objectContaining({ Producto: 'Producto 0', Tipo: 'Tamaño', Nombre: 'Grande' }),
      expect.objectContaining({ Tipo: 'Personalización', Nombre: 'Leche de avena', 'Importe (MXN)': 15 }),
    ]);
  });
  it('desglosa cada pedido con sus productos y personalizaciones', () => {
    expect(hoja(hs, 'Últimos pedidos')[0]).toMatchObject({
      Pedido: 9001,
      'Venta (MXN)': 155.5,
      Productos: 2,
    });
    expect(hoja(hs, 'Últimos pedidos: productos').map((f) => f.Nombre)).toEqual([
      'Latte',
      'Leche de avena',
      'Croissant',
    ]);
  });
  it('los filtros dicen el día, el origen y contra qué se compara', () => {
    expect(filtrosVivo(d)).toEqual([
      ['Día', '2026-12-13 (en vivo, corte 10:00:00)'],
      ['Origen', 'Mostrador'],
      ['Comparado con', 'sábado 2026-12-06'],
    ]);
  });
});

describe('Excel de En vivo · Rango', () => {
  const d: RespuestaRango = {
    sucursal,
    origen: 'todos',
    periodo: { desde: '2026-12-07', hasta: '2026-12-08', dias: 2, incluyeHoy: false },
    base: { desde: '2026-12-05', hasta: '2026-12-06' },
    generadoEn: 0,
    lecturas: { periodo: lectura('2026-12-07', '2026-12-08'), base: lectura('2026-12-05', '2026-12-06') },
    kpis: kpis(90000, 6),
    kpisBase: kpis(60000, 4),
    comparativo: { venta: 0.5, pedidos: 0.5, ticket: 0 },
    porDia: [
      {
        fecha: '2026-12-07',
        pedidos: 4,
        ventaCent: 60000,
        base: { fecha: '2026-12-05', pedidos: 2, ventaCent: 30000 },
      },
      { fecha: '2026-12-08', pedidos: 2, ventaCent: 30000, base: null },
    ],
    porHora: { periodo: porHora, base: null },
    origenes: [],
    productosTop: productos,
    pagos: [],
    conciliacion,
  };
  it('trae cada día con su comparación y todas las horas', () => {
    const hs = hojasRango(d);
    expect(hoja(hs, 'Por día')).toEqual([
      expect.objectContaining({ Fecha: '2026-12-07', 'Venta (MXN)': 600, 'Cambio de venta (%)': 100 }),
      expect.objectContaining({ Fecha: '2026-12-08', 'Fecha comparada': null, 'Cambio de venta (%)': null }),
    ]);
    expect(hoja(hs, 'Por hora')).toHaveLength(24);
    expect(hoja(hs, 'Resumen').find((f) => f.Dato === 'Venta promedio por día con venta')?.Valor).toBe(450);
  });
});

describe('Excel de Tendencias', () => {
  const semana = (desde: string, hasta: string, venta: number | null) => ({
    desde,
    hasta,
    lectura: lectura(desde, hasta),
    kpis: venta === null ? null : kpis(venta, 10),
    pagos: [{ metodo: 'CARTAO', etiqueta: 'Tarjeta', pedidos: 10, ventaCent: venta ?? 0, participacion: 1 }],
    origenes: [{ origen: 'mostrador' as const, pedidos: 10, ventaCent: venta ?? 0, participacion: 1 }],
    variacionVenta: null,
  });
  const d: RespuestaTendencias = {
    sucursal,
    origen: 'todos',
    semanas: [semana('2026-11-30', '2026-12-06', 100000), semana('2026-12-07', '2026-12-13', null)],
    semanasCompletas: 1,
    totales: kpis(100000, 10),
    mapa: Array.from({ length: 7 }, (_, i) =>
      Array.from({ length: 24 }, (_, h) => (i === 0 && h === 9 ? 2.25 : 0)),
    ),
    conciliacion,
  };
  it('trae cada semana, sus pagos y orígenes, y el mapa de día por hora completo', () => {
    const hs = hojasTendencias(d);
    expect(hoja(hs, 'Por semana')[1]).toMatchObject({
      Desde: '2026-12-07',
      Completa: 'No (lectura incompleta)',
      'Venta (MXN)': null,
    });
    expect(hoja(hs, 'Pagos por semana')).toHaveLength(2);
    expect(hoja(hs, 'Origen por semana')).toHaveLength(2);
    const mapa = hoja(hs, 'Pedidos por día y hora');
    expect(mapa).toHaveLength(7);
    expect(mapa[0]).toMatchObject({ Día: 'Lunes', '09:00': 2.3 });
    expect(Object.keys(mapa[0])).toHaveLength(25);
    expect(filtrosTendencias(d, 4)[0]).toEqual([
      'Semanas',
      '4 semanas (2026-11-30 al 2026-12-13), lunes a domingo',
    ]);
  });
});

describe('Excel de Productos', () => {
  const d: RespuestaProductos = {
    sucursal,
    origen: 'app',
    lectura: lectura('2026-12-01', '2026-12-13'),
    totales: kpis(78000, 12),
    productos,
    personalizaciones: [
      { nombre: 'Shot extra', veces: 1, importeCent: 1200 },
      { nombre: 'Leche de avena', veces: 5, importeCent: 7500 },
    ],
    conciliacion,
  };
  it('respeta la búsqueda y el orden de la pantalla, y ordena las personalizaciones por veces', () => {
    const lista = productos.filter((p) => p.nombre.includes('1'));
    const hs = hojasProductos(d, lista);
    expect(hoja(hs, 'Productos').map((f) => f.Producto)).toEqual([
      'Producto 1',
      'Producto 10',
      'Producto 11',
    ]);
    expect(hoja(hs, 'Personalizaciones')[0]).toMatchObject({
      Personalización: 'Leche de avena',
      'Importe (MXN)': 75,
    });
    expect(filtrosProductos(d, { buscar: ' 1 ', orden: 'Importe' })).toEqual([
      ['Periodo', '2026-12-01 al 2026-12-13'],
      ['Origen', 'App The Coffee'],
      ['Búsqueda', '1'],
      ['Orden', 'Importe'],
    ]);
  });
});

describe('Excel de Pedidos', () => {
  const d: RespuestaPedidos = {
    sucursal,
    origen: 'todos',
    pago: 'CARTAO',
    lectura: lectura('2026-12-13'),
    total: 120,
    pagina: 2,
    paginas: 3,
    porPagina: 50,
    pedidos: [pedido],
    metodos: [{ metodo: 'CARTAO', etiqueta: 'Tarjeta' }],
  };
  it('avisa que solo trae la página cargada y nombra la forma de pago', () => {
    expect(hojasPedidos(d).map((h) => h.nombre)).toEqual(['Pedidos', 'Pedidos: productos']);
    const f = filtrosPedidos(d, { desde: '2026-12-13', hasta: '2026-12-13' });
    expect(f).toContainEqual(['Forma de pago', 'Tarjeta']);
    expect(f.find(([c]) => c === 'Página')?.[1]).toMatch(
      /2 de 3: el Excel trae solo los 1 pedidos de esta página \(120 en total/,
    );
  });
});

describe('Excel del portal de Rappi', () => {
  const totales: TotalesRappi = {
    pedidos: 1,
    ventaCent: 25900,
    descuentoTiendaCent: 2000,
    ventaNetaCent: 23900,
    descuentoRappiCent: 0,
    cancelados: 0,
    canceladosCent: 0,
    otros: 0,
    enDisputa: 0,
    unidades: 2,
  };
  const pedidos: RappiPortalVista['pedidos'] = Array.from({ length: 60 }, (_, i) => ({
    id: `R${i}`,
    tienda: 't1',
    creado: '2026-12-13T09:15:00',
    fecha: '2026-12-13',
    estado: 'finished',
    estado_nombre: 'Terminada',
    en_disputa: false,
    estado_disputa: null,
    metodo_pago: 'card',
    bruto: 259,
    descuento_aliado: 20,
    descuento_venta: 20,
    estado_anterior: null,
    revisar: false,
    cambios: 0,
    productos: [
      {
        nombre: 'Latte',
        unidades: 2,
        precio: 259,
        opciones: [{ categoria: 'Tamaño', descripcion: 'Grande', precio: 0, unidades: 2 }],
      },
    ],
    canal: 'normal',
    clase: 'terminado',
  }));
  const d: RappiPortalVista = {
    desde: '2026-12-13',
    hasta: '2026-12-13',
    tiendas: [{ id: 't1', nombre: 'Plaza Norte', canal: 'normal' }],
    ultimaCorrida: null,
    ultimaOk: '2026-12-13T10:00:00Z',
    totales,
    porCanal: {
      normal: totales,
      turbo: { ...totales, pedidos: 0, ventaCent: 0, ventaNetaCent: 0, descuentoTiendaCent: 0, unidades: 0 },
    },
    productos: [
      {
        nombre: 'Latte',
        unidades: 120,
        ventaCent: 1554000,
        porCanal: { normal: 120, turbo: 0 },
        opciones: [{ categoria: 'Tamaño', descripcion: 'Grande', veces: 120 }],
      },
    ],
    pedidos,
    faltantes: [],
  };
  it('trae todos los pedidos (no solo la primera tanda de 50) con sus productos y opciones', () => {
    const hs = hojasRappiPortal(d, { moneda: 'MXN', canal: 'normal', productos: d.productos, pedidos });
    expect(hoja(hs, 'Pedidos Rappi')).toHaveLength(60);
    expect(hoja(hs, 'Pedidos Rappi')[0]).toMatchObject({
      Tienda: 'Normal',
      Hora: '09:15',
      'Venta completa (MXN)': 259,
    });
    expect(hoja(hs, 'Pedidos Rappi: productos')).toHaveLength(120);
    expect(hoja(hs, 'Productos Rappi')[0]).toMatchObject({
      'Venta completa (MXN)': 15540,
      'Unidades Normal': 120,
    });
    expect(hoja(hs, 'Productos Rappi')[0]).not.toHaveProperty('Unidades Turbo');
    expect(hs.some((h) => h.nombre === 'Días con pedidos faltantes')).toBe(false);
    expect(filtrosRappiPortal(d, { canal: 'normal', buscar: '' })).toEqual([
      ['Periodo', '2026-12-13 al 2026-12-13'],
      ['Tienda de Rappi', 'Normal'],
    ]);
  });
});
