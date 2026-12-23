// Contrato de las tablas y funciones del módulo Franquiciatarios (migraciones 75 y 79).

/** Fases del checklist. v1 (Excel): apertura, cambio, cierre. v2 (PDF): apertura, durante, medio, cierre. */
export type SeccionClave = 'apertura' | 'durante' | 'cambio' | 'medio' | 'cierre';
export type TipoFirma = 'responsable' | 'entrega' | 'recibe' | 'visto_bueno';
export type TipoPunto = 'unico' | 'recurrente';
export type TipoCorte = 'parcial' | 'dia';

export interface FranqMiembro {
  user_id: string;
  company_id: number;
  rol: 'franquiciatario' | 'gerente' | 'barista';
  activo: boolean;
  creado_en: string;
}
export interface FranqBarista {
  id: number;
  company_id: number;
  nombre: string;
  activo: boolean;
  creado_por: string;
  creado_en: string;
  actualizado_por: string | null;
  actualizado_en: string | null;
}
export interface FranqPlantilla {
  id: number;
  clave: 'turno';
  company_id: number | null;
  version: number;
  vigente: boolean;
  creado_en: string;
}
export interface FranqSeccion {
  id: number;
  plantilla_id: number;
  clave: SeccionClave;
  nombre: string;
  orden: number;
  firmas: TipoFirma[];
}
export interface FranqPunto {
  id: number;
  seccion_id: number;
  orden: number;
  actividad: string;
  estandar: string;
  /** unico = una vez por día; recurrente = rondas (varias veces al día). */
  tipo: TipoPunto;
  /** Frecuencia de la ronda en minutos y tolerancia antes de marcarla atrasada (null = según demanda). */
  cada_min: number | null;
  margen_min: number | null;
  /** Etiqueta del dato que pide un «Sí» (null = no pide dato). */
  dato: string | null;
  /** Punto de «enviar corte»: enlaza a la tira parcial o del día. */
  corte: TipoCorte | null;
  /** Ronda por turno (v3): cuántas veces se hace en cada turno (mañana y tarde). null = sin tope por turno. */
  veces_turno?: number | null;
}
export interface FranqChecklist {
  id: number;
  company_id: number;
  dia: string;
  seccion: SeccionClave;
  seccion_id: number;
  creado_en: string;
}
export interface FranqRespuesta {
  id: number;
  checklist_id: number;
  company_id: number;
  punto_id: number;
  cumple: boolean;
  observacion: string | null;
  barista_id: number | null;
  nombre: string;
  registrado_por: string;
  registrado_en: string;
  sesion: string | null;
  dispositivo: string | null;
  corrige_id: number | null;
  motivo: string | null;
  dato: string | null;
  /** Ronda por turno (migración 118): turno y número de la ronda dentro del turno. */
  turno?: Turno | null;
  ronda?: number | null;
}
/** Turno del día de operación: la tarde empieza con la firma «Entrega» del medio turno. */
export type Turno = 'manana' | 'tarde';
export interface FranqFirma {
  id: number;
  checklist_id: number;
  company_id: number;
  tipo: TipoFirma;
  barista_id: number | null;
  nombre: string;
  registrado_por: string;
  registrado_en: string;
  sesion: string | null;
  dispositivo: string | null;
}
export interface FranqIncidencia {
  id: number;
  company_id: number;
  dia: string;
  texto: string;
  barista_id: number | null;
  nombre: string;
  registrado_por: string;
  registrado_en: string;
  sesion: string | null;
  dispositivo: string | null;
}
export interface FranqAviso {
  tipo: 'no' | 'incidencia';
  dia: string;
  seccion: SeccionClave | null;
  punto: string | null;
  estandar: string | null;
  observacion: string | null;
  nombre: string;
  registrado_en: string;
  respuesta_id: number | null;
}
/** Renglón con diferencia en una recepción (migración 80). */
export interface DiferenciaRecepcion {
  nombre: string;
  sku: string | null;
  pedido: number;
  recibido: number;
}
export interface FranqRecepcion {
  id: number;
  company_id: number;
  pedido_id: string;
  folio: string | null;
  completo: boolean;
  diferencias: DiferenciaRecepcion[];
  observacion: string | null;
  barista_id: number | null;
  nombre: string;
  registrado_por: string;
  registrado_en: string;
  sesion: string | null;
  dispositivo: string | null;
}

