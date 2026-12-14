'use client';
import { useEffect, useId, useRef, useState, useTransition } from 'react';
import { Camera, CircleAlert, FileText, ImageIcon, LoaderCircle, Paperclip, Receipt, X } from 'lucide-react';
import { cn } from 'cn';
import { cliente } from '@/lib/supabase/cliente';
import { Button } from '@/components/ui/button';
import { agregarFactura, type Resultado } from '@/app/(franquiciatarios)/franquiciatarios/acciones';
import {
  BUCKET_FACTURAS,
  etiquetaFactura,
  EXT_FACTURA,
  MAX_ARCHIVOS_FACTURA,
  MAX_BYTES_FACTURA,
  type ArchivoFactura,
  type FacturaVista,
} from '@/lib/franquiciatarios/facturas';

const SIN_RED = 'No se guardó: no hay conexión. Lo capturado sigue aquí; reintenta cuando vuelva la red.';
const POR_EXTENSION: Record<string, string> = {
  pdf: 'application/pdf',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  heic: 'image/heic',
  heif: 'image/heif',
};

/** Tipo del archivo (algunos teléfonos no lo mandan: se toma de la extensión). null si no es imagen ni PDF. */
function tipoDe(f: File): string | null {
  if (EXT_FACTURA[f.type]) return f.type;
  const ext = f.name.split('.').pop()?.toLowerCase() ?? '';
  return POR_EXTENSION[ext] ?? null;
}

const HEIC = new Set(['image/heic', 'image/heif']);
/** Misma foto o PDF elegido dos veces (nombre, peso y fecha). */
const clave = (f: File) => `${f.name}|${f.size}|${f.lastModified}`;

