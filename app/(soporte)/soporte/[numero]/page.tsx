import { notFound } from 'next/navigation';
import { sesionSoporte } from '@/lib/supabase/sesion';
import { clave, numeroDeClave } from '@/lib/soporte';
import { EncabezadoSoporte, Mensaje } from '@/components/soporte/piezas';
import { DetalleTicket } from '@/components/soporte/detalle';
import { leerHilo, leerResponsables, leerTickets, urlCaptura } from '../datos';

type Params = Promise<Record<string, string | string[] | undefined>>;
const uno = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || undefined;

export default async function DetallePagina({
  params,
  searchParams,
}: {
  params: Promise<{ numero: string }>;
  searchParams: Params;
}) {
  const [{ db, soporte }, { numero: crudo }, sp] = await Promise.all([sesionSoporte(), params, searchParams]);
  const numero = numeroDeClave(crudo);
  if (numero === null) notFound();
  // Abrir el detalle lo marca como leído (baja el contador). Si falla, la página sigue.
  await db.rpc('marcar_ticket_leido', { p_numero: numero });
  const [t] = await leerTickets(db, numero);
  if (!t) notFound();
  const [hilo, captura, responsables] = await Promise.all([
    leerHilo(db, numero),
    urlCaptura(db, t.captura),
    soporte ? leerResponsables(db) : Promise.resolve([]),
  ]);
  return (
    <>
      <EncabezadoSoporte
        titulo={`${clave(t.numero)} · ${t.titulo}`}
        soporte={soporte}
        migas={[{ href: '/soporte', nombre: soporte ? 'Tickets' : 'Mis tickets' }]}
      />
      <Mensaje ok={uno(sp.ok)} error={uno(sp.error)} />
      <DetalleTicket t={t} hilo={hilo} captura={captura} soporte={soporte} responsables={responsables} />
    </>
  );
}
