import { beforeEach, describe, expect, it, vi } from 'vitest';

const sesion = vi.hoisted(() => ({
  usuario: 'u1' as string | null,
  activo: true,
  modulos: [{ modulo: 'sucursales', nivel: 'lectura' }] as { modulo: string; nivel: string }[],
  companias: [612] as number[],
  errorCompanias: false,
  rol: 'admin',
  errorCierres: false,
  errorCosteo: false,
  errorPeriodo: false,
  /** Migración 24 aplicada: las RPC existen. Sin ella responden PGRST202 y se usa la lectura anterior bajo RLS. */
  migrada: false,
  /** Con la migración: rol de Costeo o módulo sucursales_costeo (lo decide la base). */
  puedeCostear: true,
}));
// Tablas de Costeo (sintéticas) que la ruta de productos lee con la sesión del usuario.
const COSTEO = vi.hoisted(() => {
  const MIL = '9756eec9-1f09-45ee-a45b-21ac8c54bb22'; // Matcha Iced Latte: tamaño verificado
  const BRO = 'r-bro';
  return {
    producto_codigo_pos: [
      { codigo: '4MIL', receta_id: MIL, nombre_observado: 'Matcha Iced Latte' },
      { codigo: 'BRO13', receta_id: BRO, nombre_observado: 'Brownie' },
    ],
    tamanos: [
      { id: 't1', nombre: 'Chica' },
      { id: 't2', nombre: 'Grande' },
      { id: 't3', nombre: 'Único' },
    ],
    parametros: [{ iva: 0.16 }],
    recetas: [
      { id: MIL, nombre: 'Matcha Iced Latte' },
      { id: BRO, nombre: 'Brownie' },
    ],
    v_costo_producto: [
      { producto_id: MIL, tamano_id: 't1', costo: 26, usa_inactivo: false },
      { producto_id: BRO, tamano_id: 't3', costo: 29, usa_inactivo: false },
    ],
    producto_tamanos: [
      { producto_id: MIL, tamano_id: 't1' },
      { producto_id: MIL, tamano_id: 't2' },
      { producto_id: BRO, tamano_id: 't3' },
    ],
  } as Record<string, unknown[]>;
});
vi.mock('server-only', () => ({}));
vi.mock('next/navigation', () => ({
  redirect: (p: string) => {
    throw new Error(`REDIRECT:${p}`);
  },
}));
vi.mock('../../lib/supabase/servidor', () => ({
  servidor: async () => ({
    auth: {
      getUser: async () =>
        sesion.usuario
          ? { data: { user: { id: sesion.usuario } }, error: null }
          : { data: { user: null }, error: null },
    },
    rpc: async (fn: string, args: { p_company: number }) => {
      // Juárez lee su Rappi del portal desde el 2026-11-15: aquí sin pedidos (migración 28, ya en prod).
      if (fn === 'sucursales_rappi_portal')
        return {
          data: { tiendas: [], conteos: [], pedidos: [], ultima_corrida: null, ultima_ok: null },
          error: null,
        };
      // Migración 89: Nivel de servicio nacional (la base se queda con las sucursales permitidas).
      if (fn === 'sucursales_servicio_nacional')
        return {
          data: {
            tiendas: [
              { id: 'MX1930415960', company_id: 612, nombre: 'The Coffee Cd. Juárez', canal: 'normal' },
            ],
            por_tienda: [],
            por_dia: [],
            reclamos: [],
            vigente: [],
            top: [],
            leido_en: null,
          },
          error: null,
        };
      // Migración 143: cierres en Rappi con su apertura.
      if (fn === 'sucursales_rappi_cierres')
        return sesion.errorCierres
          ? { data: null, error: { message: 'no existe la función' } }
          : {
              data: [
                {
                  tienda: 'MX1930415960',
                  company_id: 612,
                  canal: 'normal',
                  estado: 'ON_HOLD',
                  motivo: 'Cerrado por problemas de conectividad',
                  desde: '2026-10-22T15:07:00+00:00',
                  hasta: '2026-10-22T16:37:00+00:00',
                  minutos: 90,
                  fuera_ahora: false,
                },
              ],
              error: null,
            };
      // Migración 87: Nivel de servicio (la base exige la sucursal asignada).
      if (fn === 'sucursales_nivel_servicio')
        return {
          data: sesion.companias.includes(args.p_company)
            ? {
                tiendas: [{ id: 'MX1930415960', nombre: 'The Coffee Cd. Juárez', canal: 'normal' }],
                dias: [
                  {
                    tienda: 'MX1930415960',
                    fecha: '2026-10-21',
                    pedidos: 10,
                    rech_cbpi: 0,
                    rech_cbpr: 0,
                    rech_tienda_cerrada: 1,
                    rech_sin_stock: 0,
                    rech_demora: 0,
                    finalizados: 9,
                    recl_mal_estado: 1,
                    recl_faltante: 0,
                    recl_incorrecto: 0,
                    disponibilidad: 90,
                    indisponibilidad: 10,
                    cocina_pedidos: 9,
                    cocina_demorada: 2,
                    sin_disp_minutos: 45,
                    espera_repartidor: 3,
                  },
                ],
                reclamos: [],
                conectividad: [],
                vigente: [],
                primera_foto: null,
                semana: [],
                top: [],
                leido_en: null,
              }
            : null,
          error: null,
        };
      // Migración 147: días cerrados de un periodo.
      if (fn === 'sucursales_periodo')
        return sesion.errorPeriodo
          ? { data: null, error: { code: 'PGRST202', message: 'no existe' } }
          : {
              data: {
                primera: '2025-10-01',
                abiertos: [],
                rappi_zoho: null,
                dias: [['2026-10-19', 'mostrador', 2, 20000, 0, 2]],
                horas: [['mostrador', 9, 2, 20000]],
                productos: [['codigo:BRO13', 'BRO13', 'Brownie', 'mostrador', 2, 20000]],
                pagos: [['mostrador', 'CARTAO', 2, 20000]],
              },
              error: null,
            };
      if (!sesion.migrada) return { data: null, error: { code: 'PGRST202', message: 'no existe' } };
      // La base exige perfil activo, módulo Sucursales y la sucursal asignada (migración 24).
      const ve = sesion.activo && sesion.companias.includes(args.p_company);
      const costeo = ve && sesion.puedeCostear;
      const MIL = COSTEO.recetas[0] as { id: string };
      const BRO = COSTEO.recetas[1] as { id: string };
      const datos: Record<string, unknown> = {
        sucursales_puede_costeo: costeo,
        sucursales_catalogo_pos: ve
          ? (COSTEO.producto_codigo_pos as { codigo: string; nombre_observado: string }[]).map(
              ({ codigo, nombre_observado }) => ({ codigo, nombre_observado }),
            )
          : null,
        sucursales_datos_costeo: costeo
          ? {
              iva: '0.16',
              enlaces: [
                { codigo: '4MIL', receta_id: MIL.id, receta: 'Matcha Iced Latte' },
                { codigo: 'BRO13', receta_id: BRO.id, receta: 'Brownie' },
              ],
              costos: [
                { receta_id: MIL.id, tamano: 'Chica', costo: '26', usa_inactivo: false },
                { receta_id: BRO.id, tamano: 'Único', costo: 29, usa_inactivo: false },
              ],
              unicas: [BRO.id],
            }
          : null,
        sucursales_recetas_consumo: ve
          ? {
              enlaces: [
                { codigo: '4MIL', receta_id: MIL.id, receta: 'Matcha Iced Latte' },
                { codigo: 'BRO13', receta_id: BRO.id, receta: 'Brownie' },
              ],
              unicas: [BRO.id],
              insumos: [
                {
                  receta_id: MIL.id,
                  tamano: 'Chica',
                  insumo_id: 'le',
                  insumo: 'LECHE ENTERA',
                  unidad: 'ml',
                  categoria: 'LECHE',
                  cantidad: '200',
                },
                {
                  receta_id: BRO.id,
                  tamano: 'Único',
                  insumo_id: 'br',
                  insumo: 'BROWNIE',
                  unidad: 'pza',
                  categoria: 'PANADERIA',
                  cantidad: 1,
                },
                {
                  receta_id: BRO.id,
                  tamano: 'Único',
                  insumo_id: 'pa',
                  insumo: 'PAPEL',
                  unidad: 'pza',
                  categoria: 'DESECHABLE',
                  cantidad: 0.5,
                },
              ],
            }
          : null,
      };
      return { data: datos[fn] ?? null, error: null };
    },
    from: (tabla: string) => {
      const r = () =>
        sesion.errorCosteo
          ? { data: null, error: { message: 'rls' } }
          : { data: COSTEO[tabla] ?? [], error: null };
      const q = {
        in: async () => r(),
        limit: () => q,
        maybeSingle: async () => ({ ...r(), data: r().data?.[0] ?? null }),
        then: (ok: (x: ReturnType<typeof r>) => unknown, ko?: (e: unknown) => unknown) =>
          Promise.resolve(r()).then(ok, ko),
      };
      return {
        select: () => ({
          ...q,
          eq: (_c: string, id: string) => {
            if (tabla === 'perfil_modulos') return Promise.resolve({ data: sesion.modulos, error: null });
            if (tabla === 'perfil_sucursales')
              return Promise.resolve(
                sesion.errorCompanias
                  ? { data: null, error: { message: 'sin tabla' } }
                  : { data: sesion.companias.map((company_id) => ({ company_id })), error: null },
              );
            return {
              maybeSingle: async () => ({
                data: { user_id: id, nombre: 'Carla', rol: sesion.rol, activo: sesion.activo },
                error: null,
              }),
            };
          },
        }),
      };
    },
  }),
}));

