'use client';

/**
 * Fecha con su etiqueta dentro de la misma caja (Tablero de México y Consumo de ciudad): la caja es la etiqueta, así
 * que el campo no trae el borde, el relleno ni el ancho completo de los campos del portal (#306).
 */
export function CampoFecha({
  etiqueta,
  valor,
  min,
  max,
  alCambiar,
}: {
  etiqueta: string;
  valor: string;
  min: string;
  max: string;
  alCambiar: (fecha: string) => void;
}) {
  return (
    <label className="inline-flex h-9 items-center gap-2 rounded-[10px] border border-line-strong bg-surface pl-3 pr-2 text-sm shadow-card focus-within:ring-2 focus-within:ring-ink">
      <span className="text-xs font-medium text-ink-2">{etiqueta}</span>
      <input
        type="date"
        value={valor}
        min={min}
        max={max}
        onChange={(e) => alCambiar(e.target.value)}
        // Sin la caja de los campos del portal (borde, relleno, margen y ancho completo): la caja es la etiqueta.
        className="m-0 h-auto w-auto rounded-none border-0 bg-transparent p-0 font-semibold tabular text-ink shadow-none outline-none hover:border-0 focus:shadow-none"
      />
    </label>
  );
}
