import { accesos, sesionRh } from '@/lib/supabase/sesion';
import { modulosVisibles } from '@/lib/portal/modulos';
import { Marco } from '@/components/portal/marco';
import '@/components/portal/vitrina.css';

export const dynamic = 'force-dynamic';

/** RH: el layout exige la fila 'rh' en perfil_modulos (sesionRh); sin ella, Inicio. La página lo vuelve a exigir. */
export default async function RhLayout({ children }: { children: React.ReactNode }) {
  const { db, perfil } = await sesionRh();
  return (
    <Marco
      key={perfil.user_id}
      perfil={{ nombre: perfil.nombre, rol: perfil.rol }}
      seccion="rh"
      visibles={modulosVisibles(await accesos(db, perfil.user_id), perfil.rol)}
    >
      <div className="vitrina space-y-7">{children}</div>
    </Marco>
  );
}
