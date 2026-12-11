import type { LineaBi } from './lineas';
import { enZona } from '../sucursales/tiempo';

/**
 * F3 · Rappi de Zoho (docs/bi/06-RAPPI-ZOHO.md): filas RAPPI de «Looker Sucursales» a líneas del BI con fuente
 * `zoho_rappi`. Cada fila de Zoho es una línea de producto de una orden de Rappi:
 *
 *   fecha|hora|orden|codigo|producto|cantidad|neto|metodo
 *
 * - fecha AAAA-MM-DD y hora 0–23 como «Date» de Zoho, que está en hora del centro (America/Mexico_City) para todas las
 *   tiendas: antes de guardar se pasan a la zona de la tienda con aZonaTienda (verificado contra el portal en octubre de
 *   2026: Tijuana y Hermosillo una hora antes, Cancún una después).
 * - orden: número de orden de Rappi («Order ID»).
 * - neto: «Net Amount (Local)» en pesos, de toda la fila (no por unidad).
 * - metodo: «RAPPI» o «RAPPI TURBO».
 *
 * Una fila con cantidad n se parte en n líneas (como el POS y el portal: una línea por unidad), con el neto repartido y
 * el redondeo en la última. Zoho no trae lo cobrado antes de comisión: importe_cent = importe_neto_cent = el neto.
 */
export interface FilaRappiZoho {
  fecha: string;
  hora: number;
  orden: string;
  codigo: string;
  producto: string;
  cantidad: number;
  netoCent: number;
  metodo: 'RAPPI' | 'RAPPI TURBO';
}

const FECHA = /^\d{4}-\d{2}-\d{2}$/;

/** Nombre de las filas de Zoho sin código ni producto (33 del 2025-10 al 2026-09). */
export const SIN_NOMBRE = 'Sin nombre en Zoho';

/** Zona de «Date» en «Looker Sucursales». Sin horario de verano desde 2022 (UTC−6 fijo). */
export const ZONA_ZOHO = 'America/Mexico_City';

/**
 * Pasa la fecha y hora de una fila de la hora del centro a la zona de la tienda. Zoho no da minutos: se usa el inicio de
 * la hora (todas las zonas de las tiendas difieren en horas completas), así que la fecha puede cambiar cerca de medianoche.
 */
export function aZonaTienda(f: FilaRappiZoho, zona: string): FilaRappiZoho {
  if (zona === ZONA_ZOHO) return f;
  const [a, m, d] = f.fecha.split('-').map(Number);
  // UTC−6 fijo del centro desde octubre de 2022 (las filas de Zoho del BI empiezan en 2024).
  const instante = new Date(Date.UTC(a, m - 1, d, f.hora + 6));
  const local = enZona(instante, zona);
  return { ...f, fecha: local.fecha, hora: Math.floor(local.segundo / 3600) };
}

/**
 * Las filas de una tienda, con su hora en la zona de la tienda. En Zoho la hora 0 no es medianoche sino «sin hora»: del
 * 2025-10 al 2026-09 no hay filas de la 1 a las 5 h y las 2,231 de las 0 h son todas de Gelato Frappé Coffee, cuya orden
 * trae sus otros productos a su hora real. Una fila de hora 0 toma la primera hora de su misma orden y día; si la orden
 * no tiene otra, se queda en su día de Zoho a las 0 h (no se corre de zona, para no mandarla al día anterior).
 */
export function aHorasTienda(filas: FilaRappiZoho[], zona: string): FilaRappiZoho[] {
  const horaDeOrden = new Map<string, number>();
  for (const f of filas) {
    if (f.hora === 0) continue;
    const k = `${f.fecha}|${f.orden}`;
    horaDeOrden.set(k, Math.min(horaDeOrden.get(k) ?? 24, f.hora));
  }
  return filas.map((f) => {
    if (f.hora !== 0) return aZonaTienda(f, zona);
    const hora = horaDeOrden.get(`${f.fecha}|${f.orden}`);
    return hora === undefined ? f : aZonaTienda({ ...f, hora }, zona);
  });
}

/** Lee el PSV (una fila por renglón; se ignoran renglones vacíos). Lanza con el número de renglón si algo no cuadra. */
export function leerFilasRappiZoho(texto: string): FilaRappiZoho[] {
  return texto
    .split(/\r?\n/)
    .map((r, i) => ({ r: r.trim(), n: i + 1 }))
    .filter(({ r }) => r !== '')
    .map(({ r, n }) => {
      const c = r.split('|');
      if (c.length !== 8) throw new Error(`Renglón ${n}: se esperaban 8 columnas y hay ${c.length}`);
      const [fecha, hora, orden, codigo, producto, cantidad, neto, metodo] = c.map((x) => x.trim());
      // Number('') es 0: un campo vacío se vuelve NaN para que se rechace en vez de pasar como 0.
      const num = (x: string) => (x === '' ? NaN : Number(x));
      const h = num(hora);
      const q = num(cantidad);
      const v = num(neto);
      const m = metodo.toUpperCase();
      if (!FECHA.test(fecha)) throw new Error(`Renglón ${n}: fecha inválida «${fecha}»`);
      if (!Number.isInteger(h) || h < 0 || h > 23) throw new Error(`Renglón ${n}: hora inválida «${hora}»`);
      if (!orden) throw new Error(`Renglón ${n}: falta la orden`);
      if (!Number.isFinite(q) || q <= 0 || !Number.isInteger(q))
        throw new Error(`Renglón ${n}: cantidad inválida «${cantidad}»`);
      if (!Number.isFinite(v)) throw new Error(`Renglón ${n}: neto inválido «${neto}»`);
      if (m !== 'RAPPI' && m !== 'RAPPI TURBO')
        throw new Error(`Renglón ${n}: método «${metodo}» no es de Rappi`);
      return {
        fecha,
        hora: h,
        orden,
        // Zoho cuenta la venta aunque la fila no traiga producto: entra como «Sin clasificar».
        codigo,
        producto: codigo || producto ? producto : SIN_NOMBRE,
        cantidad: q,
        netoCent: Math.round(v * 100),
        metodo: m,
      } satisfies FilaRappiZoho;
    });
}

/** Líneas del BI de un día (filas ya filtradas a esa fecha), numeradas por orden en el orden de llegada. */
export function lineasRappiZoho(filas: FilaRappiZoho[]): LineaBi[] {
  const porOrden = new Map<string, number>();
  const lineas: LineaBi[] = [];
  for (const f of filas) {
    const base = Math.trunc(f.netoCent / f.cantidad);
    for (let u = 0; u < f.cantidad; u++) {
      const importe = u === f.cantidad - 1 ? f.netoCent - base * (f.cantidad - 1) : base;
      const linea = (porOrden.get(f.orden) ?? 0) + 1;
      porOrden.set(f.orden, linea);
      lineas.push({
        pedido: f.orden,
        linea,
        hora: f.hora,
        canal: 'rappi',
        metodo_pago: 'RAPPI',
        // Mismo par que el portal (bi_mapeo_pago): RAPPI_PORTAL → «RAPPI», RAPPI_TURBO → «RAPPI TURBO».
        tipo_pago: f.metodo === 'RAPPI TURBO' ? 'RAPPI_TURBO' : 'RAPPI_PORTAL',
        smartphone: false,
        opcion_consumo: null,
        codigo: f.codigo || f.producto,
        nombre: f.producto || f.codigo,
        unidades: 1,
        importe_cent: importe,
        importe_neto_cent: importe,
        descuento_cent: 0,
      });
    }
  }
  return lineas;
}
