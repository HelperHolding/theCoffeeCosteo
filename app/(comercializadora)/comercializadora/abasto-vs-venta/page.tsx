// app/(comercializadora)/comercializadora/abasto-vs-venta/page.tsx
// Abasto vs Venta (spec 2026-12-21-abasto-vs-venta-design.md): lo que no se pudo surtir en la semana y qué pasó con su compra.
import Link from 'next/link';
import { Encabezado } from '@/components/portal/piezas';
import { sesionComercializadora } from '@/lib/supabase/sesion';
import { fechaCorta, hoyCdmx } from '@/lib/comercializadora/fechas';
import { semanaDeUrl } from '@/lib/comercializadora/reporteSemanal';
import { leerAbasto } from '@/lib/comercializadora/abasto/armar';
import { archivoAbasto, PIE_ABASTO } from '@/lib/comercializadora/exportar/reporteAbasto';
import { finSemana, sumar } from '../../../../supabase/functions/_shared/reporte/fechas.ts';
import { Descargar } from '@/components/comercializadora/descargar';
import { ActualizarReporte } from '@/components/comercializadora/reporte-semanal/actualizar';
import { ErrorSeccion, SeccionTitulo } from '@/components/comercializadora/reporte-semanal/piezas';
import { ResumenAbasto } from '@/components/comercializadora/abasto/resumen';
import { ChoqueVista } from '@/components/comercializadora/abasto/choque';

// Lectura en vivo de Zoho por la función del Reporte semanal (hasta 150 s; con caché de 15 min).
export const maxDuration = 300;

export default async function AbastoPagina({ searchParams }: { searchParams: Promise<{ semana?: string; forzar?: string }> }) {
  const { db } = await sesionComercializadora();
  const hoy = hoyCdmx();
  const sp = await searchParams;
  const semana = semanaDeUrl(sp.semana, hoy);
  const r = await leerAbasto(db, semana, hoy, sp.forzar === '1');
  const siguiente = sumar(semana, 7);
  const encabezado = (
    <Encabezado
      area="Comercializadora"
      titulo="Abasto vs Venta"
      descripcion={`Lo que no se pudo surtir del ${fechaCorta(semana)} al ${fechaCorta(finSemana(semana))} y qué pasó con su compra.`}
    >
      <nav aria-label="Semana" className="flex items-center gap-3 text-sm">
        <Link href={`?semana=${sumar(semana, -7)}`} className="underline">‹ Anterior</Link>
        {siguiente <= hoy && <Link href={`?semana=${siguiente}`} className="underline">Siguiente ›</Link>}
      </nav>
      <ActualizarReporte semana={semana} />
      {r.ok && <Descargar base={`/comercializadora/abasto-vs-venta/descargar?semana=${semana}`} archivoPdf={archivoAbasto(semana, 'pdf')} />}
    </Encabezado>
  );
  if (!r.ok)
    return (
      <>
        {encabezado}
        <p role="alert" className="rounded-lg bg-bad-soft px-3 py-2 text-sm text-bad">{r.error}</p>
      </>
    );
  const x = r.datos;
  return (
    <>
      {encabezado}
      {x.aviso && <p role="status" className="mb-3 rounded-lg bg-warn-soft px-3 py-2 text-sm text-warn">{x.aviso}</p>}
      <SeccionTitulo num="01">Resumen de la semana</SeccionTitulo>
      <ResumenAbasto venta={x.venta} surtido={x.surtido} k={x.k} />
      <SeccionTitulo num="02">Lo que faltó y por qué</SeccionTitulo>
      {!x.choque ? (
        <p role="status" className="rounded-lg bg-warn-soft px-3 py-2 text-sm text-warn">
          Actualiza el reporte para ver el faltante por artículo (este se calculó antes de que existiera).
        </p>
      ) : !x.choque.ok ? (
        <ErrorSeccion error={x.choque.error} />
      ) : (
        <ChoqueVista ch={x.choque.datos} />
      )}
      <p className="mt-8 border-t border-line pt-4 text-center text-xs text-muted-foreground">
        {PIE_ABASTO}
      </p>
    </>
  );
}
