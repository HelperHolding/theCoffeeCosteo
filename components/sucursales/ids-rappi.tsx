'use client';
// IDs de las tiendas de la sucursal en el portal de Rappi Partners, en el encabezado de la sucursal; un clic los copia.
import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import type { TiendaRappi } from '@/lib/sucursales/rappi-tiendas';

export function IdsRappi({ tiendas }: { tiendas: TiendaRappi[] | null }) {
  const [copiado, setCopiado] = useState<string | null>(null);
  // No se pudo leer: no se muestra nada (ni un «sin tienda» que podría ser falso).
  if (tiendas === null) return null;
  if (!tiendas.length) return <span> · sin tienda de Rappi</span>;
  return (
    <>
      {tiendas.map((t) => {
        const etiqueta = t.canal === 'turbo' ? 'Turbo' : 'Rappi';
        return (
          <span key={t.id} className="whitespace-nowrap">
            {' · '}
            <span>{etiqueta}</span>{' '}
            <button
              type="button"
              aria-label={`Copiar ID de Rappi${t.canal === 'turbo' ? ' Turbo' : ''} ${t.id}`}
              title="Copiar"
              onClick={() => {
                if (!navigator.clipboard?.writeText) return;
                void navigator.clipboard.writeText(t.id).then(() => {
                  setCopiado(t.id);
                  setTimeout(() => setCopiado((c) => (c === t.id ? null : c)), 1500);
                });
              }}
              className="inline-flex items-center gap-1 rounded px-1 font-mono text-ink-2 tabular hover:bg-surface-2 hover:text-ink focus-visible:outline-2 focus-visible:outline-ink"
            >
              {t.id}
              {copiado === t.id ? (
                <Check size={12} aria-hidden="true" className="text-ok" />
              ) : (
                <Copy size={12} aria-hidden="true" className="opacity-60" />
              )}
            </button>
          </span>
        );
      })}
    </>
  );
}
