'use client';
import { Button } from '@/components/ui/button';

/** Error del Help Desk: el marco sigue en pie y se puede reintentar. */
export default function ErrorSoporte({ reset }: { reset: () => void }) {
  return (
    <div role="alert" className="rounded-2xl border border-line bg-surface p-8 text-center shadow-card">
      <h1 className="text-lg font-semibold">No pudimos abrir el Help Desk</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        Revisa tu conexión e intenta de nuevo. Si sigue pasando, avísale a soporte por correo.
      </p>
      <Button onClick={reset} className="mt-5">
        Intentar de nuevo
      </Button>
    </div>
  );
}
