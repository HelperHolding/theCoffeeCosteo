import { Encabezado, Vacio } from '@/components/portal/piezas';
import { QuePedir } from '@/components/comercializadora/que-pedir';
import { sesionComercializadora } from '@/lib/supabase/sesion';
import { cierresVigentes, edadHoras, ultimaProyeccion } from '@/lib/comercializadora/consultas';
import { hoyCdmx } from '@/lib/comercializadora/fechas';
import { marcaValida, opcionesMarca } from '@/lib/comercializadora/marca';
import { leerMarcaPedida } from '@/lib/comercializadora/marcaServidor';
import { leerQuePedir } from '@/lib/comercializadora/quePedirDatos';

export default async function QuePedirPagina({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { db } = await sesionComercializadora();
  const hoy = hoyCdmx();
  const proy = await ultimaProyeccion(db);
  const encabezado = (
    <Encabezado
      area="Comercializadora"
      titulo="Qué pedir"
      descripcion="Compras que propone la simulación diaria para cada artículo."
    />
  );
  if (!proy)
    return (
      <>
        {encabezado}
        <Vacio titulo="Todavía no hay proyección">
          Se calcula todos los días a las 06:30 (hora de Ciudad de México).
        </Vacio>
      </>
    );
  const [{ datos }, avisos, pedida] = await Promise.all([
    // La misma lectura que el correo diario: los dos dicen lo mismo (pedido del usuario 2026-12-28).
    leerQuePedir(db, proy.resumen, hoy),
    cierresVigentes(db, hoy, proy.resumen),
    leerMarcaPedida(searchParams),
  ]);
  const marcas = opcionesMarca(datos.catalogo);
  return (
    <>
      {encabezado}
      {proy.resumen.kitsSinComposicion?.length ? (
        <p role="status" className="mb-4 rounded-lg bg-warn-soft px-3 py-2 text-sm text-warn">
          Kits sin componentes capturados: {proy.resumen.kitsSinComposicion.join(', ')}. Su venta no cuenta en
          lo que hay que comprar de cada componente.
        </p>
      ) : null}
      <QuePedir
        datos={datos}
        hoy={hoy}
        edadHoras={edadHoras(proy.resumen.calculado_at!)}
        avisos={avisos}
        marcas={marcas}
        marca={marcaValida(pedida, marcas)}
      />
    </>
  );
}
