import { notFound } from 'next/navigation';
import { ClipboardCheck, History, Send } from 'lucide-react';
import { contextoSucursal } from '@/lib/franquiciatarios/pagina';
import { baristaElegido, leerBaristas } from '@/lib/franquiciatarios/servidor';
import { destinosTraspaso, leerTraspasos } from '@/lib/franquiciatarios/traspasos-servidor';
import { porRecibir } from '@/lib/franquiciatarios/traspasos';
import { leerExistencias } from '@/lib/franquiciatarios/existencias-servidor';
import { diaOperacion } from '@/lib/franquiciatarios/dia';
import { configDe } from '@/lib/sucursales/config';
import { Encabezado } from '@/components/portal/piezas';
import { Pestanas } from '@/components/franquiciatarios/pestanas';
import { NombreDeclarado, QuienEres } from '@/components/franquiciatarios/quien-eres';
import {
  NuevoTraspaso,
  TraspasoPorRecibir,
  TraspasoTarjeta,
  type ArticuloTraspaso,
} from '@/components/franquiciatarios/traspasos';

export const dynamic = 'force-dynamic';

const nombreDe = (id: number) => configDe(id)?.nombre ?? `Sucursal ${id}`;

/**
 * Traspasos entre sucursales (migración 133): solo donde la regla lo permite (franq_traspaso_grupos: hoy las 11
 * propias de GDL). Todos los de la sucursal ven y confirman lo que llega; la gerencia envía, cancela y resuelve.
 */
export default async function PaginaTraspasos({
  params,
  searchParams,
}: {
  params: Promise<{ companyId: string }>;
  searchParams: Promise<{ vista?: string }>;
}) {
  const c = await contextoSucursal(params);
  const destinos = await destinosTraspaso(c.db, c.companyId);
  if (!destinos.length) notFound();
  const pedida = (await searchParams).vista ?? 'por-recibir';
  const vista = pedida === 'nuevo' && !c.gestor ? 'por-recibir' : pedida;
  const hoy = diaOperacion();
  const encabezado = (
    <Encabezado
      area={c.cfg.nombre}
      titulo="Traspasos"
      descripcion="Artículos que se pasan entre sucursales de Guadalajara: salen del inventario al enviar y entran al de la otra cuando los confirma."
    />
  );
  const baristas = c.rol === 'barista' ? await leerBaristas(c.db, c.companyId) : [];
  const elegido = c.rol === 'barista' ? await baristaElegido(baristas, c.companyId) : null;
  if (c.rol === 'barista' && !elegido)
    return (
      <>
        {encabezado}
        <QuienEres companyId={c.companyId} nombres={baristas.filter((b) => b.activo)} />
      </>
    );

  const [traspasos, existencias] = await Promise.all([
    leerTraspasos(c.db, c.companyId, { hoy, costos: c.gestor }),
    vista === 'nuevo' ? leerExistencias(c.db, c.cfg) : Promise.resolve(null),
  ]);
  const lista = traspasos ?? [];
  const pendientes = porRecibir(lista, c.companyId);
  const recibidos = lista.filter((t) => t.destino === c.companyId && t.estado !== 'enviado');
  const enviados = lista.filter((t) => t.origen === c.companyId);
  const transito = enviados.reduce((s, t) => s + t.pendientes, 0);
  const base = `/franquiciatarios/${c.companyId}/traspasos`;
  const articulos: ArticuloTraspaso[] = existencias
    ? existencias.filas.map((f) => ({
        id: f.insumoId,
        nombre: f.nombre,
        unidad: f.unidad,
        esperado: f.esperado,
      }))
    : [];

  return (
    <>
      {encabezado}
      {elegido && <NombreDeclarado companyId={c.companyId} nombre={elegido.nombre} />}
      <Pestanas
        base={base}
        actual={vista}
        items={[
          { clave: 'por-recibir', nombre: 'Por recibir', icono: ClipboardCheck, cuenta: pendientes.length },
          { clave: 'enviados', nombre: 'Enviados', icono: History, cuenta: transito },
          ...(c.gestor ? [{ clave: 'nuevo', nombre: 'Nuevo traspaso', icono: Send }] : []),
        ]}
      />
      {traspasos === null && <p className="aviso">No se pudieron leer los traspasos. Intenta de nuevo.</p>}

      {vista === 'nuevo' ? (
        existencias === null ? (
          <p className="aviso">No se pudo leer el inventario de la sucursal. Intenta de nuevo.</p>
        ) : (
          <NuevoTraspaso
            companyId={c.companyId}
            destinos={destinos
              .map((id) => ({ id, nombre: nombreDe(id) }))
              .sort((a, b) => a.nombre.localeCompare(b.nombre))}
            articulos={articulos}
          />
        )
      ) : vista === 'enviados' ? (
        <section aria-labelledby="tr-env" className="space-y-3">
          <h2 id="tr-env" className="text-lg">
            Enviados por esta sucursal
          </h2>
          {transito > 0 && (
            <p className="text-sm text-ink-2">
              Lo que no llegó queda en tránsito: la gerencia marca si regresó (vuelve a tu inventario) o se
              perdió.
            </p>
          )}
          {enviados.length ? (
            <ul className="grid gap-3 lg:grid-cols-2">
              {enviados.map((t) => (
                <TraspasoTarjeta
                  key={t.id}
                  companyId={c.companyId}
                  t={t}
                  otra={nombreDe(t.destino)}
                  gestor={c.gestor}
                />
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">Esta sucursal no ha enviado traspasos.</p>
          )}
        </section>
      ) : (
        <div className="space-y-6">
          <section aria-labelledby="tr-por" className="space-y-3">
            <h2 id="tr-por" className="text-lg">
              Por recibir
            </h2>
            {pendientes.length ? (
              <ul className="space-y-3">
                {pendientes.map((t) => (
                  <TraspasoPorRecibir key={t.id} companyId={c.companyId} t={t} origen={nombreDe(t.origen)} />
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">No hay traspasos por recibir.</p>
            )}
          </section>
          {recibidos.length > 0 && (
            <section aria-labelledby="tr-rec" className="space-y-3">
              <h2 id="tr-rec" className="text-lg">
                Recibidos
              </h2>
              <ul className="grid gap-3 lg:grid-cols-2">
                {recibidos.map((t) => (
                  <TraspasoTarjeta
                    key={t.id}
                    companyId={c.companyId}
                    t={t}
                    otra={nombreDe(t.origen)}
                    gestor={c.gestor}
                  />
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
    </>
  );
}
