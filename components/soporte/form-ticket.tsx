'use client';
import { useRef, useState, useTransition } from 'react';
import { ImagePlus, Lightbulb, TriangleAlert, X } from 'lucide-react';
import { cn } from 'cn';
import { crearTicket } from '@/app/(soporte)/soporte/acciones';
import { cliente } from '@/lib/supabase/cliente';
import { BUCKET_SOPORTE, NOMBRES_SECCION, type TipoTicket } from '@/lib/soporte';
import { Button } from '@/components/ui/button';

const TIPOS_IMAGEN = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'];
const MAX_BYTES = 4 * 1024 * 1024;
const EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/heic': 'heic',
  'image/heif': 'heif',
};

/** Reduce la captura en el navegador (lado mayor 1600 px, JPEG 0.8). Si no puede decodificarla (HEIC), va tal cual. */
async function reducir(f: File): Promise<Blob> {
  try {
    const img = await createImageBitmap(f);
    const escala = Math.min(1, 1600 / Math.max(img.width, img.height));
    const c = document.createElement('canvas');
    c.width = Math.round(img.width * escala);
    c.height = Math.round(img.height * escala);
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
    const b = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', 0.8));
    return b && b.size < f.size ? b : f;
  } catch {
    return f;
  }
}

/**
 * Reportar: Problema o Mejora, sección prellenada por la pantalla de origen, título, descripción, «¿Te impide
 * trabajar?» (solo Problema) y captura opcional. La captura se sube antes a la carpeta propia del bucket; si el alta
 * falla, la acción la borra.
 */
