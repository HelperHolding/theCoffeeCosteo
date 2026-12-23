/**
 * Vista del franquiciatario con varias sucursales (Guadalajara, 2026-12-11): panel de inicio, «Mis sucursales»
 * (rendimiento y qué revisar) y la comparativa. Tipos sin dependencias de servidor: los usan las páginas, los
 * componentes y el arnés visual.
 */
import type { Origen } from '../../sucursales/normalizar';

export type ClavePeriodo = 'mes' | '7d' | '30d';

export const PERIODOS: Record<ClavePeriodo, string> = {
  mes: 'Mes en curso',
  '7d': 'Últimos 7 días',
  '30d': 'Últimos 30 días',
};

export interface Periodo {
  clave: ClavePeriodo;
  /** Días cerrados (hasta ayer): así se compara completo contra completo. */
  desde: string;
  hasta: string;
  /** Mismo número de días justo antes (en «mes», los mismos días del mes anterior). */
  anteriorDesde: string;
  anteriorHasta: string;
  /** «1–10 dic», para rotular. */
  etiqueta: string;
}

/**
 * Umbrales de los avisos (propuesta 2026-12-11; Carlos los ajusta aquí). Las tasas van de 0 a 1.
 * - metaRitmo: la venta del mes contra la meta acumulada a ayer; abajo de esto, «meta en riesgo».
 * - disponibilidad: Rappi abierto (portal) en el periodo; abajo, aviso alto.
 * - cocina / reclamos: % de pedidos Rappi con cocina demorada y reclamos por pedido finalizado.
 * - margen: margen bruto del mes (costeo con precios de la sucursal).
 * - diasBajoMeta: días seguidos (cerrados) abajo de la meta diaria.
 */
export const UMBRALES = {
  metaRitmo: 0.9,
  disponibilidad: 0.9,
  cocina: 0.15,
  reclamos: 0.03,
  margen: 0.6,
  diasBajoMeta: 3,
  /** Días hacia atrás para decir que una sucursal «usa la plataforma» (checklist o conteo). */
  diasPlataforma: 14,
} as const;

export type Tono = 'bad' | 'warn' | 'ok' | 'neutro';

export interface Insignia {
  tono: Tono;
  texto: string;
}

export interface SucursalBase {
  companyId: number;
  nombre: string;
  ubicacion: string | null;
}

/** Tarjeta del panel de inicio. */
export interface TarjetaPanel extends SucursalBase {
  /** null = el corte aún no lee el día (no es venta cero). */
  ventaHoyCent: number | null;
  /** Contra el mismo día de la semana pasada al mismo tramo; null sin base. */
  cambioHoy: number | null;
  ventaMesCent: number;
  metaMesCent: number | null;
  /** Venta del mes ÷ meta del mes. */
  avanceMes: number | null;
  /** Venta a ayer ÷ meta acumulada a ayer (null el día 1 o sin meta). */
  ritmo: number | null;
  /** Meta acumulada a ayer ÷ meta del mes: dónde debería ir la barra del mes. */
  esperadoMes: number | null;
  /** Venta de los últimos 14 días cerrados (centavos), del más viejo al más nuevo. */
  serie: number[];
  /** Los mismos 14 días con su meta diaria (null sin meta), para la gráfica de columnas. */
  dias: DiaSerie[];
  /** Promedio diario de esos 14 días (solo días con venta) y días que llegaron a su meta. */
  promedio14Cent: number | null;
  diasEnMeta: number;
  diasConMeta: number;
  /** Canales del mes (0–1). */
  mezclaMes: Partial<Record<Origen, number>>;
  pedidosMes: number;
  ticketMesCent: number | null;
  /** Checklist y conteo (null si no usa la plataforma). */
  operacion: OperacionTarjeta | null;
  /** Rappi, últimos 7 días cerrados (null sin tienda). */
  rappi7: {
    pedidos: number;
    disponibilidad: number | null;
    cocina: number | null;
    reclamos: number | null;
  } | null;
  insignias: Insignia[];
  usaPlataforma: boolean;
  /** Para ordenar: más alto = más urgente. */
  urgencia: number;
}

export interface DiaSerie {
  fecha: string;
  ventaCent: number;
  metaCent: number | null;
}

export interface SeccionHoy {
  clave: string;
  nombre: string;
  hechos: number;
  total: number;
  /** «No» vigentes y rondas atrasadas. */
  noes: number;
  atrasos: number;
}

