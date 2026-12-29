import { norm, pct } from "./config.ts";
import { enRango, finSemana } from "./fechas.ts";
import type { Guia } from "./tipos.ts";

/** Entregas a tiempo de Tres Guerras (HD-4). valor: 0–1, o null si ninguna guía vencía en la semana. */
export type Entregas = { valor: number | null; aTiempo: number; universo: number };

export const esTresGuerras = (paqueteria: string) => norm(paqueteria).replace(/[^A-Z]/g, "").includes("TRESGUERRAS");

/**
 * Guías con entrega estimada en la semana y ya vencida (antes del día de corte). A tiempo: se entregó ese día o antes;
 * vencida y sin fecha de entrega cuenta como no cumplida. Varios paquetes con la misma guía son una sola: vence con la
 * primera fecha prometida y se cumple cuando llega el último paquete.
 */
export function calcularEntregas(guias: Guia[], lunes: string, corte: string): Entregas {
  const porGuia = new Map<string, { estimada: string; entregado: string }>();
  for (const g of guias) {
    if (g.cancelada || !g.estimada || !esTresGuerras(g.paqueteria)) continue;
    const k = norm(g.guia).replaceAll(" ", "");
    const a = porGuia.get(k);
    porGuia.set(k, !a ? { estimada: g.estimada, entregado: g.entregado } : {
      estimada: g.estimada < a.estimada ? g.estimada : a.estimada,
      entregado: !a.entregado || !g.entregado ? "" : g.entregado > a.entregado ? g.entregado : a.entregado,
    });
  }
  const vencidas = [...porGuia.values()].filter((g) => enRango(g.estimada, lunes, finSemana(lunes)) && g.estimada < corte);
  const aTiempo = vencidas.filter((g) => g.entregado && g.entregado <= g.estimada).length;
  return { valor: pct(aTiempo, vencidas.length), aTiempo, universo: vencidas.length };
}
