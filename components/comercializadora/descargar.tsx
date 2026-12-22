// components/comercializadora/descargar.tsx
'use client';
import { useState } from 'react';
import { publica } from '@/lib/ruta';
import { Download } from 'lucide-react';

type Pedido = 'pdf' | 'xlsx' | 'csv';
const FALLA: Record<Pedido, string> = { pdf: 'No se pudo generar el PDF.', xlsx: 'No se pudo generar el Excel.', csv: 'No se pudo generar el CSV.' };

/**
 * «Descargar» HTML / PDF / Excel / CSV de un reporte. HTML: enlace directo. PDF y Excel: se piden con fetch para poder
 * mostrar el error y ofrecer el HTML si fallan (spec §5). `base` es la ruta de descarga con sus filtros; aquí se agrega
 * el formato. El Excel y el CSV se llaman como el PDF, con su extensión.
 */
export function Descargar({ base, archivoPdf }: { base: string; archivoPdf: string }) {
  const con = (formato: 'html' | Pedido) =>
    `${publica(base)}${base.includes('?') ? '&' : '?'}formato=${formato}`;
  const sinExt = archivoPdf.replace(/\.pdf$/, '');
  const archivo: Record<Pedido, string> = { pdf: archivoPdf, xlsx: `${sinExt}.xlsx`, csv: `${sinExt}.csv` };
  const [pendiente, setPendiente] = useState<Pedido | null>(null);
  const [error, setError] = useState<string | null>(null);
  async function bajar(formato: Pedido) {
    setPendiente(formato);
    setError(null);
    try {
      const r = await fetch(con(formato));
      if (!r.ok) throw new Error((await r.text()) || FALLA[formato]);
      const url = URL.createObjectURL(await r.blob());
      const a = document.createElement('a');
      a.href = url;
      a.download = archivo[formato];
      document.body.appendChild(a);
      a.click();
      a.remove();
      // Safari y Firefox cancelan la descarga si el enlace se revoca en el mismo instante.
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      setError(e instanceof Error ? e.message : FALLA[formato]);
    } finally {
      setPendiente(null);
    }
  }
  return (
    <span className="inline-flex flex-wrap items-center gap-2 text-sm">
      <Download size={14} aria-hidden="true" />
      <a href={con('html')} download className="font-semibold underline">
        HTML
      </a>
      <button type="button" onClick={() => bajar('pdf')} disabled={pendiente !== null} className="font-semibold underline">
        {pendiente === 'pdf' ? 'Generando PDF…' : 'PDF'}
      </button>
      <button type="button" onClick={() => bajar('xlsx')} disabled={pendiente !== null} className="font-semibold underline">
        {pendiente === 'xlsx' ? 'Generando Excel…' : 'Excel'}
      </button>
      <button type="button" onClick={() => bajar('csv')} disabled={pendiente !== null} className="font-semibold underline">
        {pendiente === 'csv' ? 'Generando CSV…' : 'CSV'}
      </button>
      {error && (
        <span role="alert" className="text-bad">
          {error}{' '}
          <a href={con('html')} download className="underline">
            Bajar HTML
          </a>
        </span>
      )}
    </span>
  );
}
