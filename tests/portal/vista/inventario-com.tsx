import { Inventario } from '../../../components/comercializadora/inventario';
import { estatusInicial } from '../../../lib/comercializadora/filtroEstatus';
import { claveMarca, marcaPedida, marcaValida, opcionesMarca } from '../../../lib/comercializadora/marca';

// ?inventario-com: Inventario de la comercializadora. Por omisión oculta lo inactivo en Zoho (pedido del usuario
// 2026-12-07); ?estatus=Inactivo abre con los inactivos y ?marca= con una marca.
const fila = (sku: string, nombre: string, categoria: string, estatus: string, inventario: number, venta: number) => ({
  sku,
  nombre,
  categoria,
  estatus,
  proveedor: 'Proveedor de prueba',
  fisico: inventario,
  contable: inventario,
  inventario,
  comprometido: 0,
  disponible: inventario,
  camino: 0,
  ocsCamino: '',
  minimo: estatus === 'Inactivo' ? null : 10,
  maximo: estatus === 'Inactivo' ? null : 40,
  minManual: false,
  maxManual: false,
  venta,
  cobertura: venta ? Math.round((inventario / venta) * 10) / 10 : null,
  estado: inventario <= 0 ? 'rojo' : 'ok',
  tresPl: 0,
  costo: 10,
});
const filas = [
  fila('INS-CAF-001', 'Café molido 1 kg', 'Insumos', 'Compra Recurrente', 30, 6),
  fila('INS-VAS-012', 'Vaso 12 oz', 'Insumos', 'Compra Recurrente', 0, 120),
  fila('INS-JAR-003', 'Jarabe de vainilla', 'Insumos', 'Hasta Agotar Existencias', 4, 1.5),
  fila('MP-POP-020', 'Lona de apertura', 'Material POP', 'Compra Unica', 2, 0),
  fila('INS-BA-011', 'Cuchara Mezcladora', 'Insumos', 'Inactivo', 0, 0),
  fila('INS-BA-012', 'Cuchara Dosificadora de Helado', 'Insumos', 'Inactivo', 0, 0),
  fila('DOD-UNI-002', 'Gorra Dodo', 'Uniformes', 'Compra Recurrente', 40, 0.5),
  // Honest People solo tiene inactivos: no sale en el filtro de marca (pedido del usuario 2026-12-07).
  fila('INS-HEL-010', 'Krocco milk 2 kg', 'Insumos', 'Inactivo', 0, 0),
];
const modeloDe = (sku: string) => (sku.startsWith('DOD') ? 'Dodo' : sku.startsWith('INS-HEL') ? 'Honest People' : 'The Coffee');
const marcaDe: Record<string, string | null> = Object.fromEntries(
  filas.map((f) => [f.sku, claveMarca(modeloDe(f.sku))]),
);
const MARCAS = opcionesMarca(filas.map((f) => ({ modelo_negocio: modeloDe(f.sku), estatus: f.estatus })));
const sp = new URLSearchParams(window.location.search);

export function VistaInventarioCom() {
  return (
    <main className="mx-auto max-w-7xl space-y-6 p-6">
      <p className="aviso">PRUEBA VISUAL · DATOS SINTÉTICOS · Sin Auth ni conexión a bases de datos</p>
      <h1>Inventario</h1>
      <Inventario
        filas={filas as never}
        aperturasMes={4}
        valor={{ valor: 5240, sinCosto: 0 }}
        viejos={[]}
        ultimoSync="2026-12-07T17:00:00Z"
        hoy="2026-12-07"
        editable={false}
        autorizadores={[]}
        saldos3pl={{}}
        ventaAviso={null}
        marcas={MARCAS}
        marca={marcaValida(marcaPedida(sp.get('marca') ?? undefined, undefined), MARCAS)}
        marcaDe={marcaDe}
        estatus={estatusInicial(sp.get('estatus') ?? undefined)}
      />
    </main>
  );
}
