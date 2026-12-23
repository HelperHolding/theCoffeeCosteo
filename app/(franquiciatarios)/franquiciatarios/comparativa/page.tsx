import { Suspense } from 'react';
import { Encabezado } from '@/components/portal/piezas';
import { MarcoFranq } from '@/components/franquiciatarios/marco-franq';
import { VerComo } from '@/components/franquiciatarios/ver-como';
import { EsqueletoPanel, SelectorPeriodo } from '@/components/franquiciatarios/panel';
import { DatosComparativa } from '@/components/franquiciatarios/panel-datos';
import { contextoFranquiciatario } from '@/lib/franquiciatarios/pagina';
import { periodoValido } from '@/lib/franquiciatarios/panel/calculos';

export const dynamic = 'force-dynamic';

/** Solo franquiciatario (o admin): a gerente y baristas les responde 404. */
export default async function Comparativa({ searchParams }: { searchParams: Promise<{ periodo?: string }> }) {
  const c = await contextoFranquiciatario();
  const periodo = periodoValido((await searchParams).periodo);
  return (
    <MarcoFranq s={c.s} franquicia={{ panel: true }}>
      {c.s.admin && <VerComo rol={c.s.verComo} />}
      <Encabezado
        area="Mis sucursales"
        titulo="Comparativa"
        descripcion="Tus sucursales lado a lado: las mejores en ventas, ventas en Rappi, tiempos, checklist, meta y margen."
      >
        <SelectorPeriodo actual={periodo} ruta="/franquiciatarios/comparativa" />
      </Encabezado>
      <Suspense key={periodo} fallback={<EsqueletoPanel tarjetas={c.sucursales.length} />}>
        <DatosComparativa db={c.s.db} sucursales={c.sucursales} cfgs={c.cfgs} periodo={periodo} />
      </Suspense>
    </MarcoFranq>
  );
}
