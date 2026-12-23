'use client';
import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { contadorAyuda } from '@/app/(soporte)/soporte/contador';

/**
 * Insignia del menú «Ayuda»: lo pendiente del Help Desk (soporte: Nuevos y comentarios sin leer; quien reporta: sus
 * respuestas nuevas). Se pide después de pintar y al cambiar de pantalla; si falla, no aparece y nada se rompe.
 */
export function ContadorAyuda() {
  const ruta = usePathname();
  const [c, setC] = useState<{ pendientes: number; urgente: boolean } | null>(null);
  useEffect(() => {
    let vivo = true;
    contadorAyuda()
      .then((r) => vivo && setC(r))
      .catch(() => vivo && setC(null));
    return () => {
      vivo = false;
    };
  }, [ruta]);
  if (!c || c.pendientes <= 0) return null;
  const n = c.pendientes > 99 ? '99+' : String(c.pendientes);
  return (
    <span
      className={`ml-auto inline-flex min-w-5 items-center justify-center rounded-full px-1.5 text-[11px] font-bold leading-5 tabular-nums ${
        c.urgente ? 'bg-bad text-white' : 'bg-surface-2 text-ink'
      }`}
      aria-label={`${n} pendientes${c.urgente ? ', hay un problema urgente' : ''}`}
    >
      {n}
    </span>
  );
}
