import type { CosteoProducto, CosteoResumen } from './costeo';
import type { ResultadoConsumo } from './consumo';
import type { FiltroOrigen, Insight, ProductoResumen, Resumen } from './metricas';
import type { CoberturaMes, SinRecetaMes } from './consumo-mes';
import type { Origen } from './normalizar';
import type { IdRapido, SinBase } from './periodo-rapido';
import type { TableroHoy, TableroPeriodo } from './resumen';

/** Contratos JSON entre los route handlers de Sucursales y el navegador. Sin datos crudos del proveedor. */
export interface SucursalInfo {
  companyId: number;
  nombre: string;
  ciudad: string;
  moneda: string;
  zona: string;
  alcance: string;
  /** Rappi se suma a las ventas: llega por la API del POS (forma de pago RAPPI) o se lee del portal de Rappi. */
  rappi: boolean;
  /** Rappi se lee del portal de Partners (docs/rappi-portal): pedidos completos, se suman a Ventas, Costeo y Consumo. */
  rappiPortal: boolean;
  sonidoVenta: string | null;
}

export interface LecturaInfo {
  desde: string;
  hasta: string;
  /** epoch ms de la lectura al proveedor (puede venir de caché). */
  leidoEn: number;
  estado: 'completa' | 'parcial' | 'error';
  error: string | null;
  avisos: string[];
  totalDeclarado: number | null;
  pedidos: number;
}

export interface PedidoVista {
  id: number;
  fecha: string;
  hora: string;
  ventaCent: number;
  descuentoCent: number;
  origen: Origen;
  pago: string;
  /** Código de la API (CARTAO, DINHEIRO…), para el color de la etiqueta. */
  metodo: string;
  /** Orden en Rappi (validada en el servidor); null fuera de Rappi o si la API no la trae. */
  numeroPedidoRappi: string | null;
  lineas: {
    codigo: string;
    nombre: string;
    importeCent: number;
    descuentoPct: number;
    customs: { codigo: string; nombre: string; importeCent: number; descuentoPct: number }[];
  }[];
}

export interface Conciliacion {
  ventaCent: number;
  productosCent: number;
  diferenciaCent: number;
  pedidosNoCuadran: number;
  /** Todas las diferencias son de ±1 centavo por pedido (redondeo del proveedor). */
  soloRedondeo: boolean;
  /** Pedidos Rappi sin número de orden válido: detecta si el proveedor cambia el contenido de refundId. */
  rappiSinNumeroOrden: number;
}

export interface RespuestaVivo {
  sucursal: SucursalInfo;
  origen: FiltroOrigen;
  /** Instante de corte común a KPIs, curva e insights: segundo local inclusivo. */
  corte: {
    fecha: string;
    segundo: number;
    hora: string;
    generadoEn: number;
    /** Día pasado leído completo (corte 23:59:59): sin ritmo ni «hace N min». */
    cerrado: boolean;
  };
  base: { fecha: string; dia: string };
  lecturas: { hoy: LecturaInfo; base: LecturaInfo };
  kpis: Resumen;
  kpisBase: Resumen | null;
  comparativo: { venta: number | null; pedidos: number | null; ticket: number | null } | null;
  /** Venta acumulada por hora: hoy hasta la hora del corte (null después); base el día completo. */
  curva: { hoy: (number | null)[]; base: number[] | null };
  /** Pedidos y venta por hora: hoy hasta el corte; base el día completo (null si la base no es completa). */
  porHora: {
    hoy: { pedidos: number; ventaCent: number }[];
    base: { pedidos: number; ventaCent: number }[] | null;
  };
  /** Desglose del conjunto de hoy por origen (siempre sobre todos los orígenes). */
  origenes: { origen: Origen; pedidos: number; ventaCent: number; participacion: number | null }[];
  ritmo: { ultimos15: number; ultimos60: number };
  ultimoPedido: { hora: string; haceSeg: number } | null;
  posterioresAlCorte: number;
  productosTop: ProductoResumen[];
  ultimosPedidos: PedidoVista[];
  pagos: {
    metodo: string;
    etiqueta: string;
    pedidos: number;
    ventaCent: number;
    participacion: number | null;
  }[];
  insights: Insight[];
  conciliacion: Conciliacion;
}

