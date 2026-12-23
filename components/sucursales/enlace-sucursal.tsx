'use client';
import { createContext, useContext, useMemo, type ReactNode } from 'react';
import Link from 'next/link';
import { configDe } from '@/lib/sucursales/config';

/**
 * Qué sucursales se pueden abrir desde un tablero. En el de México todas las listadas son del usuario; en un tablero de
 * ciudad (docs/sucursales/19) se ven todas las de la ciudad, pero solo las asignadas abren su página: las demás
 * llevarían a «Sucursal no disponible». Sin proveedor, todas enlazan (el comportamiento de siempre).
 */
const Enlazable = createContext<(companyId: number) => boolean>(() => true);

export function SucursalesEnlazables({ ids, children }: { ids: number[] | null; children: ReactNode }) {
  const valor = useMemo(() => {
    if (!ids) return () => true;
    const s = new Set(ids);
    return (id: number) => s.has(id);
  }, [ids]);
  return <Enlazable.Provider value={valor}>{children}</Enlazable.Provider>;
}

/**
 * Número de tienda de la red (Jestor = lookerStoreId de la API), antes del nombre: así no lo corta el truncado. Sin
 * sucursal configurada no se pinta nada.
 */
export function NumeroTienda({ companyId }: { companyId: number }) {
  const n = configDe(companyId)?.lookerStoreId;
  if (n == null) return null;
  return (
    <span className="font-normal text-muted-foreground tabular" title={`Tienda N.º ${n} (número Jestor)`}>
      #{n}{' '}
    </span>
  );
}

/** Nombre de la sucursal, con su número de tienda: enlace a su página si el usuario la tiene; si no, texto. */
export function EnlaceSucursal({
  companyId,
  href,
  className,
  children,
}: {
  companyId: number;
  href?: string;
  className?: string;
  children: ReactNode;
}) {
  const puede = useContext(Enlazable)(companyId);
  const contenido = (
    <>
      <NumeroTienda companyId={companyId} />
      {children}
    </>
  );
  if (puede)
    return (
      <Link href={href ?? `/sucursales/${companyId}`} className={className}>
        {contenido}
      </Link>
    );
  return <span className={className?.replace(/\bhover:underline\b/g, '').trim()}>{contenido}</span>;
}
