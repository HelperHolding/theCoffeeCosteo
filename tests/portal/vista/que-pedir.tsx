import { QuePedir } from '../../../components/comercializadora/que-pedir';
import type { DatosQuePedir } from '../../../lib/comercializadora/quepedir';

// ?que-pedir: Qué pedir de la comercializadora con lo que ya viene en camino (pedido del usuario 2026-12-07).
// Los stickers de basura no se piden porque ya viene una OC; antes desaparecían con "Solo lo que hay que pedir".
const art = (sku: string, nombre: string, stock: number, costo: number, vendor: string, prov: string) => ({
  sku,
  nombre,
  zoho_stock: stock,
  zoho_stock_fisico: stock,
  zoho_sync_at: '2026-12-07T06:00:00Z',
  saldo_cedis: 0,
  saldo_yulius: 0,
  costo_unitario: costo,
  zoho_vendor_id: vendor,
  zoho_vendor_name: prov,
});
const HOY = '2026-12-07';
const datos = {
  catalogo: [
    art('CAF-MOL-1K', 'Café molido 1 kg', 30, 320, 'v1', 'Tostadora del Golfo'),
    art('STK-BAS-01', 'Stickers de basura', 60, 0.4, 'v2', 'Impresos Rápidos'),
    art('ETQ-VAS-12', 'Etiquetas para vaso 12 oz', 2400, 0.3, 'v2', 'Impresos Rápidos'),
    art('JAR-VAI-750', 'Jarabe de vainilla 750 ml', 4, 110, 'v3', 'Sabores MX'),
    art('VAS-16', 'Vaso 16 oz', 9000, 1.2, 'v4', 'Empaques Norte'),
    // Caso real: OC COM-OC-01486 facturada en Zoho sin llegar; contable 46, físico 0.
    { ...art('MP-OPE-039', 'Sticker Basura', 46, 2, 'v2', 'Impresos Rápidos'), zoho_stock_fisico: 0 },
  ],
  minmax: [
    { sku: 'CAF-MOL-1K', venta_diaria: 6, lead_time: 5 },
    { sku: 'STK-BAS-01', venta_diaria: 20, lead_time: 10 },
    { sku: 'ETQ-VAS-12', venta_diaria: 80, lead_time: 10 },
    { sku: 'JAR-VAI-750', venta_diaria: 1.5, lead_time: 7 },
    { sku: 'VAS-16', venta_diaria: 300, lead_time: 12 },
    { sku: 'MP-OPE-039', venta_diaria: 0.27, lead_time: 14 },
  ],
  compras: [
    { sku: 'CAF-MOL-1K', fecha_oc: HOY, cantidad: 60, monto: 19200, bajo_minimo: true },
    { sku: 'ETQ-VAS-12', fecha_oc: '2026-12-09', cantidad: 5000, monto: 1500 },
  ],
  camino: { 'STK-BAS-01': 2000, 'JAR-VAI-750': 24, 'ETQ-VAS-12': 1000 },
  porRecibir: { 'STK-BAS-01': 2000, 'JAR-VAI-750': 24, 'ETQ-VAS-12': 1000, 'MP-OPE-039': 50 },
  llegadas: {
    'MP-OPE-039': { fecha: '2026-12-15', estimada: true, atrasada: false, mas: 0 },
    'STK-BAS-01': { fecha: '2026-12-12', estimada: false, atrasada: false, mas: 0 },
    'JAR-VAI-750': { fecha: '2026-12-04', estimada: true, atrasada: true, mas: 0 },
    'ETQ-VAS-12': { fecha: '2026-12-10', estimada: false, atrasada: false, mas: 0 },
  },
  yulius: false,
  resumen: {},
} as unknown as DatosQuePedir;

export function VistaQuePedir() {
  return (
    <main className="mx-auto max-w-7xl space-y-6 p-6">
      <p className="aviso">PRUEBA VISUAL · DATOS SINTÉTICOS · Sin Auth ni conexión a bases de datos</p>
      <h1>Qué pedir</h1>
      <QuePedir datos={datos} hoy={HOY} edadHoras={3} avisos={[]} />
    </main>
  );
}
