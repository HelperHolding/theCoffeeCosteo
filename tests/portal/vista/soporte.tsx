import { Marco } from '../../../components/portal/marco';
import { EncabezadoSoporte, Mensaje } from '../../../components/soporte/piezas';
import { MisTickets, VistaSoporte } from '../../../components/soporte/vista-tickets';
import { FormTicket } from '../../../components/soporte/form-ticket';
import { DetalleTicket } from '../../../components/soporte/detalle';
import { AjustesSoporte } from '../../../components/soporte/ajustes';
import { clave, seccionDeRuta, type Ticket } from '../../../lib/soporte';
import type { EntradaHilo } from '../../../lib/soporte/tipos';

/**
 * Help Desk con datos ficticios: ?soporte=tablero|lista|mis|vacio|detalle|nuevo|ajustes. &externo = usuario
 * franquiciatario (marca The Coffee, sin soporte); &noche = modo oscuro; &q=… etc. filtra como la URL real.
 */
const P = new URLSearchParams(window.location.search);
const externo = P.has('externo');
const hace = (dias: number, horas = 0) =>
  new Date(Date.now() - dias * 86_400_000 - horas * 3_600_000).toISOString();

const base: Omit<Ticket, 'numero' | 'titulo' | 'estado' | 'tipo' | 'prioridad' | 'seccion'> = {
  id: 'x',
  descripcion:
    'Al guardar el corte de caja la foto no sube y se queda girando. Pasa en el celular y en la tablet.',
  ruta_origen: '/franquiciatarios/514/caja',
  bloquea: false,
  captura: null,
  creado_por: 'u',
  creador: 'Ana López',
  rol_creador: 'franquiciado',
  marca: 'thecoffee',
  company_id: 514,
  responsable: 'c',
  responsable_nombre: 'Carlos Valencia',
  revision: 1,
  creado_en: hace(0, 3),
  actualizado_en: hace(0, 1),
  cerrado_en: null,
  sin_leer: false,
};
const T = (o: Partial<Ticket> & Pick<Ticket, 'numero' | 'titulo'>): Ticket => ({
  ...base,
  estado: 'nuevo',
  tipo: 'problema',
  prioridad: 'media',
  seccion: 'Franquiciatarios · Caja',
  ...o,
});
const TICKETS: Ticket[] = [
  T({
    numero: 1026,
    titulo: 'No guarda la foto del corte de caja',
    prioridad: 'alta',
    bloquea: true,
    sin_leer: true,
  }),
  T({
    numero: 1025,
    titulo: 'El tablero México no carga el día de ayer',
    seccion: 'Sucursales · Tablero México',
    marca: 'holding',
    company_id: null,
    creador: 'Diego Ruiz',
    rol_creador: 'operaciones',
    responsable: null,
    responsable_nombre: null,
  }),
  T({
    numero: 1024,
    titulo: 'Poder exportar las mermas del mes a Excel',
    tipo: 'mejora',
    prioridad: 'baja',
    estado: 'en_revision',
    seccion: 'Franquiciatarios · Mermas',
    company_id: 532,
  }),
  T({
    numero: 1023,
    titulo: 'La calculadora de promociones redondea mal el IVA en Rappi',
    estado: 'en_progreso',
    seccion: 'Costeo · Productos',
    marca: 'holding',
    company_id: null,
    rol_creador: 'finanzas',
    creador: 'Luis Ortega',
    responsable_nombre: 'Sebastián Cervera',
    sin_leer: true,
  }),
  T({
    numero: 1022,
    titulo: 'Checklist de apertura pide firma dos veces',
    estado: 'resuelto',
    cerrado_en: hace(3),
    seccion: 'Franquiciatarios · Checklists',
  }),
  T({
    numero: 998,
    titulo: 'Duplicado del corte',
    estado: 'descartado',
    cerrado_en: hace(10),
  }),
];

const HILO: EntradaHilo[] = [
  {
    tipo: 'cambio',
    autor: 'Ana López',
    es_soporte: null,
    interna: false,
    texto: null,
    campo: 'creado',
    antes: null,
    despues: 'nuevo',
    fecha: hace(0, 3),
  },
  {
    tipo: 'cambio',
    autor: 'Carlos Valencia',
    es_soporte: null,
    interna: false,
    texto: null,
    campo: 'estado',
    antes: 'nuevo',
    despues: 'en_progreso',
    fecha: hace(0, 2),
  },
  {
    tipo: 'comentario',
    autor: 'Carlos Valencia',
    es_soporte: true,
    interna: false,
    texto: 'Ya lo estamos revisando. ¿Te pasa con todas las fotos o solo con las de la cámara?',
    campo: null,
    antes: null,
    despues: null,
    fecha: hace(0, 2),
  },
  {
    tipo: 'comentario',
    autor: 'Carlos Valencia',
    es_soporte: true,
    interna: true,
    texto: 'Parece el límite de 4 MB del bucket; revisar la reducción en Safari.',
    campo: null,
    antes: null,
    despues: null,
    fecha: hace(0, 1.5),
  },
  {
    tipo: 'comentario',
    autor: 'Ana López',
    es_soporte: false,
    interna: false,
    texto: 'Solo con las de la cámara del iPhone.',
    campo: null,
    antes: null,
    despues: null,
    fecha: hace(0, 1),
  },
];

