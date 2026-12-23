// Contrato del Help Desk (migración 104). Filas de tablas y firmas de funciones que usa la app.
export type TipoTicket = 'problema' | 'mejora';
export type EstadoTicket = 'nuevo' | 'en_revision' | 'en_progreso' | 'resuelto' | 'descartado';
export type Prioridad = 'alta' | 'media' | 'baja';
export type Marca = 'holding' | 'thecoffee';
export type EstadoAviso = 'pendiente' | 'enviando' | 'enviado' | 'fallido';

/** Fila de tickets_visibles(). */
export interface Ticket {
  id: string;
  numero: number;
  tipo: TipoTicket;
  estado: EstadoTicket;
  /** null para quien no es soporte: la base no se la devuelve. */
  prioridad: Prioridad | null;
  titulo: string;
  descripcion: string;
  seccion: string;
  ruta_origen: string | null;
  bloquea: boolean;
  captura: string | null;
  creado_por: string;
  creador: string;
  rol_creador: string;
  marca: Marca;
  company_id: number | null;
  responsable: string | null;
  responsable_nombre: string | null;
  revision: number;
  creado_en: string;
  actualizado_en: string;
  cerrado_en: string | null;
  sin_leer: boolean;
}

/** Fila de hilo_ticket(): comentario o cambio. */
export interface EntradaHilo {
  tipo: 'comentario' | 'cambio';
  autor: string | null;
  es_soporte: boolean | null;
  interna: boolean;
  texto: string | null;
  campo: string | null;
  antes: string | null;
  despues: string | null;
  fecha: string;
}

/** Fila de soporte_tomar_avisos(): datos para armar el correo. */
export interface AvisoTomado {
  aviso_id: string;
  para: string;
  evento: 'nuevo' | 'comentario';
  numero: number;
  tipo: TipoTicket;
  titulo: string;
  descripcion: string;
  seccion: string;
  prioridad: Prioridad;
  marca: Marca;
  company_id: number | null;
  creador: string;
  rol_creador: string;
  con_captura: boolean;
  comentario: string | null;
  autor_comentario: string | null;
}

export interface SoporteAjustes {
  id: boolean;
  responsable_default: string | null;
  correos: string[];
  avisar_nuevos: boolean;
  avisar_comentarios: boolean;
  actualizado_en: string;
}

export interface SoporteAviso {
  id: string;
  ticket_id: string;
  evento: 'nuevo' | 'comentario';
  comentario_id: number | null;
  para: string;
  estado: EstadoAviso;
  intentos: number;
  ultimo_error: string | null;
  creado_en: string;
  tomado_en: string | null;
  enviado_en: string | null;
}

export interface SoporteTicketFila {
  id: string;
  numero: number;
  estado: EstadoTicket;
}

type Vacio = Record<string, never>;
export interface FuncionesSoporte {
  crear_ticket: { Args: { p_datos: Record<string, string | number | boolean | null> }; Returns: number };
  tickets_visibles: { Args: { p_numero?: number | null }; Returns: Ticket[] };
  hilo_ticket: { Args: { p_numero: number }; Returns: EntradaHilo[] };
  comentar_ticket: { Args: { p_numero: number; p_texto: string; p_interna?: boolean }; Returns: undefined };
  cambiar_ticket: {
    Args: { p_numero: number; p_revision: number; p_datos: Record<string, string> };
    Returns: undefined;
  };
  marcar_ticket_leido: { Args: { p_numero: number }; Returns: undefined };
  contar_soporte: { Args: Vacio; Returns: { pendientes: number; urgente: boolean }[] };
  personas_soporte: { Args: Vacio; Returns: { id: string; nombre: string }[] };
  soporte_es_soporte: { Args: Vacio; Returns: boolean };
  guardar_ajustes_soporte: {
    Args: {
      p_responsable: string | null;
      p_correos: string[];
      p_avisar_nuevos: boolean;
      p_avisar_comentarios: boolean;
    };
    Returns: undefined;
  };
  reintentar_aviso_soporte: { Args: { p_aviso: string }; Returns: undefined };
  soporte_tomar_avisos: { Args: { p_lote: number }; Returns: AvisoTomado[] };
  soporte_resultado_aviso: {
    Args: { p_aviso: string; p_ok: boolean; p_error: string | null };
    Returns: undefined;
  };
}
