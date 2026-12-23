import { describe, expect, it } from 'vitest';
import type { RespuestaConsumo, RespuestaCosteo } from '@/lib/sucursales/contratos';
import type { CosteoProducto, CosteoResumen } from '@/lib/sucursales/costeo';
import type { RespuestaCosteoCiudad } from '@/lib/sucursales/costeo-mes';
import type { ConteoMenu, RespuestaMenu, RespuestaMenuNacional } from '@/lib/sucursales/menu-rappi';
import {
  filtrosCosteoCiudad,
  filtrosCosteoSucursal,
  hojasCosteoCiudad,
  hojasCosteoSucursal,
} from '@/components/sucursales/costeo-excel';
import { filtrosConsumoSucursal, hojasConsumoSucursal } from '@/components/sucursales/consumo-sucursal-excel';
import { filtrosMenu, hojasMenu, hojasMenuNacional } from '@/components/sucursales/menu-rappi-excel';

const sucursal = {
  companyId: 532,
  nombre: 'Namóra',
  moneda: 'MXN',
  zona: 'America/Mexico_City',
  rappi: true,
} as unknown as RespuestaCosteo['sucursal'];
const lectura = { estado: 'completa' } as unknown as RespuestaCosteo['lectura'];

const hoja = (hojas: { nombre: string; filas: Record<string, unknown>[] }[], nombre: string) => {
  const h = hojas.find((x) => x.nombre === nombre);
  if (!h) throw new Error(`falta la hoja ${nombre}`);
  return h.filas;
};

describe('Excel de Costeo de una sucursal', () => {
  const costeoProducto = (completo: number, parcial: number): CosteoProducto => ({
    recetaId: 'r1',
    receta: 'Latte',
    completo: {
      lineas: completo,
      importeCent: completo * 6500,
      ventaSinIvaCent: completo * 5603,
      costoCent: completo * 1800,
      margenCent: completo * 3803,
    },
    parcial: {
      lineas: parcial,
      importeCent: parcial * 6500,
      motivos: { tamano: parcial, personalizacion: 0, costo: 0 },
    },
  });
  const resumen: CosteoResumen = {
    leidoEn: '2026-12-14T16:00:00Z',
    iva: 0.16,
    cobertura: {
      totalCent: 1_000_000,
      genericoCent: 50_000,
      identificableCent: 950_000,
      sinCodigoCent: 10_000,
      sinEnlaceCent: 40_000,
      conRecetaCent: 900_000,
      sobreTotal: 0.9,
      sobreIdentificable: 0.947,
    },
    completo: {
      lineas: 120,
      importeCent: 780_000,
      ventaSinIvaCent: 672_414,
      costoCent: 216_000,
      margenCent: 456_414,
      margenPct: 0.6788,
    },
    parcial: { lineas: 10, importeCent: 65_000, motivos: { tamano: 10, personalizacion: 0, costo: 0 } },
  };
  const datos = {
    sucursal,
    origen: 'todos',
    lectura,
    totales: {} as RespuestaCosteo['totales'],
    costeo: resumen,
    productos: [
      {
        clave: 'b',
        codigo: 'GENERIC',
        nombre: 'Generic',
        importeCent: 50_000,
        lineas: 4,
        participacion: 0.05,
        costeo: null,
      },
      {
        clave: 'a',
        codigo: '101',
        nombre: 'Latte 12 oz',
        importeCent: 780_000,
        lineas: 120,
        participacion: 0.78,
        costeo: costeoProducto(110, 10),
      },
    ],
  } as RespuestaCosteo;

  it('trae el resumen y todos los productos por importe, en pesos', () => {
    const hojas = hojasCosteoSucursal(datos);
    expect(hojas.map((h) => h.nombre)).toEqual(['Costeo resumen', 'Costeo por producto']);
    const prods = hoja(hojas, 'Costeo por producto');
    expect(prods.map((p) => p['Producto (POS)'])).toEqual(['Latte 12 oz', 'Generic']);
    expect(prods[0]['Importe (MXN)']).toBe(7800);
    expect(prods[0]['Ganancia teórica (MXN)']).toBe(4183.3);
    expect(prods[0].Estado).toBe('completo 110 de 120 líneas');
    expect(prods[1]['Receta de Costeo']).toBe('excluido (Generic)');
    expect(
      hoja(hojas, 'Costeo resumen').find((f) => f.Dato === 'Margen bruto teórico sobre venta sin IVA')?.Valor,
    ).toBe(67.9);
  });

  it('los filtros dicen periodo, origen y que la búsqueda no recorta el Excel', () => {
    expect(filtrosCosteoSucursal('2026-12-01', '2026-12-13', 'rappi', ' latte ')).toEqual([
      ['Periodo', '2026-12-01 al 2026-12-13'],
      ['Origen', 'Rappi'],
      ['Búsqueda en pantalla', '«latte» (el Excel trae todos los productos)'],
    ]);
    expect(filtrosCosteoSucursal('2026-12-13', '2026-12-13', 'todos', '')).toEqual([
      ['Periodo', '2026-12-13'],
      ['Origen', 'Todo'],
    ]);
  });
});

