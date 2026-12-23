import Link from 'next/link';
import { Encabezado } from '@/components/portal/piezas';
import { Catalogo } from '@/components/comercializadora/catalogo';
import { sesionComercializadora } from '@/lib/supabase/sesion';
import { puedeEditarCom } from '@/lib/portal/modulos';
import { leerTodoCom } from '@/lib/comercializadora/consultas';
import { leerCatalogoVigente } from '@/lib/comercializadora/catalogoVigente';
import { marcaValida, opcionesMarca } from '@/lib/comercializadora/marca';
import { leerMarcaPedida } from '@/lib/comercializadora/marcaServidor';

export interface ArticuloCatalogoFila {
  sku: string;
  nombre: string | null;
  estatus: string | null;
  zoho_vendor_name: string | null;
  zoho_lead_time: number | null;
  cantidad_por_apertura: number | null;
  minimo_compra_pzas: number | null;
  multiplo_compra: number | null;
  dias_seguridad: number | null;
  /** Marca («Modelo de negocio» de Zoho). */
  modelo_negocio?: string | null;
}

export default async function CatalogoPagina({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { db, accesos } = await sesionComercializadora();
  const [catalogo, lts, minmax, pedida] = await Promise.all([
    // Estatus vigente de Zoho (zoho_estatus || estatus): fuera lo inactivo en Zoho aunque el catálogo no lo haya aplicado.
    leerCatalogoVigente<ArticuloCatalogoFila>(
      db,
      'sku,nombre,estatus,zoho_vendor_name,zoho_lead_time,cantidad_por_apertura,minimo_compra_pzas,multiplo_compra,dias_seguridad,modelo_negocio',
      { sinInactivos: true },
    ),
    leerTodoCom<{ sku: string; dias: number | null }>(db, 'com_lead_times', 'sku,dias', 'sku'),
    leerTodoCom<{
      sku: string;
      minimo_calc: number;
      maximo_calc: number;
      minimo_manual: number | null;
      maximo_manual: number | null;
    }>(db, 'com_minmax', 'sku,minimo_calc,maximo_calc,minimo_manual,maximo_manual', 'sku'),
    leerMarcaPedida(searchParams),
  ]);
  const marcas = opcionesMarca(catalogo);
  return (
    <>
      <Encabezado
        area="Comercializadora"
        titulo="Catálogo"
        descripcion="Datos de compra de cada artículo. El costo, el proveedor y el estatus vienen de Zoho."
      >
        <Link href="/comercializadora/catalogo/piezas-apertura" className="text-sm font-semibold underline">
          Sugerir piezas por apertura
        </Link>
      </Encabezado>
      <Catalogo
        filas={catalogo}
        leadTimes={Object.fromEntries(lts.map((l) => [l.sku, l.dias]))}
        minmax={Object.fromEntries(minmax.map((m) => [m.sku, m]))}
        editable={puedeEditarCom(accesos)}
        marcas={marcas}
        marca={marcaValida(pedida, marcas)}
      />
    </>
  );
}
