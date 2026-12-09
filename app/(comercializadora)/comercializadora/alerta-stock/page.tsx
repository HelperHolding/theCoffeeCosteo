// app/(comercializadora)/comercializadora/alerta-stock/page.tsx
import Link from 'next/link';
import { Encabezado } from '@/components/portal/piezas';
import { sesionComercializadora } from '@/lib/supabase/sesion';
import { leerAlertaStock } from '@/lib/comercializadora/alertaStockDatos';
import { filtrarAlerta, filtrosAlertaDeUrl, opcionesAlerta } from '@/lib/comercializadora/alertaStockFiltros';
import { FiltrosAlertaVista, TablaAlerta, TarjetasAlerta } from '@/components/comercializadora/alerta-stock';

type Sp = Record<string, string | string[] | undefined>;

export default async function AlertaStockPagina({ searchParams }: { searchParams: Promise<Sp> }) {
  const { db } = await sesionComercializadora();
  const d = await leerAlertaStock(db);
  const filtros = filtrosAlertaDeUrl(await searchParams);
  const filas = filtrarAlerta(d.alerta.filas, filtros);
  const horas = d.ultimaSync ? (Date.now() - Date.parse(d.ultimaSync)) / 36e5 : null;
  const hora = d.ultimaSync
    ? new Date(d.ultimaSync).toLocaleString('es-MX', {
        timeZone: 'America/Mexico_City',
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      })
    : null;
  const aviso = (t: string) => (
    <p role="status" className="mb-3 rounded-lg bg-warn-soft px-3 py-2 text-sm text-warn">
      {t}
    </p>
  );
  const sinFiltros = !filtros.nivel && !filtros.proveedor && !filtros.categoria;
  return (
    <>
      <Encabezado
        area="Comercializadora"
        titulo="Alerta de stock"
        descripcion="SKUs agotados, por agotarse o que hay que pedir, con las existencias de Zoho y la venta de los últimos 30 días."
      >
        <span className="text-sm text-ink-2">
          {hora ? `Sincronizado con Zoho: ${hora}` : 'Sin sincronización con Zoho'}
        </span>
      </Encabezado>
      {horas != null &&
        horas > d.maxEdadSyncHoras &&
        aviso(`Las existencias tienen más de ${Math.floor(horas)} h sin sincronizar con Zoho.`)}
      {d.sinMinimos && aviso('Los mínimos no se han calculado; solo se muestran Agotado y Por agotarse.')}
      {d.ventaPlan &&
        aviso(`No se pudo leer la venta de 30 días (${d.ventaPlan}); los días usan la venta del plan.`)}
      <TarjetasAlerta conteo={d.alerta.conteo} montoPedir={d.alerta.montoPedir} filtros={filtros} />
      <FiltrosAlertaVista filtros={filtros} opciones={opcionesAlerta(d.alerta.filas)} />
      {sinFiltros && d.alerta.filas.length === 0 ? (
        <p className="mb-6 rounded-2xl border border-line bg-surface p-4 text-sm text-ink-2">
          Ningún SKU en alerta.
        </p>
      ) : (
        <TablaAlerta filas={filas} />
      )}
      {filas.some((f) => f.bajoMinimo) && (
        <p className="mb-6 text-sm">
          <Link href="/comercializadora/esta-semana" className="font-semibold underline">
            Armar las OCs en Esta semana →
          </Link>
        </p>
      )}
      <p className="mt-8 border-t border-line pt-4 text-center text-xs text-muted-foreground">
        Inventario = disponible para la venta de Zoho (contable menos comprometido en OV), como en Inventario.
        Agotado: inventario ≤ 0 · Por agotarse: menos de 7 días · Pedir ya: inventario + en camino ≤ mínimo ·
        Vigilar: a 7 días de venta del mínimo. En camino cuenta solo OCs emitidas (no borradores); «atrasada»
        = su fecha de llegada ya pasó. Hasta Agotar Existencias y café solo aparecen si se agotan o están por
        agotarse.
      </p>
    </>
  );
}
