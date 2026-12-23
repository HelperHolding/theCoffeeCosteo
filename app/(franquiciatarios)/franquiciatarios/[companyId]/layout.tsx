import { contextoSucursal, vistaFranquiciatario } from '@/lib/franquiciatarios/pagina';
import { vePylFranq } from '@/lib/supabase/sesion';
import { destinosTraspaso } from '@/lib/franquiciatarios/traspasos-servidor';
import { MarcoFranq } from '@/components/franquiciatarios/marco-franq';
import { VerComo } from '@/components/franquiciatarios/ver-como';

export const dynamic = 'force-dynamic';

export default async function SucursalLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ companyId: string }>;
}) {
  const c = await contextoSucursal(params);
  const [panel, destinos] = await Promise.all([vistaFranquiciatario(c), destinosTraspaso(c.db, c.companyId)]);
  return (
    <MarcoFranq
      s={c}
      franquicia={{
        companyId: c.companyId,
        nombre: c.cfg.nombre,
        gestor: c.gestor,
        pyl: vePylFranq(c.rol),
        varias: c.sucursales.size > 1,
        // El mismo filtro que las páginas del grupo (para el admin, solo las de un franquiciatario activo).
        panel: panel !== null,
        // Traspasos solo donde la regla lo permite (franq_traspaso_grupos: hoy las 11 propias de GDL).
        traspasos: destinos.length > 0,
      }}
    >
      {c.admin && <VerComo rol={c.verComo} />}
      {children}
    </MarcoFranq>
  );
}
