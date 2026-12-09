'use client';
import { useState, useTransition } from 'react';
import { ChevronDown, CircleAlert, LoaderCircle } from 'lucide-react';
import { cn } from 'cn';
import { Button } from '@/components/ui/button';
import { guardarCostoInsumo, type Resultado } from '@/app/(franquiciatarios)/franquiciatarios/acciones';
import { UMBRAL_DIFERENCIA, type FilaValor, type ValorInventario } from '@/lib/franquiciatarios/valor';
import { TONO, type Tono } from './colores';
import { diaCorto } from './formato';

const pesos = (n: number) =>
  n.toLocaleString('es-MX', { style: 'currency', currency: 'MXN', maximumFractionDigits: 2 });
const num = (n: number) => n.toLocaleString('es-MX', { maximumFractionDigits: 2 });
const pct = (x: number) => `${x > 0 ? '+' : ''}${Math.round(x * 100)} %`;
const campo =
  'h-8 w-24 rounded-[10px] border border-line-strong bg-surface px-2 text-right text-sm tabular text-ink outline-none focus-visible:ring-[3px] focus-visible:ring-crema/35';

/** Un color por categoría (cíclico) para distinguir grupos sin saturar. */
const TONOS: Tono[] = ['ventas', 'apertura', 'durante', 'cambio', 'cierre', 'tira', 'pedidos', 'incidencia'];

/** Valor del inventario por categoría y cotejo del costo de la sucursal contra Costeo (solo gerencia). */
export function ValorInventarioFranq({ companyId, datos }: { companyId: number; datos: ValorInventario }) {
  const conPrecio = datos.grupos.reduce((s, g) => s + g.filas.filter((f) => f.costo !== null).length, 0);
  return (
    <div className="space-y-5">
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Cifra
          titulo="Valor del inventario"
          valor={pesos(datos.valor)}
          detalle="Último conteo × costo"
          tono="ventas"
        />
        <Cifra
          titulo="En el costeo de la sucursal"
          valor={`${conPrecio} de ${datos.insumos}`}
          detalle="Con precio propio de la sucursal"
          tono="durante"
        />
        <Cifra
          titulo="Distinto al Costeo general"
          valor={String(datos.conDiferencia)}
          detalle={`Más de ${Math.round(UMBRAL_DIFERENCIA * 100)} % de diferencia`}
          tono={datos.conDiferencia ? 'alerta' : 'cierre'}
        />
        <Cifra
          titulo="Sin costo"
          valor={String(datos.sinCosto)}
          detalle="Captúralo en su renglón"
          tono="apertura"
        />
      </dl>
      <ul className="space-y-3">
        {datos.grupos.map((g, i) => (
          <Grupo key={g.categoria} companyId={companyId} g={g} tono={TONOS[i % TONOS.length]} />
        ))}
      </ul>
      <p className="text-xs text-muted-foreground">
        Costos con IVA por unidad de conteo. El precio de la sucursal es su costeo: con él se costean sus
        productos en Sucursales (en Guadalajara, el de Essentia para todas). El Costeo general queda solo como
        referencia, convertido a la unidad en que cuenta la sucursal (1 kg = 1,000 gr; 1 litro = 1,000 ml;
        paquete = su presentación); los insumos que no están en él viven solo en la sucursal.
      </p>
    </div>
  );
}

function Cifra({
  titulo,
  valor,
  detalle,
  tono,
}: {
  titulo: string;
  valor: string;
  detalle: string;
  tono: Tono;
}) {
  const t = TONO[tono];
  return (
    <div className={cn('relative overflow-hidden rounded-2xl border p-4 shadow-card', t.borde, t.brillo)}>
      <dt className="text-xs text-ink-2">{titulo}</dt>
      <dd className="mt-1 font-display text-2xl font-black tabular">{valor}</dd>
      <dd className="text-xs text-muted-foreground">{detalle}</dd>
    </div>
  );
}

