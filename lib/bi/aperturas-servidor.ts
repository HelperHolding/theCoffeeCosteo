import 'server-only';
import { configDe } from '../sucursales/config';
import { clienteServicio } from '../sucursales/corte-servidor';

/**
 * Primer día del histórico de Zoho: una fecha de apertura de ese día es el inicio de los datos, no de la tienda, y no la
 * saca de la comparación, salvo que el periodo empiece antes de que haya datos (no serviría de base).
 */
const INICIO_ZOHO = '2024-01-02';

/**
 * Separa las tiendas para comparar contra un periodo anterior: `abiertas` ya habían abierto el día que empieza (`desde`);
 * `nuevas`, no. La fecha es la de `bi_tiendas` (cerrada al usuario: se lee con la llave de servicio, solo de las tiendas
 * que ya le autorizó el BI) o la de la config, la más tardía de las dos: la del histórico de Zoho puede ser de una venta
 * de prueba. Sin fecha en ninguna, se toma como abierta. Null si `bi_tiendas` no se puede leer: la config solo trae las
 * aperturas recientes, y con ella sola un periodo largo saldría inflado sin aviso.
 */
export async function separarPorApertura(
  companias: number[],
  desde: string,
): Promise<{ abiertas: number[]; nuevas: number[] } | null> {
  const db = clienteServicio();
  const r = await db?.from('bi_tiendas').select('company_id, fecha_apertura').in('company_id', companias);
  if (!r || r.error) {
    console.error('[bi] aperturas', r?.error ?? 'sin llave de servicio');
    return null;
  }
  const deBi = new Map<number, string>();
  for (const t of r.data as { company_id: number; fecha_apertura: string | null }[])
    if (t.fecha_apertura && (t.fecha_apertura > INICIO_ZOHO || desde < '2024-01-01'))
      deBi.set(t.company_id, t.fecha_apertura);
  const abrio = (c: number) => [deBi.get(c) ?? '', configDe(c)?.apertura ?? ''].sort()[1];
  const nuevas = companias.filter((c) => abrio(c) > desde);
  return { abiertas: companias.filter((c) => !nuevas.includes(c)), nuevas };
}
