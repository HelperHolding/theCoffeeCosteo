// components/comercializadora/alerta-stock-correo-vista.tsx
// Vista previa del correo diario de la alerta: a quién le llega, con qué asunto y cómo se ve.
import { Insignia, Tarjeta } from '@/components/portal/piezas';
import type { TipoCorreo } from '@/lib/comercializadora/alertaStockCorreo';

const TITULO: Record<TipoCorreo, string> = { compras: 'Correo de Compras', ventas: 'Correo de Ventas' };
const DESCRIPCION: Record<TipoCorreo, string> = {
  compras: 'Lo mismo que Qué pedir: lo que hay que pedir y lo que viene en camino, con cantidad y monto.',
  ventas: 'Solo lo agotado y lo que está por agotarse.',
};

export function VistaCorreoAlerta({
  tipo,
  para,
  correo,
}: {
  tipo: TipoCorreo;
  para: string[];
  correo: { asunto: string; html: string } | null;
}) {
  const etiqueta = 'text-xs font-medium text-muted-foreground sm:leading-6';
  return (
    <Tarjeta titulo={TITULO[tipo]} descripcion={DESCRIPCION[tipo]} cuerpo={false} className="mb-8 overflow-hidden">
      <dl className="grid gap-x-4 gap-y-1 px-5 py-5 text-sm sm:grid-cols-[4.5rem_1fr] sm:gap-y-4">
        <dt className={etiqueta}>Para</dt>
        <dd className="mb-3 flex min-w-0 flex-wrap gap-2 sm:mb-0">
          {para.length ? (
            para.map((x) => <Insignia key={x}>{x}</Insignia>)
          ) : (
            <span className="leading-6 text-ink-2">Nadie lo recibe</span>
          )}
        </dd>
        <dt className={etiqueta}>Asunto</dt>
        <dd className="min-w-0 font-semibold leading-6">
          {correo?.asunto ?? (
            <span className="font-normal text-ink-2">Hoy no se mandaría: no hay nada urgente para esta lista.</span>
          )}
        </dd>
      </dl>
      {correo && (
        // El margen del correo (8 px) más este relleno lo alinean con el texto de la tarjeta.
        <div className="border-t border-line bg-white px-3 py-3">
          {/* Los permisos dejan que el botón del correo abra la pantalla en otra pestaña, con la sesión; sin ellos pedía iniciar sesión aquí dentro. */}
          <iframe
            title={`Correo de ${tipo}`}
            srcDoc={correo.html}
            sandbox="allow-popups allow-popups-to-escape-sandbox"
            className="block h-[640px] w-full bg-white"
          />
        </div>
      )}
    </Tarjeta>
  );
}
