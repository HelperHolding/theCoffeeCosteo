import { assertEquals, assertStrictEquals } from "@std/assert";
import { composicionKits, esCompuesto, pareceKit, piezasPorApertura, repartirLineas, repartirPedidos } from "./kits.ts";
import { mergeCfg, type PedidoPlan, serieDiaria } from "./planEngine.ts";

const comp = composicionKits([
  { kit_sku: "KIT", sku: "VASO", cantidad: 1 }, { kit_sku: "KIT", sku: "MANGA", cantidad: 2 },
]);
const ped = (id: string, items: unknown, items_editados: unknown = null): PedidoPlan =>
  ({ id, fecha_pedido: "2026-12-20T18:00:00Z", status: "enviado", items, items_editados });
const mapa = [{ shopify_nombre: "Vaso con manga", sku: "KIT" }];
const venta = (pedidos: PedidoPlan[]) => {
  const s = serieDiaria({ cfg: mergeCfg({}), hoy: "2026-12-28", hist: 30, primerPedido: null, mapa,
    pedidos: repartirPedidos(pedidos, comp, mapa), pedidosApertura: [], aperturas: [],
    catalogo: [{ sku: "KIT" }, { sku: "VASO" }, { sku: "MANGA" }, { sku: "OTRO" }] });
  return Object.fromEntries(Object.entries(s.u).map(([k, u]) => [k, u.reduce((a, b) => a + b, 0)]));
};

Deno.test("repartirPedidos: la venta del kit pasa a sus componentes, una sola vez y sin quedarse en el kit", () => {
  assertEquals(venta([ped("1", [{ sku: "KIT", cantidad: 3 }, { sku: "OTRO", cantidad: 4 }])]), { VASO: 3, MANGA: 6, OTRO: 4 });
});

Deno.test("repartirPedidos: el componente vendido aparte se suma a lo del kit", () => {
  assertEquals(venta([ped("1", [{ sku: "KIT", cantidad: 3 }, { sku: "MANGA", cantidad: 5 }])]), { VASO: 3, MANGA: 11 });
});

Deno.test("repartirPedidos: reconoce el kit por SKU mal escrito, por mapeo, en texto JSON y en líneas editadas sin SKU", () => {
  assertEquals(venta([ped("1", [{ sku: " kit ", cantidad: "1" }])]), { VASO: 1, MANGA: 2 });
  assertEquals(venta([ped("2", [{ nombre: "Vaso con manga", cantidad: 1 }])]), { VASO: 1, MANGA: 2 });
  assertEquals(venta([ped("3", JSON.stringify([{ sku: "KIT", cantidad: 1 }]))]), { VASO: 1, MANGA: 2 });
  // La línea editada perdió el SKU: se recupera de la original; cuenta lo editado, no lo original.
  assertEquals(venta([ped("4", [{ nombre: "X", sku: "KIT", cantidad: 9 }], [{ nombre: "X", cantidad: 2 }])]), { VASO: 2, MANGA: 4 });
  assertEquals(venta([ped("5", [{ sku: "KIT", cantidad: 9 }], [])]), {});
});

Deno.test("repartirPedidos: cantidades inválidas siguen sin contar", () => {
  assertEquals(venta([ped("1", [{ sku: "KIT", cantidad: -2 }, { sku: "KIT", cantidad: "x" }, null])]), {});
});

Deno.test("repartirPedidos: sin kits devuelve los mismos pedidos y nunca muta los originales", () => {
  const p = ped("1", [{ sku: "OTRO", cantidad: 1 }]);
  assertStrictEquals(repartirPedidos([p], comp, mapa)[0], p);
  const k = ped("2", [{ sku: "KIT", cantidad: 1 }]), antes = structuredClone(k);
  repartirPedidos([k], comp, mapa);
  assertEquals(k, antes);
  const lista = [k];
  assertStrictEquals(repartirPedidos(lista, composicionKits([]), mapa), lista);
});

Deno.test("composicionKits: un kit dentro de otro llega hasta los componentes finales y un ciclo no se cicla", () => {
  const c = composicionKits([{ kit_sku: "A", sku: "B", cantidad: 2 }, { kit_sku: "B", sku: "C", cantidad: 3 }, { kit_sku: "A", sku: "C", cantidad: 1 }]);
  assertEquals(c.get("A"), [{ sku: "C", cantidad: 7 }]);
  // Ciclo: dato inválido, esos kits se quedan como si no tuvieran composición.
  assertEquals(composicionKits([{ kit_sku: "A", sku: "B", cantidad: 1 }, { kit_sku: "B", sku: "A", cantidad: 1 }]).size, 0);
  assertEquals(composicionKits([{ kit_sku: "A", sku: "B", cantidad: 0 }]).size, 0);
  assertEquals([esCompuesto(comp, "kit "), esCompuesto(comp, "VASO")], [true, false]);
});

Deno.test("repartirLineas: lo comprometido de un kit pasa a sus componentes", () => {
  assertEquals(repartirLineas([{ id: "1", sku: "KIT", cantidad: 2 }, { id: "2", sku: "OTRO", cantidad: 1 }], comp),
    [{ id: "1", sku: "VASO", cantidad: 2 }, { id: "1", sku: "MANGA", cantidad: 4 }, { id: "2", sku: "OTRO", cantidad: 1 }]);
});

Deno.test("piezasPorApertura: lo capturado en el kit cuenta en el componente que no tiene lo suyo", () => {
  const v = piezasPorApertura([{ sku: "KIT", piezas: 3 }, { sku: "VASO", piezas: 0 }, { sku: "MANGA", piezas: 5 }], comp);
  assertEquals(v, { VASO: 3 });
});

Deno.test("pareceKit: la palabra kit o productos unidos con +", () => {
  for (const n of ["Kit Acrílicos de Apertura", "240 ML CUP + MANGA", "VASO+TAPA"]) assertEquals(pareceKit(n), true, n);
  for (const n of ["MANGAS", "Galaxy A9+ 128GB", "Kitchen", null]) assertEquals(pareceKit(n), false, String(n));
});