import { GET as vivo } from '../../app/api/sucursales/[companyId]/vivo/route';
import { GET as periodoGet } from '../../app/api/sucursales/[companyId]/periodo/route';
import { GET as rangoGet } from '../../app/api/sucursales/[companyId]/rango/route';
import { GET as productosGet } from '../../app/api/sucursales/[companyId]/productos/route';
import { GET as pedidosGet } from '../../app/api/sucursales/[companyId]/pedidos/route';
import { GET as costeoGet } from '../../app/api/sucursales/[companyId]/costeo/route';
import { GET as consumoGet } from '../../app/api/sucursales/[companyId]/consumo/route';
import { GET as servicioGet } from '../../app/api/sucursales/[companyId]/servicio/route';
import { GET as servicioNacionalGet } from '../../app/api/sucursales/servicio-nacional/route';
import { __reiniciarParaPruebas } from '../../lib/sucursales/datos';
import { sesionSucursales } from '../../lib/supabase/sesion';
import { apiFalsa, envelope, pedido } from './sucursales-fixtures';

// 2026-10-22 12:00:00 en Ciudad Juárez (UTC−6).
const AHORA = Date.UTC(2026, 9, 22, 18, 0, 0);
let api: ReturnType<typeof apiFalsa>;
let fetchSpy: ReturnType<typeof vi.fn<typeof fetch>>;

const llamar = (handler: typeof vivo, companyId: string, query = '') =>
  handler(new Request(`http://localhost/api/sucursales/${companyId}/x${query}`), {
    params: Promise.resolve({ companyId }),
  });

beforeEach(() => {
  Object.assign(sesion, {
    usuario: 'u1',
    activo: true,
    modulos: [{ modulo: 'sucursales', nivel: 'lectura' }],
    companias: [612],
    errorCompanias: false,
    rol: 'admin',
    errorCosteo: false,
    errorPeriodo: false,
    migrada: false,
    puedeCostear: true,
  });
  api = apiFalsa({
    '2026-10-22': [
      pedido('2026-10-22', '08:00:00'),
      pedido('2026-10-22', '11:59:59', {
        fromSmartphone: true,
        paymentMethod: 'VIRTUAL_WALLET',
        refundId: null,
      }),
      pedido('2026-10-22', '12:00:05'), // posterior al corte (reloj del POS adelantado)
    ],
    '2026-10-15': [pedido('2026-10-15', '09:00:00'), pedido('2026-10-15', '15:00:00')],
    '2026-10-21': [pedido('2026-10-21', '10:00:00')],
  });
  fetchSpy = vi.fn<typeof fetch>(api.fetch);
  __reiniciarParaPruebas({
    fetch: fetchSpy,
    esperar: async () => {},
    ahora: () => AHORA,
    token: () => 'tk-secreto',
  });
});

