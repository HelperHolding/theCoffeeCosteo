import {
  ESTADOS_ACTIVIDAD,
  ESTATUS_CAFETERA,
  ESTATUS_CONTRATO,
  MARCAS_CAFETERA,
  PRIORIDADES,
  TERRITORIOS,
  TIPOS_FRANQUICIA,
} from './tipos';

type Campo =
  | { tipo: 'texto'; requerido?: boolean; max?: number }
  | { tipo: 'fecha' }
  | { tipo: 'entero'; min?: number; max?: number }
  | { tipo: 'monto' }
  | { tipo: 'booleano' }
  | { tipo: 'url' }
  | { tipo: 'correo' }
  | { tipo: 'opcion'; opciones: readonly string[] };

const opcion = (opciones: readonly string[]): Campo => ({ tipo: 'opcion', opciones });

/** Campos editables de la tienda (los de sistema, Zoho y etapa no se editan aquí). */
export const camposTienda = {
  nombre: { tipo: 'texto', requerido: true, max: 200 },
  franquiciatario: { tipo: 'texto', max: 200 },
  tipo_franquicia: opcion(Object.keys(TIPOS_FRANQUICIA)),
  ciudad: { tipo: 'texto', max: 120 },
  direccion: { tipo: 'texto', max: 400 },
  numero_tienda_jestor: { tipo: 'entero' },
  arquitecto_asignado: { tipo: 'texto', max: 200 },
  fecha_entrega_proyecto: { tipo: 'fecha' },
  fecha_aprobacion_local: { tipo: 'fecha' },
  fecha_firma_contrato: { tipo: 'fecha' },
  fecha_firma_franquicia: { tipo: 'fecha' },
  estatus_contrato_franquicia: opcion(ESTATUS_CONTRATO),
  fecha_vencimiento_franquicia: { tipo: 'fecha' },
  fecha_programada_arranque: { tipo: 'fecha' },
  fecha_apertura: { tipo: 'fecha' },
  marca_cafetera: opcion(MARCAS_CAFETERA),
  estatus_cafetera: opcion(ESTATUS_CAFETERA),
  rappi: { tipo: 'booleano' },
  rollout: { tipo: 'booleano' },
  correo_tienda: { tipo: 'correo' },
  url_carpeta_contrato: { tipo: 'url' },
  url_dictamen_local: { tipo: 'url' },
} satisfies Record<string, Campo>;
export type CampoTienda = keyof typeof camposTienda;

/** Campos editables del franquiciatario (CRM Unificado). La etapa solo cambia con crm_avanzar. */
export const camposFranquiciatario = {
  nombre: { tipo: 'texto', requerido: true, max: 200 },
  tipo_persona: opcion(['fisica', 'moral']),
  correo: { tipo: 'correo' },
  telefono: { tipo: 'texto', max: 40 },
  ciudad_interes: { tipo: 'texto', max: 120 },
  estado_interes: { tipo: 'texto', max: 120 },
  origen: { tipo: 'texto', max: 120 },
  territorio: opcion(Object.keys(TERRITORIOS)),
} satisfies Record<string, Campo>;

/** Datos fiscales y del obligado solidario (tabla aparte, migración 50): solo Ventas, Legal, Finanzas y Dirección. */
export const camposFiscales = {
  firmante: { tipo: 'texto', max: 200 },
  obligado_solidario: { tipo: 'texto', max: 200 },
  razon_social: { tipo: 'texto', max: 200 },
  rfc: { tipo: 'texto', max: 13 },
  regimen_fiscal: { tipo: 'texto', max: 120 },
  codigo_postal_fiscal: { tipo: 'texto', max: 5 },
} satisfies Record<string, Campo>;

/** Campos editables de la sucursal en el Pipeline general (los de Zoho siguen en camposTienda). */
export const camposSucursal = {
  nombre: { tipo: 'texto', requerido: true, max: 200 },
  ciudad: { tipo: 'texto', max: 120 },
  estado: { tipo: 'texto', max: 120 },
  zona: { tipo: 'texto', max: 120 },
  direccion: { tipo: 'texto', max: 400 },
  url_maps: { tipo: 'url' },
  numero_tienda_jestor: { tipo: 'entero' },
  fecha_estimada_apertura: { tipo: 'fecha' },
  fecha_confirmada_apertura: { tipo: 'fecha' },
  fecha_limite_apertura: { tipo: 'fecha' },
  fecha_apertura: { tipo: 'fecha' },
  arquitecto_asignado: { tipo: 'texto', max: 200 },
  // Los captura Legal (la base lo exige, migración 148).
  fecha_firma_franquicia: { tipo: 'fecha' },
  fecha_vencimiento_franquicia: { tipo: 'fecha' },
  estatus_contrato_franquicia: opcion(ESTATUS_CONTRATO),
} satisfies Record<string, Campo>;

/** Datos de la compra de la sucursal (tabla aparte, migración 148): solo Ventas, Legal, Finanzas y Dirección. */
export const camposCompra = {
  fee_sin_iva: { tipo: 'monto' },
  paquete: { tipo: 'texto', max: 120 },
  anio_venta: { tipo: 'entero', min: 2000, max: 2100 },
  mes_venta: { tipo: 'entero', min: 1, max: 12 },
  razon_social: { tipo: 'texto', max: 200 },
  rfc: { tipo: 'texto', max: 13 },
  vendedor_original: { tipo: 'texto', max: 120 },
  nota_pago: { tipo: 'texto', max: 1000 },
} satisfies Record<string, Campo>;