function Grupo({
  companyId,
  g,
  tono,
}: {
  companyId: number;
  g: ValorInventario['grupos'][number];
  tono: Tono;
}) {
  const [abierto, setAbierto] = useState(false);
  const t = TONO[tono];
  const avisos = g.filas.filter(
    (f) => f.costo === null || (f.diferencia !== null && Math.abs(f.diferencia) > UMBRAL_DIFERENCIA),
  ).length;
  return (
    <li className={cn('overflow-hidden rounded-2xl border bg-surface shadow-card', t.borde)}>
      <button
        type="button"
        aria-expanded={abierto}
        onClick={() => setAbierto((x) => !x)}
        className="flex w-full items-center gap-3 px-4 py-3 text-left"
      >
        <span aria-hidden="true" className={cn('h-8 w-1.5 shrink-0 rounded-full', t.marca)} />
        <span className="min-w-0 flex-1">
          <span className="block font-display font-bold">{g.categoria}</span>
          <span className="block text-xs text-ink-2">
            {g.filas.length} {g.filas.length === 1 ? 'insumo' : 'insumos'}
            {avisos ? ` · ${avisos} por revisar` : ''}
          </span>
        </span>
        <span className="font-display text-lg font-black tabular">{pesos(g.valor)}</span>
        <ChevronDown
          size={18}
          aria-hidden="true"
          className={cn('shrink-0 text-ink-2 transition-transform', abierto && 'rotate-180')}
        />
      </button>
      {abierto && (
        <div className="overflow-x-auto border-t border-line">
          <table className="w-full min-w-[46rem] text-sm">
            <thead>
              <tr className="text-left text-xs text-muted-foreground">
                <th className="px-4 py-2 font-medium">Insumo</th>
                <th className="px-3 py-2 text-right font-medium">Último conteo</th>
                <th className="px-3 py-2 text-right font-medium">Costo de la sucursal</th>
                <th className="px-3 py-2 text-right font-medium">Costeo general</th>
                <th className="px-4 py-2 text-right font-medium">Valor</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {g.filas.map((f) => (
                <Fila key={f.id} companyId={companyId} f={f} />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </li>
  );
}

function Fila({ companyId, f }: { companyId: number; f: FilaValor }) {
  const [costo, setCosto] = useState(f.costo === null ? '' : String(f.costo));
  const [error, setError] = useState<string | null>(null);
  const [pendiente, iniciar] = useTransition();
  const n = Number(costo.replace(/[$,\s]/g, ''));
  const cambio = costo.trim() !== '' && Number.isFinite(n) && n >= 0 && n !== f.costo;
  const fuera = f.diferencia !== null && Math.abs(f.diferencia) > UMBRAL_DIFERENCIA;
  return (
    <tr className={cn(fuera && 'bg-warn-soft/40')}>
      <td className="px-4 py-2">
        <span className="block font-medium">{f.nombre}</span>
        <span className="flex flex-wrap items-center gap-x-2 text-xs text-ink-2">
          {f.unidad}
          {f.costeo ? (
            <span className="text-muted-foreground">· General: {f.costeo}</span>
          ) : (
            <span className="text-muted-foreground">· Solo en la sucursal</span>
          )}
          {f.unidadDudosa && <span className="font-semibold text-warn">· Revisar unidad</span>}
        </span>
      </td>
      <td className="px-3 py-2 text-right tabular">
        {f.cantidad === null ? '—' : num(f.cantidad)}
        {f.diaConteo && <span className="block text-xs text-muted-foreground">{diaCorto(f.diaConteo)}</span>}
      </td>
      <td className="px-3 py-2 text-right">
        <form
          className="inline-flex items-center gap-1"
          onSubmit={(e) => {
            e.preventDefault();
            if (!cambio) return;
            iniciar(async () => {
              setError(null);
              let r: Resultado;
              try {
                r = await guardarCostoInsumo(companyId, f.id, n);
              } catch {
                r = { error: 'No se guardó: no hay conexión.' };
              }
              if ('error' in r) setError(r.error);
            });
          }}
        >
          <input
            aria-label={`Costo de ${f.nombre} por ${f.unidad}`}
            inputMode="decimal"
            placeholder="$0"
            className={campo}
            value={costo}
            onChange={(e) => setCosto(e.target.value)}
          />
          {cambio && (
            <Button type="submit" size="sm" disabled={pendiente}>
              {pendiente && <LoaderCircle className="animate-spin" aria-hidden="true" />}
              Guardar
            </Button>
          )}
        </form>
        {error && (
          <span
            role="alert"
            className="mt-1 flex items-center justify-end gap-1 text-xs font-medium text-bad"
          >
            <CircleAlert size={12} aria-hidden="true" /> {error}
          </span>
        )}
      </td>
      <td className="px-3 py-2 text-right tabular">
        {f.costoCosteo === null ? '—' : pesos(f.costoCosteo)}
        {f.diferencia !== null && (
          <span className={cn('block text-xs font-semibold', fuera ? 'text-warn' : 'text-muted-foreground')}>
            {pct(f.diferencia)}
          </span>
        )}
      </td>
      <td className="px-4 py-2 text-right tabular font-semibold">
        {f.valor === null ? '—' : pesos(f.valor)}
      </td>
    </tr>
  );
}
