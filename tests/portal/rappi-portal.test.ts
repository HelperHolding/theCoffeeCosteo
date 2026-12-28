import { describe, expect, it, vi } from 'vitest';
vi.mock('server-only', () => ({}));
import { claseEstado, construirRappiPortal, type RpcRappiPortal } from '@/lib/sucursales/rappi-portal';
import { configDe, sucursalesConfiguradas } from '@/lib/sucursales/config';
import { sucursalInfo } from '@/lib/sucursales/datos';
import { pestanasDe } from '@/components/sucursales/ventas-pos';

const producto = (
  nombre: string,
  precio: number,
  opciones: [string, string, number?][] = [],
  unidades = 1,
) => ({
  nombre,
  unidades,
  precio,
  opciones: opciones.map(([categoria, descripcion, p = 0]) => ({
    categoria,
    descripcion,
    precio: p,
    unidades: 1,
  })),
});
const pedido = (
  id: string,
  tienda: string,
  estado: string,
  bruto: number,
  productos: ReturnType<typeof producto>[],
) => ({
  id,
  tienda,
  creado: '2026-10-27T07:43:02',
  fecha: '2026-10-27',
  estado,
  estado_nombre: /^cancel/.test(estado) ? 'Cancelada' : 'Terminada',
  en_disputa: false,
  estado_disputa: null,
  metodo_pago: 'Tarjeta de Crédito',
  bruto,
  descuento_aliado: null,
  estado_anterior: null,
  revisar: false,
  cambios: 0,
  productos,
});

const rpc: RpcRappiPortal = {
  tiendas: [
    { id: 'MX1', nombre: 'The Coffee Namóra', canal: 'normal' },
    { id: 'MX2', nombre: 'The Coffee Namóra - Turbo', canal: 'turbo' },
  ],
  ultima_corrida: { inicio: '2026-10-29T16:00:00Z', tipo: 'vivo', estado: 'ok', mensaje: null },
  ultima_ok: '2026-10-29T16:00:00Z',
  conteos: [
    { tienda: 'MX1', fecha: '2026-10-27', total_rows: 13, devueltos: 11 },
    { tienda: 'MX2', fecha: '2026-10-27', total_rows: 16, devueltos: 16 },
  ],
  pedidos: [
    pedido('1', 'MX1', 'pending_review', 221, [
      producto('Crea tu The Coffee ', 221, [
        ['Elige tu Bebida ', 'True White', 10],
        ['Leche.', 'Entera'],
      ]),
    ]),
    pedido('2', 'MX2', 'finished', 212, [
      // La tienda Turbo lo escribe «Crea Tu» (visto el 2026-10-29): debe agruparse con el de la normal.
      producto('Crea Tu The Coffee', 212, [
        ['Elige tu Bebida', 'Iced Latte'],
        ['Leche.', 'Deslactosada', 13],
      ]),
    ]),
    pedido('3', 'MX2', 'canceled', 135, [producto('Pumpkin Iced Latte', 135)]),
    pedido('4', 'MX1', 'pending_review', 270, [producto('Pumpkin Iced Latte', 270, [], 2)]),
  ],
};

describe('construirRappiPortal', () => {
  const v = construirRappiPortal(rpc, '2026-10-27', '2026-10-27');

  it('venta = productos de pedidos terminados; cancelados aparte; separa tienda normal y Turbo', () => {
    expect(v.totales).toMatchObject({
      pedidos: 3,
      ventaCent: 70_300,
      cancelados: 1,
      canceladosCent: 13_500,
      unidades: 4,
    });
    expect(v.porCanal.normal).toMatchObject({ pedidos: 2, ventaCent: 49_100 });
    expect(v.porCanal.turbo).toMatchObject({ pedidos: 1, ventaCent: 21_200, cancelados: 1 });
  });

  it('agrupa productos sin espacios sobrantes y cuenta sus opciones por categoría', () => {
    const crea = v.productos.find((p) => p.nombre === 'Crea tu The Coffee');
    expect(crea).toMatchObject({ unidades: 2, ventaCent: 43_300, porCanal: { normal: 1, turbo: 1 } });
    expect(crea?.opciones).toEqual([
      { categoria: 'Elige tu Bebida', descripcion: 'Iced Latte', veces: 1 },
      { categoria: 'Elige tu Bebida', descripcion: 'True White', veces: 1 },
      { categoria: 'Leche', descripcion: 'Deslactosada', veces: 1 },
      { categoria: 'Leche', descripcion: 'Entera', veces: 1 },
    ]);
    // El cancelado no entra a productos.
    expect(v.productos.find((p) => p.nombre === 'Pumpkin Iced Latte')?.unidades).toBe(2);
  });

  it('marca los días en que el listado de Rappi devolvió menos de lo que contó', () => {
    expect(v.faltantes).toEqual([{ fecha: '2026-10-27', canal: 'normal', total: 13, devueltos: 11 }]);
  });

  it('clasifica los estados observados en el portal', () => {
    expect(
      [
        'pending_review',
        'finished',
        'canceled',
        'canceled_with_charge',
        'canceled_by_automation',
        'canceled_partner_order_refused',
        'in_progress',
      ].map(claseEstado),
    ).toEqual(['terminado', 'terminado', 'cancelado', 'cancelado', 'cancelado', 'cancelado', 'otro']);
  });
});

