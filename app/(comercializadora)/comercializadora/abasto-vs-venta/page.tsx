// app/(comercializadora)/comercializadora/abasto-vs-venta/page.tsx
// Abasto vs Venta (spec 2026-12-21-abasto-vs-venta-design.md): lo que no se pudo surtir en la semana y qué pasó con su compra.
import Link from 'next/link';
import { Encabezado } from '@/components/portal/piezas';
import { sesionComercializadora } from '@/lib/supabase/sesion';
import { fechaCorta, hoyCdmx } from '@/lib/comercializadora/fechas';
import { leerReporteSemanal, semanaDeUrl } from '@/lib/comercializadora/reporteSemanal';
import { leerDatosCompras } from '@/lib/comercializadora/compras/datos';
import { leerEstatusSku, leerHistorialOc } from '@/lib/comercializadora/abasto/datos';
import { finSemana, sumar } from '../../../../supabase/functions/_shared/reporte/fechas.ts';
import { indicadores, periodoDe } from '../../../../supabase/functions/_shared/compras/tablero.ts';
import { armarChoque } from '../../../../supabase/functions/_shared/abasto/choque.ts';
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
  const [r, compras, estatus] = await Promise.all([
    leerReporteSemanal(semana, sp.forzar === '1'),
    // Las OCs ya recibidas solo están en el historial (com_compras_oc.lineas): sin él la causa sería engañosa.
    Promise.all([leerDatosCompras(db), leerHistorialOc(db)]).then(
      ([x, historial]) => ({ ok: true as const, datos: { ...x.datos, historial } }),
      (e) => ({ ok: false as const, error: String((e as Error)?.message ?? e) }),
    ),
    leerEstatusSku(db).catch(() => ({}) as Record<string, string | null>),
  ]);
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
    </Encabezado>
  );
  if (!r.ok)
    return (
      <>
        {encabezado}
        <p role="alert" className="rounded-lg bg-bad-soft px-3 py-2 text-sm text-bad">{r.error}</p>
      </>
    );
  const x = r.reporte;
  const k = compras.ok
    ? indicadores(compras.datos, { periodo: semana, categoria: null, proveedor: null, comprador: null }, periodoDe(semana, hoy))
    : null;
  return (
    <>
      {encabezado}
      {r.aviso && <p role="status" className="mb-3 rounded-lg bg-warn-soft px-3 py-2 text-sm text-warn">{r.aviso}</p>}
      <SeccionTitulo num="01">Resumen de la semana</SeccionTitulo>
      <ResumenAbasto venta={x.ventas.ok ? x.ventas.datos.total : null} surtido={x.surtido.ok ? x.surtido.datos : null} k={k} />
      <SeccionTitulo num="02">Lo que faltó y por qué</SeccionTitulo>
      {!x.faltantes ? (
        <p role="status" className="rounded-lg bg-warn-soft px-3 py-2 text-sm text-warn">
          Actualiza el reporte para ver el faltante por artículo (este se calculó antes de que existiera).
        </p>
      ) : !x.faltantes.ok ? (
        <ErrorSeccion error={x.faltantes.error} />
      ) : !compras.ok ? (
        <ErrorSeccion error={compras.error} />
      ) : (
        <ChoqueVista ch={armarChoque(x.faltantes.datos, compras.datos, estatus)} />
      )}
      <p className="mt-8 border-t border-line pt-4 text-center text-xs text-muted-foreground">
        Faltante = lo pedido menos lo que salió en los paquetes enviados hasta el domingo, en las OVs con incidencia «Sin stock» de la semana
        (las reposiciones posteriores no cuentan). Venta no surtida sin IVA, al precio de la línea.
        OC que lo cubría: emitida antes del surtido y con ese artículo todavía pendiente ese día (pedido menos lo recibido hasta esa fecha). Causa, en este orden:
        proveedor atrasado (su llegada ya había pasado), se pidió tarde (llegaba después), fuera del plan (no es Compra Recurrente), no se pidió.
      </p>
    </>
  );
}