describe('Excel de Costeo de una ciudad', () => {
  const completo = (v: number, c: number) => ({
    lineas: 10,
    importeCent: v,
    ventaSinIvaCent: Math.round(v / 1.16),
    costoCent: c,
    margenCent: Math.round(v / 1.16) - c,
    margenPct: (Math.round(v / 1.16) - c) / Math.round(v / 1.16),
  });
  const datos: RespuestaCosteoCiudad = {
    mes: '2026-11-01',
    meses: ['2026-11-01', '2026-10-01'],
    origen: 'rappi',
    calculadoEn: '2026-12-01T08:00:00Z',
    costosLeidosEn: '2026-12-01T07:59:00Z',
    sucursales: [
      {
        companyId: 532,
        nombre: 'Namóra',
        completa: true,
        ventaCent: 500_000,
        completo: completo(400_000, 100_000),
        cobertura: 0.9,
      },
      {
        companyId: 533,
        nombre: 'Chapu 67',
        completa: false,
        ventaCent: 300_000,
        completo: completo(200_000, 80_000),
        cobertura: 0.8,
      },
    ],
    sinCalcular: ['Aleden'],
    totales: { ventaCent: 800_000, completo: completo(600_000, 180_000), cobertura: 0.86 },
    productos: Array.from({ length: 14 }, (_, i) => ({
      clave: `p${i}`,
      nombre: `Producto ${i}`,
      importeCent: 100_000 - i * 1000,
      lineas: 40,
      sucursales: 2,
      completo: completo(90_000 - i * 1000, 30_000),
    })),
  };

  it('trae todas las sucursales y todos los productos (no solo el top 10)', () => {
    const hojas = hojasCosteoCiudad(datos, 'Guadalajara');
    expect(hojas.map((h) => h.nombre)).toEqual([
      'Costeo resumen',
      'Margen por sucursal',
      'Productos y margen',
    ]);
    expect(hoja(hojas, 'Productos y margen')).toHaveLength(14);
    const suc = hoja(hojas, 'Margen por sucursal');
    expect(suc[1]).toMatchObject({
      Sucursal: 'Chapu 67',
      'Venta total (MXN)': 3000,
      Nota: 'Lectura del mes incompleta',
    });
    expect(hoja(hojas, 'Costeo resumen')[0].Dato).toBe('Margen teórico de Guadalajara, noviembre 2026');
    expect(filtrosCosteoCiudad(datos, 'rappi')).toEqual([
      ['Mes', 'noviembre 2026'],
      ['Origen', 'Rappi'],
    ]);
  });

  it('sin meses no hay hojas', () => {
    expect(hojasCosteoCiudad({ ...datos, mes: null }, 'Guadalajara')).toEqual([]);
  });
});

