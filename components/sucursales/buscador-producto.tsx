'use client';
import { useState } from 'react';
import { Check, Search } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import { coincideInsumo } from './buscador-insumo';

export interface OpcionProducto {
  clave: string;
  nombre: string;
  codigo: string;
  /** Texto a la derecha (importe ya formateado). */
  detalle: string;
}

/**
 * Buscador de producto de «Venta por producto»: al escribir salen las sugerencias (de más a menos venta), sin acentos
 * ni mayúsculas y por nombre o código; flechas y Enter para elegir, Esc para cerrar. Mismo filtro que el buscador de
 * ingrediente del consumo.
 */
export function BuscadorProducto({
  opciones,
  elegido,
  nombreElegido,
  alElegir,
}: {
  opciones: OpcionProducto[];
  elegido: string | null;
  /** Nombre del elegido aunque no esté en `opciones` (sin venta en estas fechas). */
  nombreElegido: string | null;
  alElegir: (o: OpcionProducto) => void;
}) {
  const [abierto, setAbierto] = useState(false);
  return (
    <Popover open={abierto} onOpenChange={setAbierto}>
      <PopoverTrigger asChild>
        <button
          type="button"
          role="combobox"
          aria-expanded={abierto}
          aria-haspopup="listbox"
          aria-label={nombreElegido ? `Producto: ${nombreElegido}. Buscar otro` : 'Buscar un producto'}
          className="flex h-9 w-full items-center gap-2 rounded-[10px] border border-line-strong bg-surface px-3 text-left text-sm text-ink shadow-card focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink sm:w-[20rem]"
        >
          <Search size={15} aria-hidden="true" className="shrink-0 text-muted-foreground" />
          <span className={nombreElegido ? 'truncate font-medium' : 'truncate text-muted-foreground'}>
            {nombreElegido ?? 'Busca un producto…'}
          </span>
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[24rem] max-w-[calc(100vw-2rem)] p-0">
        <Command label="Productos" filter={coincideInsumo}>
          {/* Sin la caja de los campos del portal (borde, relleno y sombra): la caja es la del buscador. */}
          <CommandInput
            aria-label="Buscar producto"
            placeholder="Escribe un producto…"
            className="m-0 h-9 rounded-none border-0 bg-transparent p-0 shadow-none hover:border-0 focus:shadow-none"
          />
          <CommandList aria-label="Productos" className="max-h-80">
            <CommandEmpty>Ningún producto vendido coincide.</CommandEmpty>
            <CommandGroup heading="De más a menos venta">
              {opciones.map((o) => (
                <CommandItem
                  key={o.clave}
                  value={o.clave}
                  keywords={[o.nombre, o.codigo]}
                  onSelect={() => {
                    alElegir(o);
                    setAbierto(false);
                  }}
                >
                  <Check aria-hidden="true" className={elegido === o.clave ? 'opacity-100' : 'opacity-0'} />
                  <span className="min-w-0 truncate">{o.nombre}</span>
                  <span className="ml-auto shrink-0 text-xs tabular text-muted-foreground">{o.detalle}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
