import { assertAlmostEquals, assertEquals } from "@std/assert";
import { mergeCfg } from "../_shared/planEngine.ts";
import { composicionKits } from "../_shared/kits.ts";
import { calcular, curvasDemanda, type Entradas, escribir } from "./minmax.ts";

const cfg = {
  seg: { dias: 10 }, consumo: { ventana: 30 }, aper: { antelacion: 30, vencida_max: 45 },
  compra: { lt_default: 7, excluir_cafe: true, min_prov: "consolidar" as const, min_ventana_dias: 14 }, inv: { yulius: true },
  auto: { modo: "simulacion" as const, cobertura_dias: 15, max_edad_sync_horas: 2, yulius_alerta_dias: 15, correos: [], pagos_horizonte: 90, pagos_base: "llegada" as const, sync_catalogo: "registrar" as const, zoho_cf_minimo: "cf_minimo_de_compra_mxn", consolidar: false },
};
// Configuración de producción (2026-11): promedio 30 días, divisor por vida, sin crecimiento; el Plan cuenta aperturas.
const produccion = { consumo: { metodo: "promedio", ventana: 30, crecimiento: 0, divisor: "vida", items: "editados",
  tipos: { apertura: true, resurtido: true, sin_vincular: true } }, seg: { dias: 10, metodo: "dias" } };
const base: Entradas = {
  hoy: "2026-10-30", cfg, plan: mergeCfg({ consumo: { ventana: 30 } }),
  catalogo: [
    { sku: "V", estatus: "Compra Recurrente", created_at: "2025-01-01T12:00:00Z", zoho_lead_time: null },
    { sku: "INS-CAF-003", estatus: "Compra Recurrente", created_at: "2025-01-01T12:00:00Z", zoho_lead_time: 5 },
    { sku: "U", estatus: "Compra Unica", created_at: "2025-01-01T12:00:00Z", zoho_lead_time: 5 },
  ],
  leadTimes: { V: 9 },
  pedidos: [
    { id: "1", fecha_pedido: "2026-10-20T10:00:00Z", status: "enviado", items: [{ sku: "V", cantidad: 600 }], items_editados: null },
    { id: "A", fecha_pedido: "2026-10-21T10:00:00Z", status: "enviado", items: [{ sku: "V", cantidad: 4 }], items_editados: null },
  ],
  idsApertura: ["A"], mapa: {}, mapaPlan: [], primerPedido: "2024-01-01T12:00:00Z",
  aperturas: [{ id: "x", estatus: "en_proceso", fecha: "2026-11-20", conPedido: false }],
  kitManual: {},
};

Deno.test("calcular: venta sin aperturas, LT de com_lead_times, kit y exclusiones", () => {
  const r = calcular(base);
  assertEquals(r.kits, [{ sku: "V", promedio_calc: 4, aperturas_muestra: 1 }]);
  assertEquals(r.minmax.map((m) => m.sku), ["V", "U"]);     // café fuera; Compra Unica dentro (solo Inactivo queda fuera, 2026-12-03)
  const v = r.minmax[0];
  assertEquals(v.venta_diaria, 20);                          // 600/30, sin el pedido de apertura
  assertEquals(v.lead_time, 9);
  assertEquals(v.kits_min, 4);                               // kit 2026-10-21→hoy, dentro de 19 días
  assertEquals(v.minimo_calc, 20 * 19 + 4);
  assertEquals(v.maximo_calc, 20 * 34 + 4);
  assertEquals(r.aperturasProximas, 1);
});

Deno.test("calcular: el estatus de Zoho (zoho_estatus) manda sobre el del catálogo, aunque el sync esté en modo registrar", () => {
  const sku = (s: string, estatus: string, zoho_estatus: string | null) =>
    ({ sku: s, estatus, zoho_estatus, created_at: "2025-01-01T12:00:00Z", zoho_lead_time: 3 });
  const r = calcular({ ...base, catalogo: [
    sku("INACTIVO-EN-ZOHO", "Compra Recurrente", "Inactivo"),     // inactivado en Zoho: fuera
    sku("NUEVO-ACTIVO", "Prueba", "Compra Recurrente"),           // nuevo, activo en Zoho y sin historial: dentro
    sku("SIN-DATO", "Compra Recurrente", null),                    // Zoho sin estatus operativo: queda el del catálogo
    sku("HASTA-AGOTAR", "Compra Recurrente", "Hasta Agotar Existencias"),
    sku("PRUEBA", "Inactivo", "Prueba"),
    sku("UNICA", "Compra Recurrente", "Compra Unica"),
    sku("INACTIVO-CATALOGO", "Inactivo", null),                    // sin dato de Zoho e inactivo en el catálogo: fuera
  ] });
  // Pedido del usuario 2026-12-03: entran Compra Recurrente, Prueba, Compra Única y Hasta Agotar Existencias; solo Inactivo fuera.
  assertEquals(r.minmax.map((m) => m.sku), ["NUEVO-ACTIVO", "SIN-DATO", "HASTA-AGOTAR", "PRUEBA", "UNICA"]);
  const nuevo = r.minmax[0];
  assertEquals([nuevo.venta_diaria, nuevo.lead_time], [0, 3]);    // sin historial: entra con venta 0
});

