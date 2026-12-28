// app/(comercializadora)/comercializadora/alerta-stock/correo/page.tsx
import Link from 'next/link';
import { Encabezado, Pill } from '@/components/portal/piezas';
import { buttonVariants } from '@/components/ui/button';
import { VistaCorreoAlerta } from '@/components/comercializadora/alerta-stock-correo-vista';
import { sesionComercializadora } from '@/lib/supabase/sesion';
import { com } from '@/lib/comercializadora/consultas';
import { leerCorreoStock } from '@/lib/comercializadora/quePedirDatos';
import { configAlertaStock, correoAlerta, destinatarios, type TipoCorreo } from '@/lib/comercializadora/alertaStockCorreo';

export default async function CorreoAlertaPagina() {
  const { db } = await sesionComercializadora();
  const [d, cfgR] = await Promise.all([leerCorreoStock(db), com(db).from('com_plan_config').select('config').eq('id', 1).maybeSingle()]);
  const cfg = configAlertaStock(cfgR.data?.config);
  const para = destinatarios(cfg);
  const ahora = new Date();
  return (
    <>
      <Encabezado
        titulo="Correo de la alerta"
        migas={[{ href: '/comercializadora/alerta-stock', nombre: 'Alerta de stock' }]}
        descripcion="Así se vería el correo si se enviara en este momento. Trae lo mismo que Qué pedir a 7 días para The Coffee."
      >
        {cfg.activo ? (
          <Pill estado="ok">Lunes a sábado, 7:00 a.m.</Pill>
        ) : (
          <Pill estado="bajo">Envío apagado: nadie lo recibe</Pill>
        )}
        <Link href="/comercializadora/configuracion" className={buttonVariants({ variant: 'outline' })}>
          Configurar envío
        </Link>
      </Encabezado>
      {(['compras', 'ventas'] as TipoCorreo[]).map((tipo) => (
        <VistaCorreoAlerta key={tipo} tipo={tipo} para={para[tipo]} correo={correoAlerta(d, tipo, ahora)} />
      ))}
    </>
  );
}
