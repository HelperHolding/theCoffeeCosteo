import { describe, expect, it } from 'vitest';
import { ENCABEZADO_EXPORT, armarExportRecetas, type DatosExportRecetas } from '@/lib/recetas/exportar';

// Formato de «Productos_recetas_y_costos_AAAA-MM-DD.csv»: un renglón por línea de receta en cada tamaño.
const base = (): DatosExportRecetas => ({
  recetas: [
    { id: 'p1', nombre: 'Americano', tipo: 'producto', activo: true, categoria_id: 'c1', rendimiento: null, unidad_rendimiento: null },
    { id: 'p2', nombre: 'Iced Latte Large', tipo: 'producto', activo: false, categoria_id: 'c2', rendimiento: null, unidad_rendimiento: null },
    { id: 'p3', nombre: 'Chai Iced Latte', tipo: 'producto', activo: true, categoria_id: 'c2', rendimiento: null, unidad_rendimiento: null },
    { id: 's1', nombre: 'Mix CHAI 1 KG', tipo: 'subreceta', activo: true, categoria_id: null, rendimiento: 1000, unidad_rendimiento: 'ml' },
  ],
  categorias: [
    { id: 'c1', nombre: 'Hot' },
    { id: 'c2', nombre: 'Cold' },
  ],
  tamanos: [
    { id: 'tu', nombre: 'Único', orden: 0 },
    { id: 'tc', nombre: 'Chica', orden: 1 },
    { id: 'tg', nombre: 'Grande', orden: 2 },
  ],
  productoTamanos: [
    { producto_id: 'p1', tamano_id: 'tg', precio_lista: 62 },
    { producto_id: 'p1', tamano_id: 'tc', precio_lista: 52 },
    { producto_id: 'p2', tamano_id: 'tc', precio_lista: 70 },
    { producto_id: 'p3', tamano_id: 'tc', precio_lista: null },
  ],
  costosProducto: [
    { producto_id: 'p1', tamano_id: 'tc', costo: 11 },
    { producto_id: 'p1', tamano_id: 'tg', costo: 11.2 },
    { producto_id: 'p2', tamano_id: 'tc', costo: 0 },
    { producto_id: 'p3', tamano_id: 'tc', costo: 5.2 },
  ],
  costosSubreceta: [{ subreceta_id: 's1', costo_unitario: 0.1444444444 }],
  lineas: [
    { id: 'l1', receta_id: 'p1', insumo_id: 'i1', subreceta_id: null, orden: 1 },
    { id: 'l2', receta_id: 'p1', insumo_id: 'i2', subreceta_id: null, orden: 3 },
    { id: 'l3', receta_id: 'p3', insumo_id: null, subreceta_id: 's1', orden: 0 },
    { id: 'l4', receta_id: 's1', insumo_id: 'i3', subreceta_id: null, orden: 0 },
  ],
  cantidades: [
    { linea_id: 'l1', tamano_id: 'tc', cantidad: 18 },
    { linea_id: 'l1', tamano_id: 'tg', cantidad: 18 },
    { linea_id: 'l2', tamano_id: 'tg', cantidad: 1 }, // la tapa de 90 mm solo va en Grande
    { linea_id: 'l3', tamano_id: 'tc', cantidad: 36 },
    { linea_id: 'l4', tamano_id: null, cantidad: 256 },
  ],
  insumos: [
    { id: 'i1', nombre: 'CAFÉ TOSTADO, WHITE 1.5 KG', categoria_id: 'ci1', proveedor_id: 'pr1', costo_unitario: 0.4, unidad: 'gr' },
    { id: 'i2', nombre: 'TAPA CALIENTE 90MM', categoria_id: 'ci2', proveedor_id: 'pr1', costo_unitario: 1.2, unidad: 'pza' },
    { id: 'i3', nombre: 'CHAI "MASALA"', categoria_id: 'ci1', proveedor_id: 'pr2', costo_unitario: 0.1473684, unidad: 'gr' },
  ],
  categoriasInsumo: [
    { id: 'ci1', nombre: 'INGREDIENTES' },
    { id: 'ci2', nombre: 'DESECHABLE' },
  ],
  proveedores: [
    { id: 'pr1', nombre: 'CEDIS' },
    { id: 'pr2', nombre: 'SIGMA' },
  ],
});

const renglones = (csv: string) => csv.split('\r\n');

