import '../../../components/portal/vitrina.css';
import { Marco } from '../../../components/portal/marco';
import { Encabezado } from '../../../components/portal/piezas';
import { SelectorLibro } from '../../../components/rh/selector-libro';
import { TableroRh } from '../../../components/rh/tablero-rh';
import { FIXTURES, HOY_PRUEBA } from '../../../lib/rh/fixtures';
import { normalizar } from '../../../lib/rh/normalizar';
import { ErrorFormato, LIBROS, esLibro, type IdLibro } from '../../../lib/rh/tipos';

/**
 * Tablero RH con los DATOS DE PRUEBA de lib/rh/fixtures.ts (?vista-rh=thecoffee|dodo|formato), sin Auth ni red.
 * «formato» simula un Sheet con una columna renombrada (error de formato del libro).
 */
export function VistaRh() {
  const p = new URLSearchParams(window.location.search);
  const valor = p.get('vista-rh') ?? '';
  const libro: IdLibro = esLibro(valor) ? valor : 'thecoffee';
  const hrefDe = { thecoffee: '?vista-rh=thecoffee', dodo: '?vista-rh=dodo' };
  let contenido: React.ReactNode;
  try {
    const crudo = FIXTURES[libro]();
    if (valor === 'formato') crudo.contador = [[], ['Sucursal', 'Nombre', 'Puesto', 'Turno', 'Situación']];
    contenido = (
      <TableroRh
        libro={normalizar(crudo)}
        hoy={HOY_PRUEBA}
        fuente="prueba"
        sucursalInicial={p.get('sucursal')}
        mesInicial={p.get('mes')}
      />
    );
  } catch (e) {
    contenido = (
      <div role="alert" className="rounded-2xl border border-bad/30 bg-bad-soft px-5 py-10 text-center">
        <p className="font-display font-bold">No se pudo leer el libro de {LIBROS[libro].corto}</p>
        <p className="mt-2 text-sm text-ink-2">{e instanceof ErrorFormato ? e.message : String(e)}</p>
      </div>
    );
  }
  return (
    <Marco
      perfil={{ nombre: 'Carlos Valencia', rol: 'admin' }}
      seccion="rh"
      visibles={['costeo', 'sucursales', 'bi', 'rh']}
    >
      <div className="vitrina space-y-7">
        <p className="aviso">PRUEBA VISUAL · DATOS DE PRUEBA · Sin Auth ni conexión a Google Sheets</p>
        <Encabezado
          area="RH"
          titulo="Tablero de personal"
          descripcion={`${LIBROS[libro].nombre}: plantilla, cobertura y rotación. El Sheet de RH es donde se edita; aquí solo se lee.`}
        >
          <SelectorLibro actual={libro} hrefDe={hrefDe} />
        </Encabezado>
        {contenido}
      </div>
    </Marco>
  );
}
