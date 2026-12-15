import type { Metadata } from 'next';
import { ArrowRight, ArrowLeft } from 'lucide-react';
import { BASE } from '@/lib/ruta';

export const metadata: Metadata = {
  title: 'Entrar · Helper Holding',
  description: 'Elige la marca a la que quieres entrar.',
};

/**
 * Selector de marca de helperholding.com/entrar (la puerta lo reescribe a /thecoffee/entrar). Cada opción lleva al
 * inicio de sesión de su app. Los enlaces son rutas de la puerta, por eso van con <a> y no con next/link (que les
 * agregaría el basePath del portal).
 *
 * Los logos van sobre un recuadro blanco en ambos temas (bg-[#fff]: el modo noche convierte .bg-white en superficie
 * oscura y los logos se perdían). Comercializadora no tiene logo: va su nombre en negro.
 */
const MARCAS: { nombre: string; detalle: string; href: string; logo?: { src: string; alto: string } }[] = [
  {
    nombre: 'The Coffee',
    detalle: 'Sucursales, ventas, costeo y CRM',
    href: '/thecoffee/login',
    logo: { src: `${BASE}/the-coffee.png`, alto: 'h-12' },
  },
  {
    nombre: 'Comercializadora',
    detalle: 'Abastos, compras y órdenes de venta',
    href: '/thecoffee/login?next=/comercializadora',
  },
  {
    nombre: 'Dodo Pizza',
    detalle: 'Efectivo, checklists, ventas y compras',
    href: '/dodopizza/login',
    logo: { src: `${BASE}/marcas/dodo-pizza.png`, alto: 'h-5' },
  },
  {
    nombre: 'Louis Crepe',
    detalle: 'Operación de sucursales',
    href: '/louiscrepe/ingresar',
    logo: { src: `${BASE}/marcas/louis-crepe.svg`, alto: 'h-[18px]' },
  },
];

export default function Entrar() {
  return (
    <main className="grid min-h-screen bg-paper lg:grid-cols-[1.1fr_1fr]">
      <section className="hidden flex-col justify-between bg-ink p-12 text-white lg:flex xl:p-16">
        <img
          src={`${BASE}/helper-holding.png`}
          alt="Helper Holding"
          width={656}
          height={243}
          className="logo-holding logo-holding-negativo h-16 w-auto self-start object-contain"
        />
        <div className="max-w-lg">
          <span aria-hidden="true" className="block h-0.5 w-10 bg-crema" />
          <p className="mt-6 font-display text-[2.6rem] font-bold leading-[1.12] tracking-[-0.02em]">
            Todas las marcas,
            <br />
            una sola entrada.
          </p>
          <p className="mt-5 text-[15px] leading-relaxed text-neutral-400">
            Elige la marca y entra con la cuenta que te asignó el administrador.
          </p>
        </div>
        <p className="text-[11px] font-medium uppercase tracking-[.28em] text-neutral-500">
          Helper Holding · Plataforma corporativa
        </p>
      </section>
      <section className="grid place-items-center p-6">
        <div className="w-full max-w-md space-y-8">
          <img
            src={`${BASE}/helper-holding.png`}
            alt="Helper Holding"
            width={656}
            height={243}
            className="logo-holding h-9 w-auto object-contain lg:hidden"
          />
          <div>
            <p className="eyebrow">Plataforma Helper Holding</p>
            <h1 className="mt-3">Elige tu marca</h1>
            <p className="mt-2 text-sm text-muted-foreground">Te llevamos al inicio de sesión de cada una.</p>
          </div>
          <ul className="space-y-3">
            {MARCAS.map((m) => (
              <li key={m.nombre}>
                <a
                  href={m.href}
                  className="group flex items-center gap-4 rounded-xl border border-line bg-surface p-4 transition-colors hover:border-ink focus-visible:border-ink"
                >
                  <span className="grid h-14 w-28 shrink-0 place-items-center rounded-lg bg-[#fff] px-2">
                    {m.logo ? (
                      <img
                        src={m.logo.src}
                        alt=""
                        aria-hidden="true"
                        className={`${m.logo.alto} w-auto max-w-[96px] object-contain`}
                      />
                    ) : (
                      <span aria-hidden="true" className="text-[11px] font-bold tracking-tight text-[#111]">
                        {m.nombre}
                      </span>
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold text-ink">{m.nombre}</span>
                    <span className="block text-sm text-muted-foreground">{m.detalle}</span>
                  </span>
                  <ArrowRight
                    aria-hidden="true"
                    className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-1 group-hover:text-ink"
                  />
                </a>
              </li>
            ))}
          </ul>
          <a
            href="/"
            className="inline-flex items-center gap-2 text-sm font-medium text-ink-2 hover:underline"
          >
            <ArrowLeft aria-hidden="true" className="size-4" /> Volver a helperholding.com
          </a>
        </div>
      </section>
    </main>
  );
}
