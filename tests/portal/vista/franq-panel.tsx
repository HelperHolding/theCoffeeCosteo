// Arnés de la vista del franquiciatario: ?franq-panel=panel|rendimiento|comparativa[&periodo=7d|30d].
// Con tests/portal/vista/datos-reales/panel-gdl.json (lectura real de Guadalajara, excluido de git) usa esos datos;
// sin él, 11 sucursales sintéticas.
import { Marco } from '../../../components/portal/marco';
import { Encabezado } from '../../../components/portal/piezas';
import {
  ComparativaSucursales,
  PanelSucursales,
  RendimientoSucursales,
  SelectorPeriodo,
} from '../../../components/franquiciatarios/panel';
import {
  armarComparativa,
  armarHallazgos,
  armarPanel,
  armarRendimiento,
  periodoDe,
  periodoValido,
  type EntradaVista,
} from '../../../lib/franquiciatarios/panel/calculos';
import type { SucursalTablero } from '../../../lib/sucursales/resumen';
import { sumarDias } from '../../../lib/sucursales/tiempo';

const archivos = import.meta.glob('./datos-reales/panel-gdl.json', { eager: true, import: 'default' });
const REAL = archivos['./datos-reales/panel-gdl.json'] as EntradaVista | undefined;

const NOMBRES: [number, string, string][] = [
  [384, 'Ventura', 'Zapopan · Puerta del Valle'],
  [457, 'Aleden', 'Zapopan · Av. Universidad'],
  [459, 'Legacy', 'Zapopan · Puerta de Hierro'],
  [477, 'Granja', 'Zapopan · Granja'],
  [513, 'Namóra', 'Chapultepec Sur'],
  [514, 'Essentia', 'Country Club'],
  [515, 'Chapu 67', 'Ladrón de Guevara'],
  [518, 'Calle Ottawa', 'Providencia'],
  [532, 'Rubén Darío', 'Providencia'],
  [567, 'Gran Plaza', 'Zapopan · Don Bosco Vallarta'],
  [631, 'Forum Tlaquepaque', 'Prados del Nilo'],
];

function sintetico(): EntradaVista {
  const hoy = new Date().toISOString().slice(0, 10);
  const cifras = (venta: number, pedidos: number) => ({
    mostrador: {
      pedidos: Math.round(pedidos * 0.7),
      venta_cent: Math.round(venta * 0.68),
      descuento_cent: 0,
      lineas: pedidos,
    },
    app: {
      pedidos: Math.round(pedidos * 0.05),
      venta_cent: Math.round(venta * 0.04),
      descuento_cent: 0,
      lineas: 3,
    },
    rappi: {
      pedidos: Math.round(pedidos * 0.25),
      venta_cent: Math.round(venta * 0.28),
      descuento_cent: 0,
      lineas: 9,
    },
  });
  const e: EntradaVista = {
    hoy,
    sucursales: NOMBRES.map(([companyId, nombre, ubicacion]) => ({ companyId, nombre, ubicacion })),
    tablero: [],
    dias: [],
    metas: [],
    metasDiarias: [],
    costeo: [],
    rappi: [],
    conRappi: NOMBRES.map(([id]) => id),
    menu: [],
    operacion: [],
  };
  NOMBRES.forEach(([id], k) => {
    const base = 800_000 + ((k * 137_000) % 600_000);
    for (let i = 1; i <= 70; i++) {
      const f = sumarDias(hoy, -i);
      const v = Math.round(base * (0.8 + 0.4 * Math.abs(Math.sin(i * 0.7 + k))));
      e.dias.push({ company_id: id, fecha: f, origenes: cifras(v, Math.round(v / 15_500)) });
      e.metasDiarias.push({
        company_id: id,
        fecha: f,
        venta_cent: Math.round(base * (k % 4 === 0 ? 1.15 : 0.95)),
      });
      if (i <= 40)
        e.rappi.push({
          company_id: id,
          tienda: `t${id}`,
          fecha: f,
          pedidos: 8,
          rech_cbpi: 0,
          rech_cbpr: 0,
          rech_tienda_cerrada: 0,
          rech_sin_stock: 0,
          rech_demora: 0,
          finalizados: 8,
          recl_mal_estado: k % 3 === 0 && i % 3 === 0 ? 1 : 0,
          recl_faltante: 0,
          recl_incorrecto: 0,
          disponibilidad: k === 6 ? 84 : 99,
          indisponibilidad: 1,
          cocina_pedidos: 8,
          cocina_demorada: (k + i) % 5 === 0 ? 2 : 0,
          sin_disp_minutos: 0,
          espera_repartidor: 0,
        });
    }
    const mes = `${hoy.slice(0, 7)}-01`;
    e.metas.push({ company_id: id, mes, venta_cent: Math.round(base * (k % 4 === 0 ? 1.15 : 0.95) * 31) });
    e.costeo.push({ company_id: id, mes, completa: false, margen: 0.66 + (k % 5) * 0.012 });
    e.menu.push({
      company_id: id,
      productos: 158,
      apagados: [
        { clave: 'rosca', nombre: 'Rosca de Reyes' },
        ...(k === 8 ? [{ clave: 'croissant', nombre: 'Croissant de queso y jamón' }] : []),
      ],
    });
    const tab: SucursalTablero = {
      companyId: id,
      nombre: NOMBRES[k][1],
      ciudad: 'Guadalajara',
      sinCorte: k === 10,
      completa: false,
      corteSegundo: 48_000,
      hoy: cifras(Math.round(base * 0.55), 40),
      comparable: {
        hoy: cifras(Math.round(base * 0.55), 40),
        base: cifras(Math.round(base * (0.45 + k * 0.02)), 38),
      },
      comparadoA: 48_000,
    };
    e.tablero.push(tab);
    e.operacion.push(
      id === 514
        ? {
            company_id: id,
            ultimoRegistro: hoy,
            checklist: Array.from({ length: 10 }, (_, i) => ({
              dia: sumarDias(hoy, -(i + 1)),
              avance: i ? 1 : 0.88,
            })),
            conteos: [sumarDias(hoy, -2), sumarDias(hoy, -3)],
            hoy: { avisos: 2, avance: 0.4 },
          }
        : { company_id: id, ultimoRegistro: null, checklist: [], conteos: [], hoy: null },
    );
  });
  return e;
}

