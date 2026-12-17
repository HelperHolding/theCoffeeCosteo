import { contextoSucursal, vistaFranquiciatario } from '@/lib/franquiciatarios/pagina';
import { vePylFranq } from '@/lib/supabase/sesion';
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
        panel: (await vistaFranquiciatario(c)) !== null,
      }}
    >
      {c.admin && <VerComo rol={c.verComo} />}
      {children}
    </MarcoFranq>
  );
}