/** Archivo de factura ligado a una recepción (migración 125): foto o PDF en el bucket privado franq-facturas. */
export interface FranqFactura {
  id: number;
  company_id: number;
  recepcion_id: number | null;
  compra_recepcion_id: number | null;
  compra_id: number | null;
  archivo: string;
  nombre_archivo: string | null;
  tipo: string;
  tamano: number | null;
  barista_id: number | null;
  nombre: string;
  registrado_por: string;
  registrado_en: string;
  sesion: string | null;
  dispositivo: string | null;
}

/** Insumo a contar en la sucursal (migración 83). Sin valores: el costo nunca sale de la base. */
export interface FranqInsumo {
  id: number;
  company_id: number;
  insumo_id: string | null;
  nombre: string;
  unidad: string;
  orden: number;
  activo: boolean;
  origen: 'sugerido' | 'manual' | 'importado';
  /** Categoría para agrupar el conteo y el inventario (migración 111). */
  categoria?: string | null;
  /** Entra al conteo diario de apertura y medio turno (migración 112: vasos, leche y café en grano). */
  conteo_diario?: boolean;
  creado_por: string;
  creado_en: string;
  actualizado_por: string | null;
  actualizado_en: string | null;
}
/** Costo por unidad de conteo de un insumo de la lista (migración 111). Solo gerencia; el último manda. */
export interface FranqInsumoCosto {
  id: number;
  company_id: number;
  insumo_id: number;
  costo: number;
  fuente: 'manual' | 'importado';
  nombre: string;
  registrado_por: string;
  registrado_en: string;
}
export type MomentoConteo = 'apertura' | 'medio';
/** Solo la gerencia lee los conteos (RLS). */
export interface FranqConteo {
  id: number;
  company_id: number;
  dia: string;
  momento: MomentoConteo;
  insumo_id: number;
  cantidad: number;
  barista_id: number | null;
  nombre: string;
  registrado_por: string;
  registrado_en: string;
  sesion: string | null;
  dispositivo: string | null;
  corrige_id: number | null;
  /** Hora en que se capturó la cantidad (migración 126); null en los anteriores: vale registrado_en. */
  contado_en?: string | null;
}
/** Estado de un momento del día sin cantidades (lo ve también la cuenta de baristas). */
export interface EstadoConteo {
  momento: MomentoConteo;
  nombre: string;
  registrado_en: string;
  insumos: number;
}

/** Caja (migración 84): todo esto solo lo lee la gerencia. */
export interface FranqCajaConfig {
  company_id: number;
  fondo: number;
  tolerancia: number;
  actualizado_por: string;
  actualizado_en: string;
}
export type MomentoArqueo = 'medio' | 'cierre';
export interface FranqArqueo {
  id: number;
  company_id: number;
  dia: string;
  momento: MomentoArqueo;
  contado: number;
  observacion: string | null;
  barista_id: number | null;
  nombre: string;
  registrado_por: string;
  registrado_en: string;
  sesion: string | null;
  dispositivo: string | null;
  corrige_id: number | null;
}
export interface FranqGasto {
  id: number;
  company_id: number;
  dia: string;
  concepto: string | null;
  categoria: string | null;
  monto: number | null;
  en_efectivo: boolean;
  comprobante: boolean;
  nota: string | null;
  anula_id: number | null;
  nombre: string;
  registrado_por: string;
  registrado_en: string;
  sesion: string | null;
  dispositivo: string | null;
}
/** Estado de un arqueo sin montos (lo ve también la cuenta de baristas). */
export interface EstadoArqueo {
  momento: MomentoArqueo;
  nombre: string;
  registrado_en: string;
}

/** Gasto fijo mensual (migración 88): de Zoho o capturado por la gerencia; el último por concepto y mes manda. */
export interface FranqGastoFijo {
  id: number;
  company_id: number;
  mes: string;
  concepto: string;
  monto: number;
  nota: string | null;
  origen: 'manual' | 'zoho';
  nombre: string;
  registrado_por: string;
  registrado_en: string;
}

