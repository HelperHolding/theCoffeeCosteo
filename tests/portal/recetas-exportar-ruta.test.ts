import { beforeEach, describe, expect, it, vi } from 'vitest';

const s = vi.hoisted(() => ({ error: null as string | null, tablas: [] as string[] }));
vi.mock('server-only', () => ({}));
vi.mock('@/lib/supabase/sesion', () => ({
  sesion: async () => {
    if (s.error) throw new Error(s.error);
    return { db: {}, perfil: { rol: 'admin' } };
  },
}));
vi.mock('@/lib/portal/consultas', () => ({
  todas: async (_db: unknown, tabla: string) => {
    s.tablas.push(tabla);
    const datos: Record<string, unknown[]> = {
      recetas: [{ id: 'p1', nombre: 'Americano', tipo: 'producto', activo: true, categoria_id: 'c1', rendimiento: null, unidad_rendimiento: null }],
      categorias_producto: [{ id: 'c1', nombre: 'Hot' }],
      tamanos: [{ id: 'tc', nombre: 'Chica', orden: 1 }],
      producto_tamanos: [{ producto_id: 'p1', tamano_id: 'tc', precio_lista: 52 }],
      v_costo_producto: [{ producto_id: 'p1', tamano_id: 'tc', costo: 7.2 }],
      v_costo_subreceta: [],
      receta_lineas: [{ id: 'l1', receta_id: 'p1', insumo_id: 'i1', subreceta_id: null, orden: 0 }],
      linea_cantidades: [{ linea_id: 'l1', tamano_id: 'tc', cantidad: 18 }],
      insumos: [{ id: 'i1', nombre: 'CAFÉ', categoria_id: 'k1', proveedor_id: 'v1', costo_unitario: 0.4, unidad: 'gr' }],
      categorias_insumo: [{ id: 'k1', nombre: 'INSUMOS' }],
      proveedores: [{ id: 'v1', nombre: 'CEDIS' }],
    };
    return datos[tabla] ?? [];
  },
}));

import { GET } from '@/app/api/recetas/exportar/route';

beforeEach(() => {
  s.error = null;
  s.tablas = [];
});

describe('/api/recetas/exportar', () => {
  it('401 con la sesión vencida y 403 sin acceso a Costeo, sin leer tablas', async () => {
    s.error = 'La sesión venció. Inicia sesión en otra pestaña.';
    expect((await GET()).status).toBe(401);
    s.error = 'Tu perfil no tiene acceso a Costeo.';
    expect((await GET()).status).toBe(403);
    expect(s.tablas).toEqual([]);
  });

  it('descarga el CSV con BOM, nombre con fecha y sin caché', async () => {
    const r = await GET();
    expect(r.status).toBe(200);
    expect(r.headers.get('Content-Type')).toBe('text/csv; charset=utf-8');
    expect(r.headers.get('Content-Disposition')).toMatch(
      /^attachment; filename="Productos_recetas_y_costos_\d{4}-\d{2}-\d{2}\.csv"$/,
    );
    expect(r.headers.get('Cache-Control')).toBe('private, no-store');
    const bytes = new Uint8Array(await r.arrayBuffer());
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    const texto = new TextDecoder().decode(bytes.slice(3));
    expect(texto.split('\r\n')[1]).toBe('Producto,Hot,Americano,Sí,Chica,52,7.2,Con receta,0,Insumo,CAFÉ,INSUMOS,CEDIS,18,gr,0.4,7.2');
  });
});
