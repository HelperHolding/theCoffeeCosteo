// components/comercializadora/alerta-stock-config.tsx
'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { guardarAlertaStock } from '@/app/(comercializadora)/comercializadora/acciones';
import type { ConfigAlertaStock } from '@/lib/comercializadora/alertaStockCorreo';

export function AlertaStockConfig({ config, editable }: { config: ConfigAlertaStock; editable: boolean }) {
  const router = useRouter();
  const [activo, setActivo] = useState(config.activo);
  const [compras, setCompras] = useState(config.compras.join(', '));
  const [ventas, setVentas] = useState(config.ventas.join(', '));
  const [msg, setMsg] = useState<string | null>(null);
  const [pendiente, iniciar] = useTransition();
  const area = 'w-full rounded-[10px] border border-line bg-surface px-2 py-1.5 text-sm text-ink';
  return (
    <section className="placa mt-4 space-y-3 px-4 py-3 text-sm">
      <h2 className="font-semibold">Correo de la alerta de stock</h2>
      <p className="text-muted-foreground">
        Todos los días a las 07:00, de lunes a sábado. Compras recibe lo mismo que Qué pedir (7 días, The Coffee); ventas, solo lo
        agotado y lo que está por agotarse. Quien esté en las dos listas recibe un solo correo, el de compras.
      </p>
      <label className="flex items-center gap-2">
        <input type="checkbox" checked={activo} disabled={!editable} onChange={(e) => setActivo(e.target.checked)} />
        Enviar el correo diario
      </label>
      <label className="grid gap-1">Correos de compras
        <textarea aria-label="Correos de compras" className={area} rows={2} disabled={!editable} value={compras} onChange={(e) => setCompras(e.target.value)} />
      </label>
      <label className="grid gap-1">Correos de ventas
        <textarea aria-label="Correos de ventas" className={area} rows={2} disabled={!editable} value={ventas} onChange={(e) => setVentas(e.target.value)} />
      </label>
      <p><Link href="/comercializadora/alerta-stock/correo" className="font-semibold underline">Ver cómo llega el correo de hoy</Link></p>
      {editable && (
        <button type="button" className="h-10 rounded-[10px] bg-ink px-4 text-sm font-semibold text-white" disabled={pendiente}
          onClick={() => iniciar(async () => {
            const r = await guardarAlertaStock(activo, compras, ventas);
            setMsg('error' in r ? r.error : 'Guardado.');
            if (!('error' in r)) router.refresh();
          })}>
          Guardar correo de la alerta
        </button>
      )}
      {msg && <p role="status">{msg}</p>}
    </section>
  );
}
