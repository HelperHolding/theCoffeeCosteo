// Dominio del Help Desk (sin dependencias de servidor: lo usan pantallas, acciones y pruebas).
import type { EstadoTicket, Marca, Prioridad, Ticket, TipoTicket } from './tipos';

export type { EstadoTicket, Marca, Prioridad, Ticket, TipoTicket } from './tipos';

export const TIPOS: Record<TipoTicket, string> = { problema: 'Problema', mejora: 'Mejora' };
export const ESTADOS: Record<EstadoTicket, string> = {
  nuevo: 'Nuevo',
  en_revision: 'En revisión',
  en_progreso: 'En progreso',
  resuelto: 'Resuelto',
  descartado: 'Descartado',
};
/** Columnas del tablero. Descartado solo aparece en la lista. */
export const COLUMNAS: EstadoTicket[] = ['nuevo', 'en_revision', 'en_progreso', 'resuelto'];
export const PRIORIDADES: Record<Prioridad, string> = { alta: 'Alta', media: 'Media', baja: 'Baja' };
export const MARCAS: Record<Marca, string> = { holding: 'Helper Holding', thecoffee: 'The Coffee' };
export const BUCKET_SOPORTE = 'soporte';
export const OTRA_SECCION = 'Otra / general';
/** Resuelto se queda en el tablero estos días; después solo en la lista. */
export const DIAS_RESUELTO = 30;

export const NOMBRE_ROL: Record<string, string> = {
  compras: 'Compras',
  operaciones: 'Operaciones',
  finanzas: 'Finanzas',
  admin: 'Administración',
  sucursales: 'Sucursales',
  interno: 'Interno',
  franquiciado: 'Franquiciatario',
  proveedor: 'Proveedor',
  tienda: 'Tienda (baristas)',
};

export const clave = (numero: number) => `HD-${numero}`;
export function numeroDeClave(texto: string | null | undefined): number | null {
  const m = /^(?:hd-?)?(\d{1,12})$/i.exec((texto ?? '').trim());
  return m ? Number(m[1]) : null;
}

const PASOS: Record<EstadoTicket, EstadoTicket[]> = {
  nuevo: ['en_revision', 'en_progreso', 'resuelto', 'descartado'],
  en_revision: ['en_progreso', 'resuelto', 'descartado'],
  en_progreso: ['en_revision', 'resuelto', 'descartado'],
  resuelto: ['en_progreso'],
  descartado: ['en_revision'],
};
/** Estados a los que soporte puede mover un ticket (la base aplica la misma regla). */
export const siguientes = (e: EstadoTicket): EstadoTicket[] => PASOS[e];
export const pideComentario = (a: EstadoTicket) => a === 'resuelto' || a === 'descartado';
export const cerrado = pideComentario;
export const MIN_COMENTARIO_CIERRE = 5;

/**
 * Secciones del portal por prefijo de ruta (sin el basePath /thecoffee). Gana el prefijo más largo.
 * Las subrutas sin entrada propia caen en la de su módulo.
 */