export interface OperacionTarjeta {
  /** Día de operación en curso: avance (0–1), avisos («No» + incidencias) y fases. null = aún no empieza. */
  hoy: { avance: number; avisos: number; secciones: SeccionHoy[] } | null;
  /** Últimos 7 días de operación cerrados, del más viejo al más nuevo (avance 0–1; null = sin checklist). */
  semana: { dia: string; avance: number | null }[];
  ultimoConteo: string | null;
  conteoAyer: boolean;
}

export interface Panel {
  hoy: string;
  /** Hora local del corte de venta más común de hoy (segundos), para «al corte de las 13:40». */
  corteSegundo: number | null;
  ventaHoyCent: number;
  /** Lo mismo pero solo de las que tienen base de la semana pasada (para el cambio). */
  cambioHoy: number | null;
  ventaMesCent: number;
  metaMesCent: number | null;
  avanceMes: number | null;
  ritmo: number | null;
  esperadoMes: number | null;
  alertas: number;
  sinPlataforma: number;
  tarjetas: TarjetaPanel[];
}

export type Severidad = 'alta' | 'media' | 'info';

export interface Hallazgo {
  id: string;
  severidad: Severidad;
  titulo: string;
  detalle: string;
  /** Cada sucursal con su enlace para atenderlo (la sucursal o la sección). */
  sucursales: (SucursalBase & { href: string; dato?: string })[];
  fuente: string;
}

/** Fila por sucursal del periodo (tabla de rendimiento y base de la comparativa). */
export interface FilaRendimiento extends SucursalBase {
  ventaCent: number;
  ventaAnteriorCent: number;
  /** (venta − anterior) ÷ anterior; null sin venta anterior o si aún no abría al empezar el periodo anterior. */
  crecimiento: number | null;
  pedidos: number;
  ticketCent: number | null;
  /** Participación por origen (0–1), solo los que tuvieron venta. */
  mezcla: Partial<Record<Origen, number>>;
  /** Venta y pedidos de Rappi del periodo (portal: tienda normal + Turbo, venta neta). */
  ventaRappiCent: number;
  pedidosRappi: number;
  /** Meta del periodo (Σ metas diarias) y su cumplimiento. */
  metaCent: number | null;
  cumplimiento: number | null;
  /** Margen bruto del mes del periodo (costeo mensual). */
  margen: number | null;
  rappi: {
    pedidos: number;
    disponibilidad: number | null;
    cocina: number | null;
    reclamos: number | null;
    rechazos: number | null;
    /** Minutos de espera del repartidor (ponderado por finalizados). */
    espera: number | null;
    apagados: number | null;
  } | null;
  usaPlataforma: boolean;
  /** Avance promedio del checklist por día del periodo; día sin checklist = 0 (solo las que usan la plataforma). */
  checklist: number | null;
  /** Días del periodo con conteo registrado ÷ días del periodo (solo las que usan la plataforma). */
  conteos: number | null;
  /** Cada día del periodo: venta y meta (para la tendencia y el mapa de calor). */
  diario: DiaSerie[];
}

export interface Rendimiento {
  periodo: Periodo;
  filas: FilaRendimiento[];
  /** `crecimiento` suma solo las que ya habían abierto al empezar el periodo anterior; `sinBase`, cuántas no. */
  total: Omit<FilaRendimiento, keyof SucursalBase | 'rappi' | 'usaPlataforma' | 'checklist' | 'conteos'> & {
    sinBase: number;
  };
  hallazgos: Hallazgo[];
}

export interface FilaRanking extends SucursalBase {
  valor: number;
  /** Texto del valor ya formateado («$123,400», «4.2 %»). */
  texto: string;
  detalle?: string;
  /** Clave de desempate del ranking (si tiene): dos filas solo empatan si coinciden valor y desempate. */
  desempate?: number;
}

export interface Ranking {
  id: string;
  titulo: string;
  criterio: string;
  fuente: string;
  /** «mayor» = gana el valor más alto. */
  orden: 'mayor' | 'menor';
  filas: FilaRanking[];
  /** Todas las que tienen datos, en orden (la matriz de la comparativa usa el lugar de cada una). */
  todas: FilaRanking[];
  conDatos: number;
  total: number;
  /** Las que no entran por no tener datos (nombres), para decirlo una vez. */
  sinDatos: string[];
  /** Cómo se dice «con datos» y «sin datos» cuando lo que falta es otra cosa (la base para comparar). */
  textos?: { con: string; sin: string };
  aviso?: string;
}

export interface Comparativa {
  periodo: Periodo;
  rankings: Ranking[];
  /** Filas del periodo (para la gráfica de venta contra crecimiento). */
  filas: FilaRendimiento[];
  /** Puntaje general: promedio del percentil en cada ranking donde tiene datos (0–1, 1 = la mejor). */
  general: (SucursalBase & { puntaje: number; rankings: number; primeros: number })[];
}