describe('Excel de Consumo de una sucursal', () => {
  const datos = {
    sucursal,
    origen: 'todos',
    lectura,
    recetasLeidasEn: '2026-12-14T15:00:00Z',
    cobertura: {
      lineas: 100,
      generico: 5,
      identificables: 95,
      sinCodigo: 2,
      sinEnlace: 3,
      conReceta: 90,
      excluidas: { tamano: 4, personalizacion: 1, receta: 0 },
      incluidas: 85,
      ajustadas: 6,
      sinContar: 0,
      sobreTotal: 0.85,
      sobreIdentificable: 0.8947,
    },
    insumos: [
      {
        insumoId: 'i1',
        insumo: 'LECHE ENTERA',
        unidad: 'ml',
        categoria: 'LECHE',
        cantidad: 12_000.12345,
        rappi: 2000,
        productos: 2,
        unidades: 60,
        detalle: [
          { receta: 'Latte', unidades: 40, cantidad: 8000, rappi: 1000, sinContar: [] },
          {
            receta: 'Capuchino',
            combo: 'Combo desayuno',
            unidades: 20,
            cantidad: 4000.12345,
            rappi: 1000,
            sinContar: [{ nombre: 'Avena', unidades: 2 }],
          },
        ],
        fuera: [
          {
            receta: 'Latte',
            unidades: 4,
            rappi: 1,
            motivo: 'tamano',
            razon: 'el vaso 16 oz aún no está verificado para esta receta',
          },
        ],
      },
    ],
    sinReceta: [{ nombre: 'Galleta nueva', unidades: 3, rappi: 1, sinCodigo: false }],
    categorias: [
      { categoria: 'LECHE', insumos: 1, totales: [{ unidad: 'ml', cantidad: 12_000, rappi: 2000 }] },
    ],
    productos: [
      {
        clave: 'k1',
        recetaId: 'r1',
        receta: 'Latte',
        lineas: 40,
        excluidas: { tamano: 4, personalizacion: 0, receta: 0 },
        razones: [{ motivo: 'tamano', razon: 'vaso sin verificar', unidades: 4 }],
        tamanos: [{ tamano: '12 oz', lineas: 40 }],
        insumos: [
          { insumoId: 'i1', insumo: 'LECHE ENTERA', unidad: 'ml', categoria: 'LECHE', cantidad: 8000 },
        ],
      },
    ],
    tamanos: [{ tamano: '12 oz', lineas: 40 }],
    diario: [
      { fecha: '2026-12-12', lineas: 50, incluidas: 42, cantidades: { i1: 6000 }, unidades: { i1: 30 } },
      {
        fecha: '2026-12-13',
        lineas: 50,
        incluidas: 43,
        cantidades: { i1: 6000.12345, i2: 0 },
        unidades: { i1: 30 },
      },
    ],
  } as RespuestaConsumo;

  it('trae el cuadre de cada insumo, los insumos por producto y el consumo por día de todos los insumos', () => {
    const hojas = hojasConsumoSucursal(datos);
    expect(hojas.map((h) => h.nombre)).toEqual([
      'Cobertura',
      'Insumos',
      'Cuadre por insumo',
      'Por categoría',
      'Por producto',
      'Insumos por producto',
      'Por día',
      'Por día e insumo',
      'Por tamaño',
      'Sin receta todavía',
    ]);
    expect(hoja(hojas, 'Insumos')[0]).toMatchObject({
      Insumo: 'LECHE ENTERA',
      Unidad: 'ml',
      Cantidad: 12000.123,
      'Cantidad POS': 10000.123,
      'Cantidad Rappi': 2000,
      'Unidades fuera': 4,
    });
    const cuadre = hoja(hojas, 'Cuadre por insumo');
    expect(cuadre).toHaveLength(3);
    expect(cuadre[1]).toMatchObject({ 'En combo': 'Combo desayuno', Motivo: 'Sin contar: Avena (2)' });
    expect(cuadre[2]).toMatchObject({ Estado: 'Fuera: tamaño sin verificar', Unidades: 4 });
    // Un insumo en cero ese día no ocupa renglón.
    expect(hoja(hojas, 'Por día e insumo')).toHaveLength(2);
    expect(hoja(hojas, 'Cobertura').find((f) => f.Concepto === 'Entran al consumo')?.['Parte (%)']).toBe(85);
  });

  it('con un solo origen no separa POS y Rappi', () => {
    const insumos = hoja(hojasConsumoSucursal({ ...datos, origen: 'mostrador' }), 'Insumos');
    expect(insumos[0]).not.toHaveProperty('Cantidad Rappi');
    expect(filtrosConsumoSucursal(datos, '2026-12-12', '2026-12-13', 'mostrador').slice(0, 2)).toEqual([
      ['Periodo', '2026-12-12 al 2026-12-13'],
      ['Origen', 'Mostrador'],
    ]);
  });
});

