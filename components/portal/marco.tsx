'use client';
import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { ThinkingOrb } from 'thinking-orbs';
import {
  LogOut,
  Menu,
  Search,
  X,
  Coffee,
  Layers,
  Store,
  Contact,
  Activity,
  MessageSquarePlus,
} from 'lucide-react';
import { Navegacion, gruposDe, type Franquicia, type Seccion } from './navegacion';
import type { IdModulo } from '@/lib/portal/modulos';
import { MarcaHolding, MarcaTheCoffee } from './marca';
import { esExterno, marcaDe } from '@/lib/portal/roles';
import { InterruptorLuz } from './interruptor-luz';
import { CambiarMarca } from './cambiar-marca';
import { Agente } from './agente';
import { Button } from '@/components/ui/button';
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import { salir } from '@/app/(auth)/login/actions';

const iconos = { producto: Coffee, subreceta: Layers, tienda: Store, contacto: Contact, sucursal: Activity };
/** Registro buscable con Ctrl K (recetas en Costeo; tiendas y contactos en el CRM). */
export type ItemBusqueda = {
  id: string;
  nombre: string;
  href: string;
  detalle: string;
  /** Otras palabras con las que se encuentra (p. ej. el ID de Expansión). */
  claves?: string[];
  icono: keyof typeof iconos;
};
const textos: Record<Seccion, { marca: [string, string]; buscar: string; registros: string }> = {
  comercializadora: {
    marca: ['Comercializadora', 'abastos'],
    buscar: 'Buscar pantalla…',
    registros: 'Registros',
  },
  inicio: { marca: ['Inicio', 'resumen'], buscar: 'Buscar módulo o pantalla…', registros: 'Registros' },
  costeo: {
    marca: ['Costeo', 'recetas'],
    buscar: 'Buscar producto, insumo o pantalla…',
    registros: 'Recetas',
  },
  crm: {
    marca: ['CRM', 'franquicias'],
    buscar: 'Buscar tienda, prospecto o pantalla…',
    registros: 'Registros',
  },
  sucursales: {
    marca: ['Sucursales', 'ventas POS'],
    buscar: 'Buscar sucursal o pantalla…',
    registros: 'Sucursales',
  },
  bi: { marca: ['BI', 'tableros'], buscar: 'Buscar tienda o tablero…', registros: 'Tiendas' },
  franquiciatarios: {
    marca: ['Operación', 'sucursal'],
    buscar: 'Buscar pantalla…',
    registros: 'Sucursales',
  },
  rh: { marca: ['RH', 'personal'], buscar: 'Buscar sucursal o pantalla…', registros: 'Sucursales' },
  soporte: { marca: ['Ayuda', 'Help Desk'], buscar: 'Buscar pantalla…', registros: 'Registros' },
};

