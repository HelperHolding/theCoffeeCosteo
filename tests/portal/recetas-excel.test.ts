import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as XLSX from 'xlsx';
import { hojasCosteo, type DatosExcelCosteo } from '@/lib/recetas/excel';
import { armarExportRecetas, ENCABEZADO_EXPORT } from '@/lib/recetas/exportar';

const resumen = (canal: string, orden: number, tamano: string, precio: number | null, mas = {}) => ({
  producto_id: 'p1',
  producto: 'Americano',
  activo: true,
  categoria_id: 'c1',
  categoria: 'Hot',
  tamano_id: tamano === 'Chica' ? 'tc' : 'tg',
  tamano,
  tamano_orden: tamano === 'Chica' ? 1 : 2,
  canal_id: `k${orden}`,
  canal,
  canal_orden: orden,
  precio_canal: precio,
  costo: 7.2,
  costo_envase: 2,
  comision: 10.5,
  venta_neta: 44.827586,
  food_cost: 0.160615,
  margen: 37.627586,
  margen_pct: 0.839385,
  ...mas,
});
const base = (): DatosExcelCosteo => ({
  recetas: [
    {
      id: 'p1',
      nombre: 'Americano',
      tipo: 'producto',
      activo: true,
      categoria_id: 'c1',
      rendimiento: null,
      unidad_rendimiento: null,
    },
    {
      id: 'p2',
      nombre: 'Nuevo',
      tipo: 'producto',
      activo: false,
      categoria_id: 'c1',
      rendimiento: null,
      unidad_rendimiento: null,
    },
    {
      id: 's1',
      nombre: 'Mix CHAI',
      tipo: 'subreceta',
      activo: true,
      categoria_id: null,
      rendimiento: 1000,
      unidad_rendimiento: 'ml',
    },
  ],
  categorias: [{ id: 'c1', nombre: 'Hot' }],
  tamanos: [
    { id: 'tc', nombre: 'Chica', orden: 1 },
    { id: 'tg', nombre: 'Grande', orden: 2 },
  ],
  productoTamanos: [
    { producto_id: 'p1', tamano_id: 'tg', precio_lista: null },
    { producto_id: 'p1', tamano_id: 'tc', precio_lista: 52 },
  ],
  costosProducto: [
    { producto_id: 'p1', tamano_id: 'tc', costo: 7.2 },
    { producto_id: 'p1', tamano_id: 'tg', costo: 7.2 },
  ],
  costosSubreceta: [{ subreceta_id: 's1', costo_unitario: 0.1444444444 }],
  lineas: [{ id: 'l1', receta_id: 'p1', insumo_id: 'i1', subreceta_id: null, orden: 0 }],
  cantidades: [
    { linea_id: 'l1', tamano_id: 'tc', cantidad: 18 },
    { linea_id: 'l1', tamano_id: 'tg', cantidad: 18 },
  ],
  insumos: [
    {
      id: 'i1',
      nombre: 'CAFÉ',
      categoria_id: 'k1',
      proveedor_id: 'v1',
      costo_unitario: 0.4,
      unidad: 'gr',
      costo_paquete: 600,
      presentacion: 1500,
      activo: true,
    },
  ],
  categoriasInsumo: [{ id: 'k1', nombre: 'INSUMOS' }],
  proveedores: [{ id: 'v1', nombre: 'CEDIS' }],
  resumen: [
    resumen('Rappi', 2, 'Chica', 79),
    resumen('Mostrador', 1, 'Chica', 52),
    resumen('App propia', 3, 'Chica', 55),
    resumen('Mostrador', 1, 'Grande', null, {
      venta_neta: null,
      food_cost: null,
      margen: null,
      margen_pct: null,
      comision: null,
    }),
  ],
  canales: [
    { nombre: 'App propia', orden: 3 },
    { nombre: 'Mostrador', orden: 1 },
    { nombre: 'Rappi', orden: 2 },
  ],
  codigosPos: [
    { codigo: 'A-2', receta_id: 'p1' },
    { codigo: 'A-1', receta_id: 'p1' },
  ],
  preciosLista: [
    { producto_id: 'p1', tamano_id: 'tc', lista: 'B', canal: 'mostrador', precio: 56 },
    { producto_id: 'p1', tamano_id: 'tc', lista: 'C', canal: 'rappi', precio: 89 },
  ],
});
const hoja = (n: string, d = base()) =>
  hojasCosteo(d, '1 de enero de 2027, 10:00').find((h) => h.nombre === n)!.filas;

