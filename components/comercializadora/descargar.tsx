// components/comercializadora/descargar.tsx
'use client';
import { useState } from 'react';
import { DropdownMenu } from 'radix-ui';
import { ChevronDown, Download, FileCode2, FileSpreadsheet, FileText, Sheet } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { publica } from '@/lib/ruta';

type Pedido = 'pdf' | 'xlsx' | 'csv';
const FALLA: Record<Pedido, string> = { pdf: 'No se pudo generar el PDF.', xlsx: 'No se pudo generar el Excel.', csv: 'No se pudo generar el CSV.' };
const NOMBRE: Record<Pedido, string> = { pdf: 'PDF', xlsx: 'Excel', csv: 'CSV' };
const OPCIONES: { formato: 'html' | Pedido; icono: typeof FileText; nota: string }[] = [
  { formato: 'html', icono: FileCode2, nota: 'Para abrir en el navegador' },
  { formato: 'pdf', icono: FileText, nota: 'Para imprimir o enviar' },
  { formato: 'xlsx', icono: FileSpreadsheet, nota: 'Con montos como números' },
  { formato: 'csv', icono: Sheet, nota: 'Datos planos' },
];
const ITEM = 'flex cursor-pointer items-start gap-2.5 rounded-md px-2 py-1.5 text-sm outline-none select-none data-[highlighted]:bg-surface-2';

/**
 * «Descargar ▾»: menú con HTML / PDF / Excel / CSV de un reporte. HTML: enlace directo. Los demás se piden con fetch para
 * poder mostrar el error y ofrecer el HTML si fallan (spec §5). `base` es la ruta de descarga con sus filtros; aquí se
 * agrega el formato. El Excel y el CSV se llaman como el PDF, con su extensión.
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
    <span className="relative inline-flex flex-col items-end gap-1">
      <DropdownMenu.Root modal={false}>
        <DropdownMenu.Trigger asChild>
          <Button variant="outline" size="sm" pendiente={pendiente !== null}>
            <Download aria-hidden="true" /> {pendiente ? `Generando ${NOMBRE[pendiente]}…` : 'Descargar'}
            <ChevronDown aria-hidden="true" className="-mr-0.5 text-muted-foreground" />
          </Button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content
            align="end"
            sideOffset={6}
            className="z-50 w-60 rounded-xl border border-line bg-surface p-1 text-ink shadow-md data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95"
          >
            {OPCIONES.map(({ formato, icono: Icono, nota }) => {
              const cuerpo = (
                <>
                  <Icono aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                  <span className="grid">
                    <span className="font-semibold">{formato === 'html' ? 'HTML' : NOMBRE[formato]}</span>
                    <span className="text-xs text-muted-foreground">{nota}</span>
                  </span>
                </>
              );
              return formato === 'html' ? (
                <DropdownMenu.Item key={formato} asChild className={ITEM}>
                  <a href={con('html')} download>{cuerpo}</a>
                </DropdownMenu.Item>
              ) : (
                <DropdownMenu.Item key={formato} className={ITEM} onSelect={() => void bajar(formato)}>{cuerpo}</DropdownMenu.Item>
              );
            })}
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
      {error && (
        <span role="alert" className="max-w-xs text-right text-xs text-bad">
          {error}{' '}
          <a href={con('html')} download className="font-semibold underline">Bajar HTML</a>
        </span>
      )}
    </span>
  );
}