Deno.test("calcular: ventanas del mínimo y del máximo por SKU (LT + seguridad [+ cobertura]) para la proyección", () => {
  const r = calcular(base);
  assertEquals(r.ventanas, { V: { min: 9 + 10, max: 9 + 10 + 15 }, U: { min: 5 + 10, max: 5 + 10 + 15 } });
});

Deno.test("calcular: con la configuración de producción los pedidos de apertura siguen fuera de la venta", () => {
  const r = calcular({ ...base, plan: mergeCfg(produccion) });
  assertEquals(r.minmax[0].venta_diaria, 20);                // tipos.apertura=true en el Plan, pero aquí entran como kit
  assertEquals(r.minmax[0].minimo_calc, 20 * 19 + 4);
});

Deno.test("calcular: SKU nuevo divide entre su vida (divisor 'vida') como el Plan", () => {
  // alta 25-oct 12:00 CDMX → vida = round(4.5) = 5 días hasta el 30-oct 00:00
  const r = calcular({ ...base, plan: mergeCfg(produccion),
    catalogo: [{ sku: "V", estatus: "Compra Recurrente", created_at: "2026-10-25T18:00:00Z", zoho_lead_time: null }],
    pedidos: [{ id: "1", fecha_pedido: "2026-10-28T18:00:00Z", status: "enviado", items: [{ sku: "V", cantidad: 10 }], items_editados: null }] });
  assertEquals(r.minmax[0].venta_diaria, 2);                 // 10 / 5
  assertEquals(r.minmax[0].minimo_calc, 2 * 19);              // sin pedido de apertura cargado no hay kit
});

Deno.test("calcular: crecimiento y temporalidad del Plan entran al mínimo y al máximo", () => {
  const plan = mergeCfg({ consumo: { ventana: 30, crecimiento: 5 },
    temp: { activa: true, mes: [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 2, 1], prefijo: {} } });
  const r = calcular({ ...base, plan });
  // hoy 30-oct: la tasa se mide con factor 1 (octubre) → 600/30 = 20; noviembre pesa ×2; crecimiento (1.05)^((j+15)/30)
  const ff = (j: number) => (j <= 1 || j >= 32 ? 1 : 2) * Math.pow(1.05, (j + 15) / 30); // j=1 → 31-oct, j=32 → 1-dic
  const D = (h: number) => { let s = 0; for (let j = 1; j <= h; j++) s += 20 * ff(j); return s; };
  const v = r.minmax[0];
  assertAlmostEquals(v.minimo_calc, D(19) + 4, 0.01);
  assertAlmostEquals(v.maximo_calc, D(34) + 4, 0.01);
  assertAlmostEquals(v.venta_diaria, D(19) / 19, 0.01);
});

Deno.test("calcular: lead time con decimales se redondea hacia arriba como en el Plan", () => {
  const r = calcular({ ...base, leadTimes: { V: 8.2 } });
  assertEquals(r.minmax[0].minimo_calc, 20 * 19 + 4);        // ⌈8.2⌉ + 10 = 19 días
  assertEquals(r.minmax[0].lead_time, 8.2);
});

Deno.test("calcular: sin ventas el mínimo es solo el kit", () => {
  const r = calcular({ ...base, pedidos: [] });
  assertEquals(r.minmax[0].venta_diaria, 0);
  assertEquals(r.minmax[0].minimo_calc, 0);                  // sin pedidos de apertura cargados tampoco hay kit
});

Deno.test("calcular: LT de Zoho manda sobre com_lead_times y el kit manual sobre el calculado", () => {
  const r = calcular({ ...base,
    catalogo: [{ sku: "V", estatus: "Compra Recurrente", created_at: "2025-01-01", zoho_lead_time: 3 }],
    kitManual: { V: 10 } });
  assertEquals(r.minmax[0].lead_time, 3);
  assertEquals(r.minmax[0].kits_min, 10);
});

Deno.test("calcular: sin LT en ningún lado usa lt_default y lo anota", () => {
  const r = calcular({ ...base, leadTimes: {} });
  assertEquals(r.minmax[0].lead_time, 7);
  assertEquals(r.minmax[0].nota, "lead time por defecto");
});