export const SECCIONES: readonly { prefijo: string; nombre: string }[] = [
  { prefijo: '/', nombre: 'Inicio' },
  { prefijo: '/costeo', nombre: 'Costeo' },
  { prefijo: '/resumen', nombre: 'Costeo' },
  { prefijo: '/listas', nombre: 'Costeo · Listas por sucursal' },
  { prefijo: '/productos', nombre: 'Costeo · Productos' },
  { prefijo: '/subrecetas', nombre: 'Costeo · Subrecetas' },
  { prefijo: '/insumos', nombre: 'Costeo · Insumos' },
  { prefijo: '/configuracion', nombre: 'Costeo · Configuración' },
  { prefijo: '/crm', nombre: 'CRM' },
  { prefijo: '/crm/pipeline', nombre: 'CRM · Pipeline' },
  { prefijo: '/crm/prospectos', nombre: 'CRM · Prospectos' },
  { prefijo: '/crm/contactos', nombre: 'CRM · Contactos' },
  { prefijo: '/crm/tiendas', nombre: 'CRM · Tiendas' },
  { prefijo: '/crm/franquiciatarios', nombre: 'CRM · Franquiciatarios' },
  { prefijo: '/crm/carril-legal', nombre: 'CRM · Carril legal' },
  { prefijo: '/sucursales', nombre: 'Sucursales' },
  { prefijo: '/sucursales/mexico', nombre: 'Sucursales · Tablero México' },
  { prefijo: '/sucursales/guadalajara', nombre: 'Sucursales · Guadalajara' },
  { prefijo: '/bi', nombre: 'BI' },
  { prefijo: '/comercializadora', nombre: 'Comercializadora' },
  { prefijo: '/comercializadora/compras', nombre: 'Comercializadora · Compras' },
  { prefijo: '/comercializadora/ordenes', nombre: 'Comercializadora · Órdenes' },
  { prefijo: '/comercializadora/inventario', nombre: 'Comercializadora · Inventario' },
  { prefijo: '/comercializadora/importaciones', nombre: 'Comercializadora · Importaciones' },
  { prefijo: '/comercializadora/envios', nombre: 'Comercializadora · Envíos' },
  { prefijo: '/comercializadora/pagos', nombre: 'Comercializadora · Pagos' },
  { prefijo: '/franquiciatarios', nombre: 'Franquiciatarios' },
  { prefijo: '/soporte', nombre: 'Help Desk' },
];
/** Subsecciones de Franquiciatarios (/franquiciatarios/<sucursal>/<sub>). */
const SUB_FRANQ: Record<string, string> = {
  checklist: 'Checklists',
  ventas: 'Ventas y pedidos',
  tira: 'Tira de venta',
  conteo: 'Conteo de insumos',
  entradas: 'Entradas',
  caja: 'Caja',
  mermas: 'Mermas',
  roles: 'Roles',
  recetas: 'Recetas',
  pedidos: 'Pedidos',
  inventario: 'Inventario',
  existencias: 'Existencias',
  pyl: 'P&L y metas',
  servicio: 'Tiempo de preparación',
  avisos: 'Avisos e historial',
  equipo: 'Baristas',
};
const nombresFranq = Object.values(SUB_FRANQ).map((n) => `Franquiciatarios · ${n}`);
export const NOMBRES_SECCION: string[] = [
  ...new Set([...SECCIONES.map((s) => s.nombre), ...nombresFranq, OTRA_SECCION]),
];

