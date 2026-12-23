// Menú/Carta del portal de Rappi Partners (docs/rappi-portal/09): convierte el GET
// partners-selfservice/selfservice/menu/{storeId} al lote de public.rappi_importar_menu. Funciones puras; el lector
// hace la consulta. SOLO LECTURA: los botones del menú (menu-update, menu-publish, item/{id}/active,
// topping/massive/deactivate, delete, cms) existen en el portal y no están en ninguna lista del lector.

/** Minúsculas, sin acentos y con espacios simples: para juntar el mismo producto entre tiendas (sus ids cambian). */
export const normalizarNombre = (s) =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

const numero = (v) =>
  v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v);
/** Lo publicado manda; si el portal no lo trae, lo que está en edición. */
const datos = (x) => x?.published_data ?? x?.data ?? {};
const textoLimpio = (s) =>
  String(s ?? '')
    .replace(/^"+|"+$/g, '')
    .trim();

/**
 * Menú de UNA tienda → { tienda, productos, toppings }.
 * - Producto disponible = `available` Y `active_state`; `active` en false es otra cosa (inactivo o eliminado), se guarda
 *   aparte. OJO: en un menú compartido este GET trae los apagados de la tienda MADRE del menú, no los de la tienda que
 *   se pide (medido el 2026-12-23). El dato bueno de los productos lo pone conApagados; el de los toppings sí es propio.
 * - Topping disponible = `active_state`. Un topping se repite en varios productos: se cuenta una vez por tienda con la
 *   unión de sus productos.
 * - `sin_opcion_obligatoria`: grupos con mínimo ≥ 1 donde ninguna opción está disponible (el producto aparece pero no
 *   se puede pedir).
 */
export function menuCompacto(tienda, j) {
  const corredores = j?.response?.corridors;
  if (!Array.isArray(corredores)) throw new Error(`Menú de ${tienda}: sin categorías.`);
  const productos = [];
  const toppings = new Map();
  for (const c of corredores) {
    const dc = datos(c);
    for (const p of c.products ?? []) {
      const dp = datos(p);
      const productoId = numero(dp.product_id ?? p.retail_id);
      if (productoId === null) continue;
      const sinOpcion = [];
      for (const g of p.topping_categories ?? []) {
        const dg = datos(g);
        const grupoId = numero(dg.topping_category_id ?? g.retail_id);
        const minimo = numero(dg.min_toppings_for_categories) ?? 0;
        let algunaDisponible = false;
        for (const t of g.toppings ?? []) {
          const dt = datos(t);
          const toppingId = numero(dt.topping_id ?? t.retail_id);
          if (toppingId === null) continue;
          const disponible = dt.active_state !== false && dt.active !== false;
          if (disponible) algunaDisponible = true;
          const previo = toppings.get(toppingId);
          if (previo) {
            if (!previo.productos.includes(productoId)) previo.productos.push(productoId);
          } else
            toppings.set(toppingId, {
              topping_id: toppingId,
              nombre: textoLimpio(dt.description),
              nombre_norm: normalizarNombre(textoLimpio(dt.description)),
              grupo_id: grupoId,
              grupo: textoLimpio(dg.description),
              grupo_minimo: minimo,
              grupo_maximo: numero(dg.max_toppings_for_categories),
              precio: numero(dt.price),
              disponible: dt.active_state !== false,
              activo: dt.active !== false,
              productos: [productoId],
            });
        }
        if (minimo >= 1 && (g.toppings ?? []).length && !algunaDisponible)
          sinOpcion.push(textoLimpio(dg.description));
      }
      productos.push({
        producto_id: productoId,
        nombre: textoLimpio(dp.name),
        nombre_norm: normalizarNombre(textoLimpio(dp.name)),
        categoria_id: numero(dc.corridor_id ?? c.retail_id),
        categoria: textoLimpio(dc.corridor_name),
        categoria_activa: dc.active_state !== false,
        precio: numero(dp.price),
        precio_anterior: numero(dp.old_price),
        disponible: dp.available !== false && dp.active_state !== false,
        activo: dp.active !== false,
        tiene_foto: !!dp.image,
        tiene_descripcion: textoLimpio(dp.description).length > 0,
        sku: dp.sku ?? null,
        combo: dp.combo === true,
        indice: numero(dp.index),
        sin_opcion_obligatoria: sinOpcion,
      });
    }
  }
  return { tienda, productos, toppings: [...toppings.values()] };
}

