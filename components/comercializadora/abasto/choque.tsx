// components/comercializadora/abasto/choque.tsx
import { Tarjeta } from '@/components/portal/piezas';
import { numero, pesos } from '@/lib/comercializadora/formato';
import { fechaCorta } from '@/lib/comercializadora/fechas';
import { ETIQUETA_CAUSA, type Choque, type OcCubre } from '../../../supabase/functions/_shared/abasto/choque.ts';

const cuenta = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

function Oc({ oc }: { oc: OcCubre | null }) {
  if (!oc) return <span className="text-muted-foreground">—</span>;
  return (
    <span>
      {oc.folio} · {oc.proveedor}
      <span className="block text-xs text-muted-foreground">
        {oc.arribo ? `Llegada ${fechaCorta(oc.arribo)}` : 'Sin fecha de llegada'}{oc.atraso > 0 ? ` · ${oc.atraso} días de atraso` : ''}
      </span>
    </span>
  );
}

export function ChoqueVista({ ch }: { ch: Choque }) {
  if (!ch.filas.length && !ch.sinDetalle.length) return <p className="text-sm text-muted-foreground">Sin faltantes por stock esta semana.</p>;
  return (
    <div className="grid gap-4 *:min-w-0">
      {ch.conteo.length > 0 && (
        <ul className="flex flex-wrap gap-2 text-sm">
          {ch.conteo.map((c) => (
            <li key={c.causa} className="rounded-full bg-muted px-3 py-1">{ETIQUETA_CAUSA[c.causa]}: {cuenta(c.ovs, "OV", "OVs")} · {pesos(c.monto)}</li>
          ))}
        </ul>
      )}
      {ch.filas.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="p-2">Artículo</th><th className="p-2">Pedidos</th><th className="p-2 text-right">Pedido / enviado</th>
                <th className="p-2 text-right">Venta no surtida</th><th className="p-2">OC que lo cubría</th><th className="p-2">Lead time</th><th className="p-2">Causa</th>
              </tr>
            </thead>
            <tbody>
              {ch.filas.map((f) => (
                <tr key={f.sku} className="border-t border-line align-top">
                  <td className="p-2">{f.nombre}<span className="block text-xs text-muted-foreground">{f.sku}</span></td>
                  <td className="p-2">
                    <details>
                      <summary className="cursor-pointer">{cuenta(f.ovs.length, "OV", "OVs")} · {cuenta(f.sucursales, "sucursal", "sucursales")}</summary>
                      <ul className="mt-1 space-y-0.5 text-xs">
                        {f.ovs.map((o) => <li key={o.ov}>{o.ov} · {o.sucursal} · {numero(o.enviado)} de {numero(o.pedido)} · {ETIQUETA_CAUSA[o.causa]}</li>)}
                      </ul>
                    </details>
                  </td>
                  <td className="p-2 text-right tabular">{numero(f.pedido)} / {numero(f.enviado)}</td>
                  <td className="p-2 text-right tabular">{pesos(f.monto)}</td>
                  <td className="p-2"><Oc oc={f.oc} /></td>
                  <td className="p-2">{f.leadTime ? `${f.leadTime.dias} días` : '—'}{f.leadTime?.omision && <span className="block text-xs text-muted-foreground">por omisión</span>}</td>
                  <td className="p-2 font-semibold">{ETIQUETA_CAUSA[f.causa]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {ch.sinDetalle.length > 0 && (
        <Tarjeta>
          <h3 className="text-sm font-semibold">Sin detalle por artículo</h3>
          <p className="text-xs text-muted-foreground">
            Sin diferencia en los paquetes enviados en la semana entre lo pedido y lo que salió, o detalle que no se pudo leer en Zoho (pulsa «Actualizar»). Se muestra la incidencia tal cual.
          </p>
          <ul className="mt-2 space-y-1 text-sm">
            {ch.sinDetalle.map((f) => (
              <li key={f.ov}>{f.ov} · {f.sucursal}{f.descripcion ? ` — ${f.descripcion}` : ''}{f.leido ? '' : ' · no se pudo leer el detalle en Zoho'}</li>
            ))}
          </ul>
        </Tarjeta>
      )}
    </div>
  );
}
