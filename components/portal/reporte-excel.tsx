'use client';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Download, LoaderCircle } from 'lucide-react';
import { cn } from '@/lib/utils';
import { descargarLibro, type Filtro, type Hoja } from '@/lib/reportes/excel';

/**
 * Excel de la vista (botón «Descargar Excel»). Cada sección de la vista registra sus hojas con useHojasReporte: lo que
 * tiene en pantalla con sus filtros y todo el detalle (también lo plegado). El botón junta las de las secciones montadas.
 */

/**
 * `extra`: hojas que se leen al descargar (un detalle que la pantalla no trae completo). Puede agregar renglones a la
 * hoja «Filtros» con lo que de verdad leyó (cuántas órdenes, por ejemplo).
 */
type Extra = (agregar: (f: Filtro) => void) => Promise<Hoja[]>;
type Aporte = { orden: number; hojas: Hoja[]; filtros: Filtro[]; extra?: Extra };
type Registro = {
  poner: (clave: string, aporte: Aporte | null) => void;
  leer: () => Aporte[];
};

// Dos contextos: el registro no cambia nunca (las secciones no se vuelven a pintar al registrar) y la versión solo la
// lee el botón, para habilitarse cuando llegan hojas.
const Contexto = createContext<Registro | null>(null);
const Version = createContext(0);

export function ProveedorReporte({ children }: { children: ReactNode }) {
  const aportes = useRef(new Map<string, Aporte>());
  const [version, setVersion] = useState(0);
  const poner = useCallback((clave: string, aporte: Aporte | null) => {
    if (aporte) aportes.current.set(clave, aporte);
    else aportes.current.delete(clave);
    setVersion((v) => v + 1);
  }, []);
  const leer = useCallback(() => [...aportes.current.values()].sort((a, b) => a.orden - b.orden), []);
  const valor = useMemo(() => ({ poner, leer }), [poner, leer]);
  return (
    <Contexto.Provider value={valor}>
      <Version.Provider value={version}>{children}</Version.Provider>
    </Contexto.Provider>
  );
}

/**
 * Registra las hojas de una sección mientras está montada. `hojas` null es «todavía no hay datos». Pasa `hojas` y
 * `filtros` memorizados (useMemo) para no volver a registrar en cada render. `orden` acomoda las hojas en el libro.
 */
export function useHojasReporte(
  clave: string,
  hojas: Hoja[] | null,
  { filtros, orden = 100, extra }: { filtros?: Filtro[]; orden?: number; extra?: Extra } = {},
) {
  const registro = useContext(Contexto);
  const poner = registro?.poner;
  useEffect(() => {
    if (!poner) return;
    poner(clave, hojas ? { orden, hojas, filtros: filtros ?? [], extra } : null);
    return () => poner(clave, null);
  }, [poner, clave, hojas, filtros, orden, extra]);
}

const fechaHora = (d: Date) =>
  new Intl.DateTimeFormat('es-MX', { dateStyle: 'long', timeStyle: 'short' }).format(d);
const fechaArchivo = (d: Date) => {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}${p(d.getMinutes())}`;
};

/** El botón. Va dentro de ProveedorReporte, junto a la vista. */
export function DescargarExcel({
  titulo,
  vista,
  className,
}: {
  /** Pantalla («Tablero de México», «Plaza Norte»…), para el archivo y la hoja «Filtros». */
  titulo: string;
  /** Vista elegida («Ventas», «Consumo»…). */
  vista: string;
  className?: string;
}) {
  const registro = useContext(Contexto);
  const [estado, setEstado] = useState<'listo' | 'armando' | 'error'>('listo');
  const version = useContext(Version);
  const listo = useMemo(
    () => !!registro && version >= 0 && registro.leer().some((a) => a.hojas.length > 0 || !!a.extra),
    [registro, version],
  );

  const descargar = async () => {
    if (!registro || estado === 'armando') return;
    const aportes = registro.leer();
    if (!aportes.length) return;
    setEstado('armando');
    try {
      const ahora = new Date();
      const filtros = aportes.flatMap((a) => a.filtros);
      const hojas = await Promise.all(
        aportes.map(async (a) =>
          a.extra ? [...a.hojas, ...(await a.extra((f) => filtros.push(f)))] : a.hojas,
        ),
      );
      const vistos = new Set<string>();
      await descargarLibro(
        hojas.flat(),
        {
          titulo,
          vista,
          generado: fechaHora(ahora),
          filtros: filtros.filter(([c, v]) => !vistos.has(`${c}|${v}`) && !!vistos.add(`${c}|${v}`)),
        },
        `${titulo} - ${vista} - ${fechaArchivo(ahora)}.xlsx`,
      );
      setEstado('listo');
    } catch {
      setEstado('error');
    }
  };

  const armando = estado === 'armando';
  return (
    <div className={cn('flex flex-wrap items-center justify-end gap-3', className)}>
      <p aria-live="polite" className="text-xs text-muted-foreground">
        {estado === 'error' ? (
          <span className="text-destructive">No se pudo armar el Excel. Intenta de nuevo.</span>
        ) : !listo ? (
          'El Excel se habilita cuando cargan los datos.'
        ) : (
          ''
        )}
      </p>
      <button
        type="button"
        onClick={descargar}
        disabled={armando || !listo}
        aria-busy={armando}
        className="inline-flex items-center gap-2 rounded-xl border border-line-strong bg-surface px-3.5 py-2 text-sm font-semibold text-ink shadow-card hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-crema disabled:cursor-not-allowed disabled:opacity-60"
      >
        {armando ? (
          <LoaderCircle size={16} aria-hidden="true" className="animate-spin motion-reduce:animate-none" />
        ) : (
          <Download size={16} aria-hidden="true" />
        )}
        {armando ? 'Armando…' : 'Descargar Excel'}
      </button>
    </div>
  );
}
