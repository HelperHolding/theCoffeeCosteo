'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Activity, ArrowUpRight } from 'lucide-react';
import type { RespuestaVivo } from '@/lib/sucursales/contratos';
import { Delta } from './colores';
import { dinero, hace, numero } from './formato';
import { REFRESCO_POS_MS, useLectura } from './use-lectura';
import { ConInfo } from '@/components/portal/con-info';
import { infoHoy } from './info-tableros';

/**
 * Tarjeta del directorio con "hoy": reutiliza la ruta de En vivo de ESA sucursal (misma autorización y
 * caché de un minuto). Solo se monta para sucursales asignadas al usuario; un error se muestra como tal.
 * Lectura diferida: con 13 sucursales el directorio en frío pedía 27 lecturas a la API (5.4 s la más lenta;
 * docs/sucursales/13), así que cada tarjeta lee hasta que entra en pantalla y desde ahí refresca cada minuto.
 */
export function TarjetaHoy({
  companyId,
  nombre,
  ciudad,
  tienda,
  apertura,
}: {
  companyId: number;
  nombre: string;
  ciudad: string;
  tienda: number;
  /** «Abrió el 2 oct 2026» (textoApertura). */
  apertura?: string;
}) {
  const ref = useRef<HTMLAnchorElement>(null);
  // Sin IntersectionObserver (navegadores viejos, pruebas) se lee de inmediato.
  const [visible, setVisible] = useState(() => typeof IntersectionObserver === 'undefined');
  useEffect(() => {
    const el = ref.current;
    if (visible || !el) return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return;
        setVisible(true);
        io.disconnect();
      },
      { rootMargin: '200px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [visible]);
  const url = visible ? `/api/sucursales/${companyId}/vivo?origen=todos` : null;
  const { datos, error } = useLectura<RespuestaVivo>(url, {
    intervaloMs: REFRESCO_POS_MS,
  });
  const errorHoy = datos?.lecturas.hoy.estado === 'error';
  const tarjeta = (
    <Link
      ref={ref}
      href={`/sucursales/${companyId}`}
      className="group flex h-full flex-col gap-4 rounded-2xl border border-line bg-surface p-5 shadow-card transition-colors hover:border-ink/30 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
    >
      <span className="flex items-center justify-between">
        <span className="grid size-11 place-items-center rounded-xl bg-ink text-crema">
          <Activity size={20} aria-hidden="true" />
        </span>
        <ArrowUpRight size={18} aria-hidden="true" className="text-muted-foreground group-hover:text-ink" />
      </span>
      <span>
        <span className="block font-display text-lg font-bold">{nombre}</span>
        <span className="mt-1 block text-sm text-muted-foreground">
          {ciudad} · Tienda {tienda} · ID API {companyId}
        </span>
        {apertura && <span className="mt-1 block text-sm text-ink-2">{apertura}</span>}
      </span>
      <span className="mt-auto block rounded-xl bg-paper px-3 py-2.5" aria-live="polite">
        {!datos && !error ? (
          <span
            className="block h-10 rounded-lg bg-line/60 motion-safe:animate-pulse"
            aria-label="Cargando hoy"
          />
        ) : error || errorHoy ? (
          <span className="block text-xs font-semibold text-bad">
            Sin datos de hoy (error de lectura, no es venta cero)
          </span>
        ) : (
          <span className="flex flex-wrap items-end justify-between gap-2">
            <span>
              <span className="block text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                Hoy a las {datos!.corte.hora.slice(0, 5)}
              </span>
              <span className="font-display text-xl font-black tabular">
                {dinero(datos!.kpis.ventaCent, 'MXN', false)}
              </span>
              <span className="ml-2 text-xs text-ink-2 tabular">{numero(datos!.kpis.pedidos)} ped.</span>
            </span>
            <span className="flex flex-col items-end gap-1 text-xs text-muted-foreground">
              {datos!.comparativo && (
                <Delta valor={datos!.comparativo.venta} sufijo={`vs ${datos!.base.dia}`} />
              )}
              <span>
                {datos!.ultimoPedido
                  ? `Último pedido ${hace(datos!.ultimoPedido.haceSeg)}`
                  : 'Sin pedidos aún'}
              </span>
            </span>
          </span>
        )}
      </span>
    </Link>
  );
  return datos && !errorHoy ? <ConInfo info={infoHoy(datos)}>{tarjeta}</ConInfo> : tarjeta;
}
