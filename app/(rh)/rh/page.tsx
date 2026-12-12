import { sesionRh } from '@/lib/supabase/sesion';
import { Encabezado } from '@/components/portal/piezas';
import { SelectorLibro } from '@/components/rh/selector-libro';
import { TableroRh } from '@/components/rh/tablero-rh';
import { leerLibro } from '@/lib/rh/fuente';
import { normalizar } from '@/lib/rh/normalizar';
import { ErrorFormato, LIBROS, esLibro, type IdLibro } from '@/lib/rh/tipos';

type Parametros = Promise<Record<string, string | string[] | undefined>>;
const uno = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? null;

export default async function TableroPersonal({ searchParams }: { searchParams: Parametros }) {
  await sesionRh();
  const p = await searchParams;
  const libro: IdLibro = esLibro(uno(p.libro)) ? (uno(p.libro) as IdLibro) : 'thecoffee';
  const hrefDe = { thecoffee: '/rh', dodo: '/rh?libro=dodo' };

  // Cada libro se lee por separado: si uno falla, el otro sigue funcionando.
  let contenido: React.ReactNode;
  try {
    const lectura = await leerLibro(libro);
    contenido = (
      <TableroRh
        key={libro}
        libro={normalizar(lectura.crudo)}
        hoy={lectura.hoy}
        fuente={lectura.fuente}
        sucursalInicial={uno(p.sucursal)}
        mesInicial={uno(p.mes)}
      />
    );
  } catch (e) {
    contenido = (
      <div role="alert" className="rounded-2xl border border-bad/30 bg-bad-soft px-5 py-10 text-center">
        <p className="font-display font-bold">No se pudo leer el libro de {LIBROS[libro].corto}</p>
        <p className="mt-2 text-sm text-ink-2">
          {e instanceof ErrorFormato ? e.message : 'Intenta de nuevo en un momento.'}
        </p>
      </div>
    );
  }

  return (
    <>
      <Encabezado
        area="RH"
        titulo="Tablero de personal"
        descripcion={`${LIBROS[libro].nombre}: plantilla, cobertura y rotación. El Sheet de RH es donde se edita; aquí solo se lee.`}
      >
        <SelectorLibro actual={libro} hrefDe={hrefDe} />
      </Encabezado>
      {contenido}
    </>
  );
}