describe('hojasCosteo', () => {
  it('trae las cinco hojas en orden y la fecha de los datos', () => {
    const h = hojasCosteo(base(), '1 de enero de 2027, 10:00');
    expect(h.map((x) => x.nombre)).toEqual(['Información', 'Menú', 'Costeo', 'Recetas', 'Insumos']);
    expect(h[0].filas.flat()).toContain('1 de enero de 2027, 10:00');
  });

  it('Menú: un renglón por producto y tamaño, con códigos, costo, precio de cada canal y listas B y C', () => {
    expect(hoja('Menú')).toEqual([
      [
        'Código POS',
        'Categoría',
        'Producto',
        'Activo',
        'Tamaño',
        'Costo',
        'Mostrador',
        'Rappi',
        'App propia',
        'Lista B · Mostrador',
        'Lista C · Mostrador',
        'Lista B · Rappi',
        'Lista C · Rappi',
      ],
      ['A-1 A-2', 'Hot', 'Americano', 'Sí', 'Chica', 7.2, 52, 79, 55, 56, null, null, 89],
      ['A-1 A-2', 'Hot', 'Americano', 'Sí', 'Grande', 7.2, null, null, null, null, null, null, null],
      // Sin tamaños dados de alta: no desaparece del menú.
      ['', 'Hot', 'Nuevo', 'No', '', null, null, null, null, null, null, null, null],
    ]);
  });

  it('Costeo: un renglón por producto, tamaño y canal con los números de v_resumen', () => {
    const f = hoja('Costeo');
    expect(f[0]).toEqual([
      'Categoría',
      'Producto',
      'Activo',
      'Tamaño',
      'Canal',
      'Precio',
      'Venta sin IVA',
      'Comisión',
      'Costo de envase',
      'Costo',
      'Food cost',
      'Margen',
      'Margen %',
    ]);
    expect(f.slice(1).map((x) => x.slice(3, 6))).toEqual([
      ['Chica', 'Mostrador', 52],
      ['Chica', 'Rappi', 79],
      ['Chica', 'App propia', 55],
      ['Grande', 'Mostrador', null],
    ]);
    expect(f[1].slice(6)).toEqual([44.8276, 10.5, 2, 7.2, 0.160615, 37.6276, 0.839385]);
  });

  it('Recetas: los mismos renglones que el CSV, con números de verdad', () => {
    const f = hoja('Recetas');
    expect(f[0]).toEqual([...ENCABEZADO_EXPORT]);
    expect(f[1]).toEqual([
      'Producto',
      'Hot',
      'Americano',
      'Sí',
      'Chica',
      52,
      7.2,
      'Con receta',
      0,
      'Insumo',
      'CAFÉ',
      'INSUMOS',
      'CEDIS',
      18,
      'gr',
      0.4,
      7.2,
    ]);
    expect(f.map((x) => x.map((v) => v ?? '').join(',')).join('\r\n')).toBe(armarExportRecetas(base()));
  });

  it('Insumos: costo del paquete, presentación y costo unitario', () => {
    expect(hoja('Insumos')).toEqual([
      [
        'Insumo',
        'Categoría',
        'Proveedor',
        'Activo',
        'Costo del paquete',
        'Presentación',
        'Unidad',
        'Costo unitario',
      ],
      ['CAFÉ', 'INSUMOS', 'CEDIS', 'Sí', 600, 1500, 'gr', 0.4],
    ]);
  });
});

