import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('next/link', () => ({
  default: ({ href, children, ...p }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...p}>
      {children}
    </a>
  ),
}));
const ruta = vi.hoisted(() => ({ actual: '/sucursales' }));
vi.mock('next/navigation', () => ({
  usePathname: () => ruta.actual,
  useSearchParams: () => new URLSearchParams(),
}));

import { Navegacion } from '../../components/portal/navegacion';
import { SeccionesSucursal } from '../../components/sucursales/secciones';
import { EnVivo } from '../../components/sucursales/en-vivo';
import { Pedidos } from '../../components/sucursales/pedidos';
import { DetallePedido } from '../../components/sucursales/detalle-pedido';
import { AVISO_CALIDAD_RAPPI } from '../../components/sucursales/estados';
import {
  __reiniciarParaPruebas,
  construirPedidos,
  construirRango,
  construirVivo,
  sucursalInfo,
} from '../../lib/sucursales/datos';
import { configDe } from '../../lib/sucursales/config';
import type {
  PedidoVista,
  RespuestaPedidos,
  RespuestaRango,
  RespuestaVivo,
} from '../../lib/sucursales/contratos';
import { apiFalsa, pedido } from './sucursales-fixtures';
import { enZona, sumarDias } from '../../lib/sucursales/tiempo';

const cfg = configDe(612)!;
/** Sección Ventas de la sucursal (sin permiso de Costeo), como la monta la página. */
const SucursalVentas = () => (
  <SeccionesSucursal
    sucursal={sucursalInfo(cfg)}
    puedeCostear={false}
    seccionInicial="ventas"
    tabInicial="vivo"
    origenInicial="todos"
    periodoInicial={{ id: 'hoy' }}
  />
);
const AHORA = Date.UTC(2026, 9, 22, 18, 0, 0);
let vivoTodos: RespuestaVivo;
let vivoApp: RespuestaVivo;
let vivoAyer: RespuestaVivo;
let rangoSemana: RespuestaRango;
let pedidos30: RespuestaPedidos;
let pedidos30p2: RespuestaPedidos;

beforeAll(async () => {
  const datos = {
    '2026-10-22': [
      pedido('2026-10-22', '08:00:00'),
      pedido('2026-10-22', '11:30:00', { fromSmartphone: true, paymentMethod: 'VIRTUAL_WALLET' }),
    ],
    '2026-10-15': [pedido('2026-10-15', '09:00:00')],
    '2026-10-20': Array.from({ length: 30 }, (_, i) =>
      pedido('2026-10-20', `09:${String(i).padStart(2, '0')}:00`),
    ),
  };
  __reiniciarParaPruebas({
    fetch: apiFalsa(datos).fetch,
    esperar: async () => {},
    ahora: () => AHORA,
    token: () => 't',
  });
  vivoTodos = await construirVivo(cfg, 'todos');
  vivoApp = await construirVivo(cfg, 'app');
  vivoAyer = await construirVivo(cfg, 'todos', { fecha: '2026-10-20' });
  rangoSemana = await construirRango(cfg, 'todos', '2026-10-16', '2026-10-22');
  pedidos30 = await construirPedidos(cfg, '2026-10-20', '2026-10-20', 'todos', null, 1);
  pedidos30p2 = await construirPedidos(cfg, '2026-10-20', '2026-10-20', 'todos', null, 2);
});

type Pendiente = { url: string; resolver: (r: Response) => void };
let pendientes: Pendiente[];
let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  pendientes = [];
  fetchMock = vi.fn((url: string) => new Promise<Response>((resolver) => pendientes.push({ url, resolver })));
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
const responder = async (i: number, cuerpo: unknown, status = 200) => {
  await act(async () => pendientes[i].resolver(Response.json(cuerpo, { status })));
};

it('la navegación de Sucursales muestra su directorio y los módulos, con Sucursales activo', () => {
  render(<Navegacion seccion="sucursales" visibles={['costeo', 'crm', 'sucursales']} />);
  expect(screen.getByRole('link', { name: 'Directorio' })).toHaveAttribute('aria-current', 'page');
  expect(screen.getByRole('link', { name: 'CRM Franquicias' })).toHaveAttribute('href', '/crm');
  expect(screen.getByRole('link', { name: 'Sucursales' })).toHaveAttribute('aria-current', 'page');
  expect(screen.queryByRole('link', { name: 'Insumos' })).toBeNull();
});