/** F6 (migración 92): posición de la barra y turno de la sucursal. Se desactivan, nunca se borran. */
export interface FranqPosicion {
  id: number;
  company_id: number;
  nombre: string;
  orden: number;
  activo: boolean;
}
export interface FranqTurno {
  id: number;
  company_id: number;
  nombre: string;
  /** HH:MM:SS */
  entrada: string;
  salida: string;
  orden: number;
  activo: boolean;
}
/** Asignación de un barista a un día, turno y posición; quitarla = renglón anulado que la corrige. */
export interface FranqAsignacion {
  id: number;
  company_id: number;
  dia: string;
  turno_id: number;
  posicion_id: number;
  barista_id: number;
  anulada: boolean;
  corrige_id: number | null;
  registrado_por: string;
  registrado_en: string;
}
export type MotivoMerma = 'caducidad' | 'preparacion' | 'caida' | 'devolucion' | 'otro';
/** Merma registrada (cantidad en la unidad de conteo del insumo). Solo inserción. */
export interface FranqMerma {
  id: number;
  company_id: number;
  dia: string;
  insumo_id: number;
  cantidad: number;
  motivo: MotivoMerma;
  nota: string | null;
  anulada: boolean;
  corrige_id: number | null;
  motivo_correccion: string | null;
  barista_id: number | null;
  nombre: string;
  registrado_por: string;
  registrado_en: string;
}
export interface FranqMermaTolerancia {
  id: number;
  company_id: number;
  insumo_id: number;
  pct: number;
  registrado_por: string;
  registrado_en: string;
}
export interface FranqMermasCierre {
  company_id: number;
  dia: string;
  nombre: string;
  cerrado_por: string;
  cerrado_en: string;
}
/** Existencias (migración 96): lo que entra a la sucursal, en la unidad de conteo del insumo. Solo inserción. */
export type OrigenEntrada = 'pedido' | 'proveedor' | 'compra' | 'traspaso';
export interface FranqEntrada {
  id: number;
  company_id: number;
  dia: string;
  insumo_id: number;
  cantidad: number;
  origen: OrigenEntrada;
  recepcion_id: number | null;
  /** Recepción de una compra a proveedor (origen 'compra', migración 109). */
  compra_recepcion_id?: number | null;
  /** Lo que decía el ticket o el pedido cuando pesó distinto; cantidad es lo que pesó (migración 113). */
  cantidad_nominal?: number | null;
  /** Traspaso que la originó (origen 'traspaso', migración 133). */
  traspaso_id?: number | null;
  sku: string | null;
  proveedor: string | null;
  nota: string | null;
  anulada: boolean;
  corrige_id: number | null;
  motivo_correccion: string | null;
  barista_id: number | null;
  nombre: string;
  registrado_por: string;
  registrado_en: string;
}
/** Entrada de un pedido, ya convertida a la unidad de la lista (la arma el servidor al recibir). */
export interface EntradaPedido {
  insumo: number;
  /** Lo que entra al inventario: lo que pesó si se pesó; si no, lo del pedido por equivalencia. */
  cantidad: number;
  /** Solo si se pesó: lo que daba el pedido por equivalencia (migración 113). */
  nominal?: number;
  sku: string | null;
}

