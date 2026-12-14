import { sesionRh } from '@/lib/supabase/sesion';
import { Encabezado } from '@/components/portal/piezas';
import { SelectorLibro } from '@/components/rh/selector-libro';
import { TableroRh } from '@/components/rh/tablero-rh';
import { AvisoErrorRh } from '@/components/rh/aviso-error';
import { BarraConexion } from '@/components/rh/barra-conexion';
import { leerLibro, type Lectura } from '@/lib/rh/fuente';
import { normalizar } from '@/lib/rh/normalizar';
import { ErrorConexion } from '@/lib/rh/sheets';
import { ErrorFormato, LIBROS, esLibro, type IdLibro } from '@/lib/rh/tipos';
import { actualizarLibro } from './acciones';

type Parametros = Promise<Record<string, string | string[] | undefined>>;
const uno = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? null;

export default async function TableroPersonal({ searchParams }: { searchParams: Parametros }) {
  await sesionRh();
  const p = await searchParams;
  const libro: IdLibro = esLibro(uno(p.libro)) ? (uno(p.libro) as IdLibro) : 'thecoffee';
  const hrefDe = { thecoffee: '/rh', dodo: '/rh?libro=dodo' };

  // Cada libro se lee por separado: si uno falla, el otro sigue funcionando.
  let lectura: Lectura | null = null;
  let contenido: React.ReactNode;
  try {
    lectura = await leerLibro(libro);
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
    const conocido = e instanceof ErrorFormato || e instanceof ErrorConexion;
    console.error(
      '[rh]',
      libro,
      e instanceof ErrorConexion ? e.tipo : '',
      e instanceof Error ? e.message : e,
    );
    contenido = (
      <AvisoErrorRh
        libro={LIBROS[libro].corto}
        mensaje={conocido ? (e as Error).message : 'Intenta de nuevo en un momento.'}
      />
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
      <BarraConexion
        libro={libro}
        fuente={lectura?.fuente ?? 'error'}
        leidoEn={lectura?.leidoEn ?? null}
        actualizar={actualizarLibro}
      />
      {contenido}
    </>
  );
}
