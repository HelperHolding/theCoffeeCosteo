export interface ArticuloCatalogo {
  sku: string;
  nombre: string | null;
  zoho_stock: number | null;
  zoho_stock_fisico: number | null;
  /** Disponible para la venta de Zoho: contable menos lo comprometido en OV (opcional: no todas las consultas lo leen). */
  zoho_disponible_venta?: number | null;
  zoho_sync_at: string | null;
  saldo_cedis: number | null;
  saldo_yulius: number | null;
  costo_unitario: number | null;
  zoho_vendor_id: string | null;
  zoho_vendor_name: string | null;
  estatus?: string | null;
  /** Estatus tal como lo trae Zoho en el último sync (manda sobre `estatus`); null si Zoho no lo manda. */
  zoho_estatus?: string | null;
  /** Lead time de Zoho en días (para estimar la llegada de lo en camino); opcional. */
  zoho_lead_time?: number | null;
  /** Marca («Modelo de negocio» de Zoho: The Coffee, Dodo…) para el filtro de marca; opcional. */
  modelo_negocio?: string | null;
}
export interface CompraProyectada {
  sku: string;
  fecha_oc: string;
  cantidad: number;
  monto: number;
  adelanto_cierre?: boolean;
  cierre_tarde?: boolean;
  adelanto_minimo?: boolean;
  bajo_minimo?: boolean;
  cierre_id?: number | null;
}
export interface LineaOcZoho {
  sku: string;
  status: string | null;
  cantidad: number | null;
  cantidad_recibida: number | null;
  /** Lo facturado de la línea en Zoho (quantity_billed); opcional porque no todas las consultas lo leen. */
  cantidad_facturada?: number | null;
  /** Folio de la OC en Zoho (COM-OC-…); opcional porque no todas las consultas lo leen. */
  po_number?: string | null;
  /** Para la llegada de lo en camino; opcionales porque no todas las consultas los leen. */
  zoho_po_id?: string | null;
  fecha_oc?: string | null;
  fecha_entrega?: string | null;
}
export interface MinMax {
  sku: string;
  venta_diaria: number | null;
  /** Lead time teórico (días) con el que se calculó el mín/máx: Zoho, si no com_lead_times, si no el de Configuración. */
  lead_time?: number | null;
  /** Piezas reservadas para kits de aperturas dentro de la ventana del mínimo (LT + seguridad). */
  kits_min?: number | null;
}
export interface ResumenProyeccion {
  calculado_at?: string;
  sinCosto?: string[];
  sinProveedor?: string[];
  /** Artículos que parecen kit, con venta y sin componentes capturados (com_kit_componentes). */
  kitsSinComposicion?: string[];
  cierres?: { id: number; u: string | null; ini: string; fin: string; monto_adelanto?: number }[];
  filas?: number;
}
