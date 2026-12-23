import { describe, expect, it, vi } from 'vitest';
vi.mock('server-only', () => ({}));
import { cortar, reponerConsumoDias } from '../../lib/sucursales/corte-servidor';
import { configDe } from '../../lib/sucursales/config';
import { esSucursalDeTablero } from '../../lib/sucursales/alcance';
import { claveConsumo, type DatosConsumo } from '../../lib/sucursales/consumo';
import { consumoMesSucursal } from '../../lib/sucursales/consumo-mes';
import type { LecturaNormal } from '../../lib/sucursales/datos';
import type { PedidoNormal } from '../../lib/sucursales/normalizar';

/** Migración 128: el corte guarda el consumo del día de las sucursales con tablero de ciudad, sin frenar lo demás. */
const IL = 'fcf0d45d-76b2-48a4-8d96-d8abc228eca8';
const recetas: DatosConsumo = {
  leidoEn: '2026-12-16T00:00:00.000Z',
  enlaces: new Map([['5IL', { recetaId: IL, receta: 'Iced Latte' }]]),
  unicas: new Set(),
  recetas: new Map([
    [
      claveConsumo(IL, 'Chica'),
      [{ insumoId: 'le', insumo: 'LECHE ENTERA', unidad: 'ml', categoria: 'LECHE', cantidad: 180 }],
    ],
  ]),
};
const pedido: PedidoNormal = {
  id: 1,
  fecha: '2020-01-01',
  segundo: 36000,
  hora: '10:00:00',
  origen: 'mostrador',
  ventaCent: 8000,
  netoCent: null,
  descuentoCent: 0,
  metodo: 'CARTAO',
  tipo: 'EMV',
  numeroPedidoRappi: null,
  cuadra: true,
  lineas: [{ codigo: '5IL', nombre: 'Iced Latte Chica', importeCent: 8000, descuentoPct: 0, customs: [] }],
};
const lectura = (estado: LecturaNormal['estado'] = 'completa'): LecturaNormal => ({
  desde: '2020-01-01',
  hasta: '2020-01-01',
  leidoEn: 0,
  estado,
  error: estado === 'error' ? ('red' as never) : null,
  avisos: [],
  totalDeclarado: null,
  pedidos: estado === 'error' ? [] : [pedido],
});

// Cliente falso: registra rpc e insert; con `rpcError` toda rpc responde con error.
const cliente = (rpcError?: string) => {
  const llamadas: { que: string; tabla?: string; args?: Record<string, unknown> }[] = [];
  const vacio = { data: [], error: null };
  const db = {
    from: (tabla: string) => ({
      select: () =>
        Object.assign(Promise.resolve(vacio), {
          order: () => ({ range: async () => vacio, limit: async () => vacio }),
          eq: () => ({ order: () => ({ limit: async () => vacio }) }),
        }),
      upsert: async () => ({ error: null }),
      insert: async (args: Record<string, unknown>) => (
        llamadas.push({ que: 'insert', tabla, args }),
        { error: null }
      ),
      update: () => ({ lt: () => ({ not: async () => ({ error: null }) }) }),
    }),
    rpc: (nombre: string, args: Record<string, unknown>) => {
      llamadas.push({ que: 'rpc', tabla: nombre, args });
      const r = Promise.resolve({ data: 1, error: rpcError ? { message: rpcError } : null });
      return Object.assign(r, { abortSignal: () => r });
    },
  };
  return { db: db as never, llamadas };
};

const gdl = configDe(513)!;
const otra = configDe(612)!;

describe('consumo por día en el corte', () => {
  it('solo las sucursales de tablero de ciudad', () => {
    expect([esSucursalDeTablero(gdl), esSucursalDeTablero(otra)]).toEqual([true, false]);
  });

  it('guarda el consumo del día de GDL con el mismo cálculo que la sección Consumo; nada de las demás', async () => {
    const { db, llamadas } = cliente();
    process.env.BI_CARGA = '0';
    try {
      const r = await cortar(db, {
        fechas: ['2020-01-01'],
        sucursales: [gdl, otra],
        leer: async () => lectura(),
        recetas: async () => recetas,
      });
      const consumo = llamadas.filter((l) => l.tabla === 'sucursales_guardar_consumo_dia');
      expect(consumo).toHaveLength(1);
      const esperado = consumoMesSucursal({
        mes: '2020-01-01',
        companyId: 513,
        lectura: lectura(),
        datos: recetas,
        piloto: !!gdl.rappiPortal,
      });
      expect(consumo[0].args).toMatchObject({
        p_fecha: '2020-01-01',
        p_company: 513,
        p_insumos: esperado.insumos,
      });
      expect(esperado.insumos.length).toBeGreaterThan(0);
      expect(r.consumo).toEqual({ guardados: 1, fallidos: [] });
      expect(r.escritas).toBe(2);
    } finally {
      delete process.env.BI_CARGA;
    }
  });

  it('sin sucursales de ciudad no lee recetas; si fallan las recetas o el guardado, el corte sigue y lo anota', async () => {
    process.env.BI_CARGA = '0';
    try {
      const sinCiudad = cliente();
      let leidas = 0;
      await cortar(sinCiudad.db, {
        fechas: ['2020-01-01'],
        sucursales: [otra],
        leer: async () => lectura(),
        recetas: async () => (leidas++, recetas),
      });
      expect(leidas).toBe(0);

      const sinRecetas = cliente();
      const r1 = await cortar(sinRecetas.db, {
        fechas: ['2020-01-01'],
        sucursales: [gdl],
        leer: async () => lectura(),
        recetas: async () => null,
      });
      expect(r1.escritas).toBe(1);
      expect(r1.consumo.fallidos).toEqual([{ companyId: 0, fecha: '*', motivo: 'recetas sin leer' }]);
      expect(String(sinRecetas.llamadas.find((l) => l.tabla === 'sucursales_cortes')!.args!.mensaje)).toMatch(
        /Consumo sin guardar/,
      );

      const rpcFalla = cliente('sin tablero');
      const r2 = await cortar(rpcFalla.db, {
        fechas: ['2020-01-01'],
        sucursales: [gdl],
        leer: async () => lectura(),
        recetas: async () => recetas,
      });
      expect(r2.escritas).toBe(1);
      expect(r2.consumo).toEqual({
        guardados: 0,
        fallidos: [{ companyId: 513, fecha: '2020-01-01', motivo: 'sin tablero' }],
      });
    } finally {
      delete process.env.BI_CARGA;
    }
  });

  it('la reposición guarda solo días cerrados de GDL y separa los incompletos y los sin leer', async () => {
    const { db, llamadas } = cliente();
    const r = await reponerConsumoDias(db, {
      fechas: ['2020-01-01', '2020-01-02', '2020-01-03', '2999-01-01'],
      sucursales: [gdl, otra],
      leer: async (_cfg, fecha) =>
        lectura(fecha === '2020-01-02' ? 'parcial' : fecha === '2020-01-03' ? 'error' : 'completa'),
      recetas: async () => recetas,
    });
    const fechas = llamadas
      .filter((l) => l.tabla === 'sucursales_guardar_consumo_dia')
      .map((l) => l.args!.p_fecha);
    expect(fechas.sort()).toEqual(['2020-01-01', '2020-01-02']);
    expect(r.guardados).toBe(2);
    expect(r.incompletos).toEqual([{ companyId: 513, fecha: '2020-01-02', motivo: 'parcial' }]);
    expect(r.fallidos.map((f) => f.fecha)).toEqual(['2020-01-03']);
  });
});
