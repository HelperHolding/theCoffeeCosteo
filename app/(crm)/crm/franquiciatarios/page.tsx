import { sesionCrm } from '@/lib/supabase/sesion';
import { etapasGenerales, nombres } from '@/lib/crm/unificado/consultas';
import { Encabezado } from '@/components/portal/piezas';
import { VistaFranquiciatarios } from '@/components/crm/unificado/vistas/franquiciatarios';
import type { Franquiciatario } from '@/lib/crm/tipos';

// Múltiplo de 2 y 3 para que la cuadrícula de fichas cierre completa.
const POR_PAGINA = 48;

export default async function Franquiciatarios({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; estado?: string; pagina?: string }>;
}) {
  const p = await searchParams;
  const { db } = await sesionCrm();
  const etapas = await etapasGenerales(db);
  const pagina = Math.max(1, Number(p.pagina) || 1);
  let q = db
    .from('crm_franquiciatarios')
    .select('*', { count: 'exact' })
    .is('archivado_en', null)
    // Las compras adicionales se ven en la ficha del cliente y en el Pipeline, no como otra persona.
    .is('cliente_id', null)
    .order('formalizado_en', { ascending: false, nullsFirst: false })
    .order('actualizado_en', { ascending: false })
    // Desempate único: los importados comparten fechas y, sin él, las páginas repiten o saltan filas.
    .order('id');
  if (p.estado === 'formalizados') q = q.not('formalizado_en', 'is', null);
  if (p.estado === 'en_proceso') q = q.is('formalizado_en', null);
  if (p.q?.trim()) q = q.ilike('nombre', `%${p.q.trim().replace(/[%_,()"]/g, ' ')}%`);
  const contar = (f?: 'formalizados' | 'en_proceso') => {
    let c = db
      .from('crm_franquiciatarios')
      .select('id', { count: 'exact', head: true })
      .is('archivado_en', null)
      .is('cliente_id', null);
    if (f === 'formalizados') c = c.not('formalizado_en', 'is', null);
    if (f === 'en_proceso') c = c.is('formalizado_en', null);
    if (p.q?.trim()) c = c.ilike('nombre', `%${p.q.trim().replace(/[%_,()"]/g, ' ')}%`);
    return c;
  };
  const [r, todos, formalizados, enProceso] = await Promise.all([
    q.range((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA - 1),
    contar(),
    contar('formalizados'),
    contar('en_proceso'),
  ]);
  const filas = (r.data ?? []) as Franquiciatario[];
  const total = r.count ?? 0;
  const ids = filas.map((f) => f.id);
  const [sucursales, compras, vendedores] = await Promise.all([
    filas.length
      ? db
          .from('crm_tiendas')
          .select('franquiciatario_id')
          .in('franquiciatario_id', ids)
          .is('archivado_en', null)
      : Promise.resolve({ data: [] as { franquiciatario_id: string | null }[] }),
    filas.length
      ? db
          .from('crm_franquiciatarios')
          .select('cliente_id')
          .in('cliente_id', ids)
          .is('archivado_en', null)
          // Una descartada no se archiva ni se formaliza: se distingue por su etapa.
          .in(
            'etapa_id',
            etapas.filter((e) => e.tipo === 'abierta' || e.tipo === 'lateral').map((e) => e.id),
          )
      : Promise.resolve({ data: [] as { cliente_id: string | null }[] }),
    nombres(
      db,
      filas.map((f) => f.responsable_id),
    ),
  ]);
  const porFranq = new Map<string, number>();
  for (const s of (sucursales.data ?? []) as { franquiciatario_id: string | null }[])
    if (s.franquiciatario_id)
      porFranq.set(s.franquiciatario_id, (porFranq.get(s.franquiciatario_id) ?? 0) + 1);
  const comprasDe = new Map<string, number>();
  for (const c of (compras.data ?? []) as { cliente_id: string | null }[])
    if (c.cliente_id) comprasDe.set(c.cliente_id, (comprasDe.get(c.cliente_id) ?? 0) + 1);
  const etapaDe = new Map(etapas.map((e) => [e.id, e]));
  const estado = p.estado === 'formalizados' || p.estado === 'en_proceso' ? p.estado : '';
  return (
    <>
      <Encabezado
        area="CRM Franquicias"
        titulo="Franquiciatarios"
        descripcion="Expediente por persona o empresa: Survey, datos fiscales, documentos y sus sucursales."
      />
      <VistaFranquiciatarios
        filas={filas.map((f) => ({
          id: f.id,
          nombre: f.nombre,
          ciudad: f.ciudad_interes,
          etapa: etapaDe.get(f.etapa_id) ?? null,
          sucursales: porFranq.get(f.id) ?? 0,
          compras: comprasDe.get(f.id) ?? 0,
          vendedor: (f.responsable_id && vendedores.get(f.responsable_id)) || null,
          muestra: f.muestra,
          formalizado: !!f.formalizado_en,
        }))}
        q={p.q}
        estado={estado}
        conteos={{
          todos: todos.count ?? 0,
          formalizados: formalizados.count ?? 0,
          en_proceso: enProceso.count ?? 0,
        }}
        total={total}
        pagina={pagina}
        paginas={Math.max(1, Math.ceil(total / POR_PAGINA))}
      />
    </>
  );
}
