import { sesionSoporte } from '@/lib/supabase/sesion';
import { rutaInterna, seccionDeRuta } from '@/lib/soporte';
import { EncabezadoSoporte, Mensaje } from '@/components/soporte/piezas';
import { FormTicket } from '@/components/soporte/form-ticket';

type Params = Promise<Record<string, string | string[] | undefined>>;
const uno = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || undefined;

/** Reportar: /soporte/nuevo?desde=<ruta> prellena la sección con la pantalla desde la que se abrió. */
export default async function Nuevo({ searchParams }: { searchParams: Params }) {
  const [{ perfil, soporte }, sp] = await Promise.all([sesionSoporte(), searchParams]);
  const desde = rutaInterna(uno(sp.desde) ?? null);
  return (
    <div className="mx-auto max-w-2xl space-y-7">
      <EncabezadoSoporte
        titulo="Reportar"
        soporte={soporte}
        reportar={false}
        descripcion="Toma menos de un minuto. Soporte lo recibe al momento y te responde en el ticket."
      />
      {/* El error del servidor llega por ?error= sin volver a montar el formulario: lo escrito se conserva. */}
      <Mensaje error={uno(sp.error)} />
      <FormTicket userId={perfil.user_id} seccion={seccionDeRuta(desde)} desde={desde} />
    </div>
  );
}