const peso = (b: number) =>
  b >= 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`;

/**
 * Reduce la foto en el navegador sin perder lo legible de la factura (lado mayor 2400 px, JPEG 0.85). Si no se
 * puede decodificar (HEIC en Chrome) o no queda más ligera, va tal cual.
 */
async function reducir(f: File, tipo: string): Promise<{ blob: Blob; tipo: string }> {
  if (tipo === 'application/pdf') return { blob: f, tipo };
  try {
    const img = await createImageBitmap(f);
    const escala = Math.min(1, 2400 / Math.max(img.width, img.height));
    const c = document.createElement('canvas');
    c.width = Math.round(img.width * escala);
    c.height = Math.round(img.height * escala);
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
    const b = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', 0.85));
    // HEIC siempre se pasa a JPEG: la gerencia lo abre en Chrome o Edge, que no lo muestran.
    return b && (b.size < f.size || HEIC.has(tipo)) ? { blob: b, tipo: 'image/jpeg' } : { blob: f, tipo };
  } catch {
    return { blob: f, tipo };
  }
}

/**
 * Sube los archivos a la carpeta propia de la sucursal (`<company>/<usuario>/<uuid>.<ext>`). Si uno falla, borra los
 * que ya subió (siguen sin ligar) y devuelve el error: no queda nada a medias.
 */
export async function subirFacturas(
  companyId: number,
  archivos: File[],
): Promise<{ archivos: ArchivoFactura[] } | { error: string }> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return { error: SIN_RED };
  const sb = cliente();
  const usuario = (await sb.auth.getSession()).data.session?.user.id;
  if (!usuario) return { error: 'La sesión venció. Vuelve a entrar.' };
  const subidos: ArchivoFactura[] = [];
  for (const f of archivos) {
    const original = tipoDe(f);
    if (!original) return fallar(subidos, 'La factura debe ser una foto (JPG, PNG, HEIC) o un PDF.');
    const { blob, tipo } = await reducir(f, original);
    if (HEIC.has(tipo))
      return fallar(
        subidos,
        `«${f.name}» está en HEIC y este navegador no lo convierte: tómala con «Tomar foto» o compártela como JPG.`,
      );
    if (blob.size > MAX_BYTES_FACTURA)
      return fallar(subidos, `«${f.name}» pesa más de 10 MB. Toma la foto de nuevo o reduce el PDF.`);
    const ruta = `${companyId}/${usuario}/${crypto.randomUUID()}.${EXT_FACTURA[tipo]}`;
    const r = await sb.storage.from(BUCKET_FACTURAS).upload(ruta, blob, { contentType: tipo, upsert: false });
    if (r.error)
      return fallar(subidos, 'No se pudo subir la factura. Revisa la conexión e intenta de nuevo.');
    subidos.push({ ruta, nombre: f.name.slice(0, 200) || null, tipo, tamano: blob.size });
  }
  return { archivos: subidos };
}

async function fallar(subidos: ArchivoFactura[], error: string) {
  await borrarFacturas(subidos);
  return { error };
}

/** Borra archivos subidos que no quedaron ligados (la base solo deja borrar los propios sin ligar). */
export async function borrarFacturas(subidos: ArchivoFactura[]) {
  if (!subidos.length) return;
  await cliente()
    .storage.from(BUCKET_FACTURAS)
    .remove(subidos.map((s) => s.ruta))
    .catch(() => null);
}

const AVISO = 'franq-aviso-factura';

/**
 * Aviso que sobrevive a que la tarjeta desaparezca: al recibir, el refresh saca la compra o el pedido de «Por
 * recibir» y su mensaje se iría con él. Lo muestra <AvisoFactura /> arriba de Recepciones.
 */
function avisar(texto: string) {
  try {
    sessionStorage.setItem(AVISO, texto);
  } catch {}
  window.dispatchEvent(new Event(AVISO));
}

export function AvisoFactura() {
  const [texto, setTexto] = useState<string | null>(null);
  useEffect(() => {
    const leer = () => {
      try {
        setTexto(sessionStorage.getItem(AVISO));
      } catch {}
    };
    leer();
    window.addEventListener(AVISO, leer);
    return () => window.removeEventListener(AVISO, leer);
  }, []);
  if (!texto) return null;
  return (
    <div
      role="alert"
      className="flex flex-wrap items-start gap-2 rounded-xl border border-warn/50 bg-warn-soft px-3 py-2.5 text-sm text-ink"
    >
      <CircleAlert size={16} aria-hidden="true" className="mt-0.5 shrink-0 text-warn" />
      <p className="min-w-0 flex-1">{texto}</p>
      <Button
        type="button"
        size="sm"
        variant="ghost"
        onClick={() => {
          try {
            sessionStorage.removeItem(AVISO);
          } catch {}
          setTexto(null);
        }}
      >
        Entendido
      </Button>
    </div>
  );
}

/**
 * Sube la factura y corre la acción que la liga. Si la acción respondió que no guardó, o guardó la recepción sin
 * poder ligar la factura (aviso), borra lo subido: la base solo deja borrar lo propio sin ligar, y desde «Recibido»
 * se sube de nuevo. Si la acción no respondió (red), lo deja: pudo haberse guardado y ligado en el servidor.
 */
export async function conFactura(
  companyId: number,
  archivos: File[],
  accion: (subidos: ArchivoFactura[]) => Promise<Resultado>,
): Promise<Resultado> {
  let subida: Awaited<ReturnType<typeof subirFacturas>>;
  try {
    subida = await subirFacturas(companyId, archivos);
  } catch {
    return { error: SIN_RED };
  }
  if ('error' in subida) return subida;
  let r: Resultado;
  try {
    r = await accion(subida.archivos);
  } catch {
    return { error: SIN_RED };
  }
  if ('error' in r || r.aviso) await borrarFacturas(subida.archivos);
  if ('ok' in r && r.aviso) avisar(r.aviso);
  return r;
}

/**
 * Campo de la factura al recibir: foto con la cámara (una por hoja) o PDF/imagen del teléfono. Obligatorio: sin al
 * menos un archivo no se habilita «Recibir».
 */
export function CampoFactura({
  archivos,
  alCambiar,
  deshabilitado = false,
}: {
  archivos: File[];
  alCambiar: (archivos: File[]) => void;
  deshabilitado?: boolean;
}) {
  const id = useId();
  const camara = useRef<HTMLInputElement>(null);
  const archivo = useRef<HTMLInputElement>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const agregar = (lista: FileList | null) => {
    setAviso(null);
    const nuevos = [...(lista ?? [])];
    const malos = nuevos.filter((f) => !tipoDe(f));
    const grandes = nuevos.filter((f) => tipoDe(f) === 'application/pdf' && f.size > MAX_BYTES_FACTURA);
    const ya = new Set(archivos.map(clave));
    const repetidos = nuevos.filter((f) => ya.has(clave(f)));
    const buenos = nuevos.filter(
      (f, i) =>
        !malos.includes(f) &&
        !grandes.includes(f) &&
        !ya.has(clave(f)) &&
        nuevos.findIndex((g) => clave(g) === clave(f)) === i,
    );
    const todos = [...archivos, ...buenos];
    if (malos.length) setAviso('Solo fotos (JPG, PNG, HEIC) o PDF.');
    else if (repetidos.length) setAviso('Ese archivo ya está en la lista.');
    else if (grandes.length) setAviso('Un PDF pesa más de 10 MB: pide uno más ligero o toma fotos.');
    else if (todos.length > MAX_ARCHIVOS_FACTURA)
      setAviso(`Hasta ${MAX_ARCHIVOS_FACTURA} archivos por recepción.`);
    alCambiar(todos.slice(0, MAX_ARCHIVOS_FACTURA));
    for (const r of [camara, archivo]) if (r.current) r.current.value = '';
  };
  return (
    <fieldset
      className={cn(
        'rounded-xl border p-3',
        archivos.length ? 'border-ok/40 bg-ok-soft/40' : 'border-warn/50 bg-warn-soft/40',
      )}
      aria-describedby={`${id}-ayuda`}
    >
      <legend className="flex items-center gap-1.5 px-1 text-sm font-semibold text-ink">
        <Receipt size={15} aria-hidden="true" /> Factura del proveedor
        <span className="font-normal text-ink-2">(obligatoria)</span>
      </legend>
      <p id={`${id}-ayuda`} className="text-xs text-ink-2">
        Toma una foto de cada hoja de la factura o sube el PDF que te mandaron.
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        <Button
          type="button"
          size="lg"
          variant="outline"
          disabled={deshabilitado || archivos.length >= MAX_ARCHIVOS_FACTURA}
          onClick={() => camara.current?.click()}
        >
          <Camera aria-hidden="true" /> Tomar foto
        </Button>
        <Button
          type="button"
          size="lg"
          variant="outline"
          disabled={deshabilitado || archivos.length >= MAX_ARCHIVOS_FACTURA}
          onClick={() => archivo.current?.click()}
        >
          <Paperclip aria-hidden="true" /> Subir PDF o imagen
        </Button>
        <input
          ref={camara}
          type="file"
          accept="image/*"
          capture="environment"
          className="sr-only"
          tabIndex={-1}
          aria-label="Tomar foto de la factura"
          onChange={(e) => agregar(e.target.files)}
        />
        <input
          ref={archivo}
          type="file"
          accept="image/*,application/pdf,.pdf,.heic,.heif"
          multiple
          className="sr-only"
          tabIndex={-1}
          aria-label="Subir la factura en PDF o imagen"
          onChange={(e) => agregar(e.target.files)}
        />
      </div>
      {archivos.length > 0 && (
        <ul className="mt-2 space-y-1.5" aria-label="Archivos de la factura">
          {archivos.map((f, i) => {
            const pdf = tipoDe(f) === 'application/pdf';
            const Icono = pdf ? FileText : ImageIcon;
            return (
              <li
                key={`${f.name}-${f.size}-${i}`}
                className="flex items-center gap-2 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-sm"
              >
                <Icono size={16} aria-hidden="true" className="shrink-0 text-ink-2" />
                <span className="min-w-0 flex-1 truncate">{f.name || (pdf ? 'Factura.pdf' : 'Foto')}</span>
                <span className="shrink-0 text-xs text-muted-foreground tabular">{peso(f.size)}</span>
                <button
                  type="button"
                  disabled={deshabilitado}
                  onClick={() => alCambiar(archivos.filter((_, j) => j !== i))}
                  className="grid size-8 shrink-0 place-items-center rounded-md text-ink-2 hover:bg-surface-2 hover:text-ink focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-crema/45"
                  aria-label={`Quitar ${f.name || 'archivo'}`}
                >
                  <X size={15} aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {aviso && (
        <p role="alert" className="mt-2 flex items-center gap-1.5 text-xs font-medium text-bad">
          <CircleAlert size={13} aria-hidden="true" /> {aviso}
        </p>
      )}
    </fieldset>
  );
}

/**
 * Factura de una recepción ya registrada: enlaces para abrirla (gerencia) o la marca de que existe (baristas). Si no
 * tiene, «Sin factura» y, con `puedeAgregar`, el botón para subirla.
 */
export function FacturasRecepcion({
  companyId,
  tipo,
  id,
  facturas,
  puedeAgregar = true,
}: {
  companyId: number;
  tipo: 'pedido' | 'compra';
  /** pedido: id de la recepción; compra: id de la compra. */
  id: number;
  facturas: FacturaVista[];
  puedeAgregar?: boolean;
}) {
  const [abierto, setAbierto] = useState(false);
  const [archivos, setArchivos] = useState<File[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pendiente, iniciar] = useTransition();
  const guardar = () =>
    iniciar(async () => {
      setError(null);
      const r = await conFactura(companyId, archivos, (subidos) =>
        agregarFactura({ companyId, tipo, id, facturas: subidos }),
      );
      if ('error' in r) setError(r.error);
      else {
        setArchivos([]);
        setAbierto(false);
      }
    });
  return (
    <div className="mt-2 space-y-2">
      <div className="flex flex-wrap items-center gap-1.5">
        {facturas.length ? (
          facturas.map((f, i) => {
            const Icono = f.tipo === 'application/pdf' ? FileText : ImageIcon;
            const texto = etiquetaFactura(f, i, facturas.length);
            return f.url ? (
              <a
                key={f.id}
                href={f.url}
                target="_blank"
                rel="noopener noreferrer"
                title={f.nombre ?? undefined}
                className="inline-flex items-center gap-1.5 rounded-full border border-ok/40 bg-ok-soft px-2.5 py-1 text-xs font-semibold text-ink hover:border-ok focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-crema/45"
              >
                <Icono size={13} aria-hidden="true" className="text-ok" /> {texto}
              </a>
            ) : (
              <span
                key={f.id}
                className="inline-flex items-center gap-1.5 rounded-full bg-ok-soft px-2.5 py-1 text-xs font-semibold text-ink"
              >
                <Icono size={13} aria-hidden="true" className="text-ok" /> {texto} registrada
              </span>
            );
          })
        ) : (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-surface-2 px-2.5 py-1 text-xs font-semibold text-ink-2">
            <Receipt size={13} aria-hidden="true" /> Sin factura
          </span>
        )}
        {puedeAgregar && !abierto && facturas.length < MAX_ARCHIVOS_FACTURA && (
          <Button type="button" size="sm" variant="ghost" onClick={() => setAbierto(true)}>
            <Paperclip aria-hidden="true" /> {facturas.length ? 'Agregar hoja' : 'Subir factura'}
          </Button>
        )}
      </div>
      {abierto && (
        <div className="space-y-2">
          <CampoFactura archivos={archivos} alCambiar={setArchivos} deshabilitado={pendiente} />
          <div className="flex flex-wrap gap-2">
            <Button type="button" disabled={pendiente || !archivos.length} onClick={guardar}>
              {pendiente && <LoaderCircle className="animate-spin" aria-hidden="true" />} Guardar factura
            </Button>
            <Button
              type="button"
              variant="ghost"
              disabled={pendiente}
              onClick={() => {
                setAbierto(false);
                setArchivos([]);
                setError(null);
              }}
            >
              Cancelar
            </Button>
          </div>
          {error && (
            <p role="alert" className="flex items-center gap-1.5 text-sm font-medium text-bad">
              <CircleAlert size={14} aria-hidden="true" /> {error}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
