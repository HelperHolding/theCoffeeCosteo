'use client';
import { Scale } from 'lucide-react';
import { cn } from 'cn';
import { medidaDe } from '@/lib/franquiciatarios/unidades';

// Peso real al recibir (migración 113): lo que se compra por peso o por volumen se pesa o se mide al llegar. Lo que
// marca la báscula entra al inventario; lo recibido (ticket o pedido) es lo que se paga. Vacío = no se pesó.

const num = (n: number) => n.toLocaleString('es-MX', { maximumFractionDigits: 3 });

/** Texto capturado → número (> 0), null si está vacío, NaN si no es válido. */
export function leerPeso(texto: string): number | null {
  const t = texto.trim().replace(',', '.');
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) && n > 0 ? n : NaN;
}

export function CampoPeso({
  id,
  unidad,
  medida,
  valor,
  sugerido,
  alCambiar,
  nombre,
}: {
  id: string;
  unidad: string;
  medida: 'peso' | 'volumen';
  valor: string;
  /** Lo que debería dar (pedido o ticket), en la unidad del insumo: se muestra como referencia. */
  sugerido: number | null;
  alCambiar: (v: string) => void;
  nombre: string;
}) {
  const n = leerPeso(valor);
  const invalido = Number.isNaN(n);
  const distinto = n !== null && !invalido && sugerido !== null && Math.abs(n - sugerido) > 1e-9;
  return (
    <label htmlFor={id} className="flex items-center gap-2 text-xs text-ink-2">
      <Scale size={14} aria-hidden="true" className="shrink-0 text-durante" />
      {medida === 'peso' ? 'Pesó' : 'Midió'}
      <input
        id={id}
        inputMode="decimal"
        value={valor}
        onChange={(e) => alCambiar(e.target.value)}
        placeholder={sugerido !== null ? num(sugerido) : ''}
        aria-label={`${medida === 'peso' ? 'Peso en báscula' : 'Medida real'} de ${nombre}, en ${unidad}`}
        aria-invalid={invalido || undefined}
        className={cn(
          'h-10 w-24 rounded-[10px] border bg-surface px-2 text-right text-sm tabular outline-none focus-visible:ring-[3px] focus-visible:ring-crema/35',
          invalido ? 'border-bad text-bad' : distinto ? 'border-warn' : 'border-line-strong',
        )}
      />
      <span>{unidad}</span>
    </label>
  );
}

/** «pesó 1.85 de 2 kg (−7.5 %)» para el historial; null si no se pesó o pesó lo mismo. */
export function textoPeso(
  real: number | null | undefined,
  nominal: number | null | undefined,
  unidad: string,
) {
  if (real === null || real === undefined || nominal === null || nominal === undefined || nominal <= 0)
    return null;
  if (Math.abs(real - nominal) < 1e-9) return null;
  const pct = ((real - nominal) / nominal) * 100;
  const verbo = medidaDe(unidad) === 'volumen' ? 'midió' : 'pesó';
  return `${verbo} ${num(real)} de ${num(nominal)} ${unidad} (${pct > 0 ? '+' : '−'}${Math.abs(pct).toLocaleString('es-MX', { maximumFractionDigits: 1 })} %)`;
}