describe('externos al grupo (franquiciatario)', () => {
  it('sin sucursales de la ciudad, venta por producto responde 404 (no 500); RappiAds, 403', async () => {
    sesion.rol = 'franquiciado';
    sesion.companias = [];
    const producto = await import('../../app/api/sucursales/producto-ciudad/route');
    const ads = await import('../../app/api/sucursales/ads-nacional/route');
    const r = (p: string) => new Request(`http://prueba.local/api/sucursales/${p}`);
    expect((await producto.GET(r('producto-ciudad?ciudad=guadalajara'))).status).toBe(404);
    expect((await ads.GET(r('ads-nacional'))).status).toBe(403);
  });
});

describe('denegaciones antes de caché y proveedor', () => {
  const casos: [string, () => void, string, number][] = [
    ['sin sesión', () => (sesion.usuario = null), '612', 401],
    ['perfil inactivo', () => (sesion.activo = false), '612', 403],
    [
      'sin módulo (aunque sea admin)',
      () => (sesion.modulos = [{ modulo: 'crm', nivel: 'desarrollador' }]),
      '612',
      403,
    ],
    ['company ajena', () => (sesion.companias = [612]), '477', 404],
    ['company asignada pero no configurada', () => (sesion.companias = [612, 999]), '999', 404],
    ['company manipulada', () => {}, '612abc', 404],
    ['company con ceros', () => {}, '0612', 404],
    ['asignaciones ilegibles = ninguna', () => (sesion.errorCompanias = true), '612', 404],
  ];
  it.each(casos)('%s → %i… sin llamadas al proveedor', async (_n, preparar, id, status) => {
    // Caché caliente de otro usuario autorizado.
    expect((await llamar(vivo, '612')).status).toBe(200);
    fetchSpy.mockClear();
    preparar();
    for (const h of [vivo, productosGet, pedidosGet, costeoGet, consumoGet]) {
      const r = await llamar(h, id);
      expect(r.status).toBe(status);
      const cuerpo = await r.json();
      expect(JSON.stringify(cuerpo)).not.toMatch(/Granja|Juárez|612/);
    }
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('revocar la asignación corta el acceso aunque la caché esté caliente', async () => {
    expect((await llamar(vivo, '612')).status).toBe(200);
    sesion.companias = [];
    expect((await llamar(vivo, '612')).status).toBe(404);
  });

  it('las páginas redirigen sin módulo', async () => {
    sesion.modulos = [];
    await expect(sesionSucursales()).rejects.toThrow('REDIRECT:/');
    sesion.usuario = null;
    await expect(sesionSucursales()).rejects.toThrow('REDIRECT:/login');
  });
});

describe('En vivo', () => {
  it('corte común: hoy hasta las 12:00:00 vs el jueves anterior hasta la misma hora', async () => {
    const r = await llamar(vivo, '612');
    expect(r.headers.get('cache-control')).toBe('private, no-store');
    const d = await r.json();
    expect(d.corte).toMatchObject({ fecha: '2026-10-22', hora: '12:00:00', segundo: 43200 });
    expect(d.base).toEqual({ fecha: '2026-10-15', dia: 'jueves' });
    expect(d.kpis).toMatchObject({ pedidos: 2, ventaCent: 33000 });
    expect(d.kpisBase).toMatchObject({ pedidos: 1, ventaCent: 16500 });
    expect(d.comparativo.venta).toBeCloseTo(1);
    expect(d.posterioresAlCorte).toBe(1);
    expect(d.curva.hoy[13]).toBeNull();
    expect(d.curva.base[23]).toBe(33000);
    expect(d.ultimoPedido).toEqual({ hora: '11:59:59', haceSeg: 1 });
    expect(d.lecturas.hoy.estado).toBe('completa');
    expect(d.conciliacion.diferenciaCent).toBe(0);
    // Nada del proveedor que no deba salir: token, refundId, netAmout, percentageOfTransfer.
    expect(JSON.stringify(d)).not.toMatch(/tk-secreto|refundId|uuid-sintetico|netAmout|percentageOfTransfer/);
  });

  it('?fecha=ayer: el día completo (corte 23:59:59) contra el mismo día de la semana anterior completo', async () => {
    const d = await (await llamar(vivo, '612', '?fecha=2026-10-21')).json();
    expect(d.corte).toMatchObject({ fecha: '2026-10-21', segundo: 86399, hora: '23:59:59', cerrado: true });
    expect(d.base).toEqual({ fecha: '2026-10-14', dia: 'miércoles' });
    expect(d.kpis.pedidos).toBe(1);
    expect(d.insights).toEqual([]);
    expect(d.curva.hoy.every((v: number | null) => v !== null)).toBe(true);
  });

  it('?fecha: hoy es en vivo; futura o mal escrita → 400 sin tocar al proveedor', async () => {
    const hoy = await (await llamar(vivo, '612', '?fecha=2026-10-22')).json();
    expect(hoy.corte).toMatchObject({ segundo: 43200, cerrado: false });
    fetchSpy.mockClear();
    for (const f of ['2026-10-23', '2026-13-01', 'ayer']) {
      expect((await llamar(vivo, '612', `?fecha=${f}`)).status).toBe(400);
    }
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('el filtro de origen se aplica a KPIs, curva, pagos y pedidos por igual', async () => {
    const d = await (await llamar(vivo, '612', '?origen=app')).json();
    expect(d.kpis.pedidos).toBe(1);
    expect(d.ultimosPedidos.map((p: { origen: string }) => p.origen)).toEqual(['app']);
    expect(d.pagos.map((p: { etiqueta: string }) => p.etiqueta)).toEqual(['Monedero virtual']);
    expect(d.curva.hoy[11]).toBe(16500);
    expect(d.kpisBase.pedidos).toBe(0);
    expect(d.comparativo.venta).toBeNull();
  });

  it('top 5 e insight con filtro App: la línea sin código se une al código único del día; totales iguales', async () => {
    const app = pedido('2026-10-22', '10:30:00', {
      fromSmartphone: true,
      paymentMethod: 'VIRTUAL_WALLET',
      refundId: null,
      grossAmount: 150,
      netAmout: 150,
      items: [
        { defaultCode: null, productName: 'Brownie', amount: 75, discount: 0, itemsCustom: [] },
        { defaultCode: null, productName: 'Brownie', amount: 75, discount: 0, itemsCustom: [] },
      ],
    });
    fetchSpy.mockImplementation(apiFalsa({ '2026-10-22': [pedido('2026-10-22', '08:00:00'), app] }).fetch);
    const leer = async (o: string) => (await llamar(vivo, '612', `?origen=${o}`)).json();
    const [soloApp, todos, mostrador, rappi] = [
      await leer('app'),
      await leer('todos'),
      await leer('mostrador'),
      await leer('rappi'),
    ];
    const top = (d: {
      productosTop: { clave: string; nombre: string; importeCent: number; sinCodigo?: boolean }[];
    }) => d.productosTop.map((p) => [p.clave, p.nombre, p.importeCent, !!p.sinCodigo]);
    expect(top(soloApp)).toEqual([['codigo:BRO13', 'Brownie', 15000, false]]);
    expect(soloApp.kpis.ventaCent).toBe(15000);
    expect(soloApp.insights.find((i: { id: string }) => i.id === 'top').texto).toBe(
      'Brownie aporta el 100% de la venta de hoy.',
    );
    expect(top(todos)).toEqual([
      ['codigo:BRO13', 'Brownie', 22500, false],
      ['codigo:4MIL', 'Matcha Iced Latte', 9000, false],
    ]);
    expect(top(rappi)).toEqual([]);
    // Los filtros se suman: App + Mostrador + Rappi = Todos, por producto y en la venta.
    const suma = new Map<string, number>();
    for (const d of [soloApp, mostrador, rappi])
      for (const p of d.productosTop) suma.set(p.clave, (suma.get(p.clave) ?? 0) + p.importeCent);
    expect(Object.fromEntries(suma)).toEqual(
      Object.fromEntries(
        todos.productosTop.map((p: { clave: string; importeCent: number }) => [p.clave, p.importeCent]),
      ),
    );
    expect(soloApp.kpis.ventaCent + mostrador.kpis.ventaCent + rappi.kpis.ventaCent).toBe(
      todos.kpis.ventaCent,
    );
  });

  describe('la evidencia de identidad no cruza periodo ni sucursal (producto fuera del catálogo de enlaces)', () => {
    const appSinCodigo = (fecha: string, hora: string) =>
      pedido(fecha, hora, {
        fromSmartphone: true,
        paymentMethod: 'VIRTUAL_WALLET',
        refundId: null,
        grossAmount: 75,
        netAmout: 75,
        items: [
          { defaultCode: null, productName: 'Cookie Traditional', amount: 75, discount: 0, itemsCustom: [] },
        ],
      });
    const conCodigo = (fecha: string, hora: string) =>
      pedido(fecha, hora, {
        items: [
          {
            defaultCode: 'COO1',
            productName: 'Cookie Traditional',
            amount: 75,
            discount: 0,
            itemsCustom: [],
          },
        ],
        grossAmount: 75,
        netAmout: 75,
      });
    const topApp = async () =>
      (await (await llamar(vivo, '612', '?origen=app')).json()).productosTop.map(
        (p: { clave: string; importeCent: number; sinCodigo?: boolean }) => [
          p.clave,
          p.importeCent,
          !!p.sinCodigo,
        ],
      );

    it('En vivo: el código de otro día (ayer o la base de la semana pasada) no se usa hoy', async () => {
      fetchSpy.mockImplementation(
        apiFalsa({
          '2026-10-21': [conCodigo('2026-10-21', '09:00:00')],
          '2026-10-15': [conCodigo('2026-10-15', '09:00:00')],
          '2026-10-22': [appSinCodigo('2026-10-22', '10:00:00')],
        }).fetch,
      );
      expect(await topApp()).toEqual([['nombre:Cookie Traditional', 7500, true]]);
    });

    it('En vivo: un pedido posterior al corte no sirve de evidencia', async () => {
      // 12:00:05 es posterior al corte (reloj del POS adelantado): no cuenta en el periodo mostrado.
      fetchSpy.mockImplementation(
        apiFalsa({
          '2026-10-22': [appSinCodigo('2026-10-22', '10:00:00'), conCodigo('2026-10-22', '12:00:05')],
        }).fetch,
      );
      expect(await topApp()).toEqual([['nombre:Cookie Traditional', 7500, true]]);
    });

    it('En vivo: el código de otra sucursal no se usa (ni siquiera se lee)', async () => {
      const propia = apiFalsa({ '2026-10-22': [appSinCodigo('2026-10-22', '10:00:00')] });
      fetchSpy.mockImplementation(async (u, init) =>
        new URL(String(u)).pathname === '/order/company/583'
          ? Response.json(envelope([conCodigo('2026-10-22', '09:00:00')], 1, 100, 1))
          : propia.fetch(u, init),
      );
      expect(await topApp()).toEqual([['nombre:Cookie Traditional', 7500, true]]);
      expect(fetchSpy.mock.calls.some(([u]) => String(u).includes('/order/company/583'))).toBe(false);
    });

    it('Productos: el código de un día fuera del periodo consultado no se usa', async () => {
      fetchSpy.mockImplementation(
        apiFalsa({
          '2026-10-20': [conCodigo('2026-10-20', '09:00:00')],
          '2026-10-22': [appSinCodigo('2026-10-22', '10:00:00')],
        }).fetch,
      );
      const leer = async (desde: string) =>
        (
          await (await llamar(productosGet, '612', `?desde=${desde}&hasta=2026-10-22&origen=app`)).json()
        ).productos.map((p: { clave: string; sinCodigo?: boolean }) => [p.clave, !!p.sinCodigo]);
      expect(await leer('2026-10-22')).toEqual([['nombre:Cookie Traditional', true]]);
      // Si el periodo incluye el día con el código, sí se usa.
      expect(await leer('2026-10-20')).toEqual([['codigo:COO1', false]]);
    });
  });

  describe('catálogo de enlaces: nombre del POS registrado en producto_codigo_pos', () => {
    const appSin = (hora: string, productName = 'Brownie') =>
      pedido('2026-10-22', hora, {
        fromSmartphone: true,
        paymentMethod: 'VIRTUAL_WALLET',
        refundId: null,
        grossAmount: 75,
        netAmout: 75,
        items: [{ defaultCode: null, productName, amount: 75, discount: 0, itemsCustom: [] }],
      });
    const top = async (o = 'app') =>
      (await (await llamar(vivo, '612', `?origen=${o}`)).json()).productosTop.map(
        (p: { clave: string; importeCent: number; sinCodigo?: boolean }) => [
          p.clave,
          p.importeCent,
          !!p.sinCodigo,
        ],
      );

    it('sin ventas con código en el periodo, la línea se une por el nombre exacto de un enlace', async () => {
      fetchSpy.mockImplementation(apiFalsa({ '2026-10-22': [appSin('10:00:00')] }).fetch);
      expect(await top()).toEqual([['codigo:BRO13', 7500, false]]);
      // Productos y costeo usan la misma identidad: la línea entra a la cobertura con su receta.
      const q = '?desde=2026-10-22&hasta=2026-10-22&origen=app';
      const d = await (await llamar(productosGet, '612', q)).json();
      expect(d.productos.map((p: { clave: string }) => p.clave)).toEqual(['codigo:BRO13']);
      const c = await (await llamar(costeoGet, '612', q)).json();
      expect(c.costeo.cobertura).toMatchObject({ sinCodigoCent: 0, conRecetaCent: 7500 });
    });

    it('un nombre que no está en el catálogo sigue sin código', async () => {
      fetchSpy.mockImplementation(apiFalsa({ '2026-10-22': [appSin('10:00:00', 'Pan de Muerto')] }).fetch);
      expect(await top()).toEqual([['nombre:Pan de Muerto', 7500, true]]);
    });

    it('si el periodo es ambiguo (dos códigos para el nombre), el catálogo no decide', async () => {
      const conCodigo = (hora: string, defaultCode: string) =>
        pedido('2026-10-22', hora, {
          items: [{ defaultCode, productName: 'Brownie', amount: 75, discount: 0, itemsCustom: [] }],
          grossAmount: 75,
          netAmout: 75,
        });
      fetchSpy.mockImplementation(
        apiFalsa({
          '2026-10-22': [conCodigo('08:00:00', 'BRO13'), conCodigo('09:00:00', 'BRO99'), appSin('10:00:00')],
        }).fetch,
      );
      expect(await top()).toEqual([['nombre:Brownie', 7500, true]]);
    });

    it('si el catálogo no se puede leer (RLS o error), la identidad usa solo el periodo', async () => {
      sesion.errorCosteo = true; // el mock devuelve error en las tablas de Costeo, también producto_codigo_pos
      fetchSpy.mockImplementation(apiFalsa({ '2026-10-22': [appSin('10:00:00')] }).fetch);
      expect(await top()).toEqual([['nombre:Brownie', 7500, true]]);
    });
  });

  it('caché compartida tras autorizar: dos usuarios, una sola lectura al proveedor', async () => {
    await llamar(vivo, '612');
    const n = fetchSpy.mock.calls.length;
    sesion.usuario = 'u2';
    await llamar(vivo, '612');
    expect(fetchSpy.mock.calls.length).toBe(n);
  });

  it('un fallo del proveedor es error, no venta cero', async () => {
    fetchSpy.mockImplementation(async () => new Response('', { status: 401 }));
    const d = await (await llamar(vivo, '612')).json();
    expect(d.lecturas.hoy).toMatchObject({ estado: 'error' });
    expect(d.lecturas.hoy.error).toMatch(/credenciales/);
    expect(d.comparativo).toBeNull();
    expect(d.insights).toEqual([]);
  });

  it('identidad discrepante en el catálogo bloquea la lectura de pedidos', async () => {
    fetchSpy.mockImplementation(async (u) =>
      String(u).includes('/company/list/all')
        ? Response.json([{ id: 612, name: 'Otra', lookerStoreId: 999 }])
        : api.fetch(u),
    );
    const d = await (await llamar(vivo, '612')).json();
    expect(d.lecturas.hoy.estado).toBe('error');
    expect(fetchSpy.mock.calls.every(([u]) => String(u).includes('/company/list/all'))).toBe(true);
  });
});

describe('En vivo · periodos de calendario', () => {
  it('suma los días guardados y hoy; periodo u origen inválidos → 400; sin la sucursal → 404', async () => {
    const r = await llamar(periodoGet, '612', '?p=semana&origen=todos');
    expect(r.headers.get('cache-control')).toBe('private, no-store');
    const d = await r.json();
    expect(d.periodo).toEqual({ desde: '2026-10-19', hasta: '2026-10-22', dias: 4, incluyeHoy: true });
    expect(d.kpis).toMatchObject({ pedidos: 4, ventaCent: 53000 });
    expect(JSON.stringify(d)).not.toMatch(/tk-secreto|refundId|uuid-sintetico/);
    for (const q of ['?p=siglo', '', '?p=mes&origen=otro'])
      expect((await llamar(periodoGet, '612', q)).status).toBe(400);
    sesion.companias = [];
    expect((await llamar(periodoGet, '612', '?p=mes')).status).toBe(404);
  });
  it('sin la función en la base responde 503, no ceros', async () => {
    const consola = vi.spyOn(console, 'error').mockImplementation(() => {});
    sesion.errorPeriodo = true;
    const r = await llamar(periodoGet, '612', '?p=mes');
    expect(r.status).toBe(503);
    expect((await r.json()).error).toMatch(/No se pudieron leer/);
    consola.mockRestore();
  });
});

describe('En vivo · Rango', () => {
  it('periodo con hoy: hoy hasta ahora, sin el pedido posterior; base = los 3 días anteriores', async () => {
    const r = await llamar(rangoGet, '612', '?desde=2026-10-20&hasta=2026-10-22');
    expect(r.headers.get('cache-control')).toBe('private, no-store');
    const d = await r.json();
    expect(d.periodo).toEqual({ desde: '2026-10-20', hasta: '2026-10-22', dias: 3, incluyeHoy: true });
    expect(d.base).toEqual({ desde: '2026-10-17', hasta: '2026-10-19' });
    expect(d.kpis).toMatchObject({ pedidos: 3, ventaCent: 49500 });
    expect(d.porDia.map((x: { fecha: string; pedidos: number }) => [x.fecha, x.pedidos])).toEqual([
      ['2026-10-20', 0],
      ['2026-10-21', 1],
      ['2026-10-22', 2],
    ]);
    expect(d.porDia[0].base).toEqual({ fecha: '2026-10-17', pedidos: 0, ventaCent: 0 });
    // Base sin pedidos: no hay porcentaje contra cero.
    expect(d.kpisBase.pedidos).toBe(0);
    expect(d.comparativo.venta).toBeNull();
    expect(d.porHora.periodo[11].pedidos).toBe(1);
    expect(d.porHora.periodo).toHaveLength(24);
    expect(d.conciliacion.diferenciaCent).toBe(0);
    expect(JSON.stringify(d)).not.toMatch(/tk-secreto|refundId|uuid-sintetico|netAmout|percentageOfTransfer/);
  });

  it('con hoy en el periodo, el último día de la base se corta a la misma hora (como En vivo)', async () => {
    // Hoy (22-oct) va hasta las 12:00:00: cuenta 08:00 y 11:59:59. Su par en la base es el 21-oct, que solo tiene
    // un pedido a las 10:00; si llevara otro a las 15:00, ese no debe contar.
    api = apiFalsa({
      '2026-10-22': [pedido('2026-10-22', '08:00:00'), pedido('2026-10-22', '11:59:59')],
      '2026-10-21': [pedido('2026-10-21', '10:00:00'), pedido('2026-10-21', '15:00:00')],
    });
    fetchSpy = vi.fn<typeof fetch>(api.fetch);
    __reiniciarParaPruebas({
      fetch: fetchSpy,
      esperar: async () => {},
      ahora: () => AHORA,
      token: () => 't',
    });
    const d = await (await llamar(rangoGet, '612', '?desde=2026-10-22&hasta=2026-10-22')).json();
    expect(d.base).toEqual({ desde: '2026-10-21', hasta: '2026-10-21' });
    expect(d.kpis.pedidos).toBe(2);
    expect(d.kpisBase.pedidos).toBe(1);
    expect(d.comparativo.pedidos).toBeCloseTo(1);
    expect(d.porDia[0].base.pedidos).toBe(1);
    expect(d.porHora.base[15].pedidos).toBe(0);
    // Un periodo cerrado no corta nada: el 21-oct cuenta completo.
    const c = await (await llamar(rangoGet, '612', '?desde=2026-10-21&hasta=2026-10-21')).json();
    expect(c.kpis.pedidos).toBe(2);
  });

  it('periodo cerrado contra el periodo anterior del mismo largo, día por día', async () => {
    const d = await (await llamar(rangoGet, '612', '?desde=2026-10-21&hasta=2026-10-21')).json();
    expect(d.periodo.incluyeHoy).toBe(false);
    expect(d.base).toEqual({ desde: '2026-10-20', hasta: '2026-10-20' });
    const s = await (await llamar(rangoGet, '612', '?desde=2026-10-15&hasta=2026-10-21')).json();
    expect(s.base).toEqual({ desde: '2026-10-08', hasta: '2026-10-14' });
    expect(s.porDia).toHaveLength(7);
    expect(s.kpis.pedidos).toBe(3);
    expect(s.porDia[0]).toMatchObject({ fecha: '2026-10-15', pedidos: 2, base: { fecha: '2026-10-08' } });
  });

  it('el filtro de origen aplica a KPIs, días y pagos; el desglose por origen ve todos', async () => {
    const d = await (await llamar(rangoGet, '612', '?origen=app&desde=2026-10-21&hasta=2026-10-22')).json();
    expect(d.kpis.pedidos).toBe(1);
    expect(d.pagos.map((p: { etiqueta: string }) => p.etiqueta)).toEqual(['Monedero virtual']);
    expect(d.origenes.reduce((a: number, o: { pedidos: number }) => a + o.pedidos, 0)).toBe(3);
  });

  it('más de 62 días, fechas futuras o al revés → 400 sin tocar al proveedor', async () => {
    fetchSpy.mockClear();
    for (const q of [
      '?desde=2026-08-01&hasta=2026-10-21',
      '?desde=2026-10-21&hasta=2026-10-23',
      '?desde=2026-10-21&hasta=2026-10-20',
      '?desde=ayer&hasta=2026-10-20',
    ])
      expect((await llamar(rangoGet, '612', q)).status).toBe(400);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('sin acceso a la sucursal → 404 sin tocar al proveedor', async () => {
    sesion.companias = [];
    fetchSpy.mockClear();
    expect((await llamar(rangoGet, '612', '?desde=2026-10-21&hasta=2026-10-21')).status).toBe(404);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

describe('Productos y Pedidos', () => {
  it('valida periodo, origen, pago y página', async () => {
    for (const h of [productosGet, costeoGet, consumoGet])
      expect((await llamar(h, '612', '?desde=2026-08-21&hasta=2026-10-22')).status).toBe(400); // 63 días
    expect((await llamar(productosGet, '612', '?desde=2026-10-23')).status).toBe(400);
    expect((await llamar(productosGet, '612', '?desde=2026-10-22&hasta=2026-10-21')).status).toBe(400);
    expect((await llamar(productosGet, '612', '?origen=uber')).status).toBe(400);
    expect((await llamar(pedidosGet, '612', '?desde=2026-10-15&hasta=2026-10-22')).status).toBe(400); // 8 días
    expect((await llamar(pedidosGet, '612', '?pago=x;drop')).status).toBe(400);
    expect((await llamar(pedidosGet, '612', '?pagina=0')).status).toBe(400);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('productos del periodo con conciliación', async () => {
    const d = await (await llamar(productosGet, '612', '?desde=2026-10-21&hasta=2026-10-22')).json();
    expect(d.lectura.estado).toBe('completa');
    expect(d.totales.pedidos).toBe(4);
    expect(d.conciliacion.diferenciaCent).toBe(0);
    expect(d.productos[0].codigo).toBe('4MIL');
  });

  it('62 días: Productos, Costeo y Consumo aceptan el periodo, leído día por día; Pedidos acepta 7', async () => {
    sesion.migrada = true;
    const q = '?desde=2026-08-22&hasta=2026-10-22'; // 62 días
    for (const h of [productosGet, costeoGet, consumoGet])
      expect((await llamar(h, '612', q)).status).toBe(200);
    const fechas = new Set(
      fetchSpy.mock.calls
        .map(([u]) => new URL(String(u)))
        .filter((u) => u.pathname.startsWith('/order/'))
        .map((u) => `${u.searchParams.get('dateStart')}|${u.searchParams.get('dateEnd')}`),
    );
    // Un día por lectura, y cada día una sola vez aunque lo pidan tres rutas (caché compartida).
    expect(fechas.size).toBe(62);
    expect([...fechas].every((f) => f.split('|')[0] === f.split('|')[1])).toBe(true);
    expect((await llamar(pedidosGet, '612', '?desde=2026-10-16&hasta=2026-10-22')).status).toBe(200);
  });

  it('Productos ya no lleva costeo, con o sin permiso', async () => {
    const texto = await (await llamar(productosGet, '612', '?desde=2026-10-21&hasta=2026-10-22')).text();
    expect(texto).not.toMatch(/costeo|costo|margen|receta|ventaSinIva|iva"/i);
  });

  it('costeo (sin migración 24): rol de Costeo → 200 con las cifras de antes; sin rol → 403; error → 503', async () => {
    const q = '?desde=2026-10-21&hasta=2026-10-22';
    const con = await (await llamar(costeoGet, '612', q)).json();
    const productos = await (await llamar(productosGet, '612', q)).json();
    // 4 pedidos: 4MIL lleva Oatmilk (parcial) y BRO13 es Único sin personalización (completo).
    expect(con.costeo.cobertura).toMatchObject({ genericoCent: 0, sinEnlaceCent: 0, sinCodigoCent: 0 });
    expect(con.costeo.cobertura.totalCent).toBe(productos.totales.ventaCent);
    expect(con.costeo.completo).toMatchObject({ lineas: 4, importeCent: 4 * 7500, costoCent: 4 * 2900 });
    expect(con.costeo.parcial).toMatchObject({
      lineas: 4,
      motivos: { personalizacion: 4, tamano: 0, costo: 0 },
    });
    expect(con.productos.find((p: { codigo: string }) => p.codigo === 'BRO13').costeo.receta).toBe('Brownie');
    // Mismas ventas e identidad que Productos.
    expect(con.totales).toEqual(productos.totales);
    expect(
      con.productos.map((p: { clave: string; importeCent: number }) => [p.clave, p.importeCent]),
    ).toEqual(
      productos.productos.map((p: { clave: string; importeCent: number }) => [p.clave, p.importeCent]),
    );
    fetchSpy.mockClear();
    sesion.rol = 'sin-rol';
    const r = await llamar(costeoGet, '612', q);
    expect(r.status).toBe(403);
    expect(await r.text()).not.toMatch(/costo"|margen|receta"|Brownie/i);
    expect(fetchSpy).not.toHaveBeenCalled(); // 403 antes de leer la API del POS
    Object.assign(sesion, { rol: 'admin', errorCosteo: true });
    expect((await llamar(costeoGet, '612', q)).status).toBe(503);
  });

  it('costeo (con migración 24): la base decide por sucursal; el rol sucursales con sucursales_costeo ve lo mismo', async () => {
    sesion.migrada = true;
    const q = '?desde=2026-10-21&hasta=2026-10-22';
    const admin = await (await llamar(costeoGet, '612', q)).json();
    sesion.rol = 'sucursales'; // perfil sin Costeo, con el módulo sucursales_costeo (puedeCostear)
    const gdl = await (await llamar(costeoGet, '612', q)).json();
    expect({ ...gdl, lectura: 0, costeo: { ...gdl.costeo, leidoEn: 0 } }).toEqual({
      ...admin,
      lectura: 0,
      costeo: { ...admin.costeo, leidoEn: 0 },
    });
    // Sin el permiso de Costeo de la base: 403 aunque el rol fuera de Costeo.
    Object.assign(sesion, { rol: 'admin', puedeCostear: false });
    expect((await llamar(costeoGet, '612', q)).status).toBe(403);
  });

  it('consumo: cantidades por insumo para quien ve la sucursal, sin dinero, con su cobertura', async () => {
    sesion.migrada = true;
    sesion.rol = 'sucursales';
    sesion.puedeCostear = false;
    const r = await llamar(consumoGet, '612', '?desde=2026-10-21&hasta=2026-10-22');
    expect(r.status).toBe(200);
    const texto = await r.text();
    expect(texto).not.toMatch(/Cent"|costo|margen|iva"/i);
    const d = JSON.parse(texto);
    // Juárez lee su Rappi del portal desde el 2026-11-15, así que usa las reglas del piloto (consumo.ts): una
    // personalización sin calcular (Oatmilk) ya no saca la unidad; se cuenta la receta base y la personalización queda
    // «sin contar». 4 pedidos × (4MIL + BRO13) = 8 líneas, todas dentro.
    expect(d.cobertura).toMatchObject({ lineas: 8, incluidas: 8, conReceta: 8, generico: 0, sinContar: 4 });
    expect(d.cobertura.excluidas).toEqual({ tamano: 0, personalizacion: 0, receta: 0 });
    expect(d.insumos.map((i: { insumo: string; cantidad: number }) => [i.insumo, i.cantidad])).toEqual([
      ['PAPEL', 2],
      ['LECHE ENTERA', 800],
      ['BROWNIE', 4],
    ]);
    expect(d.diario.map((x: { fecha: string; incluidas: number }) => [x.fecha, x.incluidas])).toEqual([
      ['2026-10-21', 2],
      ['2026-10-22', 6],
    ]);
    // Sin la migración no hay recetas que leer: 503, nunca consumo cero.
    sesion.migrada = false;
    expect((await llamar(consumoGet, '612', '?desde=2026-10-21&hasta=2026-10-22')).status).toBe(503);
  });

  it('filtro App: las líneas sin código se unen al código del periodo; los cuatro filtros suman Todos', async () => {
    const app = pedido('2026-10-22', '10:30:00', {
      fromSmartphone: true,
      paymentMethod: 'VIRTUAL_WALLET',
      refundId: null,
      grossAmount: 75,
      netAmout: 75,
      items: [{ defaultCode: null, productName: 'Brownie', amount: 75, discount: 0, itemsCustom: [] }],
    });
    fetchSpy.mockImplementation(apiFalsa({ '2026-10-22': [pedido('2026-10-22', '09:00:00'), app] }).fetch);
    const leer = async (o: string) =>
      (await llamar(costeoGet, '612', `?desde=2026-10-22&hasta=2026-10-22&origen=${o}`)).json();
    const soloApp = await leer('app');
    expect(
      soloApp.productos.map((x: { nombre: string; clave: string; importeCent: number }) => [
        x.clave,
        x.nombre,
        x.importeCent,
      ]),
    ).toEqual([['codigo:BRO13', 'Brownie', 7500]]);
    expect(soloApp.costeo.cobertura).toMatchObject({
      totalCent: 7500,
      sinCodigoCent: 0,
      conRecetaCent: 7500,
    });
    expect(soloApp.costeo.completo).toMatchObject({ lineas: 1, costoCent: 2900 });
    expect(soloApp.totales.ventaCent).toBe(7500);
    const [todos, mostrador, rappi] = [await leer('todos'), await leer('mostrador'), await leer('rappi')];
    for (const k of ['totalCent', 'genericoCent', 'sinCodigoCent', 'sinEnlaceCent', 'conRecetaCent'])
      expect(soloApp.costeo.cobertura[k] + mostrador.costeo.cobertura[k] + rappi.costeo.cobertura[k]).toBe(
        todos.costeo.cobertura[k],
      );
    expect(todos.costeo.cobertura.sinCodigoCent).toBe(0);
  });

  it('pedidos paginados de 25 sobre el conjunto completo, con filtro de pago', async () => {
    const muchos = Array.from({ length: 30 }, (_, i) =>
      pedido('2026-10-20', `09:${String(i).padStart(2, '0')}:00`, i % 3 ? {} : { paymentMethod: 'DINHEIRO' }),
    );
    fetchSpy.mockImplementation(apiFalsa({ '2026-10-20': muchos }).fetch);
    const p1 = await (await llamar(pedidosGet, '612', '?desde=2026-10-20')).json();
    expect(p1).toMatchObject({ total: 30, pagina: 1, paginas: 2, porPagina: 25 });
    expect(p1.pedidos).toHaveLength(25);
    const p2 = await (await llamar(pedidosGet, '612', '?desde=2026-10-20&pagina=2')).json();
    expect(p2.pedidos).toHaveLength(5);
    expect(new Set([...p1.pedidos, ...p2.pedidos].map((p: { id: number }) => p.id)).size).toBe(30);
    const ef = await (await llamar(pedidosGet, '612', '?desde=2026-10-20&pago=DINHEIRO')).json();
    expect(ef.total).toBe(10);
    expect(ef.metodos.map((m: { etiqueta: string }) => m.etiqueta)).toEqual(['Efectivo', 'Tarjeta']);
  });
});

describe('Nivel de servicio (docs/rappi-portal/08)', () => {
  it('con tienda en el portal: los indicadores de Rappi de la sucursal, sin tocar la API del POS', async () => {
    const r = await llamar(servicioGet, '612', '?desde=2026-10-20&hasta=2026-10-22');
    expect(r.status).toBe(200);
    const d = await r.json();
    expect([
      d.totales.pedidos,
      d.totales.reclamosTotal,
      d.totales.rechazos.tienda_cerrada,
      d.totales.sinDispMinutos,
    ]).toEqual([10, 1, 1, 45]);
    expect(d.diasEnHoraCentro).toBe(false);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('periodo inválido: 400; sucursal sin tienda en el portal: 404; ajena: 404', async () => {
    expect((await llamar(servicioGet, '612', '?desde=2026-08-01&hasta=2026-10-22')).status).toBe(400);
    sesion.companias = [612, 469];
    expect((await llamar(servicioGet, '469', '?desde=2026-10-22')).status).toBe(404);
    sesion.companias = [469];
    expect((await llamar(servicioGet, '612', '?desde=2026-10-22')).status).toBe(404);
  });
});

describe('Nivel de servicio del Tablero de México', () => {
  const pedir = (q = '') =>
    servicioNacionalGet(new Request(`http://localhost/api/sucursales/servicio-nacional${q}`));
  it('las sucursales del usuario; las que no tienen tienda en el portal van aparte', async () => {
    sesion.companias = [612, 469];
    const r = await pedir('?desde=2026-10-20&hasta=2026-10-22');
    expect(r.status).toBe(200);
    const d = await r.json();
    expect(d.sucursales.map((s: { companyId: number }) => s.companyId)).toEqual([612]);
    expect(d.sinPortal.map((s: { companyId: number }) => s.companyId)).toEqual([469]);
  });
  it('trae los cierres con su apertura; si no se pueden leer, la pantalla sigue sin historial', async () => {
    const con = await (await pedir()).json();
    expect(con.cierres).toMatchObject([{ companyId: 612, minutos: 90, hasta: '2026-10-22T16:37:00+00:00' }]);
    sesion.errorCierres = true;
    const r = await pedir();
    expect(r.status).toBe(200);
    expect((await r.json()).cierres).toBeNull();
    sesion.errorCierres = false;
  });
  it('periodo inválido o futuro: 400; sin sesión: 401', async () => {
    expect((await pedir('?desde=2026-08-01&hasta=2026-10-22')).status).toBe(400);
    expect((await pedir('?desde=2099-01-01')).status).toBe(400);
    sesion.usuario = null;
    expect((await pedir()).status).toBe(401);
  });
});
