import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { EtapaGeneral } from '../../lib/crm/unificado/modelo';
import type { ClaveArea, Franquiciatario, RequisitoCard, Tienda, TiendaCompra } from '../../lib/crm/tipos';

// Datos inventados.
const acciones = vi.hoisted(() => ({
  guardarCard: vi.fn(async (..._: unknown[]) => ({ version: 2 })),
  crearCompra: vi.fn(async (..._: unknown[]) => ({ id: 'compra-nueva' }) as { id?: string; error?: string }),
  crearSucursal: vi.fn(async (..._: unknown[]) => ({ id: 's-nueva' })),
  cancelarEnCascada: vi.fn(async (..._: unknown[]) => ({ sucursales: 1 })),
}));
const ir = vi.hoisted(() => vi.fn());
vi.mock('../../app/(crm)/crm/acciones-pipeline', () => ({
  avanzarCard: vi.fn(),
  cumplirRequisito: vi.fn(),
  liberarCandado: vi.fn(),
  reasignarVendedor: vi.fn(),
  retirarDocumento: vi.fn(),
  revertirRequisito: vi.fn(),
  validarRequisito: vi.fn(),
  prepararDocumento: vi.fn(),
  ...acciones,
}));
vi.mock('../../app/(crm)/crm/acciones', () => ({ enlaceArchivo: vi.fn() }));
vi.mock('../../components/crm/unificado/subida', () => ({ subirDocumento: vi.fn() }));
vi.mock('../../components/crm/expediente/actividad', () => ({ ActividadTienda: () => null }));
vi.mock('../../components/crm/expediente/actividades', () => ({ ActividadesTienda: () => null }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: () => {}, push: ir, replace: () => {} }),
  usePathname: () => '/crm',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('next/link', () => ({ default: (p: React.ComponentProps<'a'>) => <a {...p} /> }));
import {
  ExpedienteCard,
  type DatosExpediente,
  type UsuarioCrm,
} from '../../components/crm/unificado/expediente';

const etapa = (clave: string, tipo: EtapaGeneral['tipo'], card: EtapaGeneral['card'], orden: number) =>
  ({ id: clave, clave, numero: null, nombre: clave, area: 'ventas', card, tipo, orden }) as EtapaGeneral;
const E = {
  formalizado: etapa('formalizado', 'ganada', 'franquiciatario', 5),
  recepcion: etapa('recepcion', 'abierta', 'franquiciatario', 1),
  descartada: etapa('descartada', 'perdida', 'franquiciatario', 40),
  obra: etapa('obra', 'abierta', 'sucursal', 20),
  operando: etapa('operando', 'ganada', 'sucursal', 30),
};
const usuario = (area: ClaveArea, extra: Partial<UsuarioCrm> = {}): UsuarioCrm => ({
  id: 'u',
  nombre: 'Prueba',
  areas: [area],
  funciones: [],
  esHead: false,
  desarrollador: false,
  editable: true,
  ...extra,
});
function datos(tipo: 'franquiciatario' | 'sucursal', extra: Partial<DatosExpediente> = {}): DatosExpediente {
  const et = extra.etapa ?? (tipo === 'sucursal' ? E.obra : E.formalizado);
  return {
    tipo,
    card: {
      id: 'c1',
      tipo,
      nombre: 'Cliente Prueba',
      ciudad: 'Toluca',
      etapaId: et.id,
      version: 7,
      etapaPreviaId: null,
      requisitos: { total: 0, listos: 0, faltante: null },
      liberado: false,
      vencimiento: null,
      archivos: 0,
      notas: 0,
      ultimo: null,
      muestra: false,
    },
    franquiciatario: {
      id: 'c1',
      nombre: 'Cliente Prueba',
      formalizado_en: '2026-01-01T00:00:00Z',
    } as Franquiciatario,
    sucursal:
      tipo === 'sucursal'
        ? ({
            id: 'c1',
            nombre: 'Sucursal Prueba',
            id_expansion: 'TC-900',
            url_maps: 'https://maps.google.com/?q=x',
            estatus_contrato_franquicia: 'Pendiente',
          } as Tienda)
        : null,
    etapa: et,
    etapas: Object.values(E),
    requisitos: [],
    archivos: [],
    notas: [],
    actividades: [],
    historial: [],
    liberaciones: [],
    sucursales: [],
    nombres: {},
    veSensibles: true,
    ...extra,
  };
}
const compra = { tienda_id: 'c1', fee_sin_iva: 380000.5, mes_venta: 5, rfc: 'XAXX010101000' } as TiendaCompra;
const pintar = (d: DatosExpediente, u: UsuarioCrm, pestana = 'resumen') =>
  render(<ExpedienteCard datos={d} usuario={u} pestana={pestana} />);

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

