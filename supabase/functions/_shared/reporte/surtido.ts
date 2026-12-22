// supabase/functions/_shared/reporte/surtido.ts
import { type ConfigReporte, en, esPropia, norm, pct, tipoEnvio } from "./config.ts";
import { diasHabiles, enRango, finSemana } from "./fechas.ts";
import type { Factura, Ov, Paquete } from "./tipos.ts";
import { pedidosFacturados } from "./ventas.ts";

export type Origen = "stock" | "pickeo" | "paqueteria" | "otro";
export type FilaIncidencia = { ov: string; sucursal: string; cliente: string; origen: Origen; tipo: string; resolucion: string };
export type Indicador = { valor: number | null; meta: number; cumple: boolean | null };
export type Surtido = {
  /** Pedidos facturados en la semana (los de Ventas): base de fill rate, stock, pickeo, física y % de incidencias. */
  pedidos: number;
  /** OVs con primer envío en la semana (o incidencia sin enviar): de aquí salen las incidencias que cuentan. */
  enviados: number; conFaltante: number; incidenciasTotal: number;
  fill: Indicador; stock: Indicador; pickeo: Indicador; fisica: Indicador;
  casos: Record<Origen, number>;
  envio: Indicador & {
    universo: number; enMeta: number; buckets: [number, number, number, number];
    fuera: { ov: string; sucursal: string; fecha: string; envio: string; dias: number }[];
  };
  incidencias: FilaIncidencia[];
};

/**
 * Base de los porcentajes para mostrar. Un reporte calculado antes de este cambio (función sin redesplegar o su copia
 * de 15 min) no trae `pedidos` y sus porcentajes salieron sobre los enviados: se muestra ese número para que cuadre.
 */
export const basePedidos = (s: Surtido): number => s.pedidos ?? s.enviados;
export const resumenPedidos = (s: Surtido): string =>
  s.pedidos === undefined ? `${s.enviados} pedidos enviados en la semana` : `${s.pedidos} pedidos facturados en la semana · ${s.enviados} enviados`;

export function origenIncidencia(t: string): Origen | null {
  const n = norm(t);
  if (!n) return null;
  if (n.includes("SIN STOCK")) return "stock";
  if (n === "PEDIDO INCOMPLETO") return "pickeo";
  if (/DERRAME|EXTRAV|DANO|DANAD|PAQUETER/.test(n)) return "paqueteria";
  return "otro";
}

export function primerEnvio(paquetes: Paquete[]): Map<string, string> {
  const m = new Map<string, string>();
  for (const p of paquetes) {
    if (!p.envio) continue;
    const a = m.get(p.ov);
    if (!a || p.envio < a) m.set(p.ov, p.envio);
  }
  return m;
}

export const ovValida = (o: Ov, cfg: ConfigReporte) => o.estado !== "void" && !en(cfg.excluir_ventas, o.cliente);

const ORDEN: Origen[] = ["paqueteria", "pickeo", "stock", "otro"];
const ind = (valor: number | null, meta: number, mayor: boolean): Indicador =>
  ({ valor, meta, cumple: valor === null ? null : mayor ? valor * 100 >= meta : valor * 100 <= meta });

/**
 * OVs que cuentan en el surtido de la semana: primer envío (hasta el domingo) en la semana, o sin envío con incidencia y
 * fecha en la semana. fecha = ese primer envío o, sin envío, la fecha de la OV. La usan el surtido y los faltantes.
 */
export function universoSurtido(ovs: Ov[], paquetes: Paquete[], cfg: ConfigReporte, lunes: string): { ov: Ov; fecha: string }[] {
  const fin = finSemana(lunes);
  // Paquetes posteriores al domingo no cuentan: la semana se ve como estaba al cerrar.
  const pe = primerEnvio(paquetes.filter((p) => !p.envio || p.envio <= fin));
  const out: { ov: Ov; fecha: string }[] = [];
  for (const o of ovs) {
    if (!ovValida(o, cfg)) continue;
    const e = pe.get(o.numero);
    if (e ? enRango(e, lunes, fin) : enRango(o.fecha, lunes, fin) && !!origenIncidencia(o.incidencia)) out.push({ ov: o, fecha: e ?? o.fecha });
  }
  return out;
}

export function calcularSurtido(ovs: Ov[], paquetes: Paquete[], facturas: Factura[], cfg: ConfigReporte, lunes: string): Surtido {
  const fin = finSemana(lunes);
  const pe = primerEnvio(paquetes.filter((p) => !p.envio || p.envio <= fin));
  const universo = universoSurtido(ovs, paquetes, cfg, lunes).map((x) => x.ov);
  // Las incidencias que cuentan salen de las OVs enviadas; la base de los porcentajes son los pedidos facturados,
  // para que cuadre con «pedidos facturados» de Ventas (pedido de Comercializadora, 2026-12-21).
  const n = pedidosFacturados(facturas, cfg, lunes);
  const casos: Record<Origen, number> = { stock: 0, pickeo: 0, paqueteria: 0, otro: 0 };
  const incidencias: FilaIncidencia[] = [];
  for (const o of universo) {
    const org = origenIncidencia(o.incidencia);
    if (!org) continue;
    casos[org]++;
    incidencias.push({ ov: o.numero, sucursal: o.sucursal.trim(), cliente: o.cliente, origen: org, tipo: o.incidencia, resolucion: o.resolucion });
  }
  incidencias.sort((a, b) => ORDEN.indexOf(a.origen) - ORDEN.indexOf(b.origen) || a.ov.localeCompare(b.ov));
  const conFaltante = casos.stock + casos.pickeo;

  const externos = universo.filter((o) => pe.has(o.numero) && !esPropia(o.cliente) && tipoEnvio(o.tipoEnvio) !== "Apertura");
  const buckets: [number, number, number, number] = [0, 0, 0, 0];
  const fuera: Surtido["envio"]["fuera"] = [];
  let enMeta = 0;
  for (const o of externos) {
    const envio = pe.get(o.numero)!;
    const dias = diasHabiles(o.fecha, envio);
    buckets[Math.min(dias, 3)]++;
    if (dias <= cfg.metas.dias_envio) enMeta++;
    else fuera.push({ ov: o.numero, sucursal: o.sucursal.trim(), fecha: o.fecha, envio, dias });
  }
  const m = cfg.metas;
  return {
    pedidos: n, enviados: universo.length, conFaltante, incidenciasTotal: incidencias.length, casos, incidencias,
    fill: ind(pct(n - conFaltante, n), m.fill, true),
    stock: ind(pct(casos.stock, n), m.stock, false),
    pickeo: ind(n ? 1 - casos.pickeo / n : null, m.pickeo, true),
    fisica: ind(pct(casos.paqueteria, n), m.fisica, false),
    envio: { ...ind(pct(enMeta, externos.length), m.envio, true), universo: externos.length, enMeta, buckets, fuera },
  };
}