function dbEscritura() {
  const ops: string[] = [];
  const borrados: string[][] = [];
  const db = {
    from: (t: string) => ({
      upsert: () => { ops.push("upsert:" + t); return Promise.resolve({ error: null }); },
      delete: () => {
        // Encadena los filtros del borrado (not, is…) y los anota.
        const filtros: string[] = [];
        const q = {
          not: (c: string, op: string, v: string) => (filtros.push(`not ${c} ${op} ${v}`), q),
          in: (c: string, v: string[]) => (filtros.push(`in ${c} ${v.join(",")}`), q),
          is: (c: string, v: unknown) => (filtros.push(`is ${c} ${v}`), q),
          then: (ok: (v: unknown) => unknown) => {
            ops.push("delete:" + t);
            borrados.push(filtros);
            return Promise.resolve({ error: null }).then(ok);
          },
        };
        return q;
      },
    }),
  } as never;
  return { db, ops, borrados };
}

const sinSerie = { u: {}, hist: 30, vida: {}, sinMapa: 0 };

Deno.test("escribir: sin filas de mín/máx no borra la tabla", async () => {
  const { db, ops } = dbEscritura();
  await escribir(db, { kits: [], minmax: [], sinMapa: 0, aperturasProximas: 0, kitUsado: {}, fechasKit: [], ventanas: {}, compuestos: [], kitsSinComposicion: [], serie: sinSerie }, "2026-10-30T12:30:00Z");
  assertEquals(ops, []);
});

Deno.test("escribir: con filas hace upsert y limpia las no vigentes", async () => {
  const { db, ops } = dbEscritura();
  await escribir(db, { kits: [], sinMapa: 0, aperturasProximas: 0, kitUsado: {}, fechasKit: [], ventanas: {}, compuestos: [], kitsSinComposicion: [], serie: sinSerie, minmax: [{ sku: "V", venta_diaria: 1, lead_time: 7,
    kits_min: 0, kits_max: 0, minimo_calc: 17, maximo_calc: 32, nota: null }] }, "2026-10-30T12:30:00Z");
  assertEquals(ops, ["upsert:com_minmax", "delete:com_minmax"]);
});

Deno.test("escribir: no borra las filas con mín/máx capturados a mano (p. ej. de un artículo inactivado en Zoho)", async () => {
  const { db, borrados } = dbEscritura();
  await escribir(db, { kits: [], sinMapa: 0, aperturasProximas: 0, kitUsado: {}, fechasKit: [], ventanas: {}, compuestos: [], kitsSinComposicion: [], serie: sinSerie, minmax: [{ sku: "V", venta_diaria: 1, lead_time: 7,
    kits_min: 0, kits_max: 0, minimo_calc: 17, maximo_calc: 32, nota: null }] }, "2026-10-30T12:30:00Z");
  // Solo salen las filas fuera del cálculo sin ningún valor manual: al reactivarse, el artículo recupera su mín/máx.
  assertEquals(borrados, [['not sku in ("V")', "is minimo_manual null", "is maximo_manual null"]]);
});

const cat1 = (x: Record<string, unknown>) => [{ sku: "V", estatus: "Compra Recurrente", created_at: "2025-01-01T12:00:00Z", zoho_lead_time: null, ...x }];
Deno.test("calcular: cantidad_por_apertura del catálogo fija el kit sin kit manual", () => {
  const r = calcular({ ...base, catalogo: cat1({ cantidad_por_apertura: 5 }) });
  assertEquals(r.kitUsado, { V: 5 });
  assertEquals(r.minmax[0].kits_min, 5);
});
Deno.test("calcular: el kit manual de com_kit_apertura gana a cantidad_por_apertura", () => {
  const r = calcular({ ...base, catalogo: cat1({ cantidad_por_apertura: 5 }), kitManual: { V: 2 } });
  assertEquals(r.kitUsado, { V: 2 });
});
Deno.test("calcular: dias_seguridad del artículo sustituye al global y alarga el horizonte", () => {
  const g = calcular({ ...base, catalogo: cat1({ dias_seguridad: null }) }).minmax[0];
  const s = calcular({ ...base, catalogo: cat1({ dias_seguridad: 20 }) }).minmax[0];
  assertEquals(s.minimo_calc > g.minimo_calc, true);
  assertEquals(s.minimo_calc, 20 * 29 + 4);                  // ⌈9⌉ + 20 = 29 días
});
Deno.test("calcular: sin cantidad_por_apertura ni dias_seguridad queda igual que antes", () => {
  const r = calcular({ ...base, catalogo: cat1({ cantidad_por_apertura: null, dias_seguridad: null }) });
  assertEquals(r.minmax[0].minimo_calc, 20 * 19 + 4);
  assertEquals(r.kitUsado, { V: 4 });
});

