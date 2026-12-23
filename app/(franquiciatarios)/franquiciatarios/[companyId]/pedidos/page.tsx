import { redirect } from 'next/navigation';

/** «Pedidos» ahora vive en Recepciones (Carlos, 2026-12-09): se conserva la ruta para enlaces y marcadores viejos. */
export default async function PaginaPedidos({ params }: { params: Promise<{ companyId: string }> }) {
  redirect(`/franquiciatarios/${(await params).companyId}/recepciones`);
}
