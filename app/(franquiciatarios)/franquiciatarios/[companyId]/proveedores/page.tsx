import { contextoGestor } from '@/lib/franquiciatarios/pagina';
import { leerProveedores } from '@/lib/franquiciatarios/compras-servidor';
import { Encabezado } from '@/components/portal/piezas';
import { ProveedoresFranq } from '@/components/franquiciatarios/proveedores';

export const dynamic = 'force-dynamic';

/** Proveedores de la sucursal (cada una tiene los suyos). Solo gerencia; la cuenta de baristas recibe un 404. */
export default async function PaginaProveedores({ params }: { params: Promise<{ companyId: string }> }) {
  const c = await contextoGestor(params);
  const proveedores = await leerProveedores(c.db, c.companyId);
  return (
    <>
      <Encabezado
        area={c.cfg.nombre}
        titulo="Proveedores"
        descripcion="Los proveedores de esta sucursal: con ellos se hacen las compras y se registra lo que llega sin solicitud."
      />
      {proveedores ? (
        <ProveedoresFranq companyId={c.companyId} proveedores={proveedores} />
      ) : (
        <p className="aviso">No se pudieron leer los proveedores. Intenta de nuevo.</p>
      )}
    </>
  );
}
