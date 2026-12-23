'use client';
import { useState, useTransition } from 'react';
import { CircleAlert, LoaderCircle, Phone, Plus, Store } from 'lucide-react';
import { cn } from 'cn';
import { Button } from '@/components/ui/button';
import { guardarProveedor, type Resultado } from '@/app/(franquiciatarios)/franquiciatarios/acciones';
import type { FranqProveedor } from '@/lib/franquiciatarios/tipos';
import { Vacio } from '@/components/portal/piezas';

const campo =
  'h-10 w-full rounded-[10px] border border-line-strong bg-surface px-3 text-sm text-ink outline-none focus-visible:ring-[3px] focus-visible:ring-crema/35';

type Datos = { nombre: string; contacto: string; telefono: string; correo: string; notas: string };
const vacio = (): Datos => ({ nombre: '', contacto: '', telefono: '', correo: '', notas: '' });
const de = (p: FranqProveedor): Datos => ({
  nombre: p.nombre,
  contacto: p.contacto ?? '',
  telefono: p.telefono ?? '',
  correo: p.correo ?? '',
  notas: p.notas ?? '',
});

function useAccion() {
  const [error, setError] = useState<string | null>(null);
  const [pendiente, iniciar] = useTransition();
  const correr = (fn: () => Promise<Resultado>, ok?: () => void) =>
    iniciar(async () => {
      setError(null);
      let r: Resultado;
      try {
        r = await fn();
      } catch {
        r = { error: 'No se guardó: no hay conexión.' };
      }
      if ('error' in r) setError(r.error);
      else ok?.();
    });
  return { error, pendiente, correr };
}

/** Proveedores de la sucursal: alta, edición y desactivación (solo gerencia). */
export function ProveedoresFranq({
  companyId,
  proveedores,
}: {
  companyId: number;
  proveedores: FranqProveedor[];
}) {
  const [nuevo, setNuevo] = useState(false);
  const activos = proveedores.filter((p) => p.activo);
  const inactivos = proveedores.filter((p) => !p.activo);
  return (
    <div className="space-y-5">
      {nuevo ? (
        <Formulario companyId={companyId} inicial={vacio()} id={null} alTerminar={() => setNuevo(false)} />
      ) : (
        <Button size="lg" onClick={() => setNuevo(true)}>
          <Plus aria-hidden="true" /> Agregar proveedor
        </Button>
      )}
      {!proveedores.length ? (
        <Vacio titulo="Sin proveedores">
          Agrega a los proveedores de esta sucursal (pan, leche, hielo, limpieza…). Con ellos se hacen las
          compras y se registra lo que llega sin solicitud.
        </Vacio>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {[...activos, ...inactivos].map((p) => (
            <Proveedor key={p.id} companyId={companyId} p={p} />
          ))}
        </ul>
      )}
    </div>
  );
}

function Proveedor({ companyId, p }: { companyId: number; p: FranqProveedor }) {
  const [editando, setEditando] = useState(false);
  const a = useAccion();
  if (editando)
    return (
      <li>
        <Formulario companyId={companyId} inicial={de(p)} id={p.id} alTerminar={() => setEditando(false)} />
      </li>
    );
  return (
    <li
      className={cn(
        'relative overflow-hidden rounded-2xl border bg-surface p-4 shadow-card',
        p.activo ? 'border-durante/40' : 'border-line opacity-70',
      )}
    >
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-durante-soft">
          <Store size={18} aria-hidden="true" className="text-durante" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-semibold">
            {p.nombre}
            {!p.activo && <span className="ml-2 text-xs font-medium text-ink-2">Inactivo</span>}
          </p>
          {(p.contacto || p.telefono) && (
            <p className="flex items-center gap-1.5 text-sm text-ink-2">
              {p.telefono && <Phone size={13} aria-hidden="true" />}
              {[p.contacto, p.telefono].filter(Boolean).join(' · ')}
            </p>
          )}
          {p.correo && <p className="text-sm text-ink-2">{p.correo}</p>}
          {p.notas && <p className="mt-1 text-xs text-muted-foreground">{p.notas}</p>}
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button size="sm" variant="outline" onClick={() => setEditando(true)}>
          Editar
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={a.pendiente}
          onClick={() =>
            a.correr(() => guardarProveedor({ companyId, id: p.id, ...de(p), activo: !p.activo }))
          }
        >
          {p.activo ? 'Desactivar' : 'Activar'}
        </Button>
      </div>
      {a.error && (
        <p role="alert" className="mt-2 flex items-center gap-1.5 text-sm font-medium text-bad">
          <CircleAlert size={14} aria-hidden="true" /> {a.error}
        </p>
      )}
    </li>
  );
}

function Formulario({
  companyId,
  inicial,
  id,
  alTerminar,
}: {
  companyId: number;
  inicial: Datos;
  id: number | null;
  alTerminar: () => void;
}) {
  const a = useAccion();
  const [d, setD] = useState(inicial);
  const cambia = (c: Partial<Datos>) => setD({ ...d, ...c });
  return (
    <form
      className="space-y-3 rounded-2xl border border-durante/40 bg-linear-to-t from-durante/10 to-surface p-4 shadow-card"
      onSubmit={(e) => {
        e.preventDefault();
        a.correr(() => guardarProveedor({ companyId, id, ...d, activo: true }), alTerminar);
      }}
    >
      <h2 className="text-lg">{id ? 'Editar proveedor' : 'Nuevo proveedor'}</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm sm:col-span-2">
          <span className="mb-1 block font-medium">Nombre</span>
          <input
            className={campo}
            value={d.nombre}
            onChange={(e) => cambia({ nombre: e.target.value })}
            maxLength={120}
          />
        </label>
        <label className="text-sm">
          <span className="mb-1 block font-medium">Contacto (opcional)</span>
          <input
            className={campo}
            value={d.contacto}
            onChange={(e) => cambia({ contacto: e.target.value })}
            maxLength={120}
          />
        </label>
        <label className="text-sm">
          <span className="mb-1 block font-medium">Teléfono (opcional)</span>
          <input
            className={campo}
            inputMode="tel"
            value={d.telefono}
            onChange={(e) => cambia({ telefono: e.target.value })}
            maxLength={40}
          />
        </label>
        <label className="text-sm">
          <span className="mb-1 block font-medium">Correo (opcional)</span>
          <input
            className={campo}
            type="email"
            value={d.correo}
            onChange={(e) => cambia({ correo: e.target.value })}
            maxLength={160}
          />
        </label>
        <label className="text-sm">
          <span className="mb-1 block font-medium">Notas (opcional)</span>
          <input
            className={campo}
            value={d.notas}
            onChange={(e) => cambia({ notas: e.target.value })}
            maxLength={500}
          />
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" disabled={a.pendiente || d.nombre.trim().length < 2}>
          {a.pendiente && <LoaderCircle className="animate-spin" aria-hidden="true" />}
          Guardar
        </Button>
        <Button type="button" variant="outline" onClick={alTerminar}>
          Cancelar
        </Button>
        {a.error && (
          <p role="alert" className="flex items-center gap-1.5 text-sm font-medium text-bad">
            <CircleAlert size={14} aria-hidden="true" /> {a.error}
          </p>
        )}
      </div>
    </form>
  );
}