describe('Excel del Menú en Rappi', () => {
  const conteo = (apagados: number): ConteoMenu => ({
    productos: 80,
    apagados,
    toppings: 40,
    toppingsApagados: 2,
    noSePuedenPedir: 1,
    revisar: 3,
    sinFoto: 4,
    sinDescripcion: 5,
  });
  const lecturaMenu = {
    fin: '2026-12-14T16:30:00Z',
    minutos: 12,
    estado: 'al-dia',
    completa: true,
    fallidas: [],
    primera: '2026-11-23T18:07:00Z',
    primeraProductos: '2026-12-13T18:17:00Z',
    compartidas: [],
  } as unknown as RespuestaMenu['lectura'];
  const item = {
    nivel: 'grave' as const,
    motivo: 'Grupo obligatorio sin opciones',
    canal: 'normal' as const,
    tienda: 't1',
    tipo: 'producto' as const,
    nombre: 'Latte',
    categoria: 'Café',
    precio: 75,
    desde: null,
    previo: true,
    horas: 49.94,
    primera: '2026-12-13T18:17:00Z',
    hasta: '2026-12-15T06:00:00Z',
  };

  it('una sucursal: por tienda con total, todo lo por revisar, toppings y cambios', () => {
    const d: RespuestaMenu = {
      lectura: lecturaMenu,
      canales: [
        { canal: 'normal', id: 't1', nombre: 'Namóra', conteo: conteo(8) },
        { canal: 'turbo', id: 't2', nombre: 'Namóra Turbo', conteo: conteo(2) },
      ],
      totales: conteo(10),
      revisar: [item, { ...item, nivel: 'info', motivo: 'Sin foto' }],
      toppingsApagados: [
        {
          grupo: 'Leches',
          items: [
            {
              nombre: 'Avena',
              canal: 'turbo',
              desde: '2026-12-14T13:30:00Z',
              previo: false,
              horas: 3,
              primera: null,
              productos: 12,
            },
          ],
        },
      ],
      cambios: [
        {
          cuando: '2026-12-14T15:00:00Z',
          canal: 'normal',
          tipo: 'producto',
          nombre: 'Latte',
          disponible: false,
        },
      ],
    };
    const hojas = hojasMenu(d);
    expect(hojas.map((h) => h.nombre)).toEqual([
      'Menú por tienda',
      'Menú por revisar',
      'Toppings apagados',
      'Cambios del menú (24 h)',
    ]);
    expect(hoja(hojas, 'Menú por tienda').map((f) => f.Tienda)).toEqual(['Rappi', 'Rappi Turbo', 'Total']);
    expect(hoja(hojas, 'Menú por tienda')[0]['Parte del menú apagada (%)']).toBe(10);
    // El Excel trae también lo informativo (en pantalla, en «Todo»).
    expect(hoja(hojas, 'Menú por revisar').map((f) => f.Nivel)).toEqual(['Grave', 'Info']);
    expect(hoja(hojas, 'Menú por revisar')[0]).toMatchObject({
      'Precio (MXN)': 75,
      'Horas en ese estado': 49.9,
      'Ya estaba así en la primera lectura': 'Sí',
      'Primera lectura (hora del centro)': '2026-12-13 12:17',
      // Medianoche del centro: en UTC ya sería el día 15 a las 6:00.
      'Programado para volver (hora del centro)': '2026-12-15 00:00',
    });
    expect(hoja(hojas, 'Cambios del menú (24 h)')[0].Cambio).toBe('Se apagó');
    expect(
      hojasMenu({ ...d, lectura: { ...lecturaMenu, estado: 'sin' } as RespuestaMenu['lectura'] }),
    ).toEqual([]);
    expect(filtrosMenu(lecturaMenu)).toEqual([
      ['Menú en Rappi, lectura (hora del centro)', '2026-12-14 10:30'],
      ['Productos apagados de cada tienda, leídos desde (hora del centro)', '2026-12-13 12:17'],
    ]);
    expect(
      filtrosMenu(lecturaMenu, [{ canal: 'normal', tiendas: 71, de: 85, productos: 3 }]).at(-1)?.[1],
    ).toContain('71 de 85 tiendas de Rappi');
    // Sin lectura propia de la tienda no se afirma que ya estaba así.
    expect(
      hoja(hojasMenu({ ...d, revisar: [{ ...item, primera: null, horas: null }] }), 'Menú por revisar')[0][
        'Ya estaba así en la primera lectura'
      ],
    ).toBeNull();
    // Mientras una tienda siga con el menú compartido, el Excel también lo dice.
    expect(filtrosMenu({ ...lecturaMenu, compartidas: ['Tijuana'] }).at(-1)).toEqual([
      'Productos apagados del menú compartido (no usar)',
      'Tijuana',
    ]);
  });

  it('tablero: todas las sucursales por canal (en pantalla, 10) y apagados en varias', () => {
    const fila = (i: number) => ({
      companyId: 500 + i,
      nombre: `Sucursal ${i}`,
      ciudad: 'Guadalajara',
      conteo: conteo(i),
      parte: i / 80,
      masAntiguo: { desde: '2026-12-14T11:30:00Z', horas: 5, previo: false, primera: null },
    });
    const filas = Array.from({ length: 12 }, (_, i) => fila(i + 1));
    const d: RespuestaMenuNacional = {
      lectura: lecturaMenu,
      totales: conteo(78),
      sucursales: filas,
      porCanal: { normal: filas, turbo: filas.slice(0, 2) },
      enVarias: {
        normal: [
          {
            nombre: 'Latte',
            nombre_norm: 'latte',
            sucursales: [
              { companyId: 501, nombre: 'Sucursal 1' },
              { companyId: 502, nombre: 'Sucursal 2' },
            ],
            tiendasApagado: 2,
            tiendasConProducto: 5,
            parte: 0.4,
            abasto: true,
          },
        ],
        turbo: [],
      },
      revisar: [{ ...item, companyId: 501, sucursal: 'Sucursal 1' }],
      iguales: [],
      sinTienda: ['Aleden'],
      sinLectura: [],
    };
    const hojas = hojasMenuNacional(d);
    expect(hojas.map((h) => h.nombre)).toEqual([
      'Menú por sucursal',
      'Menú por sucursal y tienda',
      'Apagados en varias',
      'Menú por revisar',
      'Menú sin lectura',
    ]);
    expect(hoja(hojas, 'Menú por sucursal y tienda')).toHaveLength(14);
    expect(hoja(hojas, 'Apagados en varias')[0]).toMatchObject({
      Tienda: 'Rappi',
      'Parte apagada (%)': 40,
      Abasto: 'Posible falta de abasto',
      'Sucursales con el producto apagado': 'Sucursal 1, Sucursal 2',
    });
    expect(hoja(hojas, 'Menú por revisar')[0].Sucursal).toBe('Sucursal 1');
  });
});
