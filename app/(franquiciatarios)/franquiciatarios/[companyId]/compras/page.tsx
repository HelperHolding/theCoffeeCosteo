import { ShoppingCart, Truck } from 'lucide-react';
import { contextoGestor } from '@/lib/franquiciatarios/pagina';
import { leerPedidosSucursal } from '@/lib/franquiciatarios/pedidos-servidor';
import { armarPedidos } from '@/lib/franquiciatarios/pedidos';
import {
  DIAS_COMPRAS,
  leerComprasGestor,
  leerNombresProveedores,
} from '@/lib/franquiciatarios/compras-servidor';
import { diaOperacion, sumarDias } from '@/lib/franquiciatarios/dia';
import { Encabezado } from '@/components/portal/piezas';
import { PedidosFranq } from '@/components/franquiciatarios/pedidos';
import { CompraGestor, NuevaCompra } from '@/components/franquiciatarios/compras';
import { Pestanas } from '@/components/franquiciatarios/pestanas';

export const dynamic = 'force-dynamic';

/**
 * Compras de la sucursal (solo gerencia): el registro de los pedidos a la Comercializadora (se hacen en Shopify y
 * llegan solos) y las compras a los proveedores de la sucursal, que se crean aquí con precio. Lo que se compra se
 * recibe en Recepciones.
 */
export default async function PaginaCompras({
  params,
  searchParams,
}: {
  params: Promise<{ companyId: string }>;
  searchParams: Promise<{ vista?: string }>;
}) {
  const c = await contextoGestor(params);
  const vista = (await searchParams).vista === 'proveedores' ? 'proveedores' : 'comercializadora';
  const base = `/franquiciatarios/${c.companyId}/compras`;
  const encabezado = (
    <Encabezado
      area={c.cfg.nombre}
      titulo="Compras"
      descripcion="Lo que la sucursal pidió a la Comercializadora y a sus proveedores, con montos. Se recibe en Recepciones."
    />
  );
  const pestanas = (
    <Pestanas
      base={base}
      actual={vista}
      items={[
        { clave: 'comercializadora', nombre: 'Comercializadora', icono: Truck },
        { clave: 'proveedores', nombre: 'Proveedores', icono: ShoppingCart },
      ]}
    />
  );

  if (vista === 'proveedores') {
    const desde = `${sumarDias(diaOperacion(), -DIAS_COMPRAS)}T00:00:00-06:00`;
    const [compras, proveedores, insumos] = await Promise.all([
      leerComprasGestor(c.db, c.companyId, desde),
      leerNombresProveedores(c.db, c.companyId),
      c.db.from('franq_insumos').select('*').eq('company_id', c.companyId),
    ]);
    const abiertas = (compras ?? []).filter((x) => x.estado === 'solicitada');
    const resto = (compras ?? []).filter((x) => x.estado !== 'solicitada');
    return (
      <>
        {encabezado}
        {pestanas}
        <NuevaCompra companyId={c.companyId} proveedores={proveedores} insumos={insumos.data ?? []} />
        {compras === null ? (
          <p className="aviso">No se pudieron leer las compras. Intenta de nuevo.</p>
        ) : !compras.length ? (
          <p className="text-sm text-muted-foreground">Aún no hay compras a proveedores.</p>
        ) : (
          <div className="space-y-6">
            {abiertas.length > 0 && (
              <section aria-labelledby="abiertas" className="space-y-3">
                <h2 id="abiertas" className="text-lg">
                  Por recibir
                </h2>
                <ul className="space-y-3">
                  {abiertas.map((x) => (
                    <CompraGestor key={x.id} companyId={c.companyId} compra={x} />
                  ))}
                </ul>
              </section>
            )}
            {resto.length > 0 && (
              <section aria-labelledby="historial" className="space-y-3">
                <h2 id="historial" className="text-lg">
                  Recibidas y canceladas
                </h2>
                <ul className="space-y-3">
                  {resto.map((x) => (
                    <CompraGestor key={x.id} companyId={c.companyId} compra={x} />
                  ))}
                </ul>
              </section>
            )}
          </div>
        )}
      </>
    );
  }

  const [lectura, recepciones] = await Promise.all([
    leerPedidosSucursal(c.cfg),
    c.db.from('franq_recepciones').select('*').eq('company_id', c.companyId),
  ]);
  return (
    <>
      {encabezado}
      {pestanas}
      <p className="text-sm text-ink-2">
        Los pedidos a la Comercializadora se hacen en Shopify y aparecen aquí solos. Se reciben en
        Recepciones.
      </p>
      {!lectura.ok || recepciones.error ? (
        <p className="aviso">
          {lectura.ok ? 'No se pudieron leer las recepciones. Intenta de nuevo.' : lectura.error}
        </p>
      ) : (
        <PedidosFranq
          companyId={c.companyId}
          conMontos
          recibir={false}
          pedidos={armarPedidos(lectura.filas, recepciones.data ?? [], { conMontos: true })}
        />
      )}
    </>
  );
}
