// Aviso de Envíos: recepciones de sucursales que no quedaron reflejadas en Zoho (cola com_zoho_entregas, migración 124).

export interface FilaEntregaZoho {
  id: number;
  folio: string | null;
  fecha: string;
  estado: 'pendiente' | 'hecho' | 'sin_cambios' | 'omitido' | 'error';
  intentos: number;
  salesorder_number: string | null;
  motivo: string | null;
  error: string | null;
}

export interface AvisoEntrega {
  id: number;
  folio: string;
  ov: string | null;
  fecha: string;
  texto: string;
  tono: 'error' | 'reintento';
}

/** Días hacia atrás que se leen para el aviso. */
export const DIAS_AVISO_ENTREGAS = 14;
/** Omisiones que no piden a nadie hacer algo (los pedidos sin número de Shopify no tienen OV en Zoho). */
const OMISION_NORMAL = /no tiene número de Shopify/i;

/**
 * Lo que alguien de Comercializadora debe capturar a mano en Zoho: errores que agotaron los reintentos, omisiones que
 * hay que revisar (OV de otro cliente, duplicada, anulada…) y pendientes que ya fallaron al menos una vez.
 */
export function avisosEntregas(filas: FilaEntregaZoho[]): AvisoEntrega[] {
  return filas
    .filter(
      (f) =>
        f.estado === 'error' ||
        (f.estado === 'omitido' && !OMISION_NORMAL.test(f.motivo ?? '')) ||
        (f.estado === 'pendiente' && f.intentos > 0),
    )
    .map((f) => ({
      id: f.id,
      folio: f.folio ?? 'Sin folio',
      ov: f.salesorder_number,
      fecha: f.fecha,
      texto:
        f.estado === 'pendiente'
          ? `Se reintentará (${f.intentos} ${f.intentos === 1 ? 'intento' : 'intentos'}): ${f.error ?? 'Zoho no respondió.'}`
          : (f.error ?? f.motivo ?? 'No se pudo reflejar en Zoho.'),
      tono: f.estado === 'pendiente' ? ('reintento' as const) : ('error' as const),
    }));
}
