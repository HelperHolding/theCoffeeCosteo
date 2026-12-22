// supabase/functions/_shared/reporte/faltantes.ts
// Faltante por artículo de la semana (spec 2026-12-21-abasto-vs-venta-design.md §2.1). Sin Deno ni Supabase.
import type { ConfigReporte } from "./config.ts";
import { origenIncidencia, universoSurtido } from "./surtido.ts";
import type { FaltanteOv, LineaOv, Ov, Paquete } from "./tipos.ts";

export function calcularFaltantes(
  ovs: Ov[], paquetes: Paquete[], lineas: Record<string, LineaOv[]>, descripciones: Record<string, string>, cfg: ConfigReporte, lunes: string,
): FaltanteOv[] {
  return universoSurtido(ovs, paquetes, cfg, lunes)
    .filter(({ ov }) => origenIncidencia(ov.incidencia) === "stock")
    .map(({ ov, fecha }) => ({
      ov: ov.numero, sucursal: ov.sucursal.trim(), cliente: ov.cliente, fecha, descripcion: descripciones[ov.id] ?? "", leido: ov.id in lineas,
      lineas: (lineas[ov.id] ?? []).filter((l) => l.enviado < l.pedido),
    }))
    .sort((a, b) => a.ov.localeCompare(b.ov));
}