/** Proveedor de la sucursal (migración 109). Se desactiva, no se borra. Solo gerencia. */
export interface FranqProveedor {
  id: number;
  company_id: number;
  nombre: string;
  contacto: string | null;
  telefono: string | null;
  correo: string | null;
  notas: string | null;
  activo: boolean;
  creado_por: string;
  creado_en: string;
  actualizado_por: string | null;
  actualizado_en: string | null;
}
/** Compra a un proveedor (solicitud o entrada directa `sin_solicitud`). Solo inserción. */
export interface FranqCompra {
  id: number;
  company_id: number;
  proveedor_id: number;
  sin_solicitud: boolean;
  fecha_esperada: string | null;
  nota: string | null;
  barista_id: number | null;
  nombre: string;
  registrado_por: string;
  registrado_en: string;
}
export interface FranqCompraLinea {
  id: number;
  compra_id: number;
  company_id: number;
  orden: number;
  insumo_id: number | null;
  descripcion: string;
  unidad: string;
  cantidad: number;
  /** Precio unitario con IVA; null en una entrada directa sin precio aún. */
  precio: number | null;
}
export interface FranqCompraPrecio {
  id: number;
  linea_id: number;
  company_id: number;
  precio: number;
  nombre: string;
  registrado_por: string;
  registrado_en: string;
}
export interface FranqCompraCancelacion {
  compra_id: number;
  company_id: number;
  motivo: string;
  nombre: string;
  registrado_por: string;
  registrado_en: string;
}
export interface FranqCompraRecepcion {
  id: number;
  compra_id: number;
  company_id: number;
  completo: boolean;
  observacion: string | null;
  barista_id: number | null;
  nombre: string;
  registrado_por: string;
  registrado_en: string;
}
export interface FranqCompraRecibido {
  recepcion_id: number;
  linea_id: number;
  company_id: number;
  recibido: number;
  /** Lo que pesó en báscula (migración 113); null = no se pesó. */
  pesado?: number | null;
}
/** Renglón de compra para recibir (franq_compras_recepcion): sin precio. */
export interface RenglonCompra {
  insumo?: number | null;
  descripcion?: string | null;
  unidad?: string | null;
  cantidad: number;
  precio?: number | null;
  /** Lo que pesó en báscula (migración 113): entra al inventario en lugar de la cantidad. */
  pesado?: number | null;
}

// Traspasos entre sucursales (migración 133). company_id = la que envía; destino_id = la que recibe.
export interface FranqTraspaso {
  id: number;
  company_id: number;
  destino_id: number;
  dia: string;
  nota: string | null;
  idempotencia: string;
  nombre: string;
  registrado_por: string;
  registrado_en: string;
}
export interface FranqTraspasoLinea {
  id: number;
  traspaso_id: number;
  company_id: number;
  destino_id: number;
  orden: number;
  insumo_id: number;
  insumo_destino_id: number;
  nombre: string;
  unidad: string;
  nombre_destino: string;
  unidad_destino: string;
  /** En la unidad de la que envía. */
  cantidad: number;
  /** cantidad × factor = cantidad_destino (unidad de la que recibe). */
  factor: number;
  cantidad_destino: number;
  /** El artículo se dio de alta en la lista de la que recibe con este traspaso. */
  alta_destino: boolean;
  registrado_en: string;
}
export interface FranqTraspasoCosto {
  linea_id: number;
  company_id: number;
  destino_id: number;
  /** Por unidad de la que envía, con IVA; null sin costo conocido. */
  costo_unitario: number | null;
  fuente: 'sucursal' | 'ciudad' | 'costeo' | 'sin-costo';
}
export interface FranqTraspasoCancelacion {
  traspaso_id: number;
  company_id: number;
  destino_id: number;
  motivo: string;
  nombre: string;
  registrado_por: string;
  registrado_en: string;
}
export interface FranqTraspasoRecepcion {
  id: number;
  traspaso_id: number;
  company_id: number;
  destino_id: number;
  completo: boolean;
  observacion: string | null;
  barista_id: number | null;
  nombre: string;
  registrado_por: string;
  registrado_en: string;
}
export interface FranqTraspasoRecibido {
  recepcion_id: number;
  linea_id: number;
  company_id: number;
  destino_id: number;
  /** En la unidad de la que recibe. */
  recibido: number;
}
export type ResultadoTransito = 'regreso' | 'perdida';
export interface FranqTraspasoResolucion {
  linea_id: number;
  company_id: number;
  destino_id: number;
  resultado: ResultadoTransito;
  /** En la unidad de la que envía. */
  cantidad: number;
  nota: string | null;
  nombre: string;
  registrado_por: string;
  registrado_en: string;
}

