// Factura de cada recepción (migración 125): foto o PDF que entrega el proveedor al llevar producto. Piezas puras que
// usan la pantalla (al subir) y la acción del servidor (al validar antes de ligar).

export const BUCKET_FACTURAS = 'franq-facturas';
/** Lo que acepta el bucket (10 MB por archivo). */
export const MAX_BYTES_FACTURA = 10 * 1024 * 1024;
/** Archivos por recepción (varias fotos de una factura larga). */
export const MAX_ARCHIVOS_FACTURA = 10;

/** Tipo de archivo → extensión de la ruta en el bucket. */
export const EXT_FACTURA: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/heic': 'heic',
  'image/heif': 'heif',
  'application/pdf': 'pdf',
};

/** Lo que se sube al elegir el archivo y se manda a la acción para ligarlo a la recepción. */
export interface ArchivoFactura {
  ruta: string;
  nombre: string | null;
  tipo: string;
  tamano: number | null;
}

/** Factura ya ligada, como la ve la pantalla. `url` solo para quien puede abrirla (gerencia o quien la subió). */
export interface FacturaVista {
  id: number;
  nombre: string | null;
  tipo: string;
  url: string | null;
}

/** Facturas de lo recibido: por id de recepción de pedido (`p`) y por id de compra (`c`). */
export interface FacturasRecepciones {
  pedidos: Record<number, FacturaVista[]>;
  compras: Record<number, FacturaVista[]>;
}

export const SIN_FACTURA = 'Sube la factura que entregó el proveedor: una foto o el PDF.';

const RUTA = /^([0-9]+)\/([0-9a-f-]{36})\/[0-9a-f-]{36}\.(jpg|png|webp|heic|heif|pdf)$/;

/**
 * Revisa lo que manda la pantalla antes de ligarlo: de 1 a 10 archivos, cada uno en la carpeta de esta sucursal, con
 * un tipo permitido y la extensión de su tipo. La base vuelve a exigir que el archivo exista y sea del usuario.
 * null si algo no cuadra.
 */
export function archivosFactura(x: unknown, companyId: number): ArchivoFactura[] | null {
  if (!Array.isArray(x) || x.length < 1 || x.length > MAX_ARCHIVOS_FACTURA) return null;
  const vistos = new Set<string>();
  const r: ArchivoFactura[] = [];
  for (const a of x) {
    if (!a || typeof a !== 'object') return null;
    const { ruta, nombre, tipo, tamano } = a as Record<string, unknown>;
    if (typeof ruta !== 'string' || typeof tipo !== 'string' || !EXT_FACTURA[tipo]) return null;
    const m = RUTA.exec(ruta);
    if (!m || Number(m[1]) !== companyId || m[3] !== EXT_FACTURA[tipo] || vistos.has(ruta)) return null;
    vistos.add(ruta);
    const t = typeof tamano === 'number' && Number.isFinite(tamano) ? Math.round(tamano) : null;
    if (t !== null && (t < 1 || t > MAX_BYTES_FACTURA)) return null;
    r.push({
      ruta,
      nombre: typeof nombre === 'string' && nombre.trim() ? nombre.trim().slice(0, 200) : null,
      tipo,
      tamano: t,
    });
  }
  return r;
}

/** «Factura (PDF)», «Foto 2 de 3»: etiqueta corta de cada archivo para la lista. */
export function etiquetaFactura(f: Pick<FacturaVista, 'tipo'>, i: number, total: number): string {
  const tipo = f.tipo === 'application/pdf' ? 'PDF' : 'Foto';
  return total > 1
    ? `${tipo} ${i + 1} de ${total}`
    : tipo === 'PDF'
      ? 'Factura en PDF'
      : 'Foto de la factura';
}
