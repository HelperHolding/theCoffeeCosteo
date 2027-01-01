'use client';
import { useState } from 'react';
import { Download } from 'lucide-react';
import { Tarjeta } from '@/components/portal/piezas';
import { Button } from '@/components/ui/button';
import { BASE } from '@/lib/ruta';
import { diasEntre } from '@/lib/sucursales/tiempo';
import { DIAS_VENTA_PRODUCTO, INICIO_VENTA_PRODUCTO } from '@/lib/sucursales/venta-producto';

/** Excel de venta por sucursal y producto. `ayer` = último día cerrado; por defecto, lo que va de ese mes. */
export function DescargarVentaProducto({ ayer }: { ayer: string }) {
  const [desde, setDesde] = useState(`${ayer.slice(0, 8)}01`);
  const [hasta, setHasta] = useState(ayer);
  const [pendiente, setPendiente] = useState(false);
  const [fallo, setFallo] = useState('');
  const error =
    !desde || !hasta
      ? 'Elige las dos fechas.'
      : desde > hasta
        ? 'La fecha inicial es posterior a la final.'
        : desde < INICIO_VENTA_PRODUCTO
          ? 'La venta por producto se guarda desde el 1 de octubre de 2025.'
          : hasta > ayer
            ? 'Solo días cerrados, hasta ayer.'
            : diasEntre(desde, hasta) >= DIAS_VENTA_PRODUCTO
              ? `Hasta ${DIAS_VENTA_PRODUCTO} días por archivo.`
              : '';

  async function descargar(e: React.FormEvent) {
    e.preventDefault();
    if (error) return;
    setPendiente(true);
    setFallo('');
    try {
      const r = await fetch(`${BASE}/api/sucursales/venta-producto?desde=${desde}&hasta=${hasta}`);
      if (!r.ok) {
        const cuerpo = (await r.json().catch(() => null)) as { error?: string } | null;
        throw new Error(cuerpo?.error ?? 'No se pudo descargar. Intenta de nuevo.');
      }
      const url = URL.createObjectURL(await r.blob());
      const a = document.createElement('a');
      a.href = url;
      a.download = `Venta_por_sucursal_y_producto_${desde}_a_${hasta}.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (x) {
      setFallo(x instanceof Error ? x.message : 'No se pudo descargar. Intenta de nuevo.');
    } finally {
      setPendiente(false);
    }
  }

  return (
    <Tarjeta
      titulo="Venta por sucursal y producto"
      descripcion="Excel con todas tus sucursales: líneas y venta de cada producto en Mostrador, App y Rappi."
    >
      <form onSubmit={descargar} className="flex flex-wrap items-end gap-3">
        <div>
          <label htmlFor="venta-desde">Desde</label>
          <input
            id="venta-desde"
            type="date"
            value={desde}
            min={INICIO_VENTA_PRODUCTO}
            max={ayer}
            onChange={(e) => setDesde(e.target.value)}
          />
        </div>
        <div>
          <label htmlFor="venta-hasta">Hasta</label>
          <input
            id="venta-hasta"
            type="date"
            value={hasta}
            min={INICIO_VENTA_PRODUCTO}
            max={ayer}
            onChange={(e) => setHasta(e.target.value)}
          />
        </div>
        <Button
          type="submit"
          variant="outline"
          size="lg"
          pendiente={pendiente}
          disabled={pendiente || !!error}
        >
          <Download aria-hidden="true" />
          Descargar Excel
        </Button>
      </form>
      {(error || fallo) && (
        <p role="alert" className="error mt-3">
          {error || fallo}
        </p>
      )}
    </Tarjeta>
  );
}
