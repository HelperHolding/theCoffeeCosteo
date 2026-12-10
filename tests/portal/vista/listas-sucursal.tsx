import { ListasSucursal } from '../../../components/portal/listas-sucursal';
import { armarListas } from '../../../lib/costeo/listas-sucursal';
import { armarPreciosReales, type PrecioRealRpc } from '../../../lib/sucursales/precios-reales';

/**
 * Arnés de «Listas por sucursal» (?listas-costeo, con &s=<company_id> para elegir sucursal). Precios de los menús
 * MEX - A / B / C del POS (2026-12-09); costos y precios del portal ilustrativos. Sin red ni Auth.
 */
type Prod = { id: string; nombre: string; cat: string; codigo: string; tam: [string, number, number][] };
// [tamaño, costo, precio del portal Mostrador]
const PRODUCTOS: Prod[] = [
  {
    id: 'am',
    nombre: 'Americano',
    cat: 'Hot',
    codigo: '2AM',
    tam: [
      ['Chica', 6.1, 52],
      ['Grande', 7.4, 62],
    ],
  },
  {
    id: 'tw',
    nombre: 'True White',
    cat: 'Hot',
    codigo: '4TW',
    tam: [
      ['Chica', 14.2, 68],
      ['Grande', 17.9, 78],
    ],
  },
  {
    id: 'ml',
    nombre: 'Matcha Latte',
    cat: 'Hot',
    codigo: '5MC',
    tam: [
      ['Chica', 16.62, 68],
      ['Grande', 18.58, 78],
    ],
  },
  {
    id: 'il',
    nombre: 'Iced Latte',
    cat: 'Cold',
    codigo: '5IL',
    tam: [
      ['Chica', 15.44, 70],
      ['Grande', 18.28, 80],
    ],
  },
  {
    id: 'cb',
    nombre: 'Cold brew',
    cat: 'Cold',
    codigo: '1COLDB',
    tam: [
      ['Chica', 12.3, 78],
      ['Grande', 14.6, 88],
    ],
  },
  {
    id: 'gl',
    nombre: 'Gingerbread Latte',
    cat: 'Christmas',
    codigo: 'GINBLAAPP',
    tam: [
      ['Chica', 17.31, 89],
      ['Grande', 20.49, 101],
    ],
  },
  { id: 'v6', nombre: 'Hot Drip V60', cat: 'Drip Coffee', codigo: '1HDV60', tam: [['Único', 15.33, 94]] },
  { id: 'br', nombre: 'Brownie', cat: 'Sweets', codigo: 'BRO13', tam: [['Único', 24.1, 62]] },
];
// Precio base por menú del POS (MEX - A, B, C).
const MENU: Record<string, [number, number, number]> = {
  '2AM': [54, 66, 70],
  '4TW': [72, 86, 92],
  '5MC': [72, 86, 92],
  '5IL': [74, 88, 96],
  '1COLDB': [82, 98, 106],
  GINBLAAPP: [89, 106, 116],
  '1HDV60': [98, 90, 128],
  BRO13: [65, 78, 86],
};
const SUCURSALES = [
  { companyId: 384, nombre: 'Andares', ciudad: 'Guadalajara', menu: 0 },
  { companyId: 513, nombre: 'Essentia', ciudad: 'Guadalajara', menu: 0 },
  { companyId: 520, nombre: 'Polanco', ciudad: 'CDMX', menu: 0 },
  { companyId: 583, nombre: 'Bonampak', ciudad: 'Cancún', menu: 1 },
  { companyId: 716, nombre: 'Plaza Cumbres', ciudad: 'Monterrey', menu: 1 },
  { companyId: 613, nombre: 'Tijuana', ciudad: 'Tijuana', menu: 2 },
  { companyId: 462, nombre: 'Tulum', ciudad: 'Tulum', menu: 2 },
  { companyId: 900, nombre: 'Sin ventas aún', ciudad: 'Mérida', menu: 0 },
];

const rpc: PrecioRealRpc[] = [];
for (const s of SUCURSALES) {
  if (s.companyId === 900) continue;
  for (const p of PRODUCTOS) {
    const cent = MENU[p.codigo][s.menu] * 100;
    rpc.push({
      c: s.companyId,
      k: p.codigo,
      o: 'mostrador',
      t: 'b',
      f: '2026-12-08',
      h: { [cent]: 14, [cent - 400]: 1 },
    });
    if (p.tam.some(([t]) => t === 'Grande'))
      rpc.push({ c: s.companyId, k: p.codigo, o: 'mostrador', t: 'l', f: '2026-12-08', h: { '1200': 6 } });
    if (p.codigo !== 'BRO13')
      rpc.push({
        c: s.companyId,
        k: p.codigo,
        o: 'rappi',
        t: 'b',
        f: '2026-12-07',
        h: { [Math.round(cent * 1.25)]: 3 },
      });
  }
}

const resumen = PRODUCTOS.flatMap((p) =>
  p.tam.flatMap(([tamano, costo, precio], i) =>
    [
      ['Mostrador', precio],
      ['Rappi', Math.round(precio * 1.25)],
    ].map(([canal, precio_canal]) => ({
      producto_id: p.id,
      producto: p.nombre,
      activo: true,
      categoria: p.cat,
      tamano,
      tamano_id: `t-${tamano}`,
      tamano_orden: i + 1,
      canal: canal as string,
      precio_canal: precio_canal as number,
      costo,
      costo_envase: canal === 'Rappi' ? 3.5 : 0,
      iva: 0.16,
    })),
  ),
);

export function VistaListasSucursal() {
  const { sucursales, filas } = armarListas({
    resumen,
    enlaces: PRODUCTOS.map((p) => ({ codigo: p.codigo, receta_id: p.id })),
    precios: armarPreciosReales(rpc),
    sucursales: SUCURSALES,
    listas: new Map(
      SUCURSALES.filter((s) => s.menu > 0).map((s) => [s.companyId, s.menu === 1 ? 'B' : 'C'] as const),
    ),
    preciosLista: new Map(
      PRODUCTOS.flatMap((p) =>
        p.tam.flatMap(([t]) =>
          ([1, 2] as const).flatMap((m) => [
            [
              `${p.id}:t-${t}:${m === 1 ? 'B' : 'C'}:mostrador`,
              MENU[p.codigo][m] + (t === 'Grande' ? 12 : 0),
            ] as const,
            [
              `${p.id}:t-${t}:${m === 1 ? 'B' : 'C'}:rappi`,
              Math.round(MENU[p.codigo][m] * 1.25) + (t === 'Grande' ? 15 : 0),
            ] as const,
          ]),
        ),
      ),
    ),
  });
  const pedida = Number(new URLSearchParams(window.location.search).get('s') ?? 583);
  return (
    <main className="mx-auto max-w-7xl p-6">
      <ListasSucursal
        sucursales={sucursales}
        elegida={pedida}
        filas={filas.get(pedida) ?? []}
        periodo={{ desde: '2026-11-10', hasta: '2026-12-09' }}
      />
    </main>
  );
}
