// components/comercializadora/alerta-stock.tsx
'use client';
import Link from 'next/link';
import { useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { pesos, numero } from '@/lib/comercializadora/formato';
import { fechaCorta } from '@/lib/comercializadora/fechas';
import { ETIQUETA_NIVEL, NIVELES, type FilaAlerta, type NivelAlerta } from '@/lib/comercializadora/alertaStock';
import { hrefAlerta, type FiltrosAlerta } from '@/lib/comercializadora/alertaStockFiltros';
import { ETIQUETA_CAT, type Cat } from '../../supabase/functions/_shared/compras/tablero.ts';

const TONO: Record<NivelAlerta, string> = { agotado: 'text-bad', porAgotarse: 'text-warn', pedir: 'text-crema-strong', vigilar: 'text-ink-2', sinVenta: 'text-ink-2' };

export function TarjetasAlerta({ conteo, montoPedir, filtros }: { conteo: Record<NivelAlerta, number>; montoPedir: number; filtros: FiltrosAlerta }) {
  const nota: Record<NivelAlerta, string> = {
    agotado: 'Inventario de Zoho en 0 o menos',
    porAgotarse: 'Alcanza para menos de 7 días',
    pedir: `Bajo el mínimo · ${pesos(montoPedir)} por pedir`,
    vigilar: 'A 7 días de venta del mínimo',
    sinVenta: 'Recurrentes sin historial: alta reciente o agotados',
  };
  return (
    <div className="mb-4 grid gap-3 *:min-w-0 sm:grid-cols-2 xl:grid-cols-5">
      {NIVELES.map((x) => (
        <Link key={x} href={hrefAlerta(filtros, { nivel: filtros.nivel === x ? null : x })} aria-current={filtros.nivel === x ? 'page' : undefined}
          className={`rounded-2xl border bg-surface p-4 shadow-card ${filtros.nivel === x ? 'border-ink' : 'border-line'}`}>
          <p className="text-sm font-medium text-ink-2">{ETIQUETA_NIVEL[x]}</p>
          <p className={`mt-1 font-display text-3xl font-black tabular ${TONO[x]}`}>{conteo[x]}</p>
          <p className="mt-1 text-xs text-muted-foreground">{nota[x]}</p>
        </Link>
      ))}
    </div>
  );
}

export function FiltrosAlertaVista({ filtros, opciones }: { filtros: FiltrosAlerta; opciones: { proveedores: string[]; categorias: Cat[] } }) {
  const router = useRouter();
  const [pendiente, iniciar] = useTransition();
  const ir = (cambio: Partial<FiltrosAlerta>) => iniciar(() => router.push(hrefAlerta(filtros, cambio)));
  const clase = 'rounded-[10px] border border-line bg-surface px-2 py-1.5 text-sm text-ink';
  return (
    <div className="mb-4 grid items-end gap-3 *:min-w-0 sm:grid-cols-2 lg:grid-cols-4">
      <label className="grid gap-1 text-xs text-muted-foreground">Nivel
        <select aria-label="Nivel" className={clase} disabled={pendiente} value={filtros.nivel ?? ''} onChange={(e) => ir({ nivel: (e.target.value || null) as NivelAlerta | null })}>
          <option value="">Todos</option>
          {NIVELES.map((x) => <option key={x} value={x}>{ETIQUETA_NIVEL[x]}</option>)}
        </select>
      </label>
      <label className="grid gap-1 text-xs text-muted-foreground">Proveedor
        <select aria-label="Proveedor" className={clase} disabled={pendiente} value={filtros.proveedor ?? ''} onChange={(e) => ir({ proveedor: e.target.value || null })}>
          <option value="">Todos</option>
          {filtros.proveedor && !opciones.proveedores.includes(filtros.proveedor) && <option value={filtros.proveedor}>{filtros.proveedor}</option>}
          {opciones.proveedores.map((p) => <option key={p} value={p}>{p}</option>)}
        </select>
      </label>
      <label className="grid gap-1 text-xs text-muted-foreground">Categoría
        <select aria-label="Categoría" className={clase} disabled={pendiente} value={filtros.categoria ?? ''} onChange={(e) => ir({ categoria: (e.target.value || null) as Cat | null })}>
          <option value="">Todas</option>
          {opciones.categorias.map((c) => <option key={c} value={c}>{ETIQUETA_CAT[c]}</option>)}
        </select>
      </label>
      <Link href="/comercializadora/alerta-stock" className="pb-2 text-sm font-semibold underline">Restablecer filtros</Link>
    </div>
  );
}

export function TablaAlerta({ filas }: { filas: FilaAlerta[] }) {
  if (filas.length === 0) return <p className="mb-6 rounded-2xl border border-line bg-surface p-4 text-sm text-ink-2">Ningún SKU con estos filtros</p>;
  return (
    <div className="mb-6 overflow-x-auto rounded-2xl border border-line">
      <table className="w-full min-w-[52rem] text-sm tabular">
        <thead className="bg-surface-2 text-left text-xs text-ink-2"><tr>
          {['Nivel', 'Artículo', 'Proveedor', 'Disponible', 'Días que alcanza', 'En camino', 'Pedir sugerido', 'Monto'].map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}
        </tr></thead>
        <tbody>{filas.map((f) => (
          <tr key={f.sku} className="border-t border-line align-top">
            <td className={`px-3 py-2 font-semibold ${TONO[f.nivel]}`}>{ETIQUETA_NIVEL[f.nivel]}</td>
            <td className="px-3 py-2">{f.nombre}<div className="text-xs text-muted-foreground">{f.sku}</div></td>
            <td className="px-3 py-2">{f.proveedor || <span className="text-xs text-bad">sin proveedor en Zoho</span>}</td>
            <td className="px-3 py-2 text-right">{numero(Math.max(0, f.disponible))}{f.faltante > 0 && <div className="text-xs text-bad">faltan {numero(f.faltante)} por surtir</div>}</td>
            <td className="px-3 py-2 text-right">{f.ventaDiaria > 0 ? numero(Math.round(f.dias * 10) / 10) : <>sin venta{f.nuevo && f.alta && <div className="text-xs text-muted-foreground">alta {fechaCorta(f.alta)}</div>}</>}</td>
            <td className="px-3 py-2">{f.enCamino > 0 ? <>{numero(f.enCamino)}{f.llega && <> · llega <span className={f.llegaTarde || f.llegaAtrasada ? 'font-semibold text-bad' : ''}>{fechaCorta(f.llega)}</span>{f.llegaAtrasada && <> <span className="text-xs font-semibold text-bad">(atrasada)</span></>}</>}</> : '—'}</td>
            <td className="px-3 py-2 text-right">{f.pedir > 0 ? numero(f.pedir) : '—'}</td>
            <td className="px-3 py-2 text-right">{f.pedir > 0 ? (f.sinCosto ? 'sin costo' : pesos(f.monto)) : '—'}</td>
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}