/** Ventas · En vivo en modo Rango: un periodo de días (hasta 62) contra el periodo anterior del mismo largo. */
export interface RespuestaRango {
  sucursal: SucursalInfo;
  origen: FiltroOrigen;
  periodo: { desde: string; hasta: string; dias: number; incluyeHoy: boolean };
  /** Los mismos días justo antes del periodo. */
  base: { desde: string; hasta: string };
  generadoEn: number;
  lecturas: { periodo: LecturaInfo; base: LecturaInfo };
  kpis: Resumen;
  kpisBase: Resumen | null;
  comparativo: { venta: number | null; pedidos: number | null; ticket: number | null } | null;
  /** Un renglón por día del periodo; `base` es el día en la misma posición del periodo anterior (null sin lectura). */
  porDia: {
    fecha: string;
    pedidos: number;
    ventaCent: number;
    base: { fecha: string; pedidos: number; ventaCent: number } | null;
    /** Día que no se pudo leer (sus ceros no son venta cero) o leído a medias: no se compara. */
    incompleto?: 'sin-lectura' | 'parcial';
  }[];
  /** Pedidos y venta por hora sumados en todo el periodo (base null si su lectura no es completa). */
  porHora: {
    periodo: { pedidos: number; ventaCent: number }[];
    base: { pedidos: number; ventaCent: number }[] | null;
  };
  origenes: RespuestaVivo['origenes'];
  productosTop: ProductoResumen[];
  pagos: RespuestaVivo['pagos'];
  conciliacion: Conciliacion;
  /**
   * Solo en Esta semana, Este mes, Mes anterior y Este año (periodo-rapido-servidor.ts): los días cerrados salen de la
   * base, que no guarda pedidos con descuento, promociones que paga Rappi, tamaños ni personalizaciones.
   */
  rapido?: {
    id: IdRapido;
    /** Por qué no hay con qué comparar; null si sí hay. */
    sinBase: SinBase | null;
    /** Días del periodo que entran en el cambio (%). */
    comparable: { desde: string; hasta: string } | null;
    /**
     * Último día cuyo Rappi viene de Zoho Analytics, que no trae descuentos: con él, los descuentos del periodo no se
     * muestran. null si todo es del portal o el filtro de origen no incluye Rappi.
     */
    rappiZohoHasta: string | null;
    /** Lo mismo para el periodo con el que se compara. */
    baseSinDescuentos: boolean;
    /** Solo en Este año. `base`: los mismos días cerrados del año anterior. */
    porMes:
      | {
          mes: string;
          pedidos: number;
          ventaCent: number;
          /** Días del mes que no se pudieron leer: no suman y dejan al mes sin base. */
          sinLeer: number;
          /** No se leyó ningún día del mes: sus ceros no son venta cero. */
          sinLectura: boolean;
          base: { desde: string; hasta: string; pedidos: number; ventaCent: number } | null;
        }[]
      | null;
  };
}

export interface RespuestaProductos {
  sucursal: SucursalInfo;
  origen: FiltroOrigen;
  lectura: LecturaInfo;
  totales: Resumen;
  productos: ProductoResumen[];
  personalizaciones: { nombre: string; veces: number; importeCent: number }[];
  conciliacion: Conciliacion;
}

/** Sección Costeo: solo para quien puede ver costos (la API responde 403 a los demás). */
export interface RespuestaCosteo {
  sucursal: SucursalInfo;
  origen: FiltroOrigen;
  lectura: LecturaInfo;
  totales: Resumen;
  /** Cobertura y costeo con el costo ACTUAL de Costeo. */
  costeo: CosteoResumen;
  productos: (Pick<
    ProductoResumen,
    'clave' | 'codigo' | 'nombre' | 'sinCodigo' | 'importeCent' | 'lineas' | 'participacion'
  > & { costeo: CosteoProducto | null })[];
}

/** Sección Consumo: consumo teórico según receta, solo cantidades. */
export interface RespuestaConsumo extends ResultadoConsumo {
  sucursal: SucursalInfo;
  origen: FiltroOrigen;
  lectura: LecturaInfo;
  /** Cuándo se leyeron las recetas (ISO). */
  recetasLeidasEn: string;
}

export interface RespuestaPedidos {
  sucursal: SucursalInfo;
  origen: FiltroOrigen;
  pago: string | null;
  lectura: LecturaInfo;
  total: number;
  pagina: number;
  paginas: number;
  porPagina: number;
  pedidos: PedidoVista[];
  metodos: { metodo: string; etiqueta: string }[];
}

export interface RespuestaError {
  error: string;
}

