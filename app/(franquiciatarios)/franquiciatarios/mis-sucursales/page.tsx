import { Suspense } from 'react';
import { Encabezado } from '@/components/portal/piezas';
import { MarcoFranq } from '@/components/franquiciatarios/marco-franq';
import { VerComo } from '@/components/franquiciatarios/ver-como';
import { EsqueletoPanel, SelectorPeriodo } from '@/components/franquiciatarios/panel';
import { DatosRendimiento } from '@/components/franquiciatarios/panel-datos';
import { contextoFranquiciatario } from '@/lib/franquiciatarios/pagina';
import { periodoValido } from '@/lib/franquiciatarios/panel/calculos';

export const dynamic = 'force-dynamic';

/** Solo franquiciatario (o admin): a gerente y baristas les responde 404. */
export default async function Rendimiento({ searchParams }: { searchParams: Promise<{ periodo?: string }> }) {
  const c = await contextoFranquiciatario();
  const periodo = periodoValido((await searchParams).periodo);
  return (
    <MarcoFranq s={c.s} franquicia={{ panel: true }}>
      {c.s.admin && <VerComo rol={c.s.verComo} />}
      <Encabezado
        area="Mis sucursales"
        titulo="Rendimiento"
        descripcion="Cómo van tus sucursales en el periodo, qué no se está haciendo y qué hay que revisar."
      >
        <SelectorPeriodo actual={periodo} ruta="/franquiciatarios/mis-sucursales" />
      </Encabezado>
      <Suspense key={periodo} fallback={<EsqueletoPanel tarjetas={c.sucursales.length} />}>
        <DatosRendimiento db={c.s.db} sucursales={c.sucursales} cfgs={c.cfgs} periodo={periodo} />
      </Suspense>
    </MarcoFranq>
  );
}
