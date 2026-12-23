'use client';
import { Tag } from 'lucide-react';
import { cn } from 'cn';
import type { PedidoVista } from '@/lib/sucursales/contratos';
import { datosEtiquetas, htmlEtiquetas } from '@/lib/sucursales/etiqueta';

/**
 * Imprime las etiquetas desde un marco oculto (sin abrir otra ventana ni salir de la pantalla): el navegador abre su
 * diálogo de impresión con el tamaño de etiqueta (80 × 50 mm, horizontal). El marco se quita al terminar.
 */
export function imprimirEtiquetas(pedido: PedidoVista, indices?: number[]) {
  const etiquetas = datosEtiquetas(pedido, indices);
  if (!etiquetas.length) return;
  const marco = document.createElement('iframe');
  marco.setAttribute('aria-hidden', 'true');
  marco.tabIndex = -1;
  Object.assign(marco.style, {
    position: 'fixed',
    right: '0',
    bottom: '0',
    width: '0',
    height: '0',
    border: '0',
  });
  document.body.appendChild(marco);
  const quitar = () => setTimeout(() => marco.remove(), 1000);
  const doc = marco.contentDocument;
  const win = marco.contentWindow;
  if (!doc || !win) return quitar();
  doc.open();
  doc.write(htmlEtiquetas(etiquetas));
  doc.close();
  win.addEventListener('afterprint', quitar, { once: true });
  // Espera a que carguen las fuentes de la marca (máximo 2.5 s; sin red imprime con las de respaldo).
  let impreso = false;
  const imprimir = () => {
    if (impreso) return;
    impreso = true;
    // Con las fuentes ya cargadas, vuelve a medir para que cada etiqueta quepa completa (lib/sucursales/etiqueta.ts).
    (win as Window & { ajustarEtiquetas?: () => void }).ajustarEtiquetas?.();
    win.focus();
    win.print();
    // Respaldo: algunos navegadores no avisan afterprint desde un marco.
    setTimeout(quitar, 60_000);
  };
  setTimeout(imprimir, 2500);
  const fuentes = doc.fonts;
  if (fuentes?.ready) {
    // load() fuerza la descarga aunque nada se haya pintado todavía.
    Promise.all([
      fuentes.load('900 20px "Zen Kaku Gothic New"'),
      fuentes.load('700 20px Roboto'),
      fuentes.load('400 12px Roboto'),
      fuentes.load('500 12px Roboto'),
    ])
      .catch(() => undefined)
      .then(() => fuentes.ready)
      .then(() => setTimeout(imprimir, 50));
  } else setTimeout(imprimir, 300);
}

/** Botón «Etiqueta»: imprime una etiqueta por producto del pedido (o solo de `indices`). */
export function BotonEtiqueta({
  pedido,
  indices,
  texto = 'Etiqueta',
  className,
}: {
  pedido: PedidoVista;
  indices?: number[];
  texto?: string;
  className?: string;
}) {
  const n = indices?.length ?? pedido.lineas.length;
  return (
    <button
      type="button"
      onClick={() => imprimirEtiquetas(pedido, indices)}
      title={`Imprimir ${n} ${n === 1 ? 'etiqueta' : 'etiquetas'} (80 × 50 mm)`}
      className={cn(
        'inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-tira/50 bg-tira-soft px-3 text-xs font-semibold text-ink hover:border-tira focus-visible:outline-2 focus-visible:outline-ink',
        className,
      )}
    >
      <Tag size={13} aria-hidden="true" className="text-tira" />
      {texto}
      <span className="sr-only"> del pedido {pedido.id}</span>
    </button>
  );
}