/**
 * Motivo del apagado sin su origen: Rappi le pega el correo de quien lo hizo o el archivo de una carga masiva. Si aun
 * así queda un correo, solo se conserva el código conocido.
 */
const motivoLimpio = (s) => {
  const t = textoLimpio(s)
    .replace(/__origin.*$/i, '')
    .trim();
  if (t.includes('@')) return t.match(/^(MANUAL_STOCKOUT_CMS|OUT_OF_STOCK|STOCKED_OUT)/i)?.[0] ?? null;
  return t || null;
};

/**
 * Apagados propios de UNA tienda, del GET menu-reviews-ms/menu/{id}/complete-menu → Map(producto_id → { apagado, hasta,
 * motivo }). El apagado de la tienda es `is_stock_out`, que Rappi saca del ajuste (`overrides`) de tipo STORE con el id
 * de esa tienda; los ajustes de las demás tiendas del menú vienen en la misma respuesta y no cuentan. `hasta` = null:
 * apagado sin fecha de regreso.
 */
export function apagadosDeTienda(tienda, j) {
  const id = Number(String(tienda).replace(/^MX/, ''));
  if (!Array.isArray(j?.categories)) throw new Error(`Apagados de ${tienda}: sin categorías.`);
  if (Number(j.store_id) !== id) throw new Error(`Apagados de ${tienda}: respondió la tienda ${j.store_id}.`);
  const productos = new Map();
  for (const c of j.categories)
    for (const p of c.items ?? []) {
      const propio = (p.overrides ?? []).find(
        (o) => o.override_type === 'STORE' && Number(o.override_id) === id,
      )?.fields;
      const apagado = p.is_stock_out === true || p.is_available === false;
      productos.set(Number(p.id), {
        apagado,
        hasta: apagado ? (propio?.suspend_until ?? p.suspend_until ?? null) : null,
        motivo: apagado ? motivoLimpio(propio?.suspend_reason ?? p.suspend_reason) : null,
      });
    }
  return productos;
}

/**
 * El menú de la tienda con sus apagados propios. Si a un producto le falta su dato propio, falla (la tienda va en
 * `fallidas`): nunca se guarda el estado del menú compartido como si fuera de la tienda.
 * @param {ReturnType<typeof menuCompacto>} menu
 * @param {ReturnType<typeof apagadosDeTienda>} apagados
 */
export function conApagados(menu, apagados) {
  const sinDato = menu.productos.filter((p) => !apagados.has(p.producto_id));
  if (sinDato.length)
    throw new Error(`Apagados de ${menu.tienda}: ${sinDato.length} productos sin dato propio.`);
  return {
    ...menu,
    productos: menu.productos.map((p) => {
      const a = apagados.get(p.producto_id);
      return {
        ...p,
        disponible: !a?.apagado,
        apagado_hasta: a?.hasta ?? null,
        apagado_motivo: a?.motivo ?? null,
      };
    }),
  };
}

/**
 * ¿Esta corrida lee el menú? En vivo, cada 30 min en las corridas de :17 y :47 (no en la de :07, que ya trae los
 * indicadores de Nivel de servicio): 113 tiendas son unos 50 MB y 2–3 min. En manual, solo si se pide (`menu`).
 */
export const tocaMenu = ({ tipo, minuto, menu = false }) =>
  tipo === 'vivo'
    ? (minuto >= 10 && minuto < 20) || (minuto >= 40 && minuto < 50)
    : tipo === 'manual' && menu;
