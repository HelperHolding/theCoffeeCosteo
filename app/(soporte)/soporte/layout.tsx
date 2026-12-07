import { sesionSoporte } from '@/lib/supabase/sesion';
import { modulosVisibles } from '@/lib/portal/modulos';
import { Marco } from '@/components/portal/marco';
import '@/components/portal/vitrina.css';
export const dynamic = 'force-dynamic';

/** Help Desk: lo abre cualquier usuario activo (interno o externo), con la marca de su rol. */
export default async function SoporteLayout({ children }: { children: React.ReactNode }) {
  const { perfil, accesos } = await sesionSoporte();
  return (
    <Marco
      key={perfil.user_id}
      perfil={{ nombre: perfil.nombre, rol: perfil.rol }}
      seccion="soporte"
      visibles={modulosVisibles(accesos, perfil.rol)}
    >
      <div className="space-y-7">{children}</div>
    </Marco>
  );
}
