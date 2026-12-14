import '../../../components/portal/vitrina.css';
import { Marco } from '../../../components/portal/marco';
import { Encabezado } from '../../../components/portal/piezas';
import { SelectorLibro } from '../../../components/rh/selector-libro';
import { TableroRh } from '../../../components/rh/tablero-rh';
import { AvisoErrorRh } from '../../../components/rh/aviso-error';
import { BarraConexion } from '../../../components/rh/barra-conexion';
import { FIXTURES, HOY_PRUEBA } from '../../../lib/rh/fixtures';
import { normalizar } from '../../../lib/rh/normalizar';
import { ErrorFormato, LIBROS, esLibro, type IdLibro } from '../../../lib/rh/tipos';

/**
 * Tablero RH con los DATOS DE PRUEBA de lib/rh/fixtures.ts (?vista-rh=thecoffee|dodo|formato|sin-acceso), sin Auth
 * ni red. «formato» simula un Sheet con una columna renombrada; «sin-acceso», un libro no compartido con la cuenta de
 * servicio. `&en-vivo=1` pinta la barra como si los datos vinieran del Sheet (leídos hace 3 min).
 */
export function VistaRh() {
  const p = new URLSearchParams(window.location.search);
  const valor = p.get('vista-rh') ?? '';
  const libro: IdLibro = esLibro(valor) ? valor : 'thecoffee';
  const hrefDe = { thecoffee: '?vista-rh=thecoffee', dodo: '?vista-rh=dodo' };
  const enVivo = p.get('en-vivo') === '1';
  let fuente: 'prueba' | 'sheets' | 'error' = enVivo ? 'sheets' : 'prueba';
  let contenido: React.ReactNode;
  try {
    if (valor === 'sin-acceso')
      throw new Error(
        'El libro no está compartido con la cuenta de servicio. Compártelo como Lector con rh-lector@proyecto.iam.gserviceaccount.com.',
      );
    const crudo = FIXTURES[libro]();
    if (valor === 'formato') crudo.contador = [[], ['Sucursal', 'Nombre', 'Puesto', 'Turno', 'Situación']];
    contenido = (
      <TableroRh
        libro={normalizar(crudo)}
        hoy={HOY_PRUEBA}
        fuente={enVivo ? 'sheets' : 'prueba'}
        sucursalInicial={p.get('sucursal')}
        mesInicial={p.get('mes')}
      />
    );
  } catch (e) {
    fuente = 'error';
    contenido = (
      <AvisoErrorRh
        libro={LIBROS[libro].corto}
        mensaje={e instanceof ErrorFormato ? e.message : String((e as Error).message)}
      />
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
        <BarraConexion
          libro={libro}
          fuente={fuente}
          leidoEn={new Date(Date.now() - 180_000).toISOString()}
          actualizar={() => new Promise((ok) => setTimeout(ok, 800))}
        />
        {contenido}
      </div>
    </Marco>
  );
}
