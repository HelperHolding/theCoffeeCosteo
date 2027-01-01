import 'server-only';
import { todas, type Db } from '@/lib/portal/consultas';
import type { DatosExportRecetas } from './exportar';
import type { DatosExcelCosteo } from './excel';

/** Tablas de «Productos, recetas y costos», con la sesión del usuario: la RLS de Costeo decide qué ve. */
export async function leerDatosRecetas(db: Db) {
  const [
    recetas,
    categorias,
    tamanos,
    productoTamanos,
    costosProducto,
    costosSubreceta,
    lineas,
    cantidades,
    insumos,
    categoriasInsumo,
    proveedores,
  ] = await Promise.all([
    todas(db, 'recetas', 'nombre,id'),
    todas(db, 'categorias_producto', 'id'),
    todas(db, 'tamanos', 'orden,id'),
    todas(db, 'producto_tamanos', 'producto_id,tamano_id'),
    todas(db, 'v_costo_producto', 'producto_id,tamano_id'),
    todas(db, 'v_costo_subreceta', 'subreceta_id'),
    todas(db, 'receta_lineas', 'id'),
    todas(db, 'linea_cantidades', 'linea_id,tamano_id'),
    todas(db, 'insumos', 'id'),
    todas(db, 'categorias_insumo', 'id'),
    todas(db, 'proveedores', 'id'),
  ]);
  return {
    recetas,
    categorias,
    tamanos,
    productoTamanos,
    costosProducto,
    costosSubreceta,
    lineas,
    cantidades,
    insumos,
    categoriasInsumo,
    proveedores,
  } satisfies DatosExportRecetas;
}

/** Lo anterior más el costeo por canal, los códigos del POS y las listas B y C. */
export async function leerDatosCosteo(db: Db): Promise<DatosExcelCosteo> {
  const [recetas, resumen, canales, codigosPos, preciosLista] = await Promise.all([
    leerDatosRecetas(db),
    todas(db, 'v_resumen', 'producto_id,tamano_id,canal_id'),
    todas(db, 'canales', 'orden,id'),
    todas(db, 'producto_codigo_pos', 'codigo'),
    todas(db, 'precios_lista', 'producto_id,tamano_id,lista,canal'),
  ]);
  return { ...recetas, resumen, canales, codigosPos, preciosLista };
}
