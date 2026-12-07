import 'server-only';
import { clienteServicio } from '@/lib/sucursales/corte-servidor';
import { llaveValida } from './llave';

/**
 * Puerta de los endpoints que llama n8n (/api/soporte/avisos*): `x-api-key` contra SOPORTE_API_KEY en tiempo
 * constante y cliente con la llave de servicio. Sin llave configurada o sin service role: 503 (nada pasa).
 */
export function puertaAvisos(
  req: Request,
): { error: Response } | { db: NonNullable<ReturnType<typeof clienteServicio>> } {
  const esperada = process.env.SOPORTE_API_KEY;
  const db = clienteServicio();
  if (!esperada || !db) return { error: Response.json({ error: 'No configurado' }, { status: 503 }) };
  if (!llaveValida(req.headers.get('x-api-key'), esperada))
    return { error: Response.json({ error: 'No autorizado' }, { status: 401 }) };
  return { db };
}
