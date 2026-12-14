import { ClipboardCheck, History, PackagePlus } from 'lucide-react';
import { contextoSucursal } from '@/lib/franquiciatarios/pagina';
import { baristaElegido, leerBaristas } from '@/lib/franquiciatarios/servidor';
import { leerPedidosSucursal } from '@/lib/franquiciatarios/pedidos-servidor';
import { armarPedidos, DIAS_RECEPCION } from '@/lib/franquiciatarios/pedidos';
import { leerComprasRecepcion, leerNombresProveedores } from '@/lib/franquiciatarios/compras-servidor';
import { equivalenciasLista, leerEntradasHoy } from '@/lib/franquiciatarios/existencias-servidor';
import {
  conversionesDePedido,
  pesablesDePedido,
  type DestinoSku,
  type Pesable,
} from '@/lib/franquiciatarios/existencias';
import type { FranqInsumo } from '@/lib/franquiciatarios/tipos';
import { diaOperacion, sumarDias } from '@/lib/franquiciatarios/dia';
import { leerFacturas } from '@/lib/franquiciatarios/facturas-servidor';
import { Encabezado } from '@/components/portal/piezas';
import { PedidosFranq } from '@/components/franquiciatarios/pedidos';
import { CompraPorRecibir, CompraRecibida, SinSolicitud } from '@/components/franquiciatarios/recepciones';
import { AvisoFactura } from '@/components/franquiciatarios/factura';
import { ListaEntradas } from '@/components/franquiciatarios/existencias';
import { Pestanas } from '@/components/franquiciatarios/pestanas';
import { NombreDeclarado, QuienEres } from '@/components/franquiciatarios/quien-eres';

export const dynamic = 'force-dynamic';

/**
 * Recepciones: todo lo que llega a la sucursal (pedidos de la Comercializadora hechos en Shopify y compras a
 * proveedores) se recibe aquí cantidad por cantidad, con registro de diferencias, y entra al inventario. Cualquier rol
 * (la cuenta de baristas con su nombre declarado y sin precios). Antes eran «Pedidos» y «Entradas».
 */
