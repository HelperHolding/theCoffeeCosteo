'use client';
import type { PedidoVista } from '@/lib/sucursales/contratos';
import { etiquetaOrigen } from '@/lib/sucursales/metricas';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { dinero, fechaCorta } from './formato';
import { COLOR_ORIGEN, Etiqueta, TIPOS, colorPago, tipoPersonalizacion } from './colores';
import { BotonEtiqueta } from './etiqueta';
import { IdsRappi } from './ids-rappi';
import type { TiendaRappi } from '@/lib/sucursales/rappi-tiendas';

/** Detalle de un pedido: líneas y personalizaciones con su importe, descuento en % (ya aplicado). */
export function DetallePedido({
  pedido,
  moneda,
  alCerrar,
  sucursal,
  tienda,
  tiendasRappi = null,
  conEtiqueta = true,
}: {
  pedido: PedidoVista | null;
  moneda: string;
  alCerrar: () => void;
  /** Tablero de México: de qué sucursal es la orden. */
  sucursal?: string;
  /** Y su número de tienda. */
  tienda?: number;
  /** Y sus tiendas en el portal de Rappi (null = no se pudieron leer: no se dice nada). */
  tiendasRappi?: TiendaRappi[] | null;
  /** Imprimir etiquetas solo desde la sucursal (no en el Tablero de México). */
  conEtiqueta?: boolean;
}) {
  const delPortal =
    pedido?.origen === 'rappi' &&
    !!pedido.numeroPedidoRappi &&
    String(pedido.id) === pedido.numeroPedidoRappi;
  return (
    <Dialog open={pedido !== null} onOpenChange={(o) => !o && alCerrar()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto rounded-2xl border-line bg-surface sm:max-w-xl">
        {pedido && (
          <>
            <DialogHeader>
              <DialogTitle className="font-display">
                {/* Pedido del portal de Rappi: su id ES el número de orden de Rappi (no hay pedido POS). */}
                {delPortal ? 'Pedido Rappi' : 'Pedido POS'} {pedido.id} · {dinero(pedido.ventaCent, moneda)}
              </DialogTitle>
              {pedido.origen === 'rappi' && !delPortal && (
                // Identificador distinto del pedido POS: no lo reemplaza ni se reconstruye si la API no lo trae.
                <p className="text-sm">
                  Orden Rappi{' '}
                  {pedido.numeroPedidoRappi ? (
                    <span className="tabular font-medium">{pedido.numeroPedidoRappi}</span>
                  ) : (
                    <span className="text-muted-foreground">no disponible en la API</span>
                  )}
                </p>
              )}
              <DialogDescription className="flex flex-wrap items-center gap-1.5">
                {sucursal && <span className="font-medium text-ink">{sucursal}</span>}
                <span>
                  {fechaCorta(pedido.fecha)}, {pedido.hora}
                </span>
                <Etiqueta color={colorPago(pedido.metodo)}>{pedido.pago}</Etiqueta>
                <Etiqueta color={COLOR_ORIGEN[pedido.origen]}>{etiquetaOrigen[pedido.origen]}</Etiqueta>
                {pedido.descuentoCent > 0 && <span>Descuento {dinero(pedido.descuentoCent, moneda)}</span>}
              </DialogDescription>
              {tienda !== undefined && (
                <p className="text-sm">
                  <span className="tabular">Tienda {tienda}</span>
                  <IdsRappi tiendas={tiendasRappi} />
                </p>
              )}
              {conEtiqueta && pedido.lineas.length > 0 && (
                <div className="pt-1">
                  <BotonEtiqueta
                    pedido={pedido}
                    texto={
                      pedido.lineas.length === 1
                        ? 'Imprimir etiqueta'
                        : `Imprimir ${pedido.lineas.length} etiquetas (una por producto)`
                    }
                  />
                </div>
              )}
            </DialogHeader>
            <table className="tabla w-full text-sm">
              <caption className="sr-only">Productos del pedido</caption>
              <thead>
                <tr>
                  <th scope="col" className="whitespace-normal">
                    Producto y personalizaciones
                  </th>
                  <th scope="col" className="numero">
                    Importe
                  </th>
                </tr>
              </thead>
              <tbody>
                {pedido.lineas.map((l, i) => (
                  <tr key={`${l.codigo}-${i}`} className="align-top">
                    <td>
                      <p className="font-medium">{l.nombre}</p>
                      {l.descuentoPct > 0 && (
                        <p className="text-xs text-muted-foreground">
                          Descuento {l.descuentoPct} % (ya aplicado)
                        </p>
                      )}
                      {l.customs.length > 0 && (
                        <ul className="mt-1.5 flex flex-wrap gap-1.5" aria-label="Personalizaciones">
                          {l.customs.map((c, j) => {
                            const tipo = TIPOS[tipoPersonalizacion(c.nombre)];
                            return (
                              <li key={`${c.codigo}-${j}`}>
                                <Etiqueta color={tipo.color} titulo={tipo.nombre}>
                                  {c.nombre}
                                  {c.importeCent !== 0 && (
                                    <span className="tabular text-muted-foreground">
                                      +{dinero(c.importeCent, moneda)}
                                    </span>
                                  )}
                                </Etiqueta>
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </td>
                    <td className="numero">
                      <span className="block">{dinero(l.importeCent, moneda)}</span>
                      {pedido.lineas.length > 1 && (
                        <BotonEtiqueta pedido={pedido} indices={[i]} className="mt-1.5" />
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="text-xs text-muted-foreground">
              El importe de cada producto ya tiene aplicado su descuento; las personalizaciones con costo se
              suman aparte. Total del pedido = productos + personalizaciones.
            </p>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
