import Link from 'next/link';
import { guardarAjustes, reintentarAviso } from '@/app/(soporte)/soporte/acciones';
import { clave } from '@/lib/soporte';
import type { SoporteAjustes } from '@/lib/soporte/tipos';
import { Tarjeta } from '@/components/portal/piezas';
import { Button } from '@/components/ui/button';
import { fechaHora } from './piezas';

export interface AvisoFallidoVista {
  id: string;
  numero: number | null;
  para: string;
  evento: string;
  ultimo_error: string | null;
  intentos: number;
  creado_en: string;
}

/** Ajustes de soporte: responsable por defecto, correos y eventos que avisan, y avisos que no salieron. */
export function AjustesSoporte({
  ajustes,
  responsables,
  fallidos,
  enCola,
}: {
  ajustes: SoporteAjustes | null;
  responsables: { id: string; nombre: string }[];
  fallidos: AvisoFallidoVista[];
  enCola: number;
}) {
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Tarjeta
        titulo="Avisos y asignación"
        descripcion="Se aplican a los tickets nuevos y a los comentarios que lleguen."
      >
        <form action={guardarAjustes} className="space-y-4">
          <label>
            Responsable de los tickets nuevos
            <select name="responsable" defaultValue={ajustes?.responsable_default ?? ''}>
              <option value="">Sin asignar</option>
              {ajustes?.responsable_default &&
                !responsables.some((p) => p.id === ajustes.responsable_default) && (
                  <option value={ajustes.responsable_default}>
                    Responsable actual (ya no está en soporte)
                  </option>
                )}
              {responsables.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nombre}
                </option>
              ))}
            </select>
          </label>
          <label>
            Correos que reciben avisos
            <textarea
              name="correos"
              rows={4}
              defaultValue={(ajustes?.correos ?? []).join('\n')}
              placeholder={'Uno por renglón (máximo 10)'}
            />
          </label>
          <fieldset className="space-y-2">
            <legend className="text-[0.8rem] font-semibold text-ink-2">Avisar por correo cuando…</legend>
            <label className="flex items-center gap-2 font-normal">
              <input
                type="checkbox"
                name="avisar_nuevos"
                value="1"
                defaultChecked={ajustes?.avisar_nuevos ?? true}
              />
              alguien levanta un ticket
            </label>
            <label className="flex items-center gap-2 font-normal">
              <input
                type="checkbox"
                name="avisar_comentarios"
                value="1"
                defaultChecked={ajustes?.avisar_comentarios ?? true}
              />
              quien reportó agrega un comentario
            </label>
          </fieldset>
          <Button type="submit">Guardar ajustes</Button>
        </form>
      </Tarjeta>

      <Tarjeta
        titulo="Envíos"
        descripcion={
          enCola
            ? `${enCola} ${enCola === 1 ? 'aviso espera' : 'avisos esperan'} a n8n (corre cada minuto).`
            : 'No hay avisos en espera.'
        }
      >
        {fallidos.length ? (
          <ul className="divide-y divide-line">
            {fallidos.map((a) => (
              <li key={a.id} className="flex flex-wrap items-start gap-3 py-3 text-sm">
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-ink">
                    {a.numero ? (
                      <Link href={`/soporte/${a.numero}`} className="whitespace-nowrap hover:underline">
                        {clave(a.numero)}
                      </Link>
                    ) : (
                      'Ticket'
                    )}{' '}
                    · {a.evento === 'nuevo' ? 'Ticket nuevo' : 'Comentario'} → {a.para}
                  </p>
                  <p className="mt-0.5 break-words text-xs text-bad">{a.ultimo_error ?? 'Sin detalle'}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {a.intentos} intentos · {fechaHora(a.creado_en)}
                  </p>
                </div>
                <form action={reintentarAviso}>
                  <input type="hidden" name="aviso" value={a.id} />
                  <Button type="submit" variant="outline" size="sm">
                    Reintentar
                  </Button>
                </form>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">
            Ningún aviso fallido. Todo lo que se encoló salió o va en camino.
          </p>
        )}
      </Tarjeta>
    </div>
  );
}