export default async function PaginaRecepciones({
  params,
  searchParams,
}: {
  params: Promise<{ companyId: string }>;
  searchParams: Promise<{ vista?: string }>;
}) {
  const c = await contextoSucursal(params);
  const vista = (await searchParams).vista ?? 'por-recibir';
  const hoy = diaOperacion();
  const encabezado = (
    <Encabezado
      area={c.cfg.nombre}
      titulo="Recepciones"
      descripcion="Lo que llega a la sucursal: se cuenta al recibir, se anotan las diferencias y entra al inventario."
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

  const desde = sumarDias(hoy, -DIAS_RECEPCION);
  const [lectura, recepciones, compras, proveedores, entradas] = await Promise.all([
    leerPedidosSucursal(c.cfg),
    c.db.from('franq_recepciones').select('*').eq('company_id', c.companyId),
    leerComprasRecepcion(c.db, c.companyId, desde),
    vista === 'sin-solicitud' ? leerNombresProveedores(c.db, c.companyId) : Promise.resolve([]),
    vista === 'recibido' || vista === 'sin-solicitud' ? leerEntradasHoy(c.db, c.cfg) : Promise.resolve(null),
  ]);
  // Sin montos en Recepciones, para cualquier rol: los precios viven en Compras.
  const pedidos = lectura.ok ? armarPedidos(lectura.filas, recepciones.data ?? [], { conMontos: false }) : [];
  const pedidosPorRecibir = pedidos.filter((p) => p.recibible);
  const pedidosRecibidos = pedidos.filter(
    (p) => p.recepcion && p.recepcion.registrado_en.slice(0, 10) >= desde,
  );
  // Lo que se pesa al recibir (migración 113): SKUs que van a un solo insumo en kg, gramos, litros o ml.
  let pesables: Record<string, Pesable> = {};
  // Cuánto entra al inventario por SKU (la misma conversión con la que se guarda), para confirmarlo antes.
  let conversiones: Record<string, DestinoSku[]> | null = null;
  if (vista === 'por-recibir' && pedidosPorRecibir.length) {
    const ins = await c.db.from('franq_insumos').select('*').eq('company_id', c.companyId);
    const lista = (ins.data ?? []) as FranqInsumo[];
    const eq = ins.error ? null : await equivalenciasLista(lista);
    if (eq) {
      const datos = {
        skus: pedidosPorRecibir.flatMap((p) => p.lineas.map((l) => l.sku)),
        equivalencias: eq.equivalencias,
        insumos: lista,
        presentaciones: eq.presentaciones,
      };
      pesables = pesablesDePedido(datos);
      conversiones = conversionesDePedido(datos);
    }
  }
  const comprasPorRecibir = (compras ?? []).filter((x) => !x.recepcion);
  const comprasRecibidas = (compras ?? []).filter((x) => x.recepcion);
  // Factura de cada recepción (migración 125): enlaces para abrirla solo a la gerencia (lleva precios).
  const facturas =
    vista === 'recibido'
      ? await leerFacturas(
          c.db,
          c.companyId,
          {
            recepciones: pedidosRecibidos.map((p) => p.recepcion!.id),
            compras: comprasRecibidas.map((x) => x.id),
          },
          c.gestor,
        )
      : null;
  const base = `/franquiciatarios/${c.companyId}/recepciones`;

  return (
    <>
      {encabezado}
      {elegido && <NombreDeclarado companyId={c.companyId} nombre={elegido.nombre} />}
      <Pestanas
        base={base}
        actual={vista}
        items={[
          {
            clave: 'por-recibir',
            nombre: 'Por recibir',
            icono: ClipboardCheck,
            cuenta: pedidosPorRecibir.length + comprasPorRecibir.length,
          },
          { clave: 'sin-solicitud', nombre: 'Llegó sin solicitud', icono: PackagePlus },
          { clave: 'recibido', nombre: 'Recibido', icono: History },
        ]}
      />
      <AvisoFactura />
      {!lectura.ok && <p className="aviso">Comercializadora: {lectura.error}</p>}
      {vista === 'recibido' && !facturas && (
        <p className="aviso">No se pudieron leer las facturas. Intenta de nuevo.</p>
      )}
      {(recepciones.error || compras === null) && (
        <p className="aviso">No se pudo leer todo lo recibido. Intenta de nuevo.</p>
      )}

      {vista === 'sin-solicitud' ? (
        <SinSolicitud
          companyId={c.companyId}
          proveedores={proveedores}
          insumos={entradas?.insumos ?? []}
          gestor={c.gestor}
        />
      ) : vista === 'recibido' ? (
        <div className="space-y-6">
          <section aria-labelledby="rec-com" className="space-y-3">
            <h2 id="rec-com" className="text-lg">
              Pedidos de la Comercializadora
            </h2>
            <PedidosFranq
              companyId={c.companyId}
              pedidos={pedidosRecibidos}
              conMontos={false}
              recibir={false}
              cifras={false}
              facturas={facturas?.pedidos}
              vacio={`Sin pedidos recibidos en los últimos ${DIAS_RECEPCION} días.`}
            />
          </section>
          <section aria-labelledby="rec-prov" className="space-y-3">
            <h2 id="rec-prov" className="text-lg">
              Compras a proveedores
            </h2>
            {comprasRecibidas.length ? (
              <ul className="grid gap-3 md:grid-cols-2">
                {comprasRecibidas.map((x) => (
                  <CompraRecibida
                    key={x.id}
                    compra={x}
                    companyId={c.companyId}
                    facturas={facturas ? (facturas.compras[x.id] ?? []) : undefined}
                  />
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">
                Sin compras recibidas en los últimos {DIAS_RECEPCION} días.
              </p>
            )}
          </section>
          {entradas && (
            <ListaEntradas
              companyId={c.companyId}
              insumos={entradas.insumos}
              entradas={entradas.entradas}
              gestor={c.gestor}
              hoy={entradas.hoy}
            />
          )}
        </div>
      ) : (
        <div className="space-y-6">
          <section aria-labelledby="por-com" className="space-y-3">
            <h2 id="por-com" className="text-lg">
              Pedidos de la Comercializadora
            </h2>
            <PedidosFranq
              companyId={c.companyId}
              pedidos={pedidosPorRecibir}
              conMontos={false}
              cifras={false}
              pesables={pesables}
              conversiones={conversiones}
              vacio="No hay pedidos de la Comercializadora por recibir."
            />
          </section>
          <section aria-labelledby="por-prov" className="space-y-3">
            <h2 id="por-prov" className="text-lg">
              Compras a proveedores
            </h2>
            {comprasPorRecibir.length ? (
              <ul className="space-y-3">
                {comprasPorRecibir.map((x) => (
                  <CompraPorRecibir key={x.id} companyId={c.companyId} compra={x} />
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">No hay compras a proveedores por recibir.</p>
            )}
          </section>
        </div>
      )}
    </>
  );
}
