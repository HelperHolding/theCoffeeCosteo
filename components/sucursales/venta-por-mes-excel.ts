import { pct, pesos, type Fila, type Filtro, type Hoja } from '@/lib/reportes/excel';
import { etiquetaOrigen, type FiltroOrigen } from '@/lib/sucursales/metricas';
import { GRUPOS, type CalculoMeses, type TableroMeses } from '@/lib/sucursales/tablero-meses';
import { ORIGENES } from './graficas-mexico';

const DIAS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];

export function filtrosMeses(d: TableroMeses, origen: FiltroOrigen): Filtro[] {
  return [
    ['Año', String(d.anio)],
    ['Origen', origen === 'todos' ? 'Todo' : etiquetaOrigen[origen]],
    ['Último día cerrado', d.corte],
  ];
}

/** Hojas del Excel de «Por mes»: todas las vistas, también las que no están en pantalla. */
export function hojasMeses(v: CalculoMeses): Hoja[] {
  const hojas: Hoja[] = [
    {
      nombre: 'Por mes',
      filas: v.meses.map((m) => ({
        Mes: m.mes,
        'En curso': m.abierto ? 'Sí' : 'No',
        'Venta (MXN)': pesos(m.venta),
        ...Object.fromEntries(
          ORIGENES.map((o) => [
            `Venta ${o === 'app' ? 'App' : etiquetaOrigen[o]} (MXN)`,
            pesos(m.por[o] ?? 0),
          ]),
        ),
        'Cambio vs mes anterior (%)': pct(m.cambio?.venta),
        'Cambio vs año pasado (%)': pct(m.cambioAnio?.venta),
        Pedidos: m.pedidos,
        'Ticket promedio (MXN)': pesos(m.ticket),
        'Meta (MXN)': pesos(m.meta?.venta),
        'Venta de sucursales con meta (MXN)': pesos(m.meta?.comparada),
        'Avance de meta (%)': pct(m.meta?.avance),
        'Sucursales con venta': m.sucursales,
      })),
    },
    {
      nombre: 'Sucursales por mes',
      filas: v.sucursales.map((s, i) => {
        const fila: Fila = { Lugar: i + 1, Sucursal: s.nombre, Ciudad: s.ciudad };
        v.meses.forEach((m, j) => (fila[`${m.mes} (MXN)`] = pesos(s.porMes[j])));
        fila['Total (MXN)'] = pesos(s.total);
        fila.Pedidos = s.pedidos;
        return fila;
      }),
    },
    {
      nombre: 'Categorías por mes',
      filas: v.meses.map((m) => {
        const total = GRUPOS.reduce((a, g) => a + (m.grupos[g] ?? 0), 0);
        const fila: Fila = { Mes: m.mes };
        for (const g of GRUPOS) {
          const nombre = g === 'Otros' ? 'Sin clasificar' : g;
          fila[`${nombre} (MXN)`] = pesos(m.grupos[g] ?? 0);
          fila[`${nombre} (%)`] = pct(total ? (m.grupos[g] ?? 0) / total : null);
        }
        return fila;
      }),
    },
    {
      nombre: 'Día de la semana',
      filas: v.semana.map((s) => ({
        Día: DIAS[s.dia],
        'Días contados': s.dias,
        'Venta (MXN)': pesos(s.venta),
        'Venta promedio (MXN)': pesos(s.dias ? s.venta / s.dias : null),
        Pedidos: s.pedidos,
        'Ticket promedio (MXN)': pesos(s.pedidos ? s.venta / s.pedidos : null),
      })),
    },
  ];
  return hojas;
}
