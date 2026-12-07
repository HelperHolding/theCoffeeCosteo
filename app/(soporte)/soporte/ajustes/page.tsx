import { notFound } from 'next/navigation';
import { sesionSoporte } from '@/lib/supabase/sesion';
import { EncabezadoSoporte, Mensaje } from '@/components/soporte/piezas';
import { AjustesSoporte } from '@/components/soporte/ajustes';
import { leerAjustes, leerResponsables } from '../datos';

type Params = Promise<Record<string, string | string[] | undefined>>;
const uno = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || undefined;

/** Solo soporte; para cualquier otro usuario la pantalla no existe (y la RLS no le devuelve nada). */
export default async function Ajustes({ searchParams }: { searchParams: Params }) {
  const [{ db, soporte }, sp] = await Promise.all([sesionSoporte(), searchParams]);
  if (!soporte) notFound();
  const [{ ajustes, fallidos, enCola }, responsables] = await Promise.all([
    leerAjustes(db),
    leerResponsables(db),
  ]);
  return (
    <>
      <EncabezadoSoporte
        titulo="Ajustes"
        soporte={soporte}
        migas={[{ href: '/soporte', nombre: 'Tickets' }]}
      />
      <Mensaje ok={uno(sp.ok)} error={uno(sp.error)} />
      <AjustesSoporte ajustes={ajustes} responsables={responsables} fallidos={fallidos} enCola={enCola} />
    </>
  );
}
