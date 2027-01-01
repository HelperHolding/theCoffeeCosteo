import { sesion } from '@/lib/supabase/sesion';
import { leerPaginas } from '@/lib/portal/consultas';
import { Encabezado, Vacio } from '@/components/portal/piezas';
import { HistoricoCosteo } from '@/components/recetas/historico-costeo';
import { hoyMexico, type Corte } from '@/lib/recetas/cortes';

export default async function HistoricoPage() {
  const { db } = await sesion();
  // Sin `datos` (cada corte pesa cerca de 1 MB): solo se lee al descargar. null = no se pudo leer.
  const cortes = await leerPaginas<Corte>(
    (desde, hasta) =>
      db
        .from('costeo_cortes')
        .select('id,fecha,creado_en,origen,nombre')
        .order('id', { ascending: false })
        .range(desde, hasta),
    { lote: 1 },
  ).catch((e) => {
    console.error('[costeo] histórico', e);
    return null;
  });
  return (
    <>
      <Encabezado
        area="Costeo"
        titulo="Histórico"
        descripcion="Baja el Excel del costeo y del menú como estaban en una fecha. Cada noche se guarda un corte si algo cambió; también puedes guardar uno cuando quieras."
      />
      {cortes ? (
        <HistoricoCosteo cortes={cortes} hoy={hoyMexico()} />
      ) : (
        <div className="rounded-2xl border border-line bg-surface shadow-card">
          <Vacio titulo="No se pudo leer el histórico">Intenta de nuevo en unos minutos.</Vacio>
        </div>
      )}
    </>
  );
}
