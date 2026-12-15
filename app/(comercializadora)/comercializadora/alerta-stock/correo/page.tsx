// app/(comercializadora)/comercializadora/alerta-stock/correo/page.tsx
import Link from 'next/link';
import { Encabezado } from '@/components/portal/piezas';
import { sesionComercializadora } from '@/lib/supabase/sesion';
import { com } from '@/lib/comercializadora/consultas';
import { leerAlertaStock } from '@/lib/comercializadora/alertaStockDatos';
import { configAlertaStock, correoAlerta, destinatarios, type TipoCorreo } from '@/lib/comercializadora/alertaStockCorreo';

const TITULO: Record<TipoCorreo, string> = { compras: 'Compras (los cuatro niveles)', ventas: 'Ventas (Agotado y Por agotarse)' };

export default async function CorreoAlertaPagina() {
  const { db } = await sesionComercializadora();
  const [d, cfgR] = await Promise.all([leerAlertaStock(db), com(db).from('com_plan_config').select('config').eq('id', 1).maybeSingle()]);
  const cfg = configAlertaStock(cfgR.data?.config);
  const para = destinatarios(cfg);
  const ahora = new Date();
  return (
    <>
      <Encabezado area="Comercializadora" titulo="Correo de la alerta de stock"
        descripcion="Así llegaría hoy el correo diario de la alerta, con los datos de este momento.">
        <Link href="/comercializadora/configuracion" className="text-sm font-semibold underline">Destinatarios y envío en Configuración</Link>
      </Encabezado>
      <p role="status" className="mb-4 rounded-lg bg-warn-soft px-3 py-2 text-sm text-warn">
        {cfg.activo ? 'Se envía a las 07:00 de lunes a sábado.' : 'El envío diario está apagado: nadie lo recibe hasta prenderlo en Configuración.'}
      </p>
      {(['compras', 'ventas'] as TipoCorreo[]).map((tipo) => {
        const c = correoAlerta(d, tipo, ahora);
        return (
          <section key={tipo} className="mb-6">
            <h2 className="font-semibold">{TITULO[tipo]}</h2>
            <p className="mb-2 text-sm text-ink-2">Para: {para[tipo].length ? para[tipo].join(', ') : 'nadie'}</p>
            {c ? (
              <>
                <p className="mb-2 text-sm">Asunto: <b>{c.asunto}</b></p>
                {/* Los permisos dejan que el botón del correo abra la pantalla en otra pestaña, con la sesión; sin ellos pedía iniciar sesión aquí dentro. */}
                <iframe title={`Correo de ${tipo}`} srcDoc={c.html} sandbox="allow-popups allow-popups-to-escape-sandbox" className="h-[640px] w-full rounded-xl border border-line bg-white" />
              </>
            ) : (
              <p className="text-sm text-ink-2">Hoy no se mandaría: no hay nada urgente para esta lista.</p>
            )}
          </section>
        );
      })}
    </>
  );
}
