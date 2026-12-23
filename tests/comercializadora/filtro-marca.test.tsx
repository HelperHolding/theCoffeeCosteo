import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh() {} }) }));
vi.mock('../../app/(comercializadora)/comercializadora/acciones', () => ({
  ajustar3pl: vi.fn(),
  guardarCampoCatalogo: vi.fn(),
  guardarMinMaxManual: vi.fn(),
}));
import {
  claveMarca,
  esDeMarca,
  marcaPedida,
  marcasPorSku,
  marcaValida,
  opcionesMarca,
  TODAS,
} from '../../lib/comercializadora/marca';
import { Catalogo } from '../../components/comercializadora/catalogo';
import { QuePedir } from '../../components/comercializadora/que-pedir';
import { Inventario } from '../../components/comercializadora/inventario';

const CATALOGO = [
  { sku: 'INS-001', modelo_negocio: 'The Coffee' },
  { sku: 'DOD-001', modelo_negocio: 'Dodo' },
  { sku: 'HUS-001', modelo_negocio: 'Hush' },
  { sku: 'RTD-001', modelo_negocio: null },
];
const MARCAS = opcionesMarca(CATALOGO);

beforeEach(() => {
  window.history.replaceState(null, '', '/thecoffee/comercializadora/catalogo');
  document.cookie = 'com_marca=; path=/; max-age=0';
});
afterEach(() => {
  document.cookie = 'com_marca=; path=/; max-age=0';
});

describe('marca (lógica)', () => {
  it('saca la clave de la marca de Zoho y las opciones con The Coffee y Dodo Pizza primero', () => {
    expect(claveMarca('The Coffee')).toBe('the-coffee');
    expect(claveMarca(' Honest People ')).toBe('honest-people');
    expect(claveMarca('')).toBeNull();
    expect(claveMarca(null)).toBeNull();
    expect(MARCAS).toEqual([
      { clave: TODAS, etiqueta: 'Todas las marcas' },
      { clave: 'the-coffee', etiqueta: 'The Coffee' },
      { clave: 'dodo', etiqueta: 'Dodo Pizza' },
      { clave: 'hush', etiqueta: 'Hush' },
    ]);
  });
  it('una marca con solo artículos inactivos (estatus vigente de Zoho) no sale como opción', () => {
    const opciones = opcionesMarca([
      ...CATALOGO,
      { modelo_negocio: 'Honest People', estatus: 'Inactivo' },
      { modelo_negocio: 'Honest People', estatus: 'Compra Recurrente', zoho_estatus: 'Inactivo' },
      { modelo_negocio: 'Dodo', estatus: 'Inactivo' },
    ]).map((o) => o.clave);
    expect(opciones).toEqual([TODAS, 'the-coffee', 'dodo', 'hush']);
    // Una cookie o enlace viejo con esa marca abre en Todas.
    expect(marcaValida('honest-people', opcionesMarca([{ modelo_negocio: 'Honest People', estatus: 'Inactivo' }]))).toBe(TODAS);
  });
  it('la URL manda sobre la cookie; sin ninguna, Todas; una marca que ya no existe cae en Todas', () => {
    expect(marcaPedida('dodo', 'the-coffee')).toBe('dodo');
    expect(marcaPedida(undefined, 'the-coffee')).toBe('the-coffee');
    expect(marcaPedida(['hush', 'dodo'], undefined)).toBe('hush');
    expect(marcaPedida(undefined, undefined)).toBe(TODAS);
    expect(marcaValida('dodo', MARCAS)).toBe('dodo');
    expect(marcaValida('honest-people', MARCAS)).toBe(TODAS);
  });
  it('lo sin marca solo entra en Todas', () => {
    const m = marcasPorSku(CATALOGO);
    expect(esDeMarca(m['RTD-001'], TODAS)).toBe(true);
    expect(esDeMarca(m['RTD-001'], 'the-coffee')).toBe(false);
    expect(esDeMarca(m['DOD-001'], 'dodo')).toBe(true);
    expect(esDeMarca(m['DOD-001'], 'the-coffee')).toBe(false);
  });
});

const art = (sku: string, nombre: string, modelo_negocio: string | null) => ({
  sku,
  nombre,
  estatus: 'Compra Recurrente',
  zoho_vendor_name: 'Prov',
  zoho_lead_time: 7,
  cantidad_por_apertura: 0,
  minimo_compra_pzas: 0,
  multiplo_compra: 1,
  dias_seguridad: null,
  modelo_negocio,
});

describe('Catálogo', () => {
  const filas = [
    art('INS-001', 'Café molido', 'The Coffee'),
    art('DOD-001', 'Gorra Dodo', 'Dodo'),
    art('HUS-001', 'Vaso Hush', 'Hush'),
    art('RTD-001', 'Felix Schorle', null),
  ];
  it('abre con la marca de la página y la cambia sin recargar: URL y cookie la recuerdan', async () => {
    render(<Catalogo filas={filas} leadTimes={{}} minmax={{}} editable={false} marcas={MARCAS} marca="the-coffee" />);
    expect(screen.getByLabelText('Marca')).toHaveValue('the-coffee');
    expect(screen.getByText('Café molido')).toBeInTheDocument();
    expect(screen.queryByText('Gorra Dodo')).not.toBeInTheDocument();
    expect(screen.queryByText('Felix Schorle')).not.toBeInTheDocument();

    await userEvent.selectOptions(screen.getByLabelText('Marca'), 'dodo');
    expect(screen.getByText('Gorra Dodo')).toBeInTheDocument();
    expect(screen.queryByText('Café molido')).not.toBeInTheDocument();
    expect(window.location.pathname).toBe('/thecoffee/comercializadora/catalogo');
    expect(window.location.search).toBe('?marca=dodo');
    expect(document.cookie).toContain('com_marca=dodo');

    await userEvent.selectOptions(screen.getByLabelText('Marca'), TODAS);
    for (const n of ['Café molido', 'Gorra Dodo', 'Vaso Hush', 'Felix Schorle'])
      expect(screen.getByText(n)).toBeInTheDocument();
    expect(window.location.search).toBe('');
    expect(document.cookie).toContain('com_marca=todas');
  });
  it('sin opciones de marca no muestra el filtro y enseña todo', () => {
    render(<Catalogo filas={filas} leadTimes={{}} minmax={{}} editable={false} />);
    expect(screen.queryByLabelText('Marca')).not.toBeInTheDocument();
    expect(screen.getByText('Gorra Dodo')).toBeInTheDocument();
  });
});