const TITULOS = {
  panel: [
    'Panel',
    'Cómo van hoy y en el mes tus sucursales, y qué hay que atender. Abre una para entrar a su administración.',
  ],
  rendimiento: [
    'Rendimiento',
    'Cómo van tus sucursales en el periodo, qué no se está haciendo y qué hay que revisar.',
  ],
  comparativa: [
    'Comparativa',
    'Tus sucursales lado a lado: las mejores en ventas, tiempos, checklist, inventario, meta y margen.',
  ],
} as const;

export function VistaPanelFranq() {
  const q = new URLSearchParams(window.location.search);
  const vista = (q.get('franq-panel') ?? 'panel') as keyof typeof TITULOS;
  const periodo = periodoValido(q.get('periodo'));
  const e = REAL ?? sintetico();
  const [titulo, descripcion] = TITULOS[vista] ?? TITULOS.panel;
  const ruta = vista === 'rendimiento' ? '/franquiciatarios/mis-sucursales' : '/franquiciatarios/comparativa';
  return (
    <Marco
      perfil={{ nombre: 'Halim', rol: 'franquiciado' }}
      seccion="franquiciatarios"
      visibles={['franquiciatarios']}
      franquicia={{ panel: true }}
    >
      <p className="aviso">
        PRUEBA VISUAL · {REAL ? 'DATOS REALES DE GUADALAJARA (lectura)' : 'DATOS SINTÉTICOS'} · Sin Auth
      </p>
      <Encabezado area="Mis sucursales" titulo={titulo} descripcion={descripcion}>
        {vista !== 'panel' && <SelectorPeriodo actual={periodo} ruta={ruta} />}
      </Encabezado>
      {vista === 'rendimiento' ? (
        <RendimientoSucursales datos={armarRendimiento(e, periodoDe(periodo, e.hoy))} />
      ) : vista === 'comparativa' ? (
        <ComparativaSucursales datos={armarComparativa(e, periodoDe(periodo, e.hoy))} />
      ) : (
        <PanelSucursales panel={armarPanel(e)} hallazgos={armarHallazgos(e)} />
      )}
    </Marco>
  );
}