const s = vi.hoisted(() => ({
  error: null as string | null,
  falla: false,
  corte: null as unknown,
  pedido: 0,
  tablas: [] as string[],
  datos: {} as Record<string, unknown[]>,
}));
vi.mock('server-only', () => ({}));
vi.mock('@/lib/supabase/sesion', () => ({
  sesion: async () => {
    if (s.error) throw new Error(s.error);
    const consulta = {
      select: () => consulta,
      eq: (_c: string, id: number) => ((s.pedido = id), consulta),
      maybeSingle: async () => ({ data: s.corte, error: null }),
    };
    return { db: { from: () => consulta }, perfil: { rol: 'admin' } };
  },
}));
vi.mock('@/lib/portal/consultas', () => ({
  todas: async (_db: unknown, tabla: string) => {
    s.tablas.push(tabla);
    if (s.falla) throw new Error('boom');
    return s.datos[tabla] ?? [];
  },
}));
import { GET } from '@/app/api/recetas/exportar/excel/route';
const pedir = (q = '') => GET(new Request(`http://x/api${q}`));

describe('/api/recetas/exportar/excel', () => {
  beforeEach(() => {
    const d = base();
    Object.assign(s, { error: null, falla: false, corte: null, pedido: 0, tablas: [] });
    s.datos = {
      recetas: d.recetas,
      categorias_producto: d.categorias,
      tamanos: d.tamanos,
      producto_tamanos: d.productoTamanos,
      v_costo_producto: d.costosProducto,
      v_costo_subreceta: d.costosSubreceta,
      receta_lineas: d.lineas,
      linea_cantidades: d.cantidades,
      insumos: d.insumos,
      categorias_insumo: d.categoriasInsumo,
      proveedores: d.proveedores,
      v_resumen: d.resumen,
      canales: d.canales,
      producto_codigo_pos: d.codigosPos,
      precios_lista: d.preciosLista,
    };
  });

  it('401 con la sesión vencida y 403 sin Costeo, sin leer tablas', async () => {
    s.error = 'La sesión venció. Inicia sesión en otra pestaña.';
    expect((await pedir()).status).toBe(401);
    s.error = 'Tu perfil no tiene acceso a Costeo.';
    expect((await pedir()).status).toBe(403);
    expect(s.tablas).toEqual([]);
  });

  it('503 si una tabla no se puede leer: nunca un Excel a medias', async () => {
    s.falla = true;
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect((await pedir()).status).toBe(503);
    log.mockRestore();
  });

  it('baja un .xlsx que se abre, con sus hojas y el formato de pesos', async () => {
    const r = await pedir();
    expect(r.status).toBe(200);
    expect(r.headers.get('Content-Type')).toContain('spreadsheetml.sheet');
    expect(r.headers.get('Content-Disposition')).toMatch(
      /^attachment; filename="Costeo_y_menu_\d{4}-\d{2}-\d{2}\.xlsx"$/,
    );
    expect(r.headers.get('Cache-Control')).toContain('no-store');
    const libro = XLSX.read(new Uint8Array(await r.arrayBuffer()), { cellNF: true });
    expect(libro.SheetNames).toEqual(['Información', 'Menú', 'Costeo', 'Recetas', 'Insumos']);
    expect(libro.Sheets['Menú'].G2).toMatchObject({ t: 'n', v: 52, z: '"$"#,##0.00' });
  });

  it('?corte=ID arma el libro con los datos guardados, sin leer los de ahora', async () => {
    s.corte = {
      fecha: '2027-01-05',
      creado_en: '2027-01-05T18:00:00Z',
      nombre: 'Antes del alza',
      datos: base(),
    };
    const r = await pedir('?corte=7');
    expect(r.status).toBe(200);
    expect(s.pedido).toBe(7);
    expect(s.tablas).toEqual([]);
    expect(r.headers.get('Content-Disposition')).toContain('Costeo_y_menu_2027-01-05_corte-7.xlsx');
    const libro = XLSX.read(new Uint8Array(await r.arrayBuffer()));
    expect(libro.Sheets['Información'].B2.v).toMatch(/5 de enero de 2027.*Antes del alza/);
    expect(libro.Sheets['Menú'].G2.v).toBe(52);
  });

  it('corte inválido: 400; uno que no existe (o que la RLS no deja ver): 404', async () => {
    expect((await pedir('?corte=abc')).status).toBe(400);
    expect((await pedir('?corte=99')).status).toBe(404);
  });
});
