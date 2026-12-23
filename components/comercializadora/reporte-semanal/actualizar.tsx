// components/comercializadora/reporte-semanal/actualizar.tsx
'use client';
import { useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';

/** Recarga la página con `forzar=1`: la página lee Zoho una sola vez y muestra el aviso si algo falla. */
export function ActualizarReporte({ semana }: { semana: string }) {
  const router = useRouter();
  const [pendiente, iniciar] = useTransition();
  return (
    <Button variant="outline" size="sm" pendiente={pendiente} onClick={() => iniciar(() => router.push(`?semana=${semana}&forzar=1`))}>
      <RefreshCw aria-hidden="true" /> {pendiente ? 'Leyendo Zoho…' : 'Actualizar'}
    </Button>
  );
}