it('la sucursal muestra ID, mapa seguro y los datos de la compra con formato', () => {
  pintar(datos('sucursal', { compra }), usuario('ventas'));
  expect(screen.getByText('TC-900')).toBeTruthy();
  expect(screen.getByText('$380,000.50')).toBeTruthy();
  expect(screen.getByText('Mayo')).toBeTruthy();
  const mapa = screen.getByRole('link', { name: /Abrir el mapa/ });
  expect(mapa.getAttribute('rel')).toBe('noopener noreferrer');
});

it('Proyectos no ve los datos de la compra ni los manda al guardar; tampoco los de Legal', async () => {
  const u = userEvent.setup();
  pintar(datos('sucursal', { veSensibles: false, compra: null }), usuario('proyectos'));
  expect(screen.queryByText('RFC')).toBeNull();
  expect(screen.getByText(/Fee, paquete y datos fiscales de la compra solo los ven/)).toBeTruthy();
  await u.click(screen.getByRole('button', { name: 'Editar datos' }));
  // El ID no se edita y el estatus del contrato (un select) lo captura Legal.
  expect(screen.queryByLabelText(/ID de Expansión/)).toBeNull();
  expect(screen.getByLabelText<HTMLSelectElement>(/Estatus del contrato/).disabled).toBe(true);
  await u.click(screen.getByRole('button', { name: 'Guardar datos' }));
  const enviado = Object.keys(acciones.guardarCard.mock.calls[0][3] as object);
  expect(enviado).toContain('zona');
  for (const k of ['fee_sin_iva', 'rfc', 'id_expansion', 'estatus_contrato_franquicia'])
    expect(enviado).not.toContain(k);
});

it('Legal edita el contrato; sin fecha capturada se ve la del requisito firmado', async () => {
  const u = userEvent.setup();
  const firmado = {
    requisito_id: 'r',
    clave: 'contrato_firmado',
    etapa_id: 'x',
    estado: 'validado',
    fecha: '2026-03-09',
  } as RequisitoCard;
  pintar(datos('sucursal', { requisitos: [firmado] }), usuario('legal'));
  expect(screen.getByText('9 mar 2026')).toBeTruthy();
  await u.click(screen.getByRole('button', { name: 'Editar datos' }));
  expect(screen.getByLabelText<HTMLSelectElement>(/Estatus del contrato/).disabled).toBe(false);
  // Al editar no se copia sola: el campo sigue vacío hasta que Legal lo capture.
  expect(screen.getByLabelText<HTMLInputElement>(/Fecha de firma/).value).toBe('');
});

it('«Nueva compra» abre la card del cliente; los errores se muestran', async () => {
  const u = userEvent.setup();
  pintar(datos('franquiciatario', { compras: [] }), usuario('ventas'), 'compras');
  await u.type(screen.getByLabelText('Ciudad de la nueva sucursal'), 'Pachuca');
  acciones.crearCompra.mockResolvedValueOnce({ error: 'Las compras adicionales las crea Ventas' });
  await u.click(screen.getByRole('button', { name: 'Nueva compra' }));
  expect((await screen.findByRole('alert')).textContent).toContain('las crea Ventas');
  expect(ir).not.toHaveBeenCalled();
  await u.click(screen.getByRole('button', { name: 'Nueva compra' }));
  expect(acciones.crearCompra).toHaveBeenLastCalledWith('c1', '', 'Pachuca');
  expect(ir).toHaveBeenCalledWith('/crm/franquiciatarios/compra-nueva?tab=requisitos');
});

it('la pestaña de compras es del cliente formalizado, no de un lead ni de otra compra', () => {
  const pestana = () => screen.queryByRole('tab', { name: /Compras adicionales/ });
  pintar(datos('franquiciatario'), usuario('ventas'));
  expect(pestana()).toBeTruthy();
  cleanup();
  const lead = datos('franquiciatario', { etapa: E.recepcion });
  pintar({ ...lead, franquiciatario: { id: 'c1' } as Franquiciatario }, usuario('ventas'));
  expect(pestana()).toBeNull();
  cleanup();
  const c = datos('franquiciatario');
  pintar({ ...c, card: { ...c.card, cliente: { id: 'cl', nombre: 'Dueño Prueba' } } }, usuario('ventas'));
  expect(pestana()).toBeNull();
  expect(screen.getByRole('link', { name: 'Dueño Prueba' }).getAttribute('href')).toBe(
    '/crm/franquiciatarios/cl',
  );
});