describe('En vivo', () => {
  it('muestra KPIs, comparativo, rótulos de alcance y la nota de unidades estimadas', async () => {
    render(<SucursalVentas />);
    expect(screen.getByRole('status')).toBeInTheDocument();
    expect(screen.getByText('API The Coffee · MXN')).toBeInTheDocument();
    expect(screen.getByText('Incluye Rappi')).toBeInTheDocument();
    await responder(0, vivoTodos);
    expect(screen.getByText('Venta cobrada hoy')).toBeInTheDocument();
    expect(screen.getAllByText('$330').length).toBeGreaterThan(0);
    expect(screen.getAllByText(/vs jueves 15 oct a las 12:00/)).toHaveLength(3);
    expect(screen.getAllByText('100.0%').length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText(/una línea por unidad; pendiente de confirmar/).length).toBeGreaterThan(0);
    expect(screen.getByRole('img', { name: /Venta acumulada por hora/ })).toBeInTheDocument();
  });

  it('«Ayer» pide el día cerrado y lo rotula como tal (sin «hoy» ni ritmo)', async () => {
    const ayer = sumarDias(enZona(new Date(), 'America/Ciudad_Juarez').fecha, -1);
    render(<EnVivo companyId={612} origen="todos" zona="America/Ciudad_Juarez" />);
    fireEvent.click(screen.getByRole('radio', { name: 'Ayer' }));
    // Con o sin el prefijo /thecoffee de la página (depende de la URL que dejó la prueba anterior).
    expect(pendientes.at(-1)!.url).toMatch(
      new RegExp(`/api/sucursales/612/vivo\\?origen=todos&fecha=${ayer}$`),
    );
    await responder(pendientes.length - 1, vivoAyer);
    expect(screen.getByText('Día cerrado')).toBeInTheDocument();
    expect(screen.getByText('Venta cobrada')).toBeInTheDocument();
    expect(screen.queryByText('Venta cobrada hoy')).toBeNull();
    expect(screen.queryByText(/en 15 min/)).toBeNull();
    expect(screen.getAllByText(/día completo/).length).toBeGreaterThan(0);
    expect(new URLSearchParams(window.location.search).get('dia')).toBe(ayer);
    window.history.replaceState(null, '', window.location.pathname);
  });

  it('«Rango» pide los últimos 7 días contra los 7 anteriores y muestra la venta por día', async () => {
    const hoy = enZona(new Date(), 'America/Ciudad_Juarez').fecha;
    const desde = sumarDias(hoy, -6);
    render(<EnVivo companyId={612} origen="todos" zona="America/Ciudad_Juarez" />);
    fireEvent.click(screen.getByRole('radio', { name: 'Rango' }));
    expect(pendientes.at(-1)!.url).toMatch(
      new RegExp(`/api/sucursales/612/rango\\?origen=todos&desde=${desde}&hasta=${hoy}$`),
    );
    await responder(pendientes.length - 1, rangoSemana);
    expect(screen.getByText('Venta cobrada')).toBeInTheDocument();
    expect(screen.getByText('Venta promedio por día')).toBeInTheDocument();
    expect(screen.getByText(/7 días, hoy hasta ahora · contra 9–15 oct/)).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /Venta por día frente a 9–15 oct/ })).toBeInTheDocument();
    expect(screen.queryByText('Día cerrado')).toBeNull();
    const q = new URLSearchParams(window.location.search);
    expect([q.get('rdesde'), q.get('rhasta')]).toEqual([desde, hoy]);
    // Cambiar la fecha inicial pide el nuevo rango; volver a «Hoy» quita el rango de la URL.
    fireEvent.change(screen.getByLabelText('Desde'), { target: { value: sumarDias(hoy, -2) } });
    expect(pendientes.at(-1)!.url).toContain(`desde=${sumarDias(hoy, -2)}&hasta=${hoy}`);
    // Un año a medio escribir (0202-…) no pide nada ni recorta el rango; se queda en el campo hasta salir de él.
    const peticiones = pendientes.length;
    fireEvent.change(screen.getByLabelText('Desde'), { target: { value: '0202-12-01' } });
    expect(pendientes).toHaveLength(peticiones);
    expect(screen.getByLabelText('Desde')).toHaveValue('0202-12-01');
    fireEvent.blur(screen.getByLabelText('Desde'));
    expect(screen.getByLabelText('Desde')).toHaveValue(sumarDias(hoy, -2));
    fireEvent.click(screen.getByRole('radio', { name: 'Hoy' }));
    expect(pendientes.at(-1)!.url).toMatch(/\/api\/sucursales\/612\/vivo\?origen=todos$/);
    expect(new URLSearchParams(window.location.search).get('rdesde')).toBeNull();
    window.history.replaceState(null, '', window.location.pathname);
  });

  it('con el teclado, entrar y salir de «Rango» deja el foco en la opción elegida', async () => {
    render(<EnVivo companyId={612} origen="todos" zona="America/Ciudad_Juarez" />);
    screen.getByRole('radio', { name: 'Hoy' }).focus();
    // Hoy → Ayer → los cuatro periodos → Otro día → Rango con la flecha derecha (patrón radiogroup).
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowRight' });
    for (const nombre of ['Esta semana', 'Este mes', 'Mes anterior', 'Este año', 'Otro día', 'Rango']) {
      fireEvent.keyDown(document.activeElement!, { key: 'ArrowRight' });
      await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('radio', { name: nombre })));
    }
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowRight' });
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('radio', { name: 'Hoy' })));
    window.history.replaceState(null, '', window.location.pathname);
  });

  it('Esta semana, Este mes, Mes anterior y Este año piden su periodo y quedan en el enlace', async () => {
    render(<EnVivo companyId={612} origen="todos" zona="America/Ciudad_Juarez" />);
    for (const [nombre, id] of [
      ['Esta semana', 'semana'],
      ['Este mes', 'mes'],
      ['Mes anterior', 'mes-anterior'],
      ['Este año', 'anio'],
    ]) {
      fireEvent.click(screen.getByRole('radio', { name: nombre }));
      expect(pendientes.at(-1)!.url).toMatch(
        new RegExp(`/api/sucursales/612/periodo\\?origen=todos&p=${id}$`),
      );
      expect(new URLSearchParams(window.location.search).get('tramo')).toBe(id);
      expect(screen.getByRole('radio', { name: nombre })).toHaveAttribute('aria-checked', 'true');
    }
    await responder(pendientes.length - 1, {
      ...rangoSemana,
      kpisBase: null,
      comparativo: { venta: null, pedidos: null, ticket: null },
      rapido: {
        id: 'anio',
        sinBase: { motivo: 'historial', fecha: '2025-10-01' },
        comparable: { desde: '2026-01-01', hasta: '2026-10-21' },
        rappiZohoHasta: '2026-09-30',
        baseSinDescuentos: false,
        porMes: [
          { mes: '2026-09', pedidos: 10, ventaCent: 100000, sinLeer: 2, sinLectura: false, base: null },
          { mes: '2026-10', pedidos: 2, ventaCent: 33000, sinLeer: 0, sinLectura: false, base: null },
        ],
      },
    });
    expect(screen.getAllByText('Sin comparación: hay ventas guardadas desde el 1 oct 2025')).toHaveLength(3);
    expect(screen.getByRole('img', { name: /^Venta por mes\./ })).toBeInTheDocument();
    expect(screen.queryByText('Pedidos con descuento')).toBeNull();
    expect(screen.getByText('septiembre de 2026 (2 días sin lectura)')).toBeInTheDocument();
    expect(screen.queryByText('% del precio de lista')).toBeNull();
    expect(screen.getByText(/Rappi hasta el 30 sep 2026: Zoho Analytics/)).toBeInTheDocument();
    // «Rango» y «Hoy» quitan el periodo del enlace.
    fireEvent.click(screen.getByRole('radio', { name: 'Rango' }));
    expect(pendientes.at(-1)!.url).toContain('/rango?');
    expect(new URLSearchParams(window.location.search).get('tramo')).toBeNull();
    fireEvent.click(screen.getByRole('radio', { name: 'Este mes' }));
    expect(new URLSearchParams(window.location.search).get('rdesde')).toBeNull();
    fireEvent.click(screen.getByRole('radio', { name: 'Hoy' }));
    expect(pendientes.at(-1)!.url).toMatch(/\/api\/sucursales\/612\/vivo\?origen=todos$/);
    expect(window.location.search).toBe('');
  });

  it('un enlace con ?tramo=mes abre «Este mes» sin pedir antes el día', () => {
    window.history.replaceState(null, '', `${window.location.pathname}?tramo=mes`);
    render(<EnVivo companyId={612} origen="rappi" zona="America/Ciudad_Juarez" />);
    expect(pendientes.map((p) => p.url.replace('/thecoffee', ''))).toEqual([
      '/api/sucursales/612/periodo?origen=rappi&p=mes',
    ]);
    window.history.replaceState(null, '', window.location.pathname);
  });

  it('Franquiciatarios (otra API, 7 días) no ofrece «Rango» ni los periodos', () => {
    render(<EnVivo companyId={612} origen="todos" base="/api/franquiciatarios" diasAtras={7} />);
    expect(screen.queryByRole('radio', { name: 'Rango' })).toBeNull();
    expect(screen.queryByRole('radio', { name: 'Este mes' })).toBeNull();
  });

  it('cambiar el origen descarta los datos anteriores y una respuesta tardía no los repone', async () => {
    render(<SucursalVentas />);
    fireEvent.click(screen.getByRole('radio', { name: 'App The Coffee' }));
    // La petición de "todos" quedó sin responder; la de "app" sale con su propia clave.
    expect(pendientes.map((p) => p.url)).toEqual([
      '/thecoffee/api/sucursales/612/vivo?origen=todos',
      '/thecoffee/api/sucursales/612/vivo?origen=app',
    ]);
    await responder(0, vivoTodos);
    expect(screen.queryAllByText('$330')).toHaveLength(0);
    expect(screen.queryByText('Venta cobrada hoy')).toBeNull();
    await responder(1, vivoApp);
    expect(screen.getAllByText('$165').length).toBeGreaterThan(0);
    expect(screen.queryAllByText('$330')).toHaveLength(0);
  });

  it('aviso de calidad del Rappi del POS: ya no sale, porque solo cuenta el del portal (2026-11-15)', async () => {
    const aviso = () => screen.queryAllByRole('note').find((n) => n.textContent === AVISO_CALIDAD_RAPPI);
    render(<SucursalVentas />);
    await responder(0, vivoTodos);
    expect(aviso()).toBeUndefined();
    fireEvent.click(screen.getByRole('radio', { name: 'Rappi' }));
    expect(aviso()).toBeUndefined();
  });

  it('un error del portal o del proveedor nunca se muestra como venta cero', async () => {
    render(<EnVivo companyId={612} origen="todos" />);
    await responder(0, { error: 'La API The Coffee no respondió correctamente.' }, 500);
    expect(screen.getByRole('alert')).toHaveTextContent('No se pudieron leer las ventas');
    expect(screen.getByRole('alert')).toHaveTextContent('Esto no significa que no haya ventas');
    expect(screen.queryByText('$0')).toBeNull();
  });

  it('error de lectura de hoy dentro de la respuesta: sin KPIs, con estado explícito', async () => {
    render(<EnVivo companyId={612} origen="todos" />);
    const conError: RespuestaVivo = {
      ...vivoTodos,
      lecturas: {
        ...vivoTodos.lecturas,
        hoy: {
          ...vivoTodos.lecturas.hoy,
          estado: 'error',
          error: 'La API The Coffee tardó demasiado en responder.',
          avisos: [],
        },
      },
    };
    await responder(0, conError);
    expect(screen.getByText('Sin conexión con la API')).toBeInTheDocument();
    expect(screen.queryByText('Venta cobrada hoy')).toBeNull();
    expect(screen.getByText(/Hoy: sin datos/)).toBeInTheDocument();
  });

  it('sin acceso (404) borra los datos y no ofrece reintentar', async () => {
    render(<EnVivo companyId={612} origen="todos" />);
    await responder(0, { error: 'Sucursal no disponible.' }, 404);
    expect(screen.getByRole('alert')).toHaveTextContent('Sin acceso a esta sucursal');
    expect(within(screen.getByRole('alert')).queryByRole('button')).toBeNull();
  });

  it('refresca cada 65 s (más del minuto mínimo con el POS) solo con la pestaña visible y sin solapar peticiones', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    render(<EnVivo companyId={612} origen="todos" />);
    await responder(0, vivoTodos);
    const visibilidad = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    act(() => vi.advanceTimersByTime(65_000));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    visibilidad.mockReturnValue('visible');
    act(() => vi.advanceTimersByTime(65_000));
    expect(fetchMock).toHaveBeenCalledTimes(2);
    // Con una petición en vuelo, el siguiente tick no lanza otra.
    act(() => vi.advanceTimersByTime(65_000));
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await responder(1, vivoTodos);
    act(() => document.dispatchEvent(new Event('visibilitychange')));
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});

