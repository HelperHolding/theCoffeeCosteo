import Link from 'next/link';
import { Inbox, Search } from 'lucide-react';
import { cn } from 'cn';
import {
  ESTADOS,
  MARCAS,
  PRIORIDADES,
  SIN_SUCURSAL,
  TIPOS,
  enTablero,
  filtrar,
  type Filtros,
  type Ticket,
} from '@/lib/soporte';
import { Button } from '@/components/ui/button';
import { publica } from '@/lib/ruta';
import { TarjetaTicket, nombreSucursal } from './tarjeta-ticket';
import { TableroSoporte } from './tablero';

/** Quien reporta: sus tickets en tarjetas, lo más nuevo primero. */
export function MisTickets({ tickets }: { tickets: Ticket[] }) {
  if (!tickets.length)
    return (
      <Vacio
        titulo="Aún no levantas tickets"
        texto="Si algo del portal no funciona o se te ocurre una mejora, repórtalo aquí y soporte te responde en esta misma pantalla."
        accion
      />
    );
  return (
    <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {tickets.map((t) => (
        <li key={t.numero}>
          <TarjetaTicket t={t} soporte={false} />
        </li>
      ))}
    </ul>
  );
}

export function Vacio({
  titulo,
  texto,
  accion = false,
}: {
  titulo: string;
  texto: string;
  accion?: boolean;
}) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-line-strong bg-surface px-6 py-14 text-center">
      <Inbox size={28} aria-hidden="true" className="text-muted-foreground" />
      <p className="font-semibold text-ink">{titulo}</p>
      <p className="max-w-md text-sm text-muted-foreground">{texto}</p>
      {accion && (
        <Button asChild variant="accent" className="mt-2">
          <Link href="/soporte/nuevo">Reportar</Link>
        </Button>
      )}
    </div>
  );
}

/** Soporte: Tablero o Lista con filtros en la URL (GET), para compartir y volver con el mismo recorte. */
export function VistaSoporte({
  tickets,
  vista,
  filtros,
  ahoraMs,
}: {
  tickets: Ticket[];
  vista: 'tablero' | 'lista';
  filtros: Filtros;
  ahoraMs: number;
}) {
  const visibles = filtrar(tickets, vista === 'tablero' ? { ...filtros, estado: undefined } : filtros);
  const secciones = [...new Set(tickets.map((t) => t.seccion))].sort((a, b) => a.localeCompare(b, 'es'));
  const sucursales = [...new Set(tickets.map((t) => t.company_id).filter((x): x is number => x !== null))]
    .map((id) => ({ id, nombre: nombreSucursal(id)! }))
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  const q = new URLSearchParams(
    Object.entries(filtros).filter((e): e is [string, string] => !!e[1] && e[0] !== 'estado'),
  ).toString();
  const enlace = (v: 'tablero' | 'lista') =>
    `/soporte?${v === 'lista' ? 'vista=lista' : ''}${q ? `&${q}` : ''}`;
  const volverA = `/soporte?${new URLSearchParams(
    Object.entries({ ...filtros, vista: vista === 'lista' ? 'lista' : '' }).filter(
      (e): e is [string, string] => !!e[1],
    ),
  )}`;
  const hayFiltros = Object.values(filtros).some(Boolean);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Vista" className="inline-flex rounded-[10px] border border-line bg-surface p-0.5">
          {(['tablero', 'lista'] as const).map((v) => (
            <Link
              key={v}
              href={enlace(v)}
              aria-current={vista === v ? 'page' : undefined}
              className={cn(
                'rounded-lg px-3 py-1.5 text-sm font-semibold',
                vista === v ? 'bg-ink text-paper' : 'text-ink-2 hover:text-ink',
              )}
            >
              {v === 'tablero' ? 'Tablero' : 'Lista'}
            </Link>
          ))}
        </nav>
        <p className="text-sm text-muted-foreground">
          {visibles.length} de {tickets.length} tickets
        </p>
      </div>

      <form
        method="get"
        action={publica('/soporte')}
        className="grid grid-cols-2 gap-3 rounded-2xl border border-line bg-surface p-4 lg:grid-cols-4 xl:grid-cols-7"
      >
        {vista === 'lista' && <input type="hidden" name="vista" value="lista" />}
        <label className="col-span-2 lg:col-span-4 xl:col-span-2">
          Buscar
          <span className="relative block">
            <Search
              size={15}
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-[1.1rem] text-muted-foreground"
            />
            <input name="q" defaultValue={filtros.q} placeholder="HD-14 o texto" className="pl-8!" />
          </span>
        </label>
        <Filtro nombre="tipo" etiqueta="Tipo" valor={filtros.tipo} opciones={Object.entries(TIPOS)} />
        <Filtro
          nombre="prioridad"
          etiqueta="Prioridad"
          valor={filtros.prioridad}
          opciones={Object.entries(PRIORIDADES)}
        />
        <Filtro
          nombre="seccion"
          etiqueta="Sección"
          valor={filtros.seccion}
          opciones={secciones.map((s) => [s, s])}
        />
        <Filtro
          nombre="sucursal"
          etiqueta="Sucursal"
          valor={filtros.sucursal}
          opciones={[
            [SIN_SUCURSAL, 'Sin sucursal (oficina)'],
            ...sucursales.map((s): [string, string] => [String(s.id), s.nombre]),
          ]}
        />
        <Filtro nombre="marca" etiqueta="Marca" valor={filtros.marca} opciones={Object.entries(MARCAS)} />
        {vista === 'lista' && (
          <Filtro
            nombre="estado"
            etiqueta="Estado"
            valor={filtros.estado}
            opciones={Object.entries(ESTADOS)}
          />
        )}
        <div className="col-span-2 flex items-end gap-2 lg:col-span-4 xl:col-span-7">
          <Button type="submit" size="sm">
            Filtrar
          </Button>
          {hayFiltros && (
            <Button asChild variant="ghost" size="sm">
              <Link href={vista === 'lista' ? '/soporte?vista=lista' : '/soporte'}>Quitar filtros</Link>
            </Button>
          )}
        </div>
      </form>

      {vista === 'tablero' ? (
        <TableroSoporte tickets={visibles.filter((t) => enTablero(t, ahoraMs))} volverA={volverA} />
      ) : visibles.length ? (
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {visibles.map((t) => (
            <li key={t.numero}>
              <TarjetaTicket t={t} soporte />
            </li>
          ))}
        </ul>
      ) : (
        <Vacio
          titulo={hayFiltros ? 'Nada con estos filtros' : 'Sin tickets'}
          texto={hayFiltros ? 'Prueba quitando algún filtro.' : 'Cuando alguien reporte algo, aparece aquí.'}
        />
      )}
    </div>
  );
}

function Filtro({
  nombre,
  etiqueta,
  valor,
  opciones,
}: {
  nombre: string;
  etiqueta: string;
  valor?: string;
  opciones: [string, string][];
}) {
  return (
    <label>
      {etiqueta}
      <select name={nombre} defaultValue={valor ?? ''}>
        <option value="">Todos</option>
        {opciones.map(([v, n]) => (
          <option key={v} value={v}>
            {n}
          </option>
        ))}
      </select>
    </label>
  );
}
