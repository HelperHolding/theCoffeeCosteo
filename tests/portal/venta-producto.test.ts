import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as XLSX from 'xlsx';
import { configDe, type ConfigSucursal } from '@/lib/sucursales/config';
import {
  aperturaDe,
  hojasVentaProducto,
  textoApertura,
  type RpcVentaProducto,
} from '@/lib/sucursales/venta-producto';

const datos: RpcVentaProducto = {
  productos: [
    [513, 'LAT', 'Latte', 'mostrador', 5, 30000],
    [513, 'LAT', 'Latte', 'rappi', 1, 7000],
    [513, null, 'Especial', 'app', 1, 90000],
  ],
  dias: [[513, 2, 1, 127000]],
};
const s = (id: number) => configDe(id) as ConfigSucursal;

describe('fecha de apertura', () => {
  it('la del POS manda sobre la del BI; 2 de enero de 2024 es el inicio de los datos, no una apertura', () => {
    expect(aperturaDe({ companyId: 1, apertura: '2026-10-02' }, new Map([[1, '2026-10-01']]))).toBe(
      '2026-10-02',
    );
    expect(aperturaDe({ companyId: 1 }, new Map([[1, '2024-05-07']]))).toBe('2024-05-07');
    expect(textoApertura('2024-05-07')).toBe('Abrió el 7 may 2024');
    expect(textoApertura('2024-01-02')).toBe('Abrió antes de 2024');
    expect(textoApertura(null)).toBe('Sin fecha de apertura');
  });
});

describe('hojasVentaProducto', () => {
  const [, productos, sucursales] = hojasVentaProducto(
    datos,
    [s(513), s(514)],
    new Map([[513, '2024-08-16']]),
    {
      desde: '2026-12-01',
      hasta: '2026-12-02',
      dias: 2,
    },
  );
  it('un renglón por sucursal y producto, de mayor a menor venta, con cada canal', () => {
    expect(productos.filas.slice(1).map((f) => f.slice(2))).toEqual([
      ['', 'Especial', 1, 900, 0, 0, 1, 900, 0, 0],
      ['LAT', 'Latte', 6, 370, 5, 300, 0, 0, 1, 70],
    ]);
  });
  it('una sucursal sin días guardados sale vacía, no en cero', () => {
    const de = (id: number) => sucursales.filas.find((f) => f[0] === s(id).nombre)!.slice(3);
    expect(de(513)).toEqual([2, 1, 1270, 1270]);
    expect(de(514)).toEqual([0, 0, null, null]);
  });
});

const m = vi.hoisted(() => ({ acceso: {} as Record<string, unknown>, rpc: vi.fn() }));
vi.mock('server-only', () => ({}));
vi.mock('@/lib/supabase/sesion', () => ({ accesoSucursales: async () => m.acceso }));
import { GET } from '@/app/api/sucursales/venta-producto/route';
const pedir = (q: string) => GET(new Request(`http://x/api?${q}`));

describe('/api/sucursales/venta-producto', () => {
  beforeEach(() => {
    m.rpc
      .mockReset()
      .mockImplementation(async (fn: string) =>
        fn === 'sucursales_aperturas' ? { data: [], error: null } : { data: datos, error: null },
      );
    m.acceso = { ok: true, db: { rpc: m.rpc }, companias: [513], perfil: {} };
  });
  it('sin módulo responde su estado y no consulta', async () => {
    m.acceso = { ok: false, status: 403, mensaje: 'No' };
    expect((await pedir('desde=2026-12-01&hasta=2026-12-02')).status).toBe(403);
    expect(m.rpc).not.toHaveBeenCalled();
  });
  it('periodo inválido o de más de 120 días: 400', async () => {
    for (const q of ['', 'desde=2026-12-02&hasta=2026-12-01', 'desde=2026-08-01&hasta=2026-11-29'])
      expect((await pedir(q)).status).toBe(400);
    expect(m.rpc).not.toHaveBeenCalled();
  });
  it('baja el libro con las sucursales asignadas', async () => {
    const r = await pedir('desde=2026-12-01&hasta=2026-12-02');
    expect(r.status).toBe(200);
    expect(m.rpc).toHaveBeenCalledWith('sucursales_venta_producto', {
      p_companias: [513],
      p_desde: '2026-12-01',
      p_hasta: '2026-12-02',
    });
    expect(XLSX.read(new Uint8Array(await r.arrayBuffer())).SheetNames).toEqual([
      'Información',
      'Venta por producto',
      'Sucursales',
    ]);
  });
  it('si la base falla: 503, nunca un archivo vacío', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    m.rpc.mockResolvedValue({ data: null, error: { message: 'x' } });
    expect((await pedir('desde=2026-12-01&hasta=2026-12-02')).status).toBe(503);
    log.mockRestore();
  });
});