describe('Qué pedir', () => {
  const cat = (sku: string, nombre: string, vendor: string, modelo_negocio: string) => ({
    sku,
    nombre,
    zoho_stock: 10,
    zoho_stock_fisico: null,
    zoho_sync_at: 'x',
    saldo_cedis: 0,
    saldo_yulius: 0,
    costo_unitario: 50,
    zoho_vendor_id: vendor,
    zoho_vendor_name: `Prov ${vendor}`,
    modelo_negocio,
  });
  const datos = {
    catalogo: [cat('A', 'Café molido', 'tc', 'The Coffee'), cat('D', 'Harina pizza', 'dd', 'Dodo')],
    minmax: [
      { sku: 'A', venta_diaria: 2 },
      { sku: 'D', venta_diaria: 2 },
    ],
    compras: [
      { sku: 'A', fecha_oc: '2026-11-13', cantidad: 20, monto: 1000 },
      { sku: 'D', fecha_oc: '2026-11-13', cantidad: 10, monto: 300 },
    ],
    camino: {},
    yulius: true,
    resumen: {},
  };
  const kpi = (etiqueta: string) => screen.getByText(etiqueta).parentElement!.parentElement!;
  it('filtra filas, KPIs y proveedores por marca', async () => {
    render(
      <QuePedir datos={datos as never} hoy="2026-11-13" edadHoras={2} avisos={[]} marcas={opcionesMarca(datos.catalogo)} />,
    );
    expect(kpi('Artículos a pedir')).toHaveTextContent('2');
    await userEvent.selectOptions(screen.getByLabelText('Marca'), 'dodo');
    expect(kpi('Artículos a pedir')).toHaveTextContent('1');
    expect(kpi('Monto a comprar (sin IVA)')).toHaveTextContent('300');
    expect(screen.getByText('Harina pizza')).toBeInTheDocument();
    expect(screen.queryByText('Café molido')).not.toBeInTheDocument();
    const prov = within(screen.getByLabelText('Proveedor'));
    expect(prov.queryByRole('option', { name: 'Prov tc' })).not.toBeInTheDocument();
    expect(prov.getByRole('option', { name: 'Prov dd' })).toBeInTheDocument();
  });
});

describe('Inventario', () => {
  const fila = (sku: string, nombre: string, categoria: string, inventario: number) => ({
    sku,
    nombre,
    categoria,
    estatus: 'Compra Recurrente',
    proveedor: 'Prov',
    fisico: 0,
    contable: inventario,
    inventario,
    comprometido: 0,
    disponible: inventario,
    camino: 0,
    minimo: 0,
    maximo: 0,
    minManual: false,
    maxManual: false,
    venta: 1,
    cobertura: 1,
    estado: 'ok',
    tresPl: 0,
    costo: 1,
  });
  it('filtra filas, categorías, faltantes y valor por marca', async () => {
    render(
      <Inventario
        filas={[fila('A', 'Café molido', 'Insumos', 0), fila('D', 'Gorra Dodo', 'Uniformes', 5)] as never}
        valor={{ valor: 1500, sinCosto: 0 }}
        valorPorMarca={{ todas: { valor: 1500, sinCosto: 0 }, 'the-coffee': { valor: 1000, sinCosto: 0 }, dodo: { valor: 500, sinCosto: 2 } }}
        marcas={MARCAS}
        marca="the-coffee"
        marcaDe={{ A: 'the-coffee', D: 'dodo' }}
        viejos={[]}
        ultimoSync={null}
        hoy="2026-11-13"
        editable={false}
        autorizadores={[]}
        saldos3pl={{}}
        ventaAviso={null}
        aperturasMes={0}
      />,
    );
    const valor = () => screen.getByText('Valor total de inventario (CEDIS + 3PL)').parentElement!.parentElement!;
    const faltantes = () => screen.getByText('Faltantes (inventario ≤ 0)').parentElement!.parentElement!;
    expect(screen.getByText('Café molido')).toBeInTheDocument();
    expect(screen.queryByText('Gorra Dodo')).not.toBeInTheDocument();
    expect(valor()).toHaveTextContent('1,000');
    expect(faltantes()).toHaveTextContent('1');
    expect(within(screen.getByLabelText('Categoría')).queryByRole('option', { name: 'Uniformes' })).not.toBeInTheDocument();

    await userEvent.selectOptions(screen.getByLabelText('Marca'), 'dodo');
    expect(screen.getByText('Gorra Dodo')).toBeInTheDocument();
    expect(screen.queryByText('Café molido')).not.toBeInTheDocument();
    expect(valor()).toHaveTextContent('500');
    expect(valor()).toHaveTextContent('2 SKUs con stock pero sin costo');
    expect(faltantes()).toHaveTextContent('0');
    expect(within(screen.getByLabelText('Categoría')).getByRole('option', { name: 'Uniformes' })).toBeInTheDocument();
  });
});
