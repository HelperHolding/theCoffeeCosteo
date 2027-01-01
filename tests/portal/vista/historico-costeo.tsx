import { HistoricoCosteo } from '../../../components/recetas/historico-costeo';
import { Encabezado } from '../../../components/portal/piezas';

/** ?historico-costeo: histórico de Costeo con cortes sintéticos. */
export const VistaHistoricoCosteo = () => (
  <main className="mx-auto max-w-6xl space-y-6 p-6">
    <Encabezado area="Costeo" titulo="Histórico" descripcion="PRUEBA VISUAL · DATOS SINTÉTICOS" />
    <HistoricoCosteo
      hoy="2027-01-10"
      cortes={[
        { id: 3, fecha: '2027-01-08', creado_en: '2027-01-09T05:50:00Z', origen: 'automatico', nombre: null },
        { id: 2, fecha: '2027-01-05', creado_en: '2027-01-05T18:12:00Z', origen: 'manual', nombre: 'Antes del alza de leche' },
        { id: 1, fecha: '2027-01-01', creado_en: '2027-01-01T20:00:00Z', origen: 'automatico', nombre: null },
      ]}
    />
  </main>
);
