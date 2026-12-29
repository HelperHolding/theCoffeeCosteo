/** Datos leídos de Zoho Books ya mapeados (spec §3). Fechas en ISO YYYY-MM-DD; '' si Zoho no la trae. */
export type Factura = {
  numero: string; ov: string; fecha: string; vence: string; cliente: string;
  sucursal: string; tipoEnvio: string; total: number; saldo: number; estado: string;
};
/** Un paquete de una OV; `envio` = shipment_date o '' si no ha salido. */
export type Paquete = { ov: string; fecha: string; envio: string; /** package_id de Zoho (para leer sus líneas). */ id?: string };
export type Ov = {
  id: string; numero: string; fecha: string; cliente: string; sucursal: string; tipoEnvio: string;
  incidencia: string; resolucion: string; estado: string; estadoEnvio: string;
};
export type NotaCredito = {
  numero: string; fecha: string; cliente: string; sucursal: string; total: number; estado: string; descripcion: string;
};
export type Seccion<T> = { ok: true; datos: T } | { ok: false; error: string };
/** Línea de una OV leída del detalle de Zoho. enviado = max(empacado, enviado). */
export type LineaOv = { sku: string; nombre: string; pedido: number; enviado: number; precio: number };
/** OV con incidencia de stock que cuenta en la semana; lineas = solo las que salieron cortas. fecha = primer envío o, sin envío, fecha de la OV. */
export type FaltanteOv = {
  ov: string; sucursal: string; cliente: string; fecha: string; descripcion: string;
  /** false: no se pudo leer el detalle en Zoho (no es lo mismo que «sin diferencia»). */
  leido: boolean;
  lineas: LineaOv[];
};
/** Un envío con su guía de paquetería. Fechas por día; '' si Zoho no la trae. */
export type Guia = {
  /** Número de guía o, si Zoho no lo trae, el id del envío. */
  guia: string; paqueteria: string;
  /** «Entrega estimada»: la fecha que promete la paquetería. */
  estimada: string;
  /** «Entregado el»: la fecha real. */
  entregado: string; cancelada: boolean;
};