export function FormTicket({
  userId,
  seccion,
  desde,
  error,
}: {
  userId: string;
  seccion: string;
  desde: string | null;
  error?: string;
}) {
  const [tipo, setTipo] = useState<TipoTicket | null>(null);
  const [archivo, setArchivo] = useState<File | null>(null);
  const [aviso, setAviso] = useState<string | null>(error ?? null);
  const [enviando, iniciar] = useTransition();
  const entrada = useRef<HTMLInputElement>(null);

  const elegirArchivo = (f: File | null) => {
    setAviso(null);
    if (f && !TIPOS_IMAGEN.includes(f.type)) {
      setAviso('La captura debe ser una imagen JPG, PNG, WEBP o HEIC.');
      if (entrada.current) entrada.current.value = '';
      return;
    }
    setArchivo(f);
  };

  const enviar = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    fd.delete('archivo');
    iniciar(async () => {
      setAviso(null);
      if (archivo) {
        const blob = await reducir(archivo);
        if (blob.size > MAX_BYTES) {
          setAviso('La captura pesa más de 4 MB. Recórtala o toma otra.');
          return;
        }
        const tipoFinal = blob.type || archivo.type;
        const ruta = `${userId}/${crypto.randomUUID()}.${EXT[tipoFinal] ?? 'jpg'}`;
        const r = await cliente()
          .storage.from(BUCKET_SOPORTE)
          .upload(ruta, blob, { contentType: tipoFinal, upsert: false });
        if (r.error) {
          setAviso('No se pudo subir la captura. Intenta de nuevo o envía el reporte sin ella.');
          return;
        }
        fd.set('captura', ruta);
      }
      await crearTicket(fd);
    });
  };

  return (
    <form
      onSubmit={enviar}
      className="space-y-6 rounded-2xl border border-line bg-surface p-5 shadow-card md:p-7"
    >
      {aviso && (
        <p role="alert" className="rounded-xl border border-bad/30 bg-bad-soft px-4 py-3 text-sm text-bad">
          {aviso}
        </p>
      )}
      <fieldset>
        <legend className="mb-2 text-[0.8rem] font-semibold text-ink-2">¿Qué quieres reportar?</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          {(
            [
              [
                'problema',
                'Algo no funciona',
                'Un error, algo que no carga o un dato que no cuadra.',
                TriangleAlert,
              ],
              [
                'mejora',
                'Una idea de mejora',
                'Algo que te ahorraría tiempo o haría más claro el portal.',
                Lightbulb,
              ],
            ] as const
          ).map(([v, titulo, texto, Icono]) => (
            <label
              key={v}
              className={cn(
                'flex cursor-pointer gap-3 rounded-xl border p-4 font-normal transition-colors has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-crema/35',
                tipo === v ? 'border-ink bg-surface-2' : 'border-line hover:border-ink/30',
              )}
            >
              <input
                type="radio"
                name="tipo"
                value={v}
                required
                checked={tipo === v}
                onChange={() => setTipo(v)}
                className="sr-only"
              />
              <Icono
                size={20}
                aria-hidden="true"
                className={v === 'problema' ? 'text-incidencia' : 'text-cierre'}
              />
              <span>
                <span className="block text-sm font-semibold text-ink">{titulo}</span>
                <span className="block text-xs text-muted-foreground">{texto}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <label>
        Sección del portal
        <select name="seccion" defaultValue={seccion} required>
          {NOMBRES_SECCION.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </label>

      <label>
        Título
        <input
          name="titulo"
          required
          minLength={5}
          maxLength={150}
          placeholder={
            tipo === 'mejora' ? 'Ej. Poder exportar la caja a Excel' : 'Ej. No guarda la foto del corte'
          }
        />
      </label>

      <label>
        {tipo === 'mejora' ? '¿Qué propones?' : '¿Qué pasó?'}
        <textarea
          name="descripcion"
          required
          minLength={10}
          maxLength={4000}
          rows={5}
          placeholder={
            tipo === 'mejora'
              ? 'Cuéntanos qué te gustaría y para qué te serviría.'
              : 'Qué hacías, qué esperabas que pasara y qué pasó. Si hay un mensaje de error, cópialo.'
          }
        />
      </label>

      {tipo === 'problema' && (
        <label className="flex items-start gap-3 rounded-xl border border-line p-4 font-normal">
          <input type="checkbox" name="bloquea" value="1" className="mt-0.5" />
          <span>
            <span className="block text-sm font-semibold text-ink">Me impide trabajar</span>
            <span className="block text-xs text-muted-foreground">
              Lo marcamos como prioridad alta y soporte lo ve primero.
            </span>
          </span>
        </label>
      )}

      <div>
        <p className="text-[0.8rem] font-semibold text-ink-2">Captura (opcional)</p>
        {archivo ? (
          <div className="mt-1.5 flex items-center gap-3 rounded-xl border border-line px-3 py-2 text-sm">
            <ImagePlus size={16} aria-hidden="true" className="text-muted-foreground" />
            <span className="min-w-0 flex-1 truncate">{archivo.name}</span>
            <button
              type="button"
              onClick={() => {
                setArchivo(null);
                if (entrada.current) entrada.current.value = '';
              }}
              aria-label="Quitar captura"
              className="grid size-7 place-items-center rounded-md text-muted-foreground hover:bg-surface-2 hover:text-ink"
            >
              <X size={14} aria-hidden="true" />
            </button>
          </div>
        ) : (
          <label className="mt-1.5 flex cursor-pointer items-center gap-2 rounded-xl border border-dashed border-line-strong px-4 py-3 text-sm font-normal text-ink-2 hover:border-ink/30 has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-crema/35">
            <ImagePlus size={16} aria-hidden="true" />
            Adjuntar imagen (JPG, PNG, WEBP o HEIC, hasta 4 MB)
            <input
              ref={entrada}
              type="file"
              name="archivo"
              accept={TIPOS_IMAGEN.join(',')}
              onChange={(e) => elegirArchivo(e.target.files?.[0] ?? null)}
              className="sr-only"
            />
          </label>
        )}
      </div>

      {desde && <input type="hidden" name="ruta_origen" value={desde} />}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" variant="accent" pendiente={enviando} disabled={enviando}>
          Enviar reporte
        </Button>
        <p className="text-xs text-muted-foreground">
          Soporte lo recibe al momento y te responde en el ticket.
        </p>
      </div>
    </form>
  );
}