Deno.test("calcular: cantidad_por_apertura en 0 cuenta como no capturado y usa el promedio calculado", () => {
  const r = calcular({ ...base, catalogo: cat1({ cantidad_por_apertura: 0 }) });
  assertEquals(r.kitUsado, { V: 4 });
  assertEquals(r.minmax[0], calcular({ ...base, catalogo: cat1({ cantidad_por_apertura: null }) }).minmax[0]);
});
Deno.test("calcular: dias_seguridad negativo o NaN usa el global", () => {
  const g = calcular(base).minmax[0].minimo_calc;
  assertEquals(calcular({ ...base, catalogo: cat1({ dias_seguridad: -1 }) }).minmax[0].minimo_calc, g);
  assertEquals(calcular({ ...base, catalogo: cat1({ dias_seguridad: NaN }) }).minmax[0].minimo_calc, g);
});

Deno.test("calcular: kitUsado (manual o promedio) y fechasKit para la proyección de pagos", () => {
  const r = calcular(base);
  assertEquals(r.kitUsado, { V: 4, U: 0 });
  assertEquals(r.fechasKit.length, r.aperturasProximas);
  assertEquals(calcular({ ...base, kitManual: { V: 7 } }).kitUsado, { V: 7, U: 0 });
});

Deno.test("curvasDemanda: D(0)=0, no decrece y coincide con la demanda del mínimo", () => {
  const c = curvasDemanda(base, calcular(base).serie, 20, ["V"])["V"];
  assertEquals(c.length, 21);
  assertEquals(c[0], 0);
  for (let h = 1; h < c.length; h++) assertEquals(c[h] >= c[h - 1], true);
  const v = calcular(base).minmax[0];
  const hMin = Math.ceil(v.lead_time) + base.cfg.seg.dias; // 9 + 10
  assertAlmostEquals(c[hMin], v.minimo_calc - v.kits_min, 0.01); // el mínimo se guarda redondeado a 2 decimales
});

// ── Kits: su demanda cuenta en los componentes ───────────────────────────────────────────────────────────────────
const conKit = (x: Partial<Entradas> = {}): Entradas => ({ ...base,
  composicion: composicionKits([{ kit_sku: "K", sku: "V", cantidad: 1 }, { kit_sku: "K", sku: "M", cantidad: 2 }]),
  catalogo: ["K", "V", "M"].map((sku) => ({ sku, nombre: sku === "K" ? "Vaso + manga" : sku, estatus: "Prueba", created_at: "2025-01-01T12:00:00Z", zoho_lead_time: 9 })),
  pedidos: [
    { id: "1", fecha_pedido: "2026-10-20T10:00:00Z", status: "enviado", items: [{ sku: "K", cantidad: 60 }, { sku: "V", cantidad: 30 }], items_editados: null },
    { id: "A", fecha_pedido: "2026-10-21T10:00:00Z", status: "enviado", items: [{ sku: "K", cantidad: 4 }], items_editados: null },
  ], ...x });

Deno.test("calcular: el kit sale del mín/máx y cada componente recibe su venta y sus piezas de apertura", () => {
  const r = calcular(conKit());
  assertEquals(r.minmax.map((m) => [m.sku, m.venta_diaria, m.kits_min, m.minimo_calc]),
    [["V", 3, 4, 3 * 19 + 4], ["M", 4, 8, 4 * 19 + 8]]);       // V: (60 + 30) / 30; M: 60 × 2 / 30
  assertEquals(r.kits, [{ sku: "M", promedio_calc: 8, aperturas_muestra: 1 }, { sku: "V", promedio_calc: 4, aperturas_muestra: 1 }]);
  assertEquals([r.compuestos, r.kitsSinComposicion], [["K"], []]);
  assertAlmostEquals(curvasDemanda(conKit(), r.serie, 10, ["M"])["M"][10], 40, 1e-9);
});

Deno.test("calcular: las piezas por apertura capturadas en el kit no se pierden; las del componente mandan", () => {
  assertEquals(calcular(conKit({ kitManual: { K: 10 } })).kitUsado, { V: 10, M: 20 });
  assertEquals(calcular(conKit({ kitManual: { K: 10, M: 1 } })).kitUsado, { V: 10, M: 1 });
});

Deno.test("calcular: un kit sin composición queda como antes y se avisa si tuvo movimiento", () => {
  const r = calcular(conKit({ composicion: undefined }));
  assertEquals(r.minmax.map((m) => [m.sku, m.venta_diaria]), [["K", 2], ["V", 1], ["M", 0]]);
  assertEquals([r.compuestos, r.kitsSinComposicion], [[], ["K"]]);
  assertEquals(calcular(conKit({ composicion: undefined, pedidos: [] })).kitsSinComposicion, []);
});

Deno.test("escribir: la fila de un kit con composición se borra aunque tenga mín/máx manual", async () => {
  const { db, borrados } = dbEscritura();
  await escribir(db, calcular(conKit()), "2026-10-30T12:30:00Z");
  assertEquals(borrados[1], ["in sku K"]);
});
