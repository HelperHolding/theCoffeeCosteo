import 'server-only';
import { getCache, waitUntil } from '@vercel/functions';
import { CacheTtl } from './cache';
import { leerPedidos, type Dependencias, type LecturaCruda } from './proveedor';
import { enZona } from './tiempo';

/**
 * Única puerta del portal a los pedidos del POS. Brasil pidió (2026-12-28) no repetir una consulta a Orders antes de
 * 60 s: la misma sucursal y periodo se pide a lo más una vez por minuto, la pida quien la pida (En vivo, Órdenes, el
 * corte o «Actualizar») y salga bien o mal. Dentro de ese minuto todos reciben la misma lectura.
 *
 * Dos niveles: la memoria del proceso y, en Vercel, la Runtime Cache, que comparten todas las instancias (cada una tiene
 * su propia memoria). La segunda no es un candado: dos instancias que pidan lo mismo en el mismo instante sí pueden
 * leer dos veces. Si falla o no contesta, se deja de usar un rato y se sigue solo con la memoria.
 */
export const INTERVALO_MINIMO_MS = 60_000;
/**
 * Lo más que se espera a la caché compartida y cuánto se deja de usar si falla: el cierre hace más de 700 lecturas y
 * esperar en cada una lo dejaría sin tiempo.
 */
const ESPERA_COMPARTIDA_MS = 1_500;
const PAUSA_COMPARTIDA_MS = 5 * 60_000;

export interface Compartida {
  leer: (clave: string) => Promise<unknown>;
  guardar: (clave: string, valor: LecturaCruda, segundos: number) => Promise<void>;
}

function runtimeCache(): Compartida | null {
  if (!process.env.VERCEL) return null;
  const cache = getCache({ namespace: 'pos-pedidos' });
  return {
    leer: (clave) => cache.get(clave),
    guardar: (clave, valor, ttl) => cache.set(clave, valor, { ttl, name: 'pedidos-pos' }),
  };
}

let compartida: () => Compartida | null = runtimeCache;
let sinCompartidaHasta = 0;
const memoria = new CacheTtl<LecturaCruda>(1_000);

/** Solo para pruebas: vacía la memoria y, si se pasa, cambia la caché compartida. */
export function __reiniciarLecturas(c: Compartida | null = null) {
  memoria.limpiar();
  sinCompartidaHasta = 0;
  compartida = () => c;
}

/** Lo que falta para poder volver a pedir una lectura hecha en `leidoEn`. */
export const restoIntervalo = (leidoEn: number, ahora: number) =>
  Math.min(INTERVALO_MINIMO_MS, Math.max(0, leidoEn + INTERVALO_MINIMO_MS - ahora));

const CAMPOS = [
  'id',
  'companyId',
  'lookerStoreId',
  'fromSmartphone',
  'grossAmount',
  'netAmout',
  'discount',
  'percentageOfTransfer',
  'paymentMethod',
  'paymentType',
  'items',
  'createdAt',
] as const;

/** Solo los campos que usa el portal. De refundId, nada más el número de orden de Rappi (en otros pagos es un UUID). */
function soloCampos(r: Record<string, unknown>): Record<string, unknown> {
  const s: Record<string, unknown> = {};
  for (const c of CAMPOS) if (c in r) s[c] = r[c];
  const orden = r.paymentMethod === 'RAPPI' && typeof r.refundId === 'string' && /^\d{10}$/.test(r.refundId);
  s.refundId = orden ? r.refundId : null;
  return s;
}

/** ¿Se leyó con el último día del periodo aún abierto? Entonces le pueden faltar ventas, aunque ese día ya haya pasado. */
export const leidaConDiaAbierto = (leidoEn: number, hasta: string, zona: string) =>
  enZona(new Date(leidoEn), zona).fecha <= hasta;

async function conLimite<T>(hacer: () => Promise<T>): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      hacer(),
      new Promise<never>((_, rechazar) => {
        timer = setTimeout(() => rechazar(new Error('sin respuesta')), ESPERA_COMPARTIDA_MS);
      }),
    ]);
  } catch (e) {
    if (sinCompartidaHasta <= Date.now())
      console.warn('[sucursales] caché compartida en pausa:', e instanceof Error ? e.message : 'error');
    sinCompartidaHasta = Date.now() + PAUSA_COMPARTIDA_MS;
    return null;
  } finally {
    clearTimeout(timer);
  }
}

const esLectura = (v: unknown): v is LecturaCruda =>
  !!v &&
  typeof v === 'object' &&
  typeof (v as LecturaCruda).leidoEn === 'number' &&
  Array.isArray((v as LecturaCruda).registros) &&
  Array.isArray((v as LecturaCruda).errores);

export function leerPedidosCompartidos(
  companyId: number,
  desde: string,
  hasta: string,
  deps: Dependencias,
): Promise<LecturaCruda> {
  const clave = ['v1', companyId, desde, hasta].join('|');
  return memoria.obtener(
    clave,
    async () => {
      const otra = sinCompartidaHasta <= Date.now() ? compartida() : null;
      if (otra) {
        const v = await conLimite(() => otra.leer(clave));
        if (esLectura(v) && restoIntervalo(v.leidoEn, deps.ahora()) > 0) return v;
      }
      const cruda = await leerPedidos(companyId, desde, hasta, deps);
      const lectura = { ...cruda, registros: cruda.registros.map(soloCampos) };
      // Se guarda en segundo plano: quien pidió la lectura no lo espera.
      if (otra) waitUntil(conLimite(() => otra.guardar(clave, lectura, INTERVALO_MINIMO_MS / 1000)));
      return lectura;
    },
    (l) => restoIntervalo(l.leidoEn, deps.ahora()),
  );
}
