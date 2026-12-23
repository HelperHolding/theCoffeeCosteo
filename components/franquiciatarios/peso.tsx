'use client';
import { Scale } from 'lucide-react';
import { cn } from 'cn';
import { medidaDe } from '@/lib/franquiciatarios/unidades';

// Peso real al recibir (migración 113): lo que se compra por peso o por volumen se pesa o se mide al llegar. Lo que
// marca la báscula entra al inventario; lo recibido (ticket o pedido) es lo que se paga. Vacío = no se pesó.

const num = (n: number) => n.toLocaleString('es-MX', { maximumFractionDigits: 3 });
/** Sin separador de miles: en un campo de captura «1,850» se leería como 1.85. */
const numCampo = (n: number) => n.toLocaleString('es-MX', { maximumFractionDigits: 3, useGrouping: false });

/** Rango aceptado contra lo recibido (la base aplica el mismo candado, migración 113). */
export const RANGO_PESO = { min: 0.5, max: 1.5 } as const;

/**
 * Texto capturado → número. «1,85» es 1.85 (coma decimal); «1,850» o «12,500.5» llevan coma de miles. Vacío = null
 * (no se pesó). NaN si no es un número mayor que 0 o si queda fuera de la mitad a vez y media de la referencia.
 */
export function leerPeso(texto: string, referencia?: number | null): number | null {
  let t = texto.trim().replace(/\s/g, '');
  if (!t) return null;
  t = /^\d{1,3}(,\d{3})+(\.\d+)?$/.test(t) ? t.replace(/,/g, '') : t.replace(',', '.');
  const n = /^\d*\.?\d+$/.test(t) ? Number(t) : NaN;
  if (!(Number.isFinite(n) && n > 0)) return NaN;
  if (referencia && referencia > 0 && (n < referencia * RANGO_PESO.min || n > referencia * RANGO_PESO.max))
    return NaN;
  return n;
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
  /** Lo que debería dar (pedido o ticket), en la unidad del insumo: referencia y candado de rango. */
  sugerido: number | null;
  alCambiar: (v: string) => void;
  nombre: string;
}) {
  const n = leerPeso(valor, sugerido);
  const invalido = Number.isNaN(n);
  const distinto = n !== null && !invalido && sugerido !== null && Math.abs(n - sugerido) > 1e-9;
  const verbo = medida === 'peso' ? 'Pesó' : 'Midió';
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="flex items-center gap-2 text-xs text-ink-2">
        <Scale size={14} aria-hidden="true" className="shrink-0 text-durante" />
        <span>
          {verbo}
          <span className="sr-only">
            {' '}
            {nombre}, en {unidad}
          </span>
        </span>
        <input
          id={id}
          inputMode="decimal"
          value={valor}
          onChange={(e) => alCambiar(e.target.value)}
          placeholder={sugerido !== null ? numCampo(sugerido) : ''}
          aria-invalid={invalido || undefined}
          aria-describedby={invalido ? `${id}-error` : undefined}
          className={cn(
            'h-10 w-24 rounded-[10px] border bg-surface px-2 text-right text-sm tabular outline-none focus-visible:ring-[3px] focus-visible:ring-crema/35',
            invalido ? 'border-bad text-bad' : distinto ? 'border-warn' : 'border-line-strong',
          )}
        />
        <span aria-hidden="true">{unidad}</span>
      </label>
      {invalido && (
        <p id={`${id}-error`} role="alert" className="text-xs font-medium text-bad">
          {sugerido
            ? `Revisa el número: debe quedar entre ${num(sugerido * RANGO_PESO.min)} y ${num(sugerido * RANGO_PESO.max)} ${unidad}. Si llegó mucho menos, cambia lo que llegó.`
            : 'Escribe el peso en números, mayor que 0.'}
        </p>
      )}
    </div>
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
  const pct = Math.round(((real - nominal) / nominal) * 1000) / 10;
  const verbo = medidaDe(unidad) === 'volumen' ? 'midió' : 'pesó';
  const base = `${verbo} ${num(real)} de ${num(nominal)} ${unidad}`;
  if (pct === 0) return base;
  return `${base} (${pct > 0 ? '+' : '−'}${Math.abs(pct).toLocaleString('es-MX', { maximumFractionDigits: 1 })} %)`;
}
