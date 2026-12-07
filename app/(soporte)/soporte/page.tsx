import { sesionSoporte } from '@/lib/supabase/sesion';
import type { Filtros } from '@/lib/soporte';
import { EncabezadoSoporte, Mensaje } from '@/components/soporte/piezas';
import { MisTickets, VistaSoporte } from '@/components/soporte/vista-tickets';
import { leerTickets } from './datos';

type Params = Promise<Record<string, string | string[] | undefined>>;
const uno = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || undefined;

export default async function Tickets({ searchParams }: { searchParams: Params }) {
  const [{ db, soporte }, sp] = await Promise.all([sesionSoporte(), searchParams]);
  // tickets_visibles ya recorta: cada quien lo suyo (aunque sea admin de otro módulo); soporte, todos.
  const tickets = await leerTickets(db);
  const filtros: Filtros = {
    q: uno(sp.q),
    tipo: uno(sp.tipo),
    estado: uno(sp.estado),
    prioridad: uno(sp.prioridad),
    seccion: uno(sp.seccion),
    sucursal: uno(sp.sucursal),
    marca: uno(sp.marca),
  };
  return (
    <>
      <EncabezadoSoporte
        titulo={soporte ? 'Help Desk' : 'Mis tickets'}
        soporte={soporte}
        descripcion={
          soporte
            ? 'Problemas y mejoras que reporta la gente del portal. Arrastra una tarjeta o usa «Mover a» para cambiarla de columna.'
            : 'Lo que has reportado y lo que soporte te ha respondido.'
        }
      />
      <Mensaje ok={uno(sp.ok)} error={uno(sp.error)} />
      {soporte ? (
        <VistaSoporte
          tickets={tickets}
          vista={uno(sp.vista) === 'lista' ? 'lista' : 'tablero'}
          filtros={filtros}
          ahoraMs={Date.now()}
        />
      ) : (
        <MisTickets tickets={tickets} />
      )}
    </>
  );
}
