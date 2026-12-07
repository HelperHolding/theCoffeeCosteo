'use client';
import { useState } from 'react';
import { claseCampo } from '@/lib/crm/formato';
import { COOKIE_MARCA, PARAM_MARCA, TODAS, type OpcionMarca } from '@/lib/comercializadora/marca';

/**
 * Marca elegida en Catálogo, Qué pedir e Inventario. Cambiarla no recarga la página (solo filtra lo que ya está):
 * la deja en la URL con history.replaceState (Next la sincroniza con useSearchParams) y en una cookie de un año,
 * que la página lee la próxima vez que se abre sin ?marca=.
 */
export function useMarca(inicial: string): [string, (m: string) => void] {
  const [marca, setMarca] = useState(inicial);
  const cambiar = (m: string) => {
    setMarca(m);
    document.cookie = `${COOKIE_MARCA}=${encodeURIComponent(m)}; path=/; max-age=31536000; samesite=lax`;
    const q = new URLSearchParams(window.location.search);
    if (m === TODAS) q.delete(PARAM_MARCA);
    else q.set(PARAM_MARCA, m);
    const s = q.toString();
    window.history.replaceState(null, '', `${window.location.pathname}${s ? `?${s}` : ''}${window.location.hash}`);
  };
  return [marca, cambiar];
}

export function FiltroMarca({
  opciones,
  valor,
  onCambio,
}: {
  opciones: OpcionMarca[];
  valor: string;
  onCambio: (m: string) => void;
}) {
  // Con una sola marca (o ninguna) el filtro no aporta nada.
  if (opciones.length <= 2) return null;
  return (
    <select
      aria-label="Marca"
      value={valor}
      onChange={(e) => onCambio(e.target.value)}
      className={`${claseCampo} max-w-xs`}
    >
      {opciones.map((o) => (
        <option key={o.clave} value={o.clave}>
          {o.etiqueta}
        </option>
      ))}
    </select>
  );
}
