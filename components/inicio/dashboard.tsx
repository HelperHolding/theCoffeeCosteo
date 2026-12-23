import { Suspense } from 'react';
import Link from 'next/link';
import { LifeBuoy } from 'lucide-react';
import type { IdModulo } from '@/lib/portal/modulos';
import { Encabezado, Vacio } from '@/components/portal/piezas';
import { EsqueletoBloque } from './bloque';
import { BloqueBi, BloqueComercializadora, BloqueCosteo, BloqueCrm, BloqueFranquiciatarios } from './bloques';
import { MexicoResumen } from './mexico';
import { Button } from '@/components/ui/button';
import { ContadorAyuda } from '@/components/soporte/contador-ayuda';

/** Bloques de módulo en el orden del dashboard (Sucursales va arriba como Tablero México). */
const ORDEN: { id: Exclude<IdModulo, 'sucursales'>; Bloque: () => Promise<React.ReactNode> }[] = [
  { id: 'bi', Bloque: BloqueBi },
  { id: 'costeo', Bloque: BloqueCosteo },
  { id: 'crm', Bloque: BloqueCrm },
  { id: 'comercializadora', Bloque: BloqueComercializadora },
  { id: 'franquiciatarios', Bloque: BloqueFranquiciatarios },
];

const fechaLarga = () =>
  new Intl.DateTimeFormat('es-MX', {
    timeZone: 'America/Mexico_City',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(new Date());

/**
 * Dashboard de Inicio. Solo monta los bloques de los módulos visibles para el usuario (nunca consulta uno sin acceso)
 * y cada bloque va en su propio Suspense con su esqueleto. Entrada escalonada (vitrina.css, .tarjeta-entrada): el
 * único movimiento orquestado de la portada; con movimiento reducido no se mueve.
 */
export function Dashboard({
  nombre,
  visibles,
  externo = false,
}: {
  nombre: string;
  visibles: IdModulo[];
  /** Externo al grupo (franquiciatario): el resumen es de sus sucursales, sin el Tablero México. */
  externo?: boolean;
}) {
  const bloques = ORDEN.filter((b) => visibles.includes(b.id));
  return (
    <>
      <Encabezado
        area={`Hola, ${nombre}`}
        titulo="Resumen de hoy"
        descripcion={
          <span className="first-letter:uppercase">{fechaLarga()} · lo más importante de cada módulo</span>
        }
      >
        {/* Help Desk: lo pendiente (respuestas nuevas o, para soporte, tickets por atender). */}
        <Button asChild variant="outline" size="sm">
          <Link href="/soporte">
            <LifeBuoy aria-hidden="true" /> Ayuda
            <ContadorAyuda />
          </Link>
        </Button>
      </Encabezado>
      {!visibles.length ? (
        <Vacio titulo="Todavía no tienes módulos">Pide a quien administra el portal que te dé acceso.</Vacio>
      ) : (
        <div className="space-y-5">
          {visibles.includes('sucursales') && (
            <div className="tarjeta-entrada" style={{ '--i': 0 } as React.CSSProperties}>
              <MexicoResumen externo={externo} />
            </div>
          )}
          {bloques.length > 0 && (
            // Mosaico: columnas que se llenan de arriba abajo; cada tarjeta mide lo que su contenido (sin estirar).
            <div className="columns-1 gap-5 md:columns-2 2xl:columns-3">
              {bloques.map(({ id, Bloque }, i) => (
                <div
                  key={id}
                  className="tarjeta-entrada mb-5 break-inside-avoid"
                  style={{ '--i': i + 1 } as React.CSSProperties}
                >
                  <Suspense fallback={<EsqueletoBloque modulo={id} />}>
                    <Bloque />
                  </Suspense>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </>
  );
}
