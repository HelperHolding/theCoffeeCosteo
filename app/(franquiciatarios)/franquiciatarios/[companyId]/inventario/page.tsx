import { ClipboardList, Coins } from 'lucide-react';
import { contextoGestor } from '@/lib/franquiciatarios/pagina';
import { diaOperacion, sumarDias } from '@/lib/franquiciatarios/dia';
import { armarHistorial, DIAS_HISTORIAL } from '@/lib/franquiciatarios/conteos';
import { leerValorInventario } from '@/lib/franquiciatarios/valor-servidor';
import { Encabezado } from '@/components/portal/piezas';
import { InventarioFranq } from '@/components/franquiciatarios/inventario';
import { ValorInventarioFranq } from '@/components/franquiciatarios/valor';
import { Pestanas } from '@/components/franquiciatarios/pestanas';

export const dynamic = 'force-dynamic';

/**
 * Inventario (solo gerencia; la cuenta de baristas no lo ve): la lista de insumos de la sucursal (alta, edición, baja y
 * categoría) con el historial de conteos, y el valor del inventario con el cotejo de costos contra Costeo.
 */
export default async function PaginaInventario({
  params,
  searchParams,
}: {
  params: Promise<{ companyId: string }>;
  searchParams: Promise<{ vista?: string }>;
}) {
  const c = await contextoGestor(params);
  const vista = (await searchParams).vista === 'valor' ? 'valor' : 'lista';
  const base = `/franquiciatarios/${c.companyId}/inventario`;
  const encabezado = (
    <>
      <Encabezado
        area={c.cfg.nombre}
        titulo="Inventario"
        descripcion="Los insumos de la sucursal, lo que se contó y lo que vale el inventario."
      />
      <Pestanas
        base={base}
        actual={vista}
        items={[
          { clave: 'lista', nombre: 'Lista y conteos', icono: ClipboardList },
          { clave: 'valor', nombre: 'Valor y costeo', icono: Coins },
        ]}
      />
    </>
  );
  if (vista === 'valor') {
    const datos = await leerValorInventario(c.db, c.companyId);
    return (
      <>
        {encabezado}
        {datos ? (
          <ValorInventarioFranq companyId={c.companyId} datos={datos} />
        ) : (
          <p className="aviso">No se pudo leer el valor del inventario. Intenta de nuevo.</p>
        )}
      </>
    );
  }
  const desde = sumarDias(diaOperacion(), -(DIAS_HISTORIAL - 1));
  const [insumos, conteos] = await Promise.all([
    c.db.from('franq_insumos').select('*').eq('company_id', c.companyId),
    c.db.from('franq_conteos').select('*').eq('company_id', c.companyId).gte('dia', desde),
  ]);
  const ok = !insumos.error && !conteos.error;
  const h = ok ? armarHistorial(insumos.data ?? [], conteos.data ?? []) : null;
  return (
    <>
      {encabezado}
      {!h ? (
        <p className="aviso">No se pudo leer el inventario. Intenta de nuevo.</p>
      ) : (
        <InventarioFranq
          companyId={c.companyId}
          insumos={insumos.data ?? []}
          columnas={h.columnas}
          filas={h.filas}
        />
      )}
    </>
  );
}
