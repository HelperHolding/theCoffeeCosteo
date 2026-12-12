import { TriangleAlert } from 'lucide-react';

/** Error de un libro (conexión o formato del Sheet). Solo afecta a ese libro: el otro sigue funcionando. */
export function AvisoErrorRh({ libro, mensaje }: { libro: string; mensaje: string }) {
  return (
    <div role="alert" className="rounded-2xl border border-bad/30 bg-bad-soft px-5 py-10 text-center">
      <TriangleAlert size={22} aria-hidden="true" className="mx-auto text-bad" />
      <p className="mt-2 font-display font-bold">No se pudo leer el libro de {libro}</p>
      <p className="mx-auto mt-2 max-w-xl text-sm text-ink-2">{mensaje}</p>
    </div>
  );
}