/** Tipos de documento del expediente (doc 40 §3). */
export const TIPOS_DOCUMENTO = {
  comprobante_apartado: 'Comprobante del apartado',
  comprobante_pago: 'Comprobante de pago',
  survey: 'Survey',
  pld: 'PLD',
  csf: 'Constancia de Situación Fiscal',
  factura: 'Factura',
  carta_intencion: 'Carta de intención',
  propuesta_local: 'Propuesta de local',
  dictamen: 'Dictamen del Comité',
  dictamen_firmado: 'Dictamen firmado',
  contrato_arrendamiento: 'Contrato de arrendamiento',
  constancia: 'Constancia de arrendamiento',
  cof: 'Circular Oferta de Franquicia',
  contrato_franquicia: 'Contrato de franquicia',
  levantamiento: 'Levantamiento arquitectónico',
  boceto: 'Boceto de distribución',
  evidencia_brasil: 'Evidencia del envío a Brasil',
  proyecto_3d: 'Proyecto 3D',
  proyecto_ejecutivo: 'Proyecto ejecutivo',
  fotos_obra: 'Fotografías de terminación de obra',
  viaticos_capacitador: 'Viáticos y hospedaje del capacitador',
  evidencia_apertura: 'Evidencia de apertura',
  evidencia: 'Evidencia (correo o confirmación)',
  otro: 'Otro',
} as const;

export const camposActividad = {
  asunto: { tipo: 'texto', requerido: true, max: 300 },
  fecha_vencimiento: { tipo: 'fecha' },
  estado: opcion(Object.keys(ESTADOS_ACTIVIDAD)),
  prioridad: opcion(Object.keys(PRIORIDADES)),
  descripcion: { tipo: 'texto', max: 4000 },
} satisfies Record<string, Campo>;

function valor(nombre: string, c: Campo, v: unknown): unknown {
  const s = typeof v === 'string' ? v.trim() : v;
  const vacio = s === '' || s === null || s === undefined;
  switch (c.tipo) {
    case 'booleano':
      return v === true || v === 'true' || v === 'on';
    case 'texto':
      if (vacio) {
        if (c.requerido) throw new Error(`${nombre}: es obligatorio.`);
        return null;
      }
      if (c.max && String(s).length > c.max) throw new Error(`${nombre}: máximo ${c.max} caracteres.`);
      return String(s);
    case 'fecha':
      if (vacio) return null;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(String(s)) || Number.isNaN(Date.parse(String(s))))
        throw new Error(`${nombre}: usa una fecha válida.`);
      return String(s);
    case 'entero':
      if (vacio) return null;
      if (!/^-?\d+$/.test(String(s))) throw new Error(`${nombre}: usa un número entero.`);
      if (Number(s) < (c.min ?? -Infinity) || Number(s) > (c.max ?? Infinity))
        throw new Error(`${nombre}: usa un número entre ${c.min} y ${c.max}.`);
      return Number(s);
    case 'monto':
      if (vacio) return null;
      if (!/^\d{1,10}(\.\d{1,2})?$/.test(String(s)))
        throw new Error(`${nombre}: usa un monto en pesos, sin comas y con hasta dos decimales.`);
      return Number(s);
    case 'url':
      if (vacio) return null;
      try {
        const u = new URL(String(s));
        if (u.protocol !== 'https:' && u.protocol !== 'http:') throw 0;
      } catch {
        throw new Error(`${nombre}: usa una liga que empiece con https://`);
      }
      return String(s);
    case 'correo':
      if (vacio) return null;
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(s))) throw new Error(`${nombre}: usa un correo válido.`);
      return String(s).toLowerCase();
    case 'opcion':
      if (vacio) return null;
      if (!c.opciones.includes(String(s))) throw new Error(`${nombre}: opción no válida.`);
      return String(s);
  }
}

/**
 * Límites numéricos como atributos del <input>. Los de texto no van con maxLength: el navegador recorta en silencio lo
 * que se pega (un RFC con un espacio perdía su último carácter); esos los avisa `validar` al guardar.
 */
export const limitesDe = (
  campos: Record<string, Campo>,
): Record<string, { min?: number; max?: number; step?: string }> =>
  Object.fromEntries(
    Object.entries(campos).map(([k, c]) => [
      k,
      c.tipo === 'entero' ? { min: c.min, max: c.max } : c.tipo === 'monto' ? { min: 0, step: '0.01' } : {},
    ]),
  );

/** Valida solo las claves presentes que pertenecen al contrato; ignora todo lo demás. */
export function validar<K extends string>(campos: Record<K, Campo>, datos: Record<string, unknown>) {
  const salida: Partial<Record<K, unknown>> = {};
  for (const [k, c] of Object.entries(campos) as [K, Campo][]) {
    if (Object.hasOwn(datos, k)) salida[k] = valor(k, c, datos[k]);
  }
  return salida;
}

export const TIPOS_ARCHIVO: Record<string, string> = {
  'application/pdf': 'PDF',
  'image/png': 'PNG',
  'image/jpeg': 'JPG',
  'image/webp': 'WEBP',
  'application/xml': 'XML',
  'text/xml': 'XML',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'Word',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'Excel',
};
/** Mismo límite que el bucket crm-archivos. */
export const TAMANO_MAXIMO = 25 * 1024 * 1024;
export function validarArchivo(nombre: string, mime: string, tamano: number) {
  if (!nombre.trim() || nombre.length > 200)
    throw new Error('El archivo necesita un nombre de hasta 200 caracteres.');
  if (!TIPOS_ARCHIVO[mime])
    throw new Error('Tipo de archivo no permitido. Usa PDF, imagen, XML, Word o Excel.');
  if (!(tamano > 0) || tamano > TAMANO_MAXIMO) throw new Error('El archivo debe pesar menos de 25 MB.');
}