export interface SemanaTendencia {
  desde: string;
  hasta: string;
  lectura: LecturaInfo;
  /** null si la lectura de la semana no está completa (nunca se presenta como dato definitivo). */
  kpis: Resumen | null;
  pagos: {
    metodo: string;
    etiqueta: string;
    pedidos: number;
    ventaCent: number;
    participacion: number | null;
  }[];
  origenes: { origen: Origen; pedidos: number; ventaCent: number; participacion: number | null }[];
  /** Venta contra la semana anterior; null sin base comparable o con alguna lectura incompleta. */
  variacionVenta: number | null;
}

export interface RespuestaTendencias {
  sucursal: SucursalInfo;
  origen: FiltroOrigen;
  semanas: SemanaTendencia[];
  semanasCompletas: number;
  /** Totales solo de semanas completas. */
  totales: Resumen;
  /**
   * Pedidos promedio por día (lunes = 0) y hora sobre las semanas completas.
   * null si no hay ninguna semana completa (sin datos); 0 = la tienda no tuvo pedidos en esa celda.
   */
  mapa: (number | null)[][];
  conciliacion: Conciliacion;
}

/** Tablero de México (docs/sucursales/16): totales del corte de las sucursales del usuario, separados por origen. */
export interface TableroMexico {
  generadoEn: string;
  semanas: number;
  /**
   * `vivo` (por omisión): hoy. `dia`: un día cerrado (`fecha`), en `hoy` con la misma forma. `rango`: días que pueden
   * llegar a hoy; en `hoy` va cada sucursal con su total del rango y, para el cambio, el de sus días cerrados y el de
   * otros tantos días justo antes (`armarRango`).
   */
  modo?: 'vivo' | 'dia' | 'rango';
  fecha?: string;
  rango?: {
    desde: string;
    hasta: string;
    previoDesde: string;
    previoHasta: string;
    dias: TableroPeriodo['dias'];
    diasPrevio: TableroPeriodo['dias'];
    productos: TableroPeriodo['productos'];
    diasLeidos: number;
    incompletos: number;
    /** Días cerrados del rango: el cambio compara solo esos. Sin el campo (respuestas viejas), todos. */
    cerrados?: number;
    /** Primer día del rango que todavía no cierra (hoy): de ahí al final, sin cambio. */
    enCurso?: string | null;
    /**
     * Venta diaria de las sucursales que aún no abrían la semana anterior: hasta el día `hasta` se restan de los dos
     * lados del cambio de cada barra. Sin el campo, todas se comparan.
     */
    sinBase?: { hasta: string; dias: TableroPeriodo['dias'] }[];
  };
  hoy: TableroHoy;
  /** Las últimas 4, 8 o 12 semanas completas: no cambia con el día o el rango. */
  periodo: TableroPeriodo;
}

/** Consumo nacional de ingredientes por mes (docs/sucursales/17), separado por origen. */
export interface SucursalConsumoMes {
  companyId: number;
  nombre: string;
  ciudad: string;
  completa: boolean;
  calculadoEn: string;
  recetasLeidasEn: string;
  cobertura: Partial<Record<Origen, CoberturaMes>>;
  sinReceta: Partial<Record<Origen, SinRecetaMes[]>>;
}
export interface InsumoNacional {
  insumoId: string;
  insumo: string;
  unidad: string;
  categoria: string;
  presentacion: number | null;
  porOrigen: Partial<Record<Origen, number>>;
  /** Mes anterior de las sucursales que tienen AMBOS meses, y el mes actual de ese mismo conjunto (el cambio sale de estos dos). */
  anterior: Partial<Record<Origen, number>>;
  actualComun: Partial<Record<Origen, number>>;
}
export interface ConsumoNacional {
  generadoEn: string;
  mes: string | null;
  meses: string[];
  sucursales: SucursalConsumoMes[];
  insumos: InsumoNacional[];
  /** Cuántas sucursales tienen el mes activo Y el anterior calculados: el conjunto del cambio (0 = sin comparación). */
  sucursalesAnterior: number;
  /** Cuántas sucursales configuradas tiene el usuario: el denominador de las que ya se calcularon. */
  sucursalesEsperadas: number;
  /**
   * Solo con rango de fechas (tablero de ciudad, migración 128): el periodo, desde cuándo hay consumo por día y cuántos
   * días tiene cada sucursal. El periodo anterior es el de la misma duración justo antes.
   */
  rango?: { desde: string; hasta: string; primerDia: string | null; dias: Record<number, number> };
  /** Solo con rango: el desglose por sucursal ya viene en la respuesta (el mapa y la tabla no hacen otra lectura). */
  desglose?: DesgloseConsumo['filas'];
}
export interface DesgloseConsumo {
  mes: string;
  filas: { companyId: number; insumoId: string; origen: Origen; cantidad: number }[];
}
