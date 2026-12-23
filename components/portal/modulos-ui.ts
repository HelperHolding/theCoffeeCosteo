import {
  Activity,
  BarChart3,
  Calculator,
  LifeBuoy,
  ClipboardCheck,
  ShoppingCart,
  Store,
  Users,
  type LucideIcon,
} from 'lucide-react';
import type { IdModulo } from '@/lib/portal/modulos';

/**
 * Presentación de cada módulo (un solo lugar para la navegación, la paleta y el dashboard de Inicio): ícono y color de
 * acento. Los colores son tokens del tema (globals.css, con variante oscura); las clases van completas para Tailwind.
 */
export interface EstiloModulo {
  icono: LucideIcon;
  /** Texto e ícono en el color del módulo. */
  texto: string;
  /** Fondo sólido (marca, barras). */
  marca: string;
  /** Fondo suave. */
  suave: string;
  /** Borde con transparencia. */
  borde: string;
  /** Color del módulo como valor CSS (la luz de las tarjetas de Inicio, inicio.css). */
  tono: string;
}

export const ESTILO_MODULO: Record<IdModulo, EstiloModulo> = {
  costeo: {
    icono: Calculator,
    texto: 'text-apertura',
    marca: 'bg-apertura',
    suave: 'bg-apertura-soft',
    borde: 'border-apertura/35',
    tono: 'var(--color-apertura)',
  },
  crm: {
    icono: Store,
    texto: 'text-cambio',
    marca: 'bg-cambio',
    suave: 'bg-cambio-soft',
    borde: 'border-cambio/35',
    tono: 'var(--color-cambio)',
  },
  sucursales: {
    icono: Activity,
    texto: 'text-ventas',
    marca: 'bg-ventas',
    suave: 'bg-ventas-soft',
    borde: 'border-ventas/35',
    tono: 'var(--color-ventas)',
  },
  bi: {
    icono: BarChart3,
    texto: 'text-cierre',
    marca: 'bg-cierre',
    suave: 'bg-cierre-soft',
    borde: 'border-cierre/35',
    tono: 'var(--color-cierre)',
  },
  comercializadora: {
    icono: ShoppingCart,
    texto: 'text-pedidos',
    marca: 'bg-pedidos',
    suave: 'bg-pedidos-soft',
    borde: 'border-pedidos/35',
    tono: 'var(--color-pedidos)',
  },
  franquiciatarios: {
    icono: ClipboardCheck,
    texto: 'text-tira',
    marca: 'bg-tira',
    suave: 'bg-tira-soft',
    borde: 'border-tira/35',
    tono: 'var(--color-tira)',
  },
  rh: {
    icono: Users,
    texto: 'text-durante',
    marca: 'bg-durante',
    suave: 'bg-durante-soft',
    borde: 'border-durante/35',
    tono: 'var(--color-durante)',
  },
};

/** Help Desk («Ayuda»): no es un módulo de perfil_modulos, lo ven todos; su propio tono. */
export const ESTILO_SOPORTE: EstiloModulo = {
  icono: LifeBuoy,
  texto: 'text-incidencia',
  marca: 'bg-incidencia',
  suave: 'bg-incidencia-soft',
  borde: 'border-incidencia/35',
  tono: 'var(--color-incidencia)',
};