export function Marco({
  perfil,
  seccion,
  visibles,
  busqueda = [],
  franquicia,
  marca,
  children,
}: {
  perfil: { nombre: string; rol: string };
  seccion: Seccion;
  visibles: IdModulo[];
  busqueda?: ItemBusqueda[];
  /** Sucursal abierta en Franquiciatarios: arma su navegación (Hoy, Checklists, Ventas…). */
  franquicia?: Franquicia;
  /** Fuerza la marca (vista previa del admin como usuario de tienda). */
  marca?: 'holding' | 'thecoffee';
  children: React.ReactNode;
}) {
  const t = textos[seccion];
  // Usuarios externos al grupo ven la marca The Coffee; los internos, Helper Holding.
  const tienda = (marca ?? marcaDe(perfil.rol)) === 'thecoffee';
  const nombreMarca = tienda ? 'The Coffee · Inicio' : 'Helper Holding · Inicio';
  // Costeo y CRM tienen su agente de solo lectura; Inicio y Sucursales (por ahora) no.
  const modulo = seccion === 'costeo' || seccion === 'crm' ? seccion : null;
  const conAgente = modulo !== null;
  const [menu, setMenu] = useState(false);
  const [buscador, setBuscador] = useState(false);
  const [agente, setAgente] = useState(false);
  const router = useRouter();
  const ruta = usePathname();
  useEffect(() => setMenu(false), [ruta]);
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey)) return;
      if (e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setBuscador((v) => !v);
      }
      if (e.key.toLowerCase() === 'j' && conAgente) {
        e.preventDefault();
        setAgente((v) => !v);
      }
    };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [conAgente]);
  const ir = (href: string) => {
    setBuscador(false);
    router.push(href);
  };

  const lateral = (
    <div className="flex h-full flex-col gap-7 px-5 py-6">
      <Link href="/" aria-label={nombreMarca} className="block">
        {tienda ? <MarcaTheCoffee tamano="md" /> : <MarcaHolding tamano="md" />}
        <span className="mt-5 block border-t border-line pt-3 text-[10px] font-semibold uppercase tracking-[.24em] text-muted-foreground">
          {t.marca[0]} · {t.marca[1]}
        </span>
      </Link>
      <Suspense>
        <Navegacion
          alNavegar={() => setMenu(false)}
          seccion={seccion}
          visibles={visibles}
          franquicia={franquicia}
          externo={esExterno(perfil.rol)}
        />
      </Suspense>
      <div className="flex-1" />
      <div className="flex items-center gap-3 rounded-xl bg-surface-2 p-3 text-sm">
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-crema font-display font-bold text-[#111111]">
          {perfil.nombre.slice(0, 1).toUpperCase()}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium text-ink">{perfil.nombre}</p>
          <p className="capitalize text-xs text-muted-foreground">
            {perfil.rol === 'tienda' ? 'Cuenta de tienda' : perfil.rol}
          </p>
        </div>
        <CambiarMarca />
        <form action={salir}>
          <button
            aria-label="Cerrar sesión"
            title="Cerrar sesión"
            className="grid size-8 place-items-center rounded-lg text-muted-foreground hover:bg-line hover:text-ink"
          >
            <LogOut size={16} aria-hidden="true" />
          </button>
        </form>
      </div>
    </div>
  );

  return (
    <div
      className={`muro min-h-screen lg:grid ${agente && conAgente ? 'lg:grid-cols-[248px_minmax(0,1fr)_400px]' : 'lg:grid-cols-[248px_minmax(0,1fr)]'}`}
    >
      <aside className="lateral hidden bg-surface lg:sticky lg:top-0 lg:block lg:h-screen lg:overflow-y-auto">
        {lateral}
      </aside>

      {menu && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-label="Menú">
          <button
            aria-label="Cerrar menú"
            className="absolute inset-0 bg-ink/40"
            onClick={() => setMenu(false)}
          />
          <aside className="lateral absolute inset-y-0 left-0 w-[280px] overflow-y-auto bg-surface shadow-2xl">
            {lateral}
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-col">
        <div className="barra-muro sticky top-0 z-30 border-b border-line bg-paper">
          <div className="mx-auto flex h-16 w-full max-w-[1400px] items-center gap-3 px-4 md:px-8">
            <Button
              variant="ghost"
              size="icon"
              className="lg:hidden"
              aria-label="Abrir menú"
              onClick={() => setMenu(true)}
            >
              {menu ? <X size={20} /> : <Menu size={20} />}
            </Button>
            <Link href="/" className="lg:hidden" aria-label={nombreMarca}>
              {tienda ? <MarcaTheCoffee tamano="sm" /> : <MarcaHolding tamano="sm" />}
            </Link>
            <button
              onClick={() => setBuscador(true)}
              aria-label="Buscar"
              className="ml-auto flex h-10 w-10 shrink-0 items-center justify-center gap-2 rounded-[10px] border border-line-strong bg-surface text-sm text-muted-foreground shadow-card transition-colors hover:border-ink/30 sm:w-full sm:max-w-sm sm:justify-start sm:px-3 lg:ml-0"
            >
              <Search size={16} aria-hidden="true" />
              <span className="hidden flex-1 text-left sm:inline">{t.buscar}</span>
              <kbd className="hidden rounded-md border border-line bg-paper px-1.5 py-0.5 font-sans text-[11px] sm:inline">
                Ctrl K
              </kbd>
            </button>
            {conAgente && (
              <Button
                variant={agente ? 'secondary' : 'default'}
                onClick={() => setAgente((v) => !v)}
                aria-expanded={agente}
                className="shrink-0 rounded-full pl-2 sm:ml-auto"
              >
                <span className="grid size-7 place-items-center rounded-full bg-white">
                  <ThinkingOrb state="breathing" size={20} theme="light" aria-hidden />
                </span>
                <span className="hidden sm:inline">Consultar</span>
                <kbd className="hidden rounded border border-white/20 px-1 text-[10px] font-normal opacity-70 md:inline">
                  Ctrl J
                </kbd>
              </Button>
            )}
            {/* Reportar desde cualquier pantalla: el Help Desk prellena la sección con la ruta actual. */}
            <Button
              asChild
              variant="outline"
              size="sm"
              className={`shrink-0 ${conAgente ? '' : 'lg:ml-auto'}`}
            >
              <Link
                href={
                  ruta.startsWith('/soporte')
                    ? '/soporte/nuevo'
                    : `/soporte/nuevo?desde=${encodeURIComponent(ruta)}`
                }
                aria-label="Reportar un problema o una mejora"
                title="Reportar un problema o una mejora"
              >
                <MessageSquarePlus aria-hidden="true" />
                <span className="hidden md:inline">Reportar</span>
              </Link>
            </Button>
            <InterruptorLuz />
          </div>
        </div>
        <main className="mx-auto w-full min-w-0 max-w-[1400px] space-y-7 px-4 py-7 md:px-8 md:py-9">
          {children}
        </main>
      </div>

      {modulo && <Agente key={modulo} modulo={modulo} abierto={agente} alCerrar={() => setAgente(false)} />}

      <CommandDialog
        open={buscador}
        onOpenChange={setBuscador}
        title="Buscar"
        description="Ir a una pantalla o registro"
      >
        <CommandInput placeholder={t.buscar} />
        <CommandList>
          <CommandEmpty>Sin resultados.</CommandEmpty>
          <CommandGroup heading="Pantallas">
            {gruposDe(seccion, visibles, franquicia, esExterno(perfil.rol)).flatMap((g) =>
              g.enlaces.map(({ href, nombre, icono: Icono }) => (
                <CommandItem key={href} value={`pantalla ${nombre}`} onSelect={() => ir(href)}>
                  <Icono aria-hidden="true" /> {nombre}
                </CommandItem>
              )),
            )}
          </CommandGroup>
          {busqueda.length > 0 && (
            <CommandGroup heading={t.registros}>
              {busqueda.map((r) => {
                const Icono = iconos[r.icono];
                return (
                  <CommandItem
                    key={r.id}
                    value={`${r.nombre} ${r.id}`}
                    keywords={r.claves}
                    onSelect={() => ir(r.href)}
                  >
                    <Icono aria-hidden="true" />
                    {r.nombre}
                    <span className="ml-auto text-xs text-muted-foreground">{r.detalle}</span>
                  </CommandItem>
                );
              })}
            </CommandGroup>
          )}
        </CommandList>
      </CommandDialog>
    </div>
  );
}
