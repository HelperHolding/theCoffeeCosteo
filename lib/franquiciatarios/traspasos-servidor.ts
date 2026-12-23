import 'server-only';
import { leerPaginas } from '@/lib/portal/consultas';
import type { Db } from './servidor';
import { sumarDias } from './dia';
import { armarTraspasos, DIAS_TRASPASOS, type TablasTraspaso, type TraspasoVista } from './traspasos';

// Ids por consulta: la lista viaja en la URL de PostgREST.
const POR_TROZO = 150;
const trozos = <T>(xs: T[]) =>
  Array.from({ length: Math.ceil(xs.length / POR_TROZO) }, (_, i) =>
    xs.slice(i * POR_TROZO, (i + 1) * POR_TROZO),
  );

/** Todas las filas de `tabla` cuya `columna` está en `ids`, por trozos y paginadas (sin el tope de 1,000). */
async function porIds<T>(
  db: Db,
  tabla:
    | 'franq_traspasos'
    | 'franq_traspaso_lineas'
    | 'franq_traspaso_cancelaciones'
    | 'franq_traspaso_recepciones'
    | 'franq_traspaso_recibido'
    | 'franq_traspaso_resoluciones'
    | 'franq_traspaso_costos',
  columna: string,
  orden: string,
  ids: number[],
): Promise<T[]> {
  const partes = await Promise.all(
    trozos(ids).map((t) =>
      leerPaginas<T>(
        (a, b) =>
          db
            .from(tabla)
            .select('*')
            .in(columna as never, t as never)
            .order(orden as never)
            .range(a, b),
        { lote: 1, error: 'No se pudieron leer los traspasos.' },
      ),
    ),
  );
  return partes.flat();
}

/**
 * Traspasos que envió o recibe la sucursal (RLS: las dos sucursales los ven; los costos, solo su gerencia): los
 * registrados desde `desde` (día; por omisión los últimos DIAS_TRASPASOS) y, de cualquier fecha, los que siguen
 * abiertos (sin recibir o con diferencias sin resolver), para que nunca se pierdan de vista. `costos`: leerlos
 * (gerencia) o no (cuenta de baristas). null = error.
 */
export async function leerTraspasos(
  db: Db,
  companyId: number | number[],
  o: { hoy: string; desde?: string; costos: boolean },
): Promise<TraspasoVista[] | null> {
  const desde = o.desde ?? sumarDias(o.hoy, -(DIAS_TRASPASOS - 1));
  const ids0 = (Array.isArray(companyId) ? companyId : [companyId]).map(Number).filter(Number.isInteger);
  if (!ids0.length) return [];
  const de = `company_id.in.(${ids0.join(',')}),destino_id.in.(${ids0.join(',')})`;
  try {
    const [ventana, abiertos] = await Promise.all([
      leerPaginas<{ id: number }>(
        (a, b) =>
          db
            .from('franq_traspasos')
            .select('id')
            .or(de)
            .gte('registrado_en', `${sumarDias(desde, -1)}T00:00:00-06:00`)
            .order('id')
            .range(a, b),
        { lote: 1 },
      ),
      leerPaginas<{ id: number }>(
        (a, b) => db.from('franq_traspasos_abiertos').select('id').or(de).order('id').range(a, b),
        { lote: 1 },
      ),
    ]);
    const ids = [...new Set([...ventana, ...abiertos].map((x) => Number(x.id)))];
    if (!ids.length) return [];
    const [traspasos, lineas, cancelaciones, recepciones] = await Promise.all([
      porIds<TablasTraspaso['traspasos'][number]>(db, 'franq_traspasos', 'id', 'id', ids),
      porIds<TablasTraspaso['lineas'][number]>(db, 'franq_traspaso_lineas', 'traspaso_id', 'id', ids),
      porIds<TablasTraspaso['cancelaciones'][number]>(
        db,
        'franq_traspaso_cancelaciones',
        'traspaso_id',
        'traspaso_id',
        ids,
      ),
      porIds<TablasTraspaso['recepciones'][number]>(
        db,
        'franq_traspaso_recepciones',
        'traspaso_id',
        'id',
        ids,
      ),
    ]);
    const lineasIds = lineas.map((l) => l.id);
    const [recibido, resoluciones, costos] = await Promise.all([
      porIds<TablasTraspaso['recibido'][number]>(
        db,
        'franq_traspaso_recibido',
        'linea_id',
        'linea_id',
        lineasIds,
      ),
      porIds<TablasTraspaso['resoluciones'][number]>(
        db,
        'franq_traspaso_resoluciones',
        'linea_id',
        'linea_id',
        lineasIds,
      ),
      o.costos
        ? porIds<NonNullable<TablasTraspaso['costos']>[number]>(
            db,
            'franq_traspaso_costos',
            'linea_id',
            'linea_id',
            lineasIds,
          )
        : null,
    ]);
    return armarTraspasos({ traspasos, lineas, cancelaciones, recepciones, recibido, resoluciones, costos });
  } catch {
    return null;
  }
}

/** Destinos válidos de la sucursal (la regla vive en franq_traspaso_grupos). [] = no traspasa o error. */
export async function destinosTraspaso(db: Db, companyId: number): Promise<number[]> {
  const r = await db.rpc('franq_traspaso_destinos', { p_company: companyId });
  return r.error ? [] : ((r.data ?? []) as number[]).map(Number);
}
