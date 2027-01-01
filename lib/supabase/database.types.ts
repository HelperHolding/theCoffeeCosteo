// Contrato basado en las migraciones locales. numeric llega como número vía PostgREST.
import type * as Crm from '../crm/tipos';
import type * as Franq from '../franquiciatarios/tipos';
import type * as Soporte from '../soporte/tipos';
export type Rol =
  | 'compras'
  | 'operaciones'
  | 'finanzas'
  | 'admin'
  | 'sucursales'
  | 'interno'
  | 'franquiciado'
  | 'proveedor'
  | 'tienda';
export type Unidad = 'gr' | 'ml' | 'pza';
export type Json = null | boolean | number | string | Json[] | { [key: string]: Json | undefined };
export interface Catalogo {
  id: string;
  nombre: string;
  activo: boolean;
}
export interface Perfil {
  user_id: string;
  nombre: string;
  rol: Rol;
  activo: boolean;
}
export type NivelModulo = 'desarrollador' | 'edicion' | 'lectura';
export interface PerfilModulo {
  user_id: string;
  modulo:
    | 'crm'
    | 'sucursales'
    | 'sucursales_costeo'
    | 'bi'
    | 'comercializadora'
    | 'franquiciatarios'
    | 'soporte'
    | 'rh';
  nivel: NivelModulo;
  creado_en: string;
}
export interface Receta {
  id: string;
  nombre: string;
  tipo: 'producto' | 'subreceta';
  categoria_id: string | null;
  rendimiento: number | null;
  unidad_rendimiento: Unidad | null;
  activo: boolean;
  version: number;
  updated_at: string;
  updated_by: string | null;
}
export interface Insumo extends Catalogo {
  proveedor_id: string;
  categoria_id: string;
  costo_paquete: number;
  presentacion: number;
  unidad: Unidad;
  costo_unitario: number;
  updated_at: string;
  updated_by: string | null;
}
export interface Linea {
  id: string;
  receta_id: string;
  insumo_id: string | null;
  subreceta_id: string | null;
  orden: number;
}
export interface Cantidad {
  linea_id: string;
  tamano_id: string | null;
  cantidad: number;
}
export interface Tamano {
  id: string;
  nombre: string;
  orden: number;
}
export interface ProductoTamano {
  producto_id: string;
  tamano_id: string;
  precio_lista: number | null;
}
/** Enlace código POS → receta (migración 22). */
/** Migración 115: sucursales con lista B o C (sin fila = lista A = producto_tamanos.precio_lista). */
export interface ListaPrecioSucursal {
  id: string;
  company_id: number;
  lista: 'B' | 'C';
  evidencia: string;
  carga_id: string | null;
  creado_en: string;
  creado_por: string | null;
}
/** Migración 115: precio con IVA de un producto y tamaño en la lista B o C. */
export interface PrecioLista {
  id: string;
  producto_id: string;
  tamano_id: string;
  lista: 'B' | 'C';
  /** Migración 116: 'mostrador' (Mostrador y App propia) o 'rappi'. */
  canal: 'mostrador' | 'rappi';
  precio: number;
  evidencia: string;
  carga_id: string | null;
  creado_en: string;
  creado_por: string | null;
}
/** Migración 149: histórico de Costeo. `datos` = DatosExcelCosteo (lib/recetas/excel.ts). */
export interface CosteoCorte {
  id: number;
  fecha: string;
  creado_en: string;
  origen: 'automatico' | 'manual';
  nombre: string | null;
  creado_por: string | null;
  huella: string;
  formato: number;
  datos: unknown;
}
export interface ProductoCodigoPos {
  id: string;
  codigo: string;
  receta_id: string;
  nombre_observado: string;
  evidencia: string;
  carga_id: string | null;
  creado_en: string;
  creado_por: string | null;
}
export interface Canal {
  id: string;
  nombre: string;
  regla_precio: 'mostrador' | 'castigado';
  comision_pct: number;
  comision_confirmada: boolean;
  costo_envase: number;
  markup_max_pct: number | null;
  orden: number;
  updated_at: string;
  updated_by: string | null;
}
export interface Parametros {
  id: number;
  iva: number;
  margen_objetivo: number;
  updated_at: string;
  updated_by: string | null;
}
export interface Manual {
  producto_id: string;
  tamano_id: string;
  canal_id: string;
  precio: number;
  nota: string | null;
}
export interface Resumen {
  producto_id: string;
  producto: string;
  activo: boolean;
  categoria_id: string;
  categoria: string;
  tamano_id: string;
  tamano: string;
  tamano_orden: number;
  canal_id: string;
  canal: string;
  canal_orden: number;
  regla_precio: string;
  comision_pct: number;
  comision_confirmada: boolean;
  costo_envase: number;
  markup_max_pct: number | null;
  precio_lista: number | null;
  costo: number;
  usa_inactivo: boolean;
  iva: number;
  margen_objetivo: number;
  precio_calculado: number | null;
  precio_manual: number | null;
  precio_canal: number | null;
  venta_neta: number | null;
  food_cost: number | null;
  margen: number | null;
  margen_pct: number | null;
  markup: number | null;
  margen_bruto: number | null;
  margen_bruto_pct: number | null;
  comision: number | null;
}
export interface Alerta {
  producto_id: string;
  producto: string;
  categoria: string;
  canal_id: string;
  canal: string;
  canal_orden: number;
  alerta: string | null;
}
/** Sucursal de la API The Coffee (company_id) asignada explícitamente a un usuario. */
export interface PerfilSucursal {
  user_id: string;
  company_id: number;
  creado_en: string;
}
export interface Bitacora {
  id: number;
  tabla: string;
  registro_id: string | null;
  receta_id: string | null;
  campo: string | null;
  valor_anterior: string | null;
  valor_nuevo: string | null;
  nota: string | null;
  usuario_id: string | null;
  fecha: string;
  origen: string;
}
type Registro<R> = { [K in keyof R]: R[K] };
type Tabla<R> = {
  Row: Registro<R>;
  Insert: Partial<Registro<R>>;
  Update: Partial<Registro<R>>;
  Relationships: [];
};
export interface Database {
  public: {
    Tables: {
      perfiles: Tabla<Perfil>;
      perfil_modulos: Tabla<PerfilModulo>;
      perfil_sucursales: Tabla<PerfilSucursal>;
      franq_miembros: Tabla<Franq.FranqMiembro>;
      soporte_ajustes: Tabla<Soporte.SoporteAjustes>;
      soporte_avisos: Tabla<Soporte.SoporteAviso>;
      soporte_tickets: Tabla<Soporte.SoporteTicketFila>;
      franq_baristas: Tabla<Franq.FranqBarista>;
      franq_plantillas: Tabla<Franq.FranqPlantilla>;
      franq_plantilla_secciones: Tabla<Franq.FranqSeccion>;
      franq_plantilla_puntos: Tabla<Franq.FranqPunto>;
      franq_checklists: Tabla<Franq.FranqChecklist>;
      franq_respuestas: Tabla<Franq.FranqRespuesta>;
      franq_firmas: Tabla<Franq.FranqFirma>;
      franq_incidencias: Tabla<Franq.FranqIncidencia>;
      franq_recepciones: Tabla<Franq.FranqRecepcion>;
      franq_facturas: Tabla<Franq.FranqFactura>;
      franq_insumos: Tabla<Franq.FranqInsumo>;
      franq_insumo_costos: Tabla<Franq.FranqInsumoCosto>;
      franq_conteos: Tabla<Franq.FranqConteo>;
      franq_caja_config: Tabla<Franq.FranqCajaConfig>;
      franq_arqueos: Tabla<Franq.FranqArqueo>;
      franq_gastos: Tabla<Franq.FranqGasto>;
      franq_gastos_fijos: Tabla<Franq.FranqGastoFijo>;
      franq_posiciones: Tabla<Franq.FranqPosicion>;
      franq_turnos: Tabla<Franq.FranqTurno>;
      franq_asignaciones: Tabla<Franq.FranqAsignacion>;
      franq_mermas: Tabla<Franq.FranqMerma>;
      franq_merma_tolerancias: Tabla<Franq.FranqMermaTolerancia>;
      franq_mermas_cierre: Tabla<Franq.FranqMermasCierre>;
      franq_entradas: Tabla<Franq.FranqEntrada>;
      franq_proveedores: Tabla<Franq.FranqProveedor>;
      franq_compras: Tabla<Franq.FranqCompra>;
      franq_compra_lineas: Tabla<Franq.FranqCompraLinea>;
      franq_compra_precios: Tabla<Franq.FranqCompraPrecio>;
      franq_compra_cancelaciones: Tabla<Franq.FranqCompraCancelacion>;
      franq_compra_recepciones: Tabla<Franq.FranqCompraRecepcion>;
      franq_compra_recibido: Tabla<Franq.FranqCompraRecibido>;
      franq_traspasos: Tabla<Franq.FranqTraspaso>;
      franq_traspaso_lineas: Tabla<Franq.FranqTraspasoLinea>;
      franq_traspaso_costos: Tabla<Franq.FranqTraspasoCosto>;
      franq_traspaso_cancelaciones: Tabla<Franq.FranqTraspasoCancelacion>;
      franq_traspaso_recepciones: Tabla<Franq.FranqTraspasoRecepcion>;
      franq_traspaso_recibido: Tabla<Franq.FranqTraspasoRecibido>;
      franq_traspaso_resoluciones: Tabla<Franq.FranqTraspasoResolucion>;
      recetas: Tabla<Receta>;
      insumos: Tabla<Insumo>;
      proveedores: Tabla<Catalogo>;
      categorias_insumo: Tabla<Catalogo>;
      categorias_producto: Tabla<Catalogo & { orden: number }>;
      tamanos: Tabla<Tamano>;
      canales: Tabla<Canal>;
      parametros: Tabla<Parametros>;
      receta_lineas: Tabla<Linea>;
      linea_cantidades: Tabla<Cantidad>;
      producto_tamanos: Tabla<ProductoTamano>;
      producto_codigo_pos: Tabla<ProductoCodigoPos>;
      listas_precio_sucursal: Tabla<ListaPrecioSucursal>;
      precios_lista: Tabla<PrecioLista>;
      costeo_cortes: Tabla<CosteoCorte>;
      precio_canal_manual: Tabla<Manual>;
      bitacora: Tabla<Bitacora>;
      crm_etapas: Tabla<Crm.Etapa>;
      crm_tiendas: Tabla<Crm.Tienda>;
      crm_prospectos: Tabla<Crm.Prospecto>;
      crm_contactos: Tabla<Crm.Contacto>;
      crm_tienda_contactos: Tabla<Crm.TiendaContacto>;
      crm_actividades: Tabla<Crm.Actividad>;
      crm_notas: Tabla<Crm.Nota>;
      crm_etiquetas: Tabla<Crm.Etiqueta>;
      crm_etiquetas_registro: Tabla<Crm.EtiquetaRegistro>;
      crm_checklists: Tabla<Crm.Checklist>;
      crm_checklist_items: Tabla<Crm.ChecklistItem>;
      crm_archivos: Tabla<Crm.Archivo>;
      crm_historial: Tabla<Crm.Historial>;
      crm_areas: Tabla<Crm.Area>;
      crm_membresias: Tabla<Crm.Membresia>;
      crm_franquiciatarios: Tabla<Crm.Franquiciatario>;
      crm_franquiciatario_fiscal: Tabla<Crm.FranquiciatarioFiscal>;
      crm_requisitos: Tabla<Crm.Requisito>;
      crm_cumplimientos: Tabla<Crm.Cumplimiento>;
      crm_liberaciones: Tabla<Crm.Liberacion>;
      crm_avisos: Tabla<Crm.Aviso>;
      crm_festivos: Tabla<Crm.Festivo>;
    };
    Views: {
      franq_traspasos_abiertos: {
        Row: { id: number; company_id: number; destino_id: number };
        Relationships: [];
      };
      v_resumen: { Row: Registro<Resumen>; Relationships: [] };
      v_alerta_producto_canal: { Row: Registro<Alerta>; Relationships: [] };
      v_costo_producto: {
        Row: { producto_id: string; tamano_id: string; costo: number; usa_inactivo: boolean };
        Relationships: [];
      };
      v_costo_subreceta: {
        Row: { subreceta_id: string; costo_unitario: number; usa_inactivo: boolean };
        Relationships: [];
      };
      crm_v_candados: { Row: Registro<Crm.CandadoCard>; Relationships: [] };
      crm_v_vencimientos: { Row: Registro<Crm.VencimientoCard>; Relationships: [] };
    };
    Functions: {
      costeo_guardar_corte: { Args: { p_nombre: string }; Returns: number };
      crear_ticket: Soporte.FuncionesSoporte['crear_ticket'];
      tickets_visibles: Soporte.FuncionesSoporte['tickets_visibles'];
      hilo_ticket: Soporte.FuncionesSoporte['hilo_ticket'];
      comentar_ticket: Soporte.FuncionesSoporte['comentar_ticket'];
      cambiar_ticket: Soporte.FuncionesSoporte['cambiar_ticket'];
      marcar_ticket_leido: Soporte.FuncionesSoporte['marcar_ticket_leido'];
      contar_soporte: Soporte.FuncionesSoporte['contar_soporte'];
      personas_soporte: Soporte.FuncionesSoporte['personas_soporte'];
      soporte_es_soporte: Soporte.FuncionesSoporte['soporte_es_soporte'];
      guardar_ajustes_soporte: Soporte.FuncionesSoporte['guardar_ajustes_soporte'];
      reintentar_aviso_soporte: Soporte.FuncionesSoporte['reintentar_aviso_soporte'];
      soporte_tomar_avisos: Soporte.FuncionesSoporte['soporte_tomar_avisos'];
      soporte_resultado_aviso: Soporte.FuncionesSoporte['soporte_resultado_aviso'];
      franq_rol: Franq.FuncionesFranq['franq_rol'];
      franq_dia_operacion: Franq.FuncionesFranq['franq_dia_operacion'];
      franq_responder: Franq.FuncionesFranq['franq_responder'];
      franq_corregir: Franq.FuncionesFranq['franq_corregir'];
      franq_firmar: Franq.FuncionesFranq['franq_firmar'];
      franq_incidencia: Franq.FuncionesFranq['franq_incidencia'];
      franq_barista_guardar: Franq.FuncionesFranq['franq_barista_guardar'];
      franq_avisos: Franq.FuncionesFranq['franq_avisos'];
      franq_recibir: Franq.FuncionesFranq['franq_recibir'];
      franq_factura_registrar: Franq.FuncionesFranq['franq_factura_registrar'];
      franq_registrar_entrada: Franq.FuncionesFranq['franq_registrar_entrada'];
      franq_proveedor_guardar: Franq.FuncionesFranq['franq_proveedor_guardar'];
      franq_proveedores_nombres: Franq.FuncionesFranq['franq_proveedores_nombres'];
      franq_compra_crear: Franq.FuncionesFranq['franq_compra_crear'];
      franq_compra_cancelar: Franq.FuncionesFranq['franq_compra_cancelar'];
      franq_compra_precio: Franq.FuncionesFranq['franq_compra_precio'];
      franq_recibir_compra: Franq.FuncionesFranq['franq_recibir_compra'];
      franq_entrada_directa: Franq.FuncionesFranq['franq_entrada_directa'];
      franq_compras_recepcion: Franq.FuncionesFranq['franq_compras_recepcion'];
      franq_traspaso_destinos: Franq.FuncionesFranq['franq_traspaso_destinos'];
      franq_traspaso_enviar: Franq.FuncionesFranq['franq_traspaso_enviar'];
      franq_traspaso_recibir: Franq.FuncionesFranq['franq_traspaso_recibir'];
      franq_traspaso_cancelar: Franq.FuncionesFranq['franq_traspaso_cancelar'];
      franq_traspaso_resolver: Franq.FuncionesFranq['franq_traspaso_resolver'];
      franq_sugerir_insumos: Franq.FuncionesFranq['franq_sugerir_insumos'];
      franq_insumo_guardar: Franq.FuncionesFranq['franq_insumo_guardar'];
      franq_insumo_costo_guardar: Franq.FuncionesFranq['franq_insumo_costo_guardar'];
      franq_contar: Franq.FuncionesFranq['franq_contar'];
      franq_conteo_estado: Franq.FuncionesFranq['franq_conteo_estado'];
      franq_arquear: Franq.FuncionesFranq['franq_arquear'];
      franq_arqueo_estado: Franq.FuncionesFranq['franq_arqueo_estado'];
      franq_gasto: Franq.FuncionesFranq['franq_gasto'];
      franq_gasto_anular: Franq.FuncionesFranq['franq_gasto_anular'];
      franq_caja_configurar: Franq.FuncionesFranq['franq_caja_configurar'];
      franq_gasto_fijo: Franq.FuncionesFranq['franq_gasto_fijo'];
      franq_ficha_recetas: Franq.FuncionesFranq['franq_ficha_recetas'];
      franq_nivel_servicio: Franq.FuncionesFranq['franq_nivel_servicio'];
      franq_roles_base: Franq.FuncionesFranq['franq_roles_base'];
      franq_posicion_guardar: Franq.FuncionesFranq['franq_posicion_guardar'];
      franq_turno_guardar: Franq.FuncionesFranq['franq_turno_guardar'];
      franq_asignar: Franq.FuncionesFranq['franq_asignar'];
      franq_copiar_semana: Franq.FuncionesFranq['franq_copiar_semana'];
      franq_registrar_merma: Franq.FuncionesFranq['franq_registrar_merma'];
      franq_cerrar_mermas: Franq.FuncionesFranq['franq_cerrar_mermas'];
      franq_tolerancia_guardar: Franq.FuncionesFranq['franq_tolerancia_guardar'];
      guardar_receta: { Args: { p_datos: Json }; Returns: Json };
      mcp_lectura_habilitada: { Args: Record<string, never>; Returns: boolean };
      reservar_consulta_chat: { Args: Record<string, never>; Returns: boolean };
      crm_mover_tienda: {
        Args: { p_tienda: string; p_etapa: string; p_posicion: number; p_version: number };
        Returns: Crm.Tienda;
      };
      crm_renumerar_etapa: { Args: { p_etapa: string }; Returns: number };
      crm_requisitos_de: {
        Args: { p_tipo: Crm.TipoCard; p_card: string; p_todas?: boolean };
        Returns: Crm.RequisitoCard[];
      };
      crm_avanzar: {
        Args: {
          p_tipo: Crm.TipoCard;
          p_card: string;
          p_destino: string;
          p_version: number;
          p_motivo?: string | null;
          p_nombre_sucursal?: string | null;
        };
        Returns: Json;
      };
      crm_cumplir: {
        Args: {
          p_tipo: Crm.TipoCard;
          p_card: string;
          p_requisito: string;
          p_valor?: string | null;
          p_fecha?: string | null;
          p_archivo?: string | null;
          p_nota?: string | null;
        };
        Returns: Crm.Cumplimiento;
      };
      crm_validar: { Args: { p_cumplimiento: string; p_nota?: string | null }; Returns: Crm.Cumplimiento };
      crm_revertir_requisito: {
        Args: { p_cumplimiento: string; p_motivo: string };
        Returns: Crm.Cumplimiento;
      };
      crm_liberar_candado: {
        Args: { p_tipo: Crm.TipoCard; p_card: string; p_motivo: string };
        Returns: Crm.Liberacion;
      };
      crm_crear_sucursal: {
        Args: { p_franquiciatario: string; p_nombre: string; p_ciudad?: string | null };
        Returns: string;
      };
      crm_cancelar_cascada: { Args: { p_franquiciatario: string; p_motivo: string }; Returns: number };
      crm_reasignar_vendedor: {
        Args: { p_franquiciatario: string; p_vendedor: string; p_motivo: string };
        Returns: undefined;
      };
      crm_registrar_descarga: { Args: { p_archivo: string }; Returns: undefined };
      crm_generar_avisos: { Args: { p_hoy?: string | null }; Returns: number };
      crm_atender_aviso: { Args: { p_aviso: string }; Returns: undefined };
      crm_es_head: { Args: Record<string, never>; Returns: boolean };
      crm_ve_sensibles: { Args: Record<string, never>; Returns: boolean };
      /** Migración 61: crm_v_candados completa en un jsonb (sin el tope de max_rows). */
      crm_candados_todos: { Args: Record<string, never>; Returns: Json };
      sucursales_puede_costeo: { Args: { p_company: number }; Returns: boolean };
      sucursales_datos_costeo: { Args: { p_company: number }; Returns: Json };
      sucursales_recetas_consumo: { Args: { p_company: number }; Returns: Json };
      sucursales_catalogo_pos: { Args: { p_company: number }; Returns: Json };
      sucursales_rappi_portal: {
        Args: { p_company: number; p_desde: string; p_hasta: string };
        Returns: Json;
      };
      /** Migración 89: Nivel de servicio de Rappi de todas las sucursales del usuario (Tablero de México). */
      sucursales_servicio_nacional: {
        Args: { p_companias: number[]; p_desde: string; p_hasta: string };
        Returns: Json;
      };
      /** Migración 147: días cerrados de una sucursal en un periodo de hasta un año. */
      sucursales_periodo: {
        Args: { p_company: number; p_desde: string; p_hasta: string; p_detalle?: boolean };
        Returns: Json;
      };
      /** Migración 144: venta por mes de un año, de las sucursales del usuario. */
      sucursales_tablero_meses: {
        Args: { p_companias: number[]; p_anio: number; p_hoy: string; p_corte: string };
        Returns: Json;
      };
      /** Migración 143: cierres en Rappi con su apertura, de las sucursales del usuario. */
      sucursales_rappi_cierres: {
        Args: { p_companias: number[]; p_desde: string };
        Returns: Json;
      };
      /** Migración 87: Nivel de servicio y Conectividad de Rappi de una sucursal. */
      sucursales_nivel_servicio: {
        Args: { p_company: number; p_desde: string; p_hasta: string };
        Returns: Json;
      };
      /** Migración 94 (docs/rappi-portal/09): Menú/Carta de Rappi de una sucursal. */
      sucursales_menu_rappi: {
        Args: { p_company: number };
        Returns: Json;
      };
      /** Migración 94: Menú/Carta de Rappi de todas las sucursales del usuario (Tablero de México). */
      sucursales_menu_nacional: {
        Args: { p_companias: number[] };
        Returns: Json;
      };
      sucursales_consumo_desglose: {
        Args: { p_mes: string; p_companias: number[]; p_insumo: string | null };
        Returns: Json;
      };
      sucursales_consumo_nacional: { Args: { p_mes: string; p_companias: number[] }; Returns: Json };
      sucursales_tablero_hoy: { Args: { p_companias: number[]; p_hoys: string[] }; Returns: Json };
      sucursales_tablero_periodo: {
        Args: { p_companias: number[]; p_desde: string; p_hasta: string };
        Returns: Json;
      };
      /** Migración 114: último día con venta de cada código por sucursal, origen y tipo (listas por sucursal). */
      costeo_precios_reales: {
        Args: { p_desde: string; p_hasta: string; p_companias?: number[] };
        Returns: Json;
      };
      bi_opciones: { Args: { p: Json }; Returns: Json };
      bi_tablero: { Args: { p: Json }; Returns: Json };
      /** Migración 76: kpis y cargas de un periodo, con recorte opcional por hora en el último día. */
      bi_kpis: { Args: { p: Json; p_hora_corte?: number | null }; Returns: Json };
      bi_tendencias: { Args: { p: Json }; Returns: Json };
      /** Migración 73: ventas de solo lectura para el MCP (clientes OAuth en mcp_ventas_clientes). */
      mcp_ventas_sucursales: { Args: Record<string, never>; Returns: Json };
      mcp_ventas_dias: {
        Args: { p_companias: number[]; p_desde: string; p_hasta: string; p_horas: boolean };
        Returns: Json;
      };
    };
    Enums: { unidad: Unidad };
    CompositeTypes: Record<string, never>;
  };
}
