'use client';
import { useMemo, useState } from 'react';
import { Check, ChevronsUpDown } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import type { FilaInsumo } from '@/lib/sucursales/consumo-nacional';

const sinAcentos = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/**
 * Filtro del buscador: cada palabra escrita, sin acentos ni mayúsculas, aparece en el nombre o la categoría
 * («cafe gra» encuentra «CAFÉ TOSTADO EN GRANO»). El valor de cada opción es su id; el texto va en `keywords`.
 */
export function coincideInsumo(_valor: string, busqueda: string, palabras: string[] = []): number {
  const texto = sinAcentos(palabras.join(' '));
  return sinAcentos(busqueda)
    .split(/\s+/)
    .filter(Boolean)
    .every((p) => texto.includes(p))
    ? 1
    : 0;
}

/**
 * Ingrediente del mapa de consumo: al escribir salen las sugerencias agrupadas por categoría, con su consumo; flechas y
 * Enter para elegir, Esc para cerrar. Mismo tamaño y estilo que el selector que reemplaza, para no mover la tarjeta.
 */
export function BuscadorInsumo({
  id,
  opciones,
  elegido,
  alElegir,
  cantidad,
}: {
  id: string;
  /** Ya ordenadas (por categoría y de más a menos). */
  opciones: FilaInsumo[];
  elegido: string;
  alElegir: (insumoId: string) => void;
  cantidad: (f: FilaInsumo) => string;
}) {
  const [abierto, setAbierto] = useState(false);
  const actual = opciones.find((o) => o.insumoId === elegido);
  const grupos = useMemo(() => {
    const m = new Map<string, FilaInsumo[]>();
    for (const f of opciones) m.set(f.categoria, [...(m.get(f.categoria) ?? []), f]);
    return [...m];
  }, [opciones]);
  return (
    <Popover open={abierto} onOpenChange={setAbierto}>
      <PopoverTrigger asChild>
        <button
          id={id}
          type="button"
          role="combobox"
          aria-expanded={abierto}
          aria-haspopup="listbox"
          className="flex w-[14rem] max-w-full items-center justify-between gap-2 rounded-lg border border-line bg-surface px-2 py-1.5 text-left text-sm text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
        >
          <span className="truncate">
            {actual ? `${actual.categoria} · ${actual.insumo}` : 'Elige un ingrediente'}
          </span>
          <ChevronsUpDown size={14} aria-hidden="true" className="shrink-0 text-muted-foreground" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[22rem] max-w-[calc(100vw-2rem)] p-0">
        <Command label="Ingredientes" filter={coincideInsumo}>
          {/* Sin la caja de los campos del portal (borde, relleno y sombra): la caja es la del buscador. */}
          <CommandInput
            aria-label="Buscar ingrediente"
            placeholder="Escribe un ingrediente…"
            className="m-0 h-9 rounded-none border-0 bg-transparent p-0 shadow-none hover:border-0 focus:shadow-none"
          />
          <CommandList aria-label="Ingredientes" className="max-h-72">
            <CommandEmpty>Ningún ingrediente coincide.</CommandEmpty>
            {grupos.map(([categoria, filas]) => (
              <CommandGroup key={categoria} heading={categoria}>
                {filas.map((f) => (
                  <CommandItem
                    key={f.insumoId}
                    value={f.insumoId}
                    keywords={[f.insumo, f.categoria]}
                    onSelect={() => {
                      alElegir(f.insumoId);
                      setAbierto(false);
                    }}
                  >
                    <Check
                      aria-hidden="true"
                      className={elegido === f.insumoId ? 'opacity-100' : 'opacity-0'}
                    />
                    <span className="min-w-0 truncate">{f.insumo}</span>
                    <span className="ml-auto shrink-0 text-xs tabular text-muted-foreground">
                      {cantidad(f)}
                    </span>
                  </CommandItem>
                ))}
              </CommandGroup>
            ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