describe('armarExportRecetas', () => {
  it('encabezado con las 17 columnas del archivo de referencia', () => {
    expect(ENCABEZADO_EXPORT).toEqual([
      'Tipo', 'Categoría', 'Producto', 'Activo', 'Tamaño', 'Precio de lista', 'Costo del producto',
      'Estado de la receta', 'Orden', 'Tipo de componente', 'Componente', 'Categoría del insumo', 'Proveedor',
      'Cantidad', 'Unidad', 'Costo unitario', 'Costo de la línea',
    ]);
    expect(renglones(armarExportRecetas(base()))[0]).toBe(ENCABEZADO_EXPORT.join(','));
  });

  it('producto con dos tamaños: un renglón por línea en cada tamaño; la línea sin cantidad en un tamaño no sale', () => {
    const r = renglones(armarExportRecetas(base()));
    const americano = r.filter((x) => x.includes(',Americano,'));
    expect(americano).toEqual([
      'Producto,Hot,Americano,Sí,Chica,52,11,Con receta,1,Insumo,"CAFÉ TOSTADO, WHITE 1.5 KG",INGREDIENTES,CEDIS,18,gr,0.4,7.2',
      'Producto,Hot,Americano,Sí,Grande,62,11.2,Con receta,1,Insumo,"CAFÉ TOSTADO, WHITE 1.5 KG",INGREDIENTES,CEDIS,18,gr,0.4,7.2',
      'Producto,Hot,Americano,Sí,Grande,62,11.2,Con receta,3,Insumo,TAPA CALIENTE 90MM,DESECHABLE,CEDIS,1,pza,1.2,1.2',
    ]);
  });

  it('producto sin receta: un renglón por tamaño con «Sin receta» y columnas de componente vacías; inactivo dice No', () => {
    const r = renglones(armarExportRecetas(base()));
    expect(r.filter((x) => x.includes('Iced Latte Large'))).toEqual([
      'Producto,Cold,Iced Latte Large,No,Chica,70,0,Sin receta,,,,,,,,,',
    ]);
  });

  it('componente sub-receta: categoría «Subreceta», sin proveedor, unidad de rendimiento y su costo por unidad', () => {
    const r = renglones(armarExportRecetas(base()));
    expect(r.filter((x) => x.includes(',Chai Iced Latte,'))).toEqual([
      'Producto,Cold,Chai Iced Latte,Sí,Chica,,5.2,Con receta,0,Subreceta,Mix CHAI 1 KG,Subreceta,,36,ml,0.144444,5.2',
    ]);
  });

  it('sub-receta: tamaño «rinde N unidad», sin precio, costo por unidad de rendimiento; va después de los productos', () => {
    const r = renglones(armarExportRecetas(base()));
    const sub = r.filter((x) => x.startsWith('Subreceta,'));
    expect(sub).toEqual([
      'Subreceta,,Mix CHAI 1 KG,Sí,rinde 1000 ml,,0.144444,Costo por unidad de rendimiento,0,Insumo,"CHAI ""MASALA""",INGREDIENTES,SIGMA,256,gr,0.147368,37.7263',
    ]);
    expect(r.findIndex((x) => x.startsWith('Subreceta,'))).toBeGreaterThan(
      r.findLastIndex((x) => x.startsWith('Producto,')),
    );
  });

  it('orden: productos por categoría y nombre, tamaños por su orden, líneas por su orden', () => {
    const r = renglones(armarExportRecetas(base())).slice(1);
    expect(r.map((x) => x.split(',').slice(1, 3).join('/'))).toEqual([
      'Cold/Chai Iced Latte',
      'Cold/Iced Latte Large',
      'Hot/Americano',
      'Hot/Americano',
      'Hot/Americano',
      '/Mix CHAI 1 KG',
    ]);
  });

  it('producto sin tamaños dados de alta: un renglón «Sin receta» con tamaño vacío', () => {
    const d = base();
    d.recetas.push({ id: 'p9', nombre: 'Nuevo', tipo: 'producto', activo: true, categoria_id: 'c1', rendimiento: null, unidad_rendimiento: null });
    const r = renglones(armarExportRecetas(d));
    expect(r.filter((x) => x.includes(',Nuevo,'))).toEqual(['Producto,Hot,Nuevo,Sí,,,0,Sin receta,,,,,,,,,']);
  });
});