describe('Pedidos', () => {
  it('pagina de 25 en 25 y abre el detalle con líneas y personalizaciones', async () => {
    // El componente calcula "hoy" con new Date(): se fija el reloj (solo Date) para que la prueba no dependa del día.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(AHORA);
    render(<Pedidos companyId={612} origen="todos" zona={cfg.zona} />);
    await waitFor(() => expect(pendientes).toHaveLength(1));
    expect(pendientes[0].url).toContain('desde=2026-10-22');
    fireEvent.change(screen.getByLabelText('Desde'), { target: { value: '2026-10-20' } });
    fireEvent.change(screen.getByLabelText('Hasta'), { target: { value: '2026-10-20' } });
    const ultima = pendientes.length - 1;
    expect(pendientes[ultima].url).toContain('desde=2026-10-20&hasta=2026-10-20');
    await responder(ultima, pedidos30);
    expect(screen.getByText('1–25 de 30')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Siguiente/ }));
    expect(pendientes.at(-1)!.url).toContain('pagina=2');
    await responder(pendientes.length - 1, pedidos30p2);
    expect(screen.getByText('26–30 de 30')).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole('button', { name: /^Ver/ })[0]);
    const dialogo = await screen.findByRole('dialog');
    expect(dialogo).toHaveTextContent('Matcha Iced Latte');
    expect(dialogo).toHaveTextContent('Oatmilk+$13.00');
    vi.restoreAllMocks();
  });

  it('detalle: Orden Rappi junto al Pedido POS, sin inventarla si la API no la trae', () => {
    const base: PedidoVista = {
      id: 31893730,
      fecha: '2026-10-23',
      hora: '09:11:42',
      ventaCent: 56800,
      descuentoCent: 8400,
      origen: 'rappi',
      pago: 'Rappi',
      metodo: 'RAPPI',
      numeroPedidoRappi: '2482647582',
      lineas: [{ codigo: 'GENERIC', nombre: 'Generic', importeCent: 11100, descuentoPct: 0, customs: [] }],
    };
    const { rerender } = render(<DetallePedido pedido={base} moneda="MXN" alCerrar={() => {}} />);
    const dialogo = screen.getByRole('dialog');
    expect(dialogo).toHaveTextContent('Pedido POS 31893730');
    expect(dialogo).toHaveTextContent('Orden Rappi 2482647582');
    rerender(
      <DetallePedido pedido={{ ...base, numeroPedidoRappi: null }} moneda="MXN" alCerrar={() => {}} />,
    );
    expect(screen.getByRole('dialog')).toHaveTextContent('Orden Rappi no disponible en la API');
    rerender(
      <DetallePedido
        pedido={{ ...base, origen: 'mostrador', metodo: 'CARTAO', pago: 'Tarjeta', numeroPedidoRappi: null }}
        moneda="MXN"
        alCerrar={() => {}}
      />,
    );
    expect(screen.getByRole('dialog')).not.toHaveTextContent('Orden Rappi');
  });

  it('periodo inválido: aviso y ninguna petición', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(AHORA);
    render(<Pedidos companyId={612} origen="todos" zona={cfg.zona} />);
    const antes = fetchMock.mock.calls.length;
    fireEvent.change(screen.getByLabelText('Desde'), { target: { value: '2026-10-01' } });
    expect(screen.getByRole('alert')).toHaveTextContent('hasta 7 días');
    expect(fetchMock.mock.calls.length).toBe(antes);
    vi.restoreAllMocks();
  });
});