/** Quita el basePath, la query y el ancla. */
function limpiarRuta(ruta: string): string {
  let r = ruta.split(/[?#]/)[0] || '/';
  if (r === '/thecoffee') r = '/';
  else if (r.startsWith('/thecoffee/')) r = r.slice('/thecoffee'.length);
  return r.length > 1 ? r.replace(/\/+$/, '') : r;
}

export function seccionDeRuta(ruta: string | null | undefined): string {
  if (!ruta || !ruta.startsWith('/')) return OTRA_SECCION;
  const r = limpiarRuta(ruta);
  const franq = /^\/franquiciatarios\/\d+\/([a-z-]+)/.exec(r);
  if (franq && SUB_FRANQ[franq[1]]) return `Franquiciatarios · ${SUB_FRANQ[franq[1]]}`;
  let mejor: { prefijo: string; nombre: string } | null = null;
  for (const s of SECCIONES) {
    const coincide = s.prefijo === '/' ? r === '/' : r === s.prefijo || r.startsWith(`${s.prefijo}/`);
    if (coincide && (!mejor || s.prefijo.length > mejor.prefijo.length)) mejor = s;
  }
  return mejor?.nombre ?? OTRA_SECCION;
}

/** Sucursal de la ruta (/franquiciatarios/<id>… o /sucursales/<id>…), para el ticket. La base valida que sea suya. */
export function sucursalDeRuta(ruta: string | null | undefined): number | null {
  if (!ruta) return null;
  const m = /^\/(?:franquiciatarios|sucursales)\/(\d{1,9})(?:\/|$)/.exec(limpiarRuta(ruta));
  return m ? Number(m[1]) : null;
}

/** Ruta interna segura (sin dominio, sin //, sin \ ni caracteres de control), o null. */
export function rutaInterna(r: string | null | undefined): string | null {
  return r && /^\/(?![/\\])[^\\\x00-\x1f\x7f]{0,299}$/.test(r) ? r : null;
}

export interface NuevoTicket {
  tipo: TipoTicket;
  titulo: string;
  descripcion: string;
  seccion: string;
  ruta_origen: string | null;
  bloquea: boolean;
}

/** Valida el formulario de alta. `leer` devuelve el valor de un campo (o ''). */
export function leerNuevoTicket(leer: (campo: string) => string): { datos: NuevoTicket } | { error: string } {
  const tipo = leer('tipo');
  if (tipo !== 'problema' && tipo !== 'mejora') return { error: 'Elige si es un problema o una mejora.' };
  const titulo = leer('titulo').trim();
  if (titulo.length < 5 || titulo.length > 150)
    return { error: 'El título debe tener de 5 a 150 caracteres.' };
  const descripcion = leer('descripcion').trim();
  if (descripcion.length < 10 || descripcion.length > 4000)
    return { error: 'Describe el ticket con 10 a 4000 caracteres.' };
  const seccion = leer('seccion').trim();
  if (!NOMBRES_SECCION.includes(seccion)) return { error: 'Elige la sección del portal.' };
  return {
    datos: {
      tipo,
      titulo,
      descripcion,
      seccion,
      ruta_origen: rutaInterna(leer('ruta_origen')),
      bloquea: tipo === 'problema' && leer('bloquea') === '1',
    },
  };
}

export const prioridadInicial = (t: Pick<NuevoTicket, 'tipo' | 'bloquea'>): Prioridad =>
  t.tipo === 'mejora' ? 'baja' : t.bloquea ? 'alta' : 'media';

export interface Filtros {
  q?: string;
  tipo?: string;
  estado?: string;
  prioridad?: string;
  seccion?: string;
  sucursal?: string;
  marca?: string;
}
/** Valor de filtro para tickets sin sucursal. */
export const SIN_SUCURSAL = 'oficina';

export function filtrar(ts: Ticket[], f: Filtros): Ticket[] {
  const q = (f.q ?? '').trim().toLowerCase();
  const n = numeroDeClave(q);
  return ts.filter(
    (t) =>
      (!f.tipo || t.tipo === f.tipo) &&
      (!f.estado || t.estado === f.estado) &&
      (!f.prioridad || t.prioridad === f.prioridad) &&
      (!f.seccion || t.seccion === f.seccion) &&
      (!f.marca || t.marca === f.marca) &&
      (!f.sucursal ||
        (f.sucursal === SIN_SUCURSAL ? t.company_id === null : String(t.company_id) === f.sucursal)) &&
      (!q ||
        (n !== null && t.numero === n) ||
        t.titulo.toLowerCase().includes(q) ||
        t.descripcion.toLowerCase().includes(q)),
  );
}

/** Tablero: sin Descartado; Resuelto solo de los últimos DIAS_RESUELTO días. */
export function enTablero(t: Pick<Ticket, 'estado' | 'cerrado_en'>, ahoraMs: number): boolean {
  if (t.estado === 'descartado') return false;
  if (t.estado !== 'resuelto') return true;
  return !!t.cerrado_en && ahoraMs - Date.parse(t.cerrado_en) <= DIAS_RESUELTO * 86_400_000;
}

/** Texto legible de un cambio del historial. */
export function textoCambio(e: {
  campo: string | null;
  antes: string | null;
  despues: string | null;
}): string {
  const est = (v: string | null) => (v && v in ESTADOS ? ESTADOS[v as EstadoTicket] : (v ?? '—'));
  const pri = (v: string | null) => (v && v in PRIORIDADES ? PRIORIDADES[v as Prioridad] : (v ?? '—'));
  switch (e.campo) {
    case 'creado':
      return 'levantó el ticket';
    case 'estado':
      return `cambió el estado: ${est(e.antes)} → ${est(e.despues)}`;
    case 'prioridad':
      return `cambió la prioridad: ${pri(e.antes)} → ${pri(e.despues)}`;
    case 'responsable':
      return e.despues ? `asignó a ${e.despues}` : 'quitó al responsable';
    default:
      return `cambió ${e.campo ?? 'el ticket'}`;
  }
}

export const iniciales = (nombre: string | null | undefined) =>
  (nombre ?? '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join('') || '?';