export interface FuncionesFranq {
  franq_proveedor_guardar: {
    Args: {
      p_company: number;
      p_id: number | null;
      p_nombre: string;
      p_contacto: string | null;
      p_telefono: string | null;
      p_correo: string | null;
      p_notas: string | null;
      p_activo: boolean;
    };
    Returns: number;
  };
  franq_proveedores_nombres: { Args: { p_company: number }; Returns: { id: number; nombre: string }[] };
  franq_compra_crear: {
    Args: {
      p_company: number;
      p_proveedor: number;
      p_fecha_esperada: string | null;
      p_nota: string | null;
      p_lineas: RenglonCompra[];
      p_dispositivo: string | null;
    };
    Returns: number;
  };
  franq_compra_cancelar: {
    Args: { p_company: number; p_compra: number; p_motivo: string };
    Returns: undefined;
  };
  franq_compra_precio: { Args: { p_company: number; p_linea: number; p_precio: number }; Returns: number };
  franq_recibir_compra: {
    Args: {
      p_company: number;
      p_compra: number;
      p_recibido: { linea: number; recibido: number; pesado?: number | null }[];
      p_observacion: string | null;
      p_barista: number | null;
      p_dispositivo: string | null;
    };
    Returns: number;
  };
  franq_entrada_directa: {
    Args: {
      p_company: number;
      p_proveedor: number;
      p_lineas: RenglonCompra[];
      p_nota: string | null;
      p_barista: number | null;
      p_dispositivo: string | null;
    };
    Returns: number;
  };
  franq_compras_recepcion: { Args: { p_company: number; p_desde: string }; Returns: unknown };
  franq_ficha_recetas: { Args: { p_company: number }; Returns: unknown };
  franq_nivel_servicio: { Args: { p_company: number; p_desde: string; p_hasta: string }; Returns: unknown };
  franq_roles_base: { Args: { p_company: number }; Returns: number };
  franq_posicion_guardar: {
    Args: {
      p_company: number;
      p_id: number | null;
      p_nombre: string;
      p_orden: number | null;
      p_activo: boolean;
    };
    Returns: number;
  };
  franq_turno_guardar: {
    Args: {
      p_company: number;
      p_id: number | null;
      p_nombre: string;
      p_entrada: string;
      p_salida: string;
      p_activo: boolean;
    };
    Returns: number;
  };
  franq_asignar: {
    Args: {
      p_company: number;
      p_dia: string;
      p_turno: number;
      p_posicion: number;
      p_barista: number;
      p_quitar: boolean;
    };
    Returns: number | null;
  };
  franq_copiar_semana: { Args: { p_company: number; p_lunes: string }; Returns: number };
  franq_registrar_merma: {
    Args: {
      p_company: number;
      p_insumo: number | null;
      p_cantidad: number | null;
      p_motivo: string | null;
      p_nota: string | null;
      p_barista: number | null;
      p_dispositivo: string | null;
      p_corrige: number | null;
      p_anular: boolean;
      p_motivo_correccion: string | null;
    };
    Returns: number;
  };
  franq_cerrar_mermas: { Args: { p_company: number; p_dia: string }; Returns: undefined };
  franq_tolerancia_guardar: { Args: { p_company: number; p_insumo: number; p_pct: number }; Returns: number };
  franq_gasto_fijo: {
    Args: { p_company: number; p_mes: string; p_concepto: string; p_monto: number; p_nota: string | null };
    Returns: number;
  };
  franq_arquear: {
    Args: {
      p_company: number;
      p_momento: MomentoArqueo;
      p_contado: number;
      p_observacion: string | null;
      p_barista: number | null;
      p_dispositivo: string | null;
    };
    Returns: number;
  };
  franq_arqueo_estado: { Args: { p_company: number; p_dia: string }; Returns: EstadoArqueo[] };
  franq_gasto: {
    Args: {
      p_company: number;
      p_concepto: string;
      p_categoria: string;
      p_monto: number;
      p_en_efectivo: boolean;
      p_comprobante: boolean;
      p_nota: string | null;
      p_dispositivo: string | null;
    };
    Returns: number;
  };
  franq_gasto_anular: {
    Args: { p_gasto: number; p_motivo: string; p_dispositivo: string | null };
    Returns: number;
  };
  franq_caja_configurar: {
    Args: { p_company: number; p_fondo: number; p_tolerancia: number };
    Returns: undefined;
  };
  franq_sugerir_insumos: { Args: { p_company: number }; Returns: number };
  franq_insumo_guardar: {
    Args: {
      p_company: number;
      p_id: number | null;
      p_nombre: string;
      p_unidad: string;
      p_orden: number | null;
      p_activo: boolean;
      p_categoria?: string | null;
      p_conteo_diario?: boolean | null;
    };
    Returns: number;
  };
  franq_insumo_costo_guardar: {
    Args: { p_company: number; p_insumo: number; p_costo: number };
    Returns: number;
  };
  franq_contar: {
    Args: {
      p_company: number;
      p_momento: MomentoConteo;
      p_conteos: { insumo: number; cantidad: number }[];
      p_barista: number | null;
      p_dispositivo: string | null;
    };
    Returns: number;
  };
  franq_conteo_estado: { Args: { p_company: number; p_dia: string }; Returns: EstadoConteo[] };
  franq_factura_registrar: {
    Args: {
      p_company: number;
      p_tipo: 'pedido' | 'compra';
      p_id: number;
      p_archivos: { ruta: string; nombre: string | null; tipo: string; tamano: number | null }[];
      p_barista: number | null;
      p_dispositivo: string | null;
    };
    Returns: number;
  };
  franq_recibir: {
    Args: {
      p_company: number;
      p_pedido: string;
      p_folio: string | null;
      p_diferencias: DiferenciaRecepcion[];
      p_observacion: string | null;
      p_barista: number | null;
      p_dispositivo: string | null;
      p_entradas?: EntradaPedido[];
    };
    Returns: number;
  };
  franq_registrar_entrada: {
    Args: {
      p_company: number;
      p_insumo: number | null;
      p_cantidad: number | null;
      p_proveedor: string | null;
      p_nota: string | null;
      p_barista: number | null;
      p_dispositivo: string | null;
      p_corrige: number | null;
      p_anular: boolean;
      p_motivo_correccion: string | null;
    };
    Returns: number;
  };
  franq_rol: { Args: { p_company: number }; Returns: string | null };
  franq_dia_operacion: { Args: Record<string, never>; Returns: string };
  franq_responder: {
    Args: {
      p_company: number;
      p_seccion: SeccionClave;
      p_punto: number;
      p_cumple: boolean;
      p_observacion: string | null;
      p_barista: number | null;
      p_dispositivo: string | null;
      p_motivo?: string | null;
      p_dato?: string | null;
    };
    Returns: number;
  };
  franq_corregir: {
    Args: {
      p_respuesta: number;
      p_cumple: boolean;
      p_observacion: string | null;
      p_motivo: string;
      p_dispositivo: string | null;
      p_dato?: string | null;
    };
    Returns: number;
  };
  franq_firmar: {
    Args: {
      p_company: number;
      p_seccion: SeccionClave;
      p_tipo: TipoFirma;
      p_barista: number | null;
      p_dispositivo: string | null;
    };
    Returns: number;
  };
  franq_incidencia: {
    Args: { p_company: number; p_texto: string; p_barista: number | null; p_dispositivo: string | null };
    Returns: number;
  };
  franq_barista_guardar: {
    Args: { p_company: number; p_id: number | null; p_nombre: string; p_activo: boolean };
    Returns: number;
  };
  franq_avisos: { Args: { p_company: number; p_desde: string; p_hasta: string }; Returns: FranqAviso[] };
  franq_traspaso_destinos: { Args: { p_company: number }; Returns: number[] };
  franq_traspaso_enviar: {
    Args: {
      p_company: number;
      p_destino: number;
      p_lineas: { insumo: number; cantidad: number; destino?: number | null }[];
      p_nota: string | null;
      p_idempotencia: string;
      p_dispositivo: string | null;
    };
    Returns: number;
  };
  franq_traspaso_recibir: {
    Args: {
      p_company: number;
      p_traspaso: number;
      p_recibido: { linea: number; recibido: number }[];
      p_observacion: string | null;
      p_barista: number | null;
      p_dispositivo: string | null;
    };
    Returns: number;
  };
  franq_traspaso_cancelar: {
    Args: { p_company: number; p_traspaso: number; p_motivo: string; p_dispositivo: string | null };
    Returns: undefined;
  };
  franq_traspaso_resolver: {
    Args: {
      p_company: number;
      p_linea: number;
      p_resultado: ResultadoTransito;
      p_nota: string | null;
      p_dispositivo: string | null;
    };
    Returns: undefined;
  };
}