describe('pestaña Rappi', () => {
  it('las 11 de Guadalajara, Juárez y Bonampak la tienen por el portal; ninguna por la API del POS (2026-11-15)', () => {
    const namora = sucursalInfo(configDe(513)!);
    expect(configDe(513)!.rappi).toBe(false);
    expect(namora).toMatchObject({ rappi: true, rappiPortal: true });
    expect(pestanasDe(namora).map((p) => p.id)).toContain('rappi');
    const gdl = [532, 384, 457, 459, 477, 515, 514, 518, 513, 567, 631];
    for (const id of gdl)
      expect(sucursalInfo(configDe(id)!)).toMatchObject({ rappi: true, rappiPortal: true });
    for (const id of [612, 583])
      expect(sucursalInfo(configDe(id)!)).toMatchObject({ rappi: true, rappiPortal: true });
    expect(sucursalesConfiguradas.filter((c) => c.rappi)).toEqual([]);
  });

  it('lote 1 de CDMX: 9 con el portal; Roma Sur, sin tiendas en el portal, solo con el POS', () => {
    for (const id of [519, 546, 545, 670, 460, 626, 607, 507, 625])
      expect(sucursalInfo(configDe(id)!)).toMatchObject({ rappi: true, rappiPortal: true });
    expect(sucursalInfo(configDe(469)!)).toMatchObject({ rappi: false, rappiPortal: false });
  });

  it('lote 2: las 8 de CDMX y las 2 de Toluca con el portal', () => {
    for (const id of [642, 608, 606, 506, 550, 611, 549, 643, 610, 646])
      expect(sucursalInfo(configDe(id)!)).toMatchObject({ rappi: true, rappiPortal: true });
  });

  it('lote 3: centro y Bajío con el portal', () => {
    for (const id of [520, 743, 463, 616, 761, 509, 734, 466, 614, 615])
      expect(sucursalInfo(configDe(id)!)).toMatchObject({ rappi: true, rappiPortal: true });
  });

  it('lote 4: 9 con el portal; Tepatitlán, sin tienda en el portal, solo con el POS', () => {
    for (const id of [551, 674, 593, 718, 763, 721, 553, 582, 478])
      expect(sucursalInfo(configDe(id)!)).toMatchObject({ rappi: true, rappiPortal: true });
    expect(sucursalInfo(configDe(508)!)).toMatchObject({ rappi: false, rappiPortal: false });
  });

  it('lote 5: 7 con el portal; Fluvial y Aeropuerto Chiapas, sin tienda en el portal, solo con el POS', () => {
    for (const id of [705, 590, 645, 632, 558, 613, 664])
      expect(sucursalInfo(configDe(id)!)).toMatchObject({ rappi: true, rappiPortal: true });
    for (const id of [584, 781])
      expect(sucursalInfo(configDe(id)!)).toMatchObject({ rappi: false, rappiPortal: false });
  });

  it('lote 6: 5 con el portal; Mayab y Tulum, sin tienda en el portal, solo con el POS', () => {
    for (const id of [552, 679, 644, 601, 655])
      expect(sucursalInfo(configDe(id)!)).toMatchObject({ rappi: true, rappiPortal: true });
    for (const id of [462, 627])
      expect(sucursalInfo(configDe(id)!)).toMatchObject({ rappi: false, rappiPortal: false });
  });

  it('lote 7: las 10 con el portal', () => {
    for (const id of [717, 733, 547, 754, 719, 715, 771, 735, 716, 770])
      expect(sucursalInfo(configDe(id)!)).toMatchObject({ rappi: true, rappiPortal: true });
  });

  it('lote 8: las 4 con el portal (San Felipe desde la migración 101)', () => {
    for (const id of [681, 777, 690, 795])
      expect(sucursalInfo(configDe(id)!)).toMatchObject({ rappi: true, rappiPortal: true });
  });

  it('Costera Acapulco: con el portal desde la migración 100', () => {
    expect(sucursalInfo(configDe(790)!)).toMatchObject({ rappi: true, rappiPortal: true });
  });

  it('Vía San Ángel y Parque las Antenas con el portal desde la migración 127; San Juan de los Lagos, solo POS', () => {
    for (const id of [797, 800])
      expect(sucursalInfo(configDe(id)!)).toMatchObject({ rappi: true, rappiPortal: true });
    expect(sucursalInfo(configDe(778)!)).toMatchObject({ rappiPortal: false });
  });

  it('aperturas de diciembre (Sania, Kauma Cumbres, Mercado Romina y Sonata) con el portal desde la migración 132', () => {
    expect(configDe(808)).toMatchObject({ ciudad: 'Guadalajara', rappi: false, rappiPortal: true });
    expect(configDe(805)).toMatchObject({ ciudad: 'Monterrey', zona: 'America/Monterrey', rappiPortal: true });
    expect(configDe(843)).toMatchObject({ ciudad: 'Villahermosa', rappiPortal: true });
    expect(configDe(802)).toMatchObject({ ciudad: 'Puebla', lookerStoreId: 715, aperturaLegado: 714, rappiPortal: true });
    for (const id of [808, 805, 843, 802])
      expect(sucursalInfo(configDe(id)!)).toMatchObject({ rappi: true, rappiPortal: true });
  });

  it('Campestre Morelia (814) entra solo con el POS: sin tienda en Rappi, y abrió el 28-dic', () => {
    expect(configDe(814)).toMatchObject({
      lookerStoreId: 727,
      nombre: 'Campestre Morelia',
      ciudad: 'Morelia',
      apertura: '2026-12-28',
    });
    expect(sucursalInfo(configDe(814)!)).toMatchObject({ rappi: false, rappiPortal: false });
  });

  it('Paseo Tabasco (Villahermosa) con el portal desde la migración 139, aparte de Mercado Romina', () => {
    expect(configDe(823)).toMatchObject({
      lookerStoreId: 733,
      nombre: 'Paseo Tabasco',
      ciudad: 'Villahermosa',
      rappiPortal: true,
    });
    expect(sucursalInfo(configDe(823)!)).toMatchObject({ rappi: true, rappiPortal: true });
  });
});