it('otras áreas y un cliente descartado ven las compras sin formulario', () => {
  pintar(datos('franquiciatario'), usuario('legal'), 'compras');
  expect(screen.queryByRole('button', { name: 'Nueva compra' })).toBeNull();
  cleanup();
  const compras = [{ id: 'k', nombre: 'Compra Vieja', etapa: E.descartada }];
  pintar(datos('franquiciatario', { etapa: E.descartada, compras }), usuario('ventas'), 'compras');
  expect(screen.getByRole('link', { name: 'Compra Vieja' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Nueva compra' })).toBeNull();
});

it('en una compra, la cascada aclara que el cliente sigue igual y no habla de otras compras', async () => {
  const u = userEvent.setup();
  const d = datos('franquiciatario', { sucursales: [{ id: 's1', nombre: 'En Obra', etapa: E.obra }] });
  pintar(
    { ...d, card: { ...d.card, cliente: { id: 'cl', nombre: 'Dueño Prueba' } } },
    usuario('ventas', { esHead: true }),
  );
  await u.click(screen.getByRole('button', { name: 'Descartar con su sucursal' }));
  const texto = screen.getByRole('dialog').textContent;
  expect(texto).toContain('Esta compra pasa a Descartada; las sucursales de la lista pasan a Cancelada.');
  expect(texto).toContain('Dueño Prueba y sus otras sucursales siguen igual.');
  expect(texto).not.toContain('compras adicionales');
});

it('si la pestaña abierta desaparece al refrescar, se muestra la primera y no una ficha vacía', () => {
  const v = pintar(datos('franquiciatario'), usuario('ventas'), 'compras');
  v.rerender(
    <ExpedienteCard
      datos={datos('franquiciatario', { etapa: E.descartada })}
      usuario={usuario('ventas')}
      pestana="compras"
    />,
  );
  expect(screen.getByRole('tab', { selected: true }).textContent).toBe('Resumen');
  expect(screen.getAllByRole('tabpanel')).toHaveLength(1);
});

it('los números llevan sus límites; un texto pegado se manda completo, sin recortarlo', async () => {
  const u = userEvent.setup();
  pintar(datos('sucursal', { compra }), usuario('ventas'));
  await u.click(screen.getByRole('button', { name: 'Editar datos' }));
  expect(screen.getByLabelText<HTMLInputElement>('Año de la venta').min).toBe('2000');
  expect(screen.getByLabelText<HTMLInputElement>(/Fee de esta sucursal/).step).toBe('0.01');
  const rfc = screen.getByLabelText<HTMLInputElement>('RFC');
  await u.clear(rfc);
  await u.click(rfc);
  await u.paste(' XEXX010101000');
  await u.click(screen.getByRole('button', { name: 'Guardar datos' }));
  // El espacio lo quita la validación del servidor antes de medir.
  expect(acciones.guardarCard.mock.calls[0][3]).toMatchObject({ rfc: ' XEXX010101000' });
});

it('la cascada lista compras y sucursales, y se esconde si hay una operando', async () => {
  const u = userEvent.setup();
  const head = usuario('ventas', { esHead: true });
  const obra = { id: 's1', nombre: 'En Obra', etapa: E.obra };
  const compras = [{ id: 'k', nombre: 'Compra Abierta', etapa: E.recepcion }];
  pintar(datos('franquiciatario', { sucursales: [obra], compras }), head);
  await u.click(screen.getByRole('button', { name: 'Descartar con su sucursal y su compra adicional' }));
  const dialogo = within(screen.getByRole('dialog'));
  expect(dialogo.getByText('En Obra')).toBeTruthy();
  expect(dialogo.getByText('Compra Abierta')).toBeTruthy();
  expect(dialogo.getByText(/igual que sus compras adicionales; las sucursales de la lista/)).toBeTruthy();
  cleanup();
  const operando = { id: 's2', nombre: 'Abierta', etapa: E.operando };
  pintar(datos('franquiciatario', { sucursales: [obra, operando], compras }), head);
  expect(screen.queryByRole('button', { name: /^Descartar con/ })).toBeNull();
});
