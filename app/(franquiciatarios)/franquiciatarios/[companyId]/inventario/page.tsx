import { ClipboardCheck, ClipboardList, Coins } from 'lucide-react';
import { contextoSucursal } from '@/lib/franquiciatarios/pagina';
import { baristaElegido, leerBaristas } from '@/lib/franquiciatarios/servidor';
import { diaOperacion, sumarDias } from '@/lib/franquiciatarios/dia';
import {
  armarHistorial,
  DIAS_HISTORIAL,
  DIAS_INVENTARIO,
  inventarioDeHoy,
  ultimoInventario,
} from '@/lib/franquiciatarios/conteos';
import type { FranqConteo } from '@/lib/franquiciatarios/tipos';
import { leerValorInventario } from '@/lib/franquiciatarios/valor-servidor';
import { Encabezado } from '@/components/portal/piezas';
import { InventarioFranq } from '@/components/franquiciatarios/inventario';
import { InventarioSemanal } from '@/components/franquiciatarios/inventario-semanal';
import { ValorInventarioFranq } from '@/components/franquiciatarios/valor';
import { Pestanas } from '@/components/franquiciatarios/pestanas';
import { NombreDeclarado, QuienEres } from '@/components/franquiciatarios/quien-eres';

export const dynamic = 'force-dynamic';

/**
 * Inventario. Gerencia: la lista de insumos de la sucursal (alta, edición, baja y categoría) con el historial de
 * conteos, el inventario completo y el valor con el cotejo de costos contra Costeo. La cuenta de baristas solo captura
 * el inventario completo, a ciegas: sin lista editable, costos, valor ni lo contado antes (la RLS tampoco se los da).
 */
export default async function PaginaInventario({
  params,
  searchParams,
}: {
  params: Promise<{ companyId: string }>;
  searchParams: Promise<{ vista?: string }>;
}) {
  const c = await contextoSucursal(params);
  if (!c.gestor) return <InventarioBarista c={c} />;
  const pedida = (await searchParams).vista;
  const vista = pedida === 'valor' || pedida === 'semanal' ? pedida : 'lista';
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
          { clave: 'semanal', nombre: 'Inventario completo', icono: ClipboardCheck },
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
  const hoy = diaOperacion();
  const desde = sumarDias(hoy, -(DIAS_HISTORIAL - 1));
  // Aperturas de las últimas semanas: el último inventario completo y lo último contado de cada insumo.
  const [insumos, conteos, aperturas] = await Promise.all([
    c.db.from('franq_insumos').select('*').eq('company_id', c.companyId),
    vista === 'lista'
      ? c.db.from('franq_conteos').select('*').eq('company_id', c.companyId).gte('dia', desde)
      : Promise.resolve({ data: [] as FranqConteo[], error: null }),
    c.db
      .from('franq_conteos')
      .select('id,dia,momento,insumo_id,cantidad,nombre,registrado_en,corrige_id')
      .eq('company_id', c.companyId)
      .eq('momento', 'apertura')
      .gte('dia', sumarDias(hoy, -DIAS_INVENTARIO))
      // Lo más reciente primero: si el tope de renglones de la API corta, se pierde lo más viejo, no el último
      // inventario. Luego se voltea para armar en orden.
      .order('registrado_en', { ascending: false })
      .order('id', { ascending: false }),
  ]);
  const vigentes = (() => {
    const filas = [...(aperturas.data ?? [])].reverse();
    const corregidos = new Set(filas.map((x) => x.corrige_id).filter((x) => x !== null));
    return filas.filter((x) => !corregidos.has(x.id));
  })();
  const ultimo = insumos.error || aperturas.error ? null : ultimoInventario(insumos.data ?? [], vigentes);
  if (vista === 'semanal') {
    const anteriores: Record<number, { cantidad: number; dia: string }> = {};
    for (const x of vigentes) anteriores[x.insumo_id] = { cantidad: Number(x.cantidad), dia: x.dia };
    return (
      <>
        {encabezado}
        {insumos.error || aperturas.error ? (
          <p className="aviso">No se pudo leer el inventario. Intenta de nuevo.</p>
        ) : (
          <InventarioSemanal
            companyId={c.companyId}
            hoy={hoy}
            insumos={insumos.data ?? []}
            anteriores={anteriores}
            ultimo={ultimo}
          />
        )}
      </>
    );
  }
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
          ultimo={ultimo}
        />
      )}
    </>
  );
}

/** La cuenta de baristas: elige su nombre y captura el inventario completo. */
async function InventarioBarista({ c }: { c: Awaited<ReturnType<typeof contextoSucursal>> }) {
  const encabezado = (
    <Encabezado
      area={c.cfg.nombre}
      titulo="Inventario"
      descripcion="Cuenta todos los insumos de la sucursal. Si de algo no hay, escribe 0."
    />
  );
  const baristas = await leerBaristas(c.db, c.companyId);
  const elegido = await baristaElegido(baristas, c.companyId);
  if (!elegido)
    return (
      <>
        {encabezado}
        <QuienEres companyId={c.companyId} nombres={baristas.filter((b) => b.activo)} />
      </>
    );
  const hoy = diaOperacion();
  const [insumos, estados] = await Promise.all([
    c.db
      .from('franq_insumos')
      .select('id,nombre,unidad,orden,activo,categoria,conteo_diario')
      .eq('company_id', c.companyId)
      .eq('activo', true)
      .order('orden'),
    c.db.rpc('franq_conteo_estado', { p_company: c.companyId, p_dia: hoy }),
  ]);
  return (
    <>
      {encabezado}
      <NombreDeclarado companyId={c.companyId} nombre={elegido.nombre} />
      {insumos.error || estados.error ? (
        <p className="aviso">No se pudo leer la lista de insumos. Intenta de nuevo.</p>
      ) : (
        <InventarioSemanal
          companyId={c.companyId}
          hoy={hoy}
          insumos={insumos.data ?? []}
          anteriores={{}}
          ultimo={inventarioDeHoy(insumos.data ?? [], estados.data ?? [], hoy)}
          gestor={false}
        />
      )}
    </>
  );
}
