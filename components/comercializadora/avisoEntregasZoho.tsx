import type { AvisoEntrega } from '@/lib/comercializadora/entregasZoho';
import { fechaCorta } from '@/lib/comercializadora/fechas';

/** Recepciones de sucursales que no se reflejaron en Zoho: capturar a mano el paquete y el envío entregado. */
export function AvisoEntregasZoho({ avisos }: { avisos: AvisoEntrega[] }) {
  if (!avisos.length) return null;
  const errores = avisos.some((a) => a.tono === 'error');
  return (
    <div className={errores ? 'error' : 'aviso'} role="status">
      <p className="font-medium">
        {avisos.length === 1
          ? 'Una recepción de sucursal no se reflejó en Zoho.'
          : `${avisos.length} recepciones de sucursales no se reflejaron en Zoho.`}{' '}
        {errores ? 'Captura en Zoho el paquete y el envío (PICK UP, entregado) o revisa la OV.' : ''}
      </p>
      <ul className="mt-1 list-disc pl-5">
        {avisos.map((a) => (
          <li key={a.id}>
            {a.folio}
            {a.ov ? ` · ${a.ov}` : ''} · recibido el {fechaCorta(a.fecha)}: {a.texto}
          </li>
        ))}
      </ul>
    </div>
  );
}
