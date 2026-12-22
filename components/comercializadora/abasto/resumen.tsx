// components/comercializadora/abasto/resumen.tsx
import { Tarjeta } from '@/components/portal/piezas';
import { pesos } from '@/lib/comercializadora/formato';
import { Meta, porcentaje } from '@/components/comercializadora/reporte-semanal/piezas';
import type { Surtido } from '../../../supabase/functions/_shared/reporte/surtido.ts';
import type { Indicadores } from '../../../supabase/functions/_shared/compras/tablero.ts';

function Dato({ titulo, valor, cumple = null, nota }: { titulo: string; valor: string; cumple?: boolean | null; nota: string }) {
  return (
    <Tarjeta>
      <p className="text-xs uppercase tracking-wider text-muted-foreground">{titulo}</p>
      <p className="mt-1 font-display text-2xl font-black tabular">{valor}<Meta cumple={cumple} /></p>
      <p className="mt-1 text-xs text-muted-foreground">{nota}</p>
    </Tarjeta>
  );
}

/** Una fila de indicadores; cada número sale del mismo cálculo que el Reporte semanal o Compras, para que cuadren. */
export function ResumenAbasto({ venta, surtido, k }: { venta: number | null; surtido: Surtido | null; k: Indicadores | null }) {
  return (
    <div className="grid gap-3 *:min-w-0 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
      <Dato titulo="Venta" valor={venta == null ? '—' : pesos(venta)} nota="Con IVA, del Reporte semanal" />
      <Dato titulo="Compras recibidas" valor={k ? pesos(k.compras) : '—'} nota="Con IVA, de Compras" />
      <Dato titulo="Compras / venta" valor={porcentaje(k?.ratio ?? null)} cumple={k?.semaforo ? k.semaforo === 'ok' : null} nota="Meta 45–55%" />
      <Dato titulo="Fill rate" valor={porcentaje(surtido?.fill.valor ?? null)} cumple={surtido?.fill.cumple ?? null} nota={surtido ? `Meta ≥${surtido.fill.meta}%` : 'Sin datos de surtido'} />
      <Dato titulo="Faltante por stock" valor={porcentaje(surtido?.stock.valor ?? null)} cumple={surtido?.stock.cumple ?? null} nota={surtido ? `${surtido.casos.stock} pedido(s) · meta ≤${surtido.stock.meta}%` : 'Sin datos de surtido'} />
      <Dato titulo="Entregas a tiempo" valor={porcentaje(k?.entregas.pct ?? null)} nota={k ? `${k.entregas.aTiempo} a tiempo · ${k.entregas.tarde} tarde` : 'Sin datos de compras'} />
    </div>
  );
}