export function VistaSoporte_() {
  const vista = P.get('soporte') || 'tablero';
  const soporte = !externo && vista !== 'mis' && vista !== 'vacio';
  const perfil = externo
    ? { nombre: 'Ana López', rol: 'franquiciado' }
    : { nombre: 'Carlos Valencia', rol: 'admin' };
  const contenido = (() => {
    switch (vista) {
      case 'mis':
      case 'vacio':
        return (
          <>
            <EncabezadoSoporte
              titulo="Mis tickets"
              soporte={false}
              descripcion="Lo que has reportado y lo que soporte te ha respondido."
            />
            <MisTickets tickets={vista === 'vacio' ? [] : TICKETS.slice(0, 5)} />
          </>
        );
      case 'nuevo':
        return (
          <div className="mx-auto max-w-2xl space-y-7">
            <EncabezadoSoporte
              titulo="Reportar"
              soporte={soporte}
              reportar={false}
              descripcion="Toma menos de un minuto. Soporte lo recibe al momento y te responde en el ticket."
            />
            <FormTicket
              userId="u"
              seccion={seccionDeRuta('/franquiciatarios/514/caja')}
              desde="/franquiciatarios/514/caja"
            />
          </div>
        );
      case 'detalle': {
        const t = { ...TICKETS[0], estado: 'en_progreso' as const };
        const s = !externo;
        return (
          <>
            <EncabezadoSoporte
              titulo={`${clave(t.numero)} · ${t.titulo}`}
              soporte={s}
              migas={[{ href: '/soporte', nombre: s ? 'Tickets' : 'Mis tickets' }]}
            />
            <Mensaje ok="HD-1026 recibido. Te avisamos aquí cuando soporte responda." />
            <DetalleTicket
              t={t}
              hilo={s ? HILO : HILO.filter((h) => !h.interna)}
              captura="/thecoffee/icon.png"
              soporte={s}
              responsables={[
                { id: 'c', nombre: 'Carlos Valencia' },
                { id: 's', nombre: 'Sebastián Cervera' },
                { id: 'm', nombre: 'Cacho Marín' },
              ]}
            />
          </>
        );
      }
      case 'ajustes':
        return (
          <>
            <EncabezadoSoporte titulo="Ajustes" soporte migas={[{ href: '/soporte', nombre: 'Tickets' }]} />
            <AjustesSoporte
              ajustes={{
                id: true,
                responsable_default: 'c',
                correos: ['carlos@ejemplo.mx', 'sebastian@ejemplo.mx'],
                avisar_nuevos: true,
                avisar_comentarios: true,
                actualizado_en: hace(1),
              }}
              responsables={[
                { id: 'c', nombre: 'Carlos Valencia' },
                { id: 's', nombre: 'Sebastián Cervera' },
              ]}
              fallidos={[
                {
                  id: 'a',
                  numero: 1019,
                  para: 'sebastian@ejemplo.mx',
                  evento: 'nuevo',
                  ultimo_error: '550 5.1.1 The email account that you tried to reach does not exist.',
                  intentos: 5,
                  creado_en: hace(2),
                },
              ]}
              enCola={2}
            />
          </>
        );
      default:
        return (
          <>
            <EncabezadoSoporte
              titulo="Help Desk"
              soporte
              descripcion="Problemas y mejoras que reporta la gente del portal. Arrastra una tarjeta o usa «Mover a» para cambiarla de columna."
            />
            <VistaSoporte
              tickets={TICKETS}
              vista={vista === 'lista' ? 'lista' : 'tablero'}
              filtros={{
                q: P.get('q') ?? undefined,
                marca: P.get('marca') ?? undefined,
                estado: P.get('estado') ?? undefined,
              }}
              ahoraMs={Date.now()}
            />
          </>
        );
    }
  })();
  return (
    <Marco
      perfil={perfil}
      seccion="soporte"
      visibles={externo ? ['franquiciatarios'] : ['costeo', 'crm', 'sucursales', 'bi']}
    >
      <p className="aviso">PRUEBA VISUAL · DATOS SINTÉTICOS · Sin Auth ni conexión a bases de datos</p>
      {contenido}
    </Marco>
  );
}
