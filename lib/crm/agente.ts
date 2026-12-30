import { z } from 'zod';
import type { Db } from '../portal/consultas';
import type { Consulta } from '../mcp/herramientas';
import { resultadoPagina } from '../mcp/herramientas';
import { expediente, leerTodo, tablero } from './consultas';
import { ESTADOS_ACTIVIDAD, PRIORIDADES, TIPOS_FRANQUICIA } from './tipos';
import { vencida } from './formato';

// Consultas del agente del CRM. SOLO lectura: cada herramienta hace select con la sesión del
// usuario (la RLS exige acceso al CRM). No se exponen por MCP; solo las usa /api/chat/crm.
const pagina = z.number().int().min(1).max(10000).default(1);
const limite = z.number().int().min(1).max(50).default(25);
const texto = z.string().trim().max(100).default('');
const id = z.uuid();
const literal = (valor: string) => `%${valor.replace(/[\\%_]/g, '\\$&')}%`;
// En .or() el valor va entre comillas; los caracteres de sintaxis se vuelven comodín de un carácter.
const patron = (valor: string) => `"%${valor.replace(/[\\%_,()"*]/g, '_')}%"`;
const recorte = (s: string | null, n: number) => (s && s.length > n ? `${s.slice(0, n)}…` : s);
const hoy = () => new Date().toISOString().slice(0, 10);
function exigir<T>(r: { data: T | null; error: unknown }): NonNullable<T> {
  if (r.error || r.data === null) throw new Error('No se pudo consultar el CRM. Intenta de nuevo.');
  return r.data as NonNullable<T>;
}
// Zoho a veces repite el nombre dentro de los apellidos.
// Las notas importadas conservan su fecha de Zoho; creado_en es el día de la importación.
const fechaNota = (n: { creado_en: string; zoho_created_at: string | null }) =>
  n.zoho_created_at ?? n.creado_en;
const nombreCompleto = (p: { nombre: string | null; apellidos: string }) =>
  p.nombre && !p.apellidos.includes(p.nombre) ? `${p.nombre} ${p.apellidos}` : p.apellidos;

/** Campos del expediente que, vacíos, indican que algo le falta a la tienda. */
const CAMPOS_CLAVE = {
  franquiciatario: 'Franquiciatario',
  ciudad: 'Ciudad',
  direccion: 'Dirección',
  responsable_id: 'Responsable',
  arquitecto_asignado: 'Arquitecto asignado',
  fecha_firma_contrato: 'Fecha de firma de contrato',
  estatus_contrato_franquicia: 'Estatus del contrato',
  fecha_aprobacion_local: 'Fecha de aprobación del local',
  fecha_entrega_proyecto: 'Fecha de entrega del proyecto',
  fecha_programada_arranque: 'Fecha programada de arranque',
  fecha_apertura: 'Fecha de apertura',
  marca_cafetera: 'Marca de cafetera',
  estatus_cafetera: 'Estatus de cafetera',
  correo_tienda: 'Correo de la tienda',
  url_carpeta_contrato: 'Carpeta del contrato',
  url_dictamen_local: 'Dictamen del local',
} as const;

export function crearConsultasCrm(db: Db): Consulta[] {
  const consultas: Consulta[] = [];
  const registrar = <S extends z.ZodRawShape>(
    nombre: string,
    descripcion: string,
    esquema: z.ZodObject<S>,
    consultar: (entrada: z.output<z.ZodObject<S>>) => Promise<Record<string, unknown>>,
  ) => consultas.push({ nombre, descripcion, esquema, ejecutar: (e) => consultar(esquema.parse(e)) });

  // Nombres de usuarios del portal y etapas: se leen una vez por conversación.
  let personas: Promise<Map<string, string>> | undefined;
  const quien = async (uid: string | null) => {
    personas ??= Promise.resolve(db.from('perfiles').select('user_id,nombre')).then(
      (r) => new Map(exigir(r).map((p) => [p.user_id, p.nombre])),
    );
    return uid ? ((await personas).get(uid) ?? 'Usuario del portal') : null;
  };
  let etapas:
    Promise<{ id: string; nombre: string; orden: number; tipo: string; embudo: string }[]> | undefined;
  const leerEtapas = () =>
    (etapas ??= leerTodo(db, 'crm_etapas', 'id,nombre,orden,tipo,embudo,activa', (q) =>
      q.eq('activa', true),
    ));
  const etapaDe = async (eid: string | null) =>
    eid ? (await leerEtapas()).find((e) => e.id === eid) : undefined;
  const sinAcentos = (v: string) => v.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  /** Resuelve una etapa por nombre aproximado; si no existe devuelve las válidas para que el agente reintente. */
  const etapaPorNombre = async (embudo: string, nombre: string) => {
    if (!nombre) return {};
    const n = sinAcentos(nombre);
    const candidatas = (await leerEtapas()).filter((e) => e.embudo === embudo);
    const etapa =
      candidatas.find((x) => sinAcentos(x.nombre) === n) ??
      candidatas.find((x) => sinAcentos(x.nombre).includes(n) || n.includes(sinAcentos(x.nombre)));
    return etapa
      ? { etapa }
      : { invalida: { error: 'Etapa no encontrada', etapas_validas: candidatas.map((x) => x.nombre) } };
  };
  /** Última modificación: en el portal tiene autor; si viene de Zoho, solo su fecha en Zoho (sin autor). */
  const autoria = async (r: {
    actualizado_en: string;
    actualizado_por: string | null;
    zoho_modified_at?: string | null;
  }) =>
    r.actualizado_por
      ? {
          ultima_modificacion: r.actualizado_en,
          modificado_por: await quien(r.actualizado_por),
          modificado_en: 'portal',
        }
      : {
          ultima_modificacion: r.zoho_modified_at ?? null,
          modificado_por: null,
          modificado_en:
            'Zoho (sin autor registrado; importado al portal el ' + r.actualizado_en.slice(0, 10) + ')',
        };

  /** Detalle legible de eventos del historial: elemento afectado y valores antes/después. */
  const detallar = async (
    filas: {
      entidad: string;
      entidad_id: string | null;
      cambios: unknown;
      actor_id: string | null;
      origen: string;
    }[],
  ) => {
    const ids = (entidad: string) => [
      ...new Set(
        filas.filter((f) => f.entidad === entidad && f.entidad_id).map((f) => f.entidad_id as string),
      ),
    ];
    const [items, actividades] = await Promise.all([
      ids('crm_checklist_items').length
        ? db.from('crm_checklist_items').select('id,texto').in('id', ids('crm_checklist_items'))
        : { data: [], error: null },
      ids('crm_actividades').length
        ? db.from('crm_actividades').select('id,asunto').in('id', ids('crm_actividades'))
        : { data: [], error: null },
    ]);
    const nombres = new Map<string, string>([
      ...exigir(items).map((i): [string, string] => [i.id, i.texto]),
      ...exigir(actividades).map((a): [string, string] => [a.id, a.asunto]),
    ]);
    const valor = async (campo: string, v: unknown) =>
      campo.endsWith('_por') || campo === 'responsable_id'
        ? await quien(typeof v === 'string' ? v : null)
        : typeof v === 'string'
          ? recorte(v, 80)
          : v;
    return Promise.all(
      filas.map(async (h) => ({
        elemento: (h.entidad_id && nombres.get(h.entidad_id)) ?? null,
        // Contenido de notas/descripciones nunca se guarda: solo consta que cambió. Las etapas ya van en el resumen.
        cambios:
          h.cambios && typeof h.cambios === 'object'
            ? Object.fromEntries(
                await Promise.all(
                  Object.entries(h.cambios as Record<string, { antes?: unknown; despues?: unknown }>)
                    .filter(([k]) => k !== 'etapa_id')
                    .map(async ([k, c]) => [
                      k,
                      'antes' in c
                        ? { antes: await valor(k, c.antes), despues: await valor(k, c.despues) }
                        : 'modificado',
                    ]),
                ),
              )
            : null,
        quien: (await quien(h.actor_id)) ?? (h.origen === 'crm' ? 'Sistema' : 'Zoho (sin autor)'),
      })),
    );
  };

  registrar(
    'resumen_pipeline',
    'Resumen del pipeline: etapas del embudo de tiendas (en orden) con cuántas tiendas hay en cada una y sus nombres, o del embudo de prospectos con conteos. Úsalo para preguntas generales de avance.',
    z.object({ embudo: z.enum(['tiendas', 'prospectos']).default('tiendas') }),
    async (e) => {
      if (e.embudo === 'prospectos') {
        const [lista, prospectos] = await Promise.all([
          leerEtapas(),
          leerTodo<{ etapa_id: string | null }>(db, 'crm_prospectos', 'etapa_id', (q) =>
            q.is('archivado_en', null),
          ),
        ]);
        const conteo = new Map<string | null, number>();
        for (const p of prospectos) conteo.set(p.etapa_id, (conteo.get(p.etapa_id) ?? 0) + 1);
        return {
          total: prospectos.length,
          sin_etapa: conteo.get(null) ?? 0,
          etapas: lista
            .filter((x) => x.embudo === 'prospectos')
            .sort((a, b) => a.orden - b.orden)
            .map((x) => ({ etapa: x.nombre, prospectos: conteo.get(x.id) ?? 0 })),
        };
      }
      const t = await tablero(db);
      return {
        total: t.tarjetas.length,
        etapas: t.etapas
          .sort((a, b) => a.orden - b.orden)
          .map((x) => {
            const tiendas = t.tarjetas.filter((c) => c.etapa_id === x.id);
            return {
              etapa: x.nombre,
              tipo: x.tipo,
              cantidad: tiendas.length,
              // Las etapas grandes (p. ej. Operando) se listan sin detalle para no saturar.
              tiendas: tiendas.length > 25 ? undefined : tiendas.map((c) => ({ id: c.id, nombre: c.nombre })),
            };
          }),
      };
    },
  );

  registrar(
    'buscar_tiendas',
    'Busca tiendas (franquicias) por nombre, franquiciatario o ciudad, opcionalmente por etapa. Devuelve ID, etapa, responsable, avance de checklist y quién la modificó por última vez. Usa el ID en consultar_tienda.',
    z.object({ texto, etapa: texto, pagina, limite }),
    async (e) => {
      const { etapa, invalida } = await etapaPorNombre('tiendas', e.etapa);
      if (invalida) return invalida;
      let q = db
        .from('crm_tiendas')
        .select(
          'id,id_expansion,nombre,ciudad,franquiciatario,etapa_id,responsable_id,fecha_programada_arranque,fecha_apertura,actualizado_en,actualizado_por,zoho_modified_at',
          { count: 'exact' },
        )
        .is('archivado_en', null)
        .order('nombre')
        .order('id');
      if (e.texto) {
        const l = patron(e.texto);
        q = q.or(`nombre.ilike.${l},franquiciatario.ilike.${l},ciudad.ilike.${l},id_expansion.ilike.${l}`);
      }
      if (etapa) q = q.eq('etapa_id', etapa.id);
      const r = await q.range((e.pagina - 1) * e.limite, e.pagina * e.limite);
      const filas = exigir(r);
      const datos = await Promise.all(
        filas.map(async (t) => ({
          id: t.id,
          id_expansion: t.id_expansion,
          nombre: t.nombre,
          ciudad: t.ciudad,
          franquiciatario: t.franquiciatario,
          etapa: (await etapaDe(t.etapa_id))?.nombre ?? null,
          responsable: await quien(t.responsable_id),
          fecha_programada_arranque: t.fecha_programada_arranque,
          fecha_apertura: t.fecha_apertura,
          ...(await autoria(t)),
        })),
      );
      return { total_coincidencias: r.count, ...resultadoPagina(datos, e.pagina, e.limite) };
    },
  );

  registrar(
    'consultar_tienda',
    'Expediente completo de una tienda: datos, etapa actual y siguiente, campos clave vacíos, checklists con pendientes, actividades abiertas/vencidas, notas recientes, documentos, contactos e historial de cambios con quién los hizo. Úsalo para "cómo va", "qué le falta" o "quién la modificó".',
    z.object({ tienda_id: id }),
    async (e) => {
      const x = await expediente(db, e.tienda_id);
      if (!x) throw new Error('No existe la tienda');
      const t = x.tienda;
      const orden = x.etapas.filter((s) => s.tipo === 'abierta' || s.tipo === 'ganada');
      const actual = x.etapas.find((s) => s.id === t.etapa_id);
      const i = orden.findIndex((s) => s.id === t.etapa_id);
      const items = x.checklists.flatMap((c) => c.items.map((it) => ({ ...it, lista: c.nombre })));
      const abiertas = x.actividades.filter((a) => a.estado !== 'Completed');
      const recientes = x.historial.filter((h) => h.accion !== 'importado').slice(0, 15);
      const detalles = await detallar(recientes);
      const historial = recientes.map((h, n) => ({
        fecha: h.fecha,
        accion: h.accion,
        resumen: h.resumen,
        ...detalles[n],
        origen: h.origen,
      }));
      return {
        tienda: {
          id: t.id,
          id_expansion: t.id_expansion,
          nombre: t.nombre,
          franquiciatario: t.franquiciatario,
          tipo_franquicia: t.tipo_franquicia ? TIPOS_FRANQUICIA[t.tipo_franquicia] : null,
          ciudad: t.ciudad,
          estado: t.estado,
          zona: t.zona,
          direccion: t.direccion,
          numero_tienda_jestor: t.numero_tienda_jestor,
          responsable: await quien(t.responsable_id),
          arquitecto_asignado: t.arquitecto_asignado,
          fecha_aprobacion_local: t.fecha_aprobacion_local,
          fecha_entrega_proyecto: t.fecha_entrega_proyecto,
          fecha_firma_contrato: t.fecha_firma_contrato,
          fecha_firma_franquicia: t.fecha_firma_franquicia,
          estatus_contrato_franquicia: t.estatus_contrato_franquicia,
          fecha_vencimiento_franquicia: t.fecha_vencimiento_franquicia,
          fecha_programada_arranque: t.fecha_programada_arranque,
          fecha_apertura: t.fecha_apertura,
          marca_cafetera: t.marca_cafetera,
          estatus_cafetera: t.estatus_cafetera,
          rappi: t.rappi,
          rollout: t.rollout,
          correo_tienda: t.correo_tienda,
          datos_por_revisar_de_importacion: t.revisar ?? [],
          creado_en: t.creado_en,
          creado_por: (await quien(t.creado_por)) ?? 'Importación de Zoho',
          ...(await autoria(t)),
        },
        etapa: {
          actual: actual?.nombre ?? null,
          tipo: actual?.tipo ?? null,
          posicion: i >= 0 ? `${i + 1} de ${orden.length}` : null,
          siguiente: i >= 0 ? (orden[i + 1]?.nombre ?? null) : null,
        },
        campos_clave_vacios: Object.entries(CAMPOS_CLAVE)
          .filter(([k]) => t[k as keyof typeof t] == null || t[k as keyof typeof t] === '')
          .map(([, v]) => v),
        checklist: {
          hechos: items.filter((it) => it.hecho).length,
          total: items.length,
          pendientes: await Promise.all(
            items
              .filter((it) => !it.hecho)
              .slice(0, 40)
              .map(async (it) => ({
                lista: it.lista,
                texto: it.texto,
                responsable: await quien(it.responsable_id),
                fecha_limite: it.fecha_limite,
                vencido: !!it.fecha_limite && it.fecha_limite < hoy(),
              })),
          ),
          completados_recientes: await Promise.all(
            items
              .filter((it) => it.hecho && it.completado_en)
              .sort((a, b) => b.completado_en!.localeCompare(a.completado_en!))
              .slice(0, 5)
              .map(async (it) => ({
                texto: it.texto,
                completado_por: await quien(it.completado_por),
                completado_en: it.completado_en,
              })),
          ),
        },
        actividades: {
          abiertas: abiertas.length,
          vencidas: abiertas.filter(vencida).length,
          completadas: x.actividades.length - abiertas.length,
          lista: await Promise.all(
            abiertas.slice(0, 20).map(async (a) => ({
              id: a.id,
              asunto: a.asunto,
              estado: ESTADOS_ACTIVIDAD[a.estado] ?? a.estado,
              prioridad: a.prioridad ? PRIORIDADES[a.prioridad] : null,
              fecha_vencimiento: a.fecha_vencimiento,
              vencida: vencida(a),
              responsable: await quien(a.responsable_id),
            })),
          ),
        },
        notas: {
          total: x.notas.length,
          recientes: await Promise.all(
            [...x.notas]
              .sort((a, b) => fechaNota(b).localeCompare(fechaNota(a)))
              .slice(0, 8)
              .map(async (n) => ({
                fecha: fechaNota(n),
                titulo: n.titulo,
                contenido: recorte(n.contenido, 400),
                autor: (await quien(n.autor_id)) ?? 'Zoho',
              })),
          ),
        },
        documentos: {
          total: x.archivos.length,
          lista: x.archivos
            .slice(0, 25)
            .map((a) => ({ nombre: a.nombre, seccion: a.seccion, subido_en: a.subido_en })),
        },
        contactos: x.contactos.map((c) => ({
          id: c.id,
          nombre: nombreCompleto(c),
          puesto: c.puesto,
          correo: c.correo,
          telefono: c.telefono,
        })),
        historial: { total: x.historial.length, recientes: historial },
      };
    },
  );

  registrar(
    'buscar_actividades',
    'Lista tareas/actividades del CRM con filtros: texto en el asunto, estado (Sin iniciar, En curso, En espera, Pospuesta, Completada, Interesado), solo vencidas, solo abiertas o de una tienda. Incluye la tienda/prospecto/contacto relacionado, el responsable y total_coincidencias (el total exacto, no solo la página).',
    z.object({
      texto,
      estado: z.enum(Object.values(ESTADOS_ACTIVIDAD) as [string, ...string[]]).optional(),
      solo_abiertas: z.boolean().default(false),
      solo_vencidas: z.boolean().default(false),
      tienda_id: id.optional(),
      pagina,
      limite,
    }),
    async (e) => {
      let q = db
        .from('crm_actividades')
        .select(
          'id,asunto,estado,prioridad,fecha_vencimiento,cerrada_en,descripcion,responsable_id,tienda_id,prospecto_id,contacto_id,actualizado_en,actualizado_por,zoho_modified_at',
          { count: 'exact' },
        )
        .is('archivado_en', null)
        .order('fecha_vencimiento', { nullsFirst: false })
        .order('id');
      if (e.texto) q = q.ilike('asunto', literal(e.texto));
      if (e.estado) {
        const clave = Object.entries(ESTADOS_ACTIVIDAD).find(([, v]) => v === e.estado)![0];
        q = q.eq('estado', clave as keyof typeof ESTADOS_ACTIVIDAD);
      }
      if (e.solo_abiertas || e.solo_vencidas) q = q.neq('estado', 'Completed');
      if (e.solo_vencidas) q = q.lt('fecha_vencimiento', hoy());
      if (e.tienda_id) q = q.eq('tienda_id', e.tienda_id);
      const r = await q.range((e.pagina - 1) * e.limite, e.pagina * e.limite);
      const filas = exigir(r);
      const ids = (k: 'tienda_id' | 'prospecto_id' | 'contacto_id') => [
        ...new Set(filas.flatMap((f) => (f[k] ? [f[k]!] : []))),
      ];
      const [tiendas, prospectos, contactos] = await Promise.all([
        ids('tienda_id').length
          ? db.from('crm_tiendas').select('id,nombre').in('id', ids('tienda_id'))
          : { data: [], error: null },
        ids('prospecto_id').length
          ? db.from('crm_prospectos').select('id,nombre,apellidos').in('id', ids('prospecto_id'))
          : { data: [], error: null },
        ids('contacto_id').length
          ? db.from('crm_contactos').select('id,nombre,apellidos').in('id', ids('contacto_id'))
          : { data: [], error: null },
      ]);
      const [ts, ps, cs] = [exigir(tiendas), exigir(prospectos), exigir(contactos)];
      const datos = await Promise.all(
        filas.map(async (a) => ({
          id: a.id,
          asunto: a.asunto,
          estado: ESTADOS_ACTIVIDAD[a.estado as keyof typeof ESTADOS_ACTIVIDAD] ?? a.estado,
          prioridad: a.prioridad ? PRIORIDADES[a.prioridad as keyof typeof PRIORIDADES] : null,
          fecha_vencimiento: a.fecha_vencimiento,
          vencida: vencida(a as Parameters<typeof vencida>[0]),
          cerrada_en: a.cerrada_en,
          descripcion: recorte(a.descripcion, 300),
          responsable: await quien(a.responsable_id),
          tienda: a.tienda_id
            ? { id: a.tienda_id, nombre: ts.find((t) => t.id === a.tienda_id)?.nombre }
            : null,
          prospecto: a.prospecto_id
            ? {
                id: a.prospecto_id,
                nombre: nombreCompleto(
                  ps.find((p) => p.id === a.prospecto_id) ?? { nombre: null, apellidos: '' },
                ),
              }
            : null,
          contacto: a.contacto_id
            ? {
                id: a.contacto_id,
                nombre: nombreCompleto(
                  cs.find((c) => c.id === a.contacto_id) ?? { nombre: null, apellidos: '' },
                ),
              }
            : null,
          ...(await autoria(a)),
        })),
      );
      return { hoy: hoy(), total_coincidencias: r.count, ...resultadoPagina(datos, e.pagina, e.limite) };
    },
  );

  registrar(
    'buscar_prospectos',
    'Busca prospectos (leads de franquicia) por nombre, apellidos, empresa, correo o ciudad de interés, opcionalmente por etapa. Hay miles: usa filtros y paginación.',
    z.object({ texto, etapa: texto, pagina, limite }),
    async (e) => {
      const { etapa, invalida } = await etapaPorNombre('prospectos', e.etapa);
      if (invalida) return invalida;
      let q = db
        .from('crm_prospectos')
        .select(
          'id,nombre,apellidos,empresa,correo,telefono,ciudad_interes,estado_interes,etapa_id,responsable_id,actualizado_en,actualizado_por,zoho_modified_at',
          { count: 'exact' },
        )
        .is('archivado_en', null)
        .order('apellidos')
        .order('id');
      if (e.texto) {
        const l = patron(e.texto);
        q = q.or(
          `nombre.ilike.${l},apellidos.ilike.${l},empresa.ilike.${l},correo.ilike.${l},ciudad_interes.ilike.${l}`,
        );
      }
      if (etapa) q = q.eq('etapa_id', etapa.id);
      const r = await q.range((e.pagina - 1) * e.limite, e.pagina * e.limite);
      const filas = exigir(r);
      const datos = await Promise.all(
        filas.map(async (p) => ({
          id: p.id,
          nombre: nombreCompleto(p),
          empresa: p.empresa,
          correo: p.correo,
          telefono: p.telefono,
          ciudad_interes: [p.ciudad_interes, p.estado_interes].filter(Boolean).join(', ') || null,
          etapa: (await etapaDe(p.etapa_id))?.nombre ?? null,
          responsable: await quien(p.responsable_id),
          ...(await autoria(p)),
        })),
      );
      return { total_coincidencias: r.count, ...resultadoPagina(datos, e.pagina, e.limite) };
    },
  );

  registrar(
    'consultar_prospecto',
    'Ficha completa de un prospecto: datos, etapa, perfil de inversión, notas recientes, actividades e historial con quién lo modificó.',
    z.object({ prospecto_id: id }),
    async (e) => {
      const [p, notas, actividades, historial] = await Promise.all([
        db.from('crm_prospectos').select('*').eq('id', e.prospecto_id).maybeSingle(),
        db
          .from('crm_notas')
          .select('titulo,contenido,autor_id,creado_en,zoho_created_at')
          .eq('prospecto_id', e.prospecto_id)
          .is('archivado_en', null)
          .order('zoho_created_at', { ascending: false, nullsFirst: true })
          .order('creado_en', { ascending: false })
          .limit(8),
        db
          .from('crm_actividades')
          .select('asunto,estado,fecha_vencimiento,responsable_id')
          .eq('prospecto_id', e.prospecto_id)
          .is('archivado_en', null)
          .order('fecha_vencimiento')
          .limit(20),
        db
          .from('crm_historial')
          .select('fecha,accion,resumen,actor_id,origen')
          .eq('entidad', 'crm_prospectos')
          .eq('entidad_id', e.prospecto_id)
          .order('fecha', { ascending: false })
          .limit(10),
      ]);
      const x = exigir(p);
      return {
        prospecto: {
          id: x.id,
          nombre: nombreCompleto(x),
          empresa: x.empresa,
          correo: x.correo,
          telefono: x.telefono,
          etapa: (await etapaDe(x.etapa_id))?.nombre ?? null,
          responsable: await quien(x.responsable_id),
          ciudad_interes: x.ciudad_interes,
          estado_interes: x.estado_interes,
          ciudad_residencia: x.ciudad_residencia,
          estado_residencia: x.estado_residencia,
          pais: x.pais,
          inversion: x.inversion,
          capital_disponible: x.capital_disponible,
          fuente_capital: x.fuente_capital,
          interes_en_the_coffee: recorte(x.interes_en_the_coffee, 400),
          plan_operacion: recorte(x.plan_operacion, 400),
          involucrado_otra_marca: x.involucrado_otra_marca,
          creado_en: x.creado_en,
          ...(await autoria(x)),
        },
        notas: await Promise.all(
          exigir(notas).map(async (n) => ({
            fecha: fechaNota(n),
            titulo: n.titulo,
            contenido: recorte(n.contenido, 400),
            autor: (await quien(n.autor_id)) ?? 'Zoho',
          })),
        ),
        actividades: await Promise.all(
          exigir(actividades).map(async (a) => ({
            asunto: a.asunto,
            estado: ESTADOS_ACTIVIDAD[a.estado as keyof typeof ESTADOS_ACTIVIDAD] ?? a.estado,
            fecha_vencimiento: a.fecha_vencimiento,
            responsable: await quien(a.responsable_id),
          })),
        ),
        historial: await Promise.all(
          exigir(historial).map(async (h) => ({
            fecha: h.fecha,
            resumen: h.resumen,
            quien: (await quien(h.actor_id)) ?? (h.origen === 'crm' ? 'Sistema' : 'Zoho (sin autor)'),
          })),
        ),
      };
    },
  );

  registrar(
    'buscar_contactos',
    'Busca contactos (franquiciatarios, gerentes, directores, etc.) por nombre, correo, franquiciatario o plaza. Incluye las tiendas ligadas.',
    z.object({ texto, pagina, limite }),
    async (e) => {
      let q = db
        .from('crm_contactos')
        .select(
          'id,nombre,apellidos,correo,telefono,puesto,tipo_contacto,franquiciatario,plaza,fee_pagado,actualizado_en,actualizado_por,zoho_modified_at',
          { count: 'exact' },
        )
        .is('archivado_en', null)
        .order('apellidos')
        .order('id');
      if (e.texto) {
        const l = patron(e.texto);
        q = q.or(
          `nombre.ilike.${l},apellidos.ilike.${l},correo.ilike.${l},franquiciatario.ilike.${l},plaza.ilike.${l}`,
        );
      }
      const r = await q.range((e.pagina - 1) * e.limite, e.pagina * e.limite);
      const filas = exigir(r);
      const ligas = filas.length
        ? exigir(
            await db
              .from('crm_tienda_contactos')
              .select('contacto_id,tienda_id')
              .in(
                'contacto_id',
                filas.map((f) => f.id),
              ),
          )
        : [];
      const idsTiendas = [...new Set(ligas.map((l) => l.tienda_id))];
      const tiendas = idsTiendas.length
        ? exigir(await db.from('crm_tiendas').select('id,nombre').in('id', idsTiendas))
        : [];
      const datos = await Promise.all(
        filas.map(async (c) => ({
          id: c.id,
          nombre: nombreCompleto(c),
          correo: c.correo,
          telefono: c.telefono,
          puesto: c.puesto,
          tipo_contacto: c.tipo_contacto,
          franquiciatario: c.franquiciatario,
          plaza: c.plaza,
          fee_pagado: c.fee_pagado,
          tiendas: ligas
            .filter((l) => l.contacto_id === c.id)
            .map((l) => ({ id: l.tienda_id, nombre: tiendas.find((t) => t.id === l.tienda_id)?.nombre })),
          ...(await autoria(c)),
        })),
      );
      return { total_coincidencias: r.count, ...resultadoPagina(datos, e.pagina, e.limite) };
    },
  );

  registrar(
    'historial_cambios',
    'Últimos cambios registrados en el CRM (quién, cuándo y qué), del más reciente al más antiguo. Filtra por tienda o por origen: "crm" (hechos en el portal, con autor) o "zoho" (cambios de etapa traídos de Zoho, sin autor). Excluye la carga inicial de importación.',
    z.object({ tienda_id: id.optional(), origen: z.enum(['crm', 'zoho']).optional(), pagina, limite }),
    async (e) => {
      let q = db
        .from('crm_historial')
        .select('fecha,entidad,entidad_id,tienda_id,accion,resumen,cambios,actor_id,origen')
        .neq('accion', 'importado')
        .order('fecha', { ascending: false })
        .order('id', { ascending: false });
      if (e.tienda_id) q = q.eq('tienda_id', e.tienda_id);
      if (e.origen) q = q.eq('origen', e.origen);
      const filas = exigir(await q.range((e.pagina - 1) * e.limite, e.pagina * e.limite));
      const idsTiendas = [...new Set(filas.flatMap((f) => (f.tienda_id ? [f.tienda_id] : [])))];
      const tiendas = idsTiendas.length
        ? exigir(await db.from('crm_tiendas').select('id,nombre').in('id', idsTiendas))
        : [];
      const entidades: Record<string, string> = {
        crm_tiendas: 'Tienda',
        crm_checklist_items: 'Checklist',
        crm_actividades: 'Actividad',
        crm_notas: 'Nota',
        crm_archivos: 'Documento',
        crm_prospectos: 'Prospecto',
        crm_contactos: 'Contacto',
      };
      const detalles = await detallar(filas);
      const datos = filas.map((h, n) => ({
        fecha: h.fecha,
        tipo: entidades[h.entidad] ?? h.entidad,
        tienda: h.tienda_id
          ? { id: h.tienda_id, nombre: tiendas.find((t) => t.id === h.tienda_id)?.nombre }
          : null,
        resumen: h.resumen,
        ...detalles[n],
        origen: h.origen,
      }));
      return resultadoPagina(datos, e.pagina, e.limite);
    },
  );

  // CRM Unificado (doc 40 §5.8): candados, movimientos y vencimientos del Pipeline general.
  type CardAgente = { nombre: string; detalle: string | null; enlace: string };
  const nombreEtapa = (e?: { nombre: string; numero: number | null }) =>
    e ? `${e.numero ? `${e.numero} · ` : ''}${e.nombre}` : null;
  const cardsPorId = async (ids: { id: string; tipo: string }[]) => {
    const f = ids.filter((x) => x.tipo === 'franquiciatario').map((x) => x.id);
    const s = ids.filter((x) => x.tipo === 'sucursal').map((x) => x.id);
    const [fs, ss] = await Promise.all([
      f.length
        ? db.from('crm_franquiciatarios').select('id,nombre,ciudad_interes,cliente_id').in('id', f)
        : { data: [], error: null },
      s.length
        ? db.from('crm_tiendas').select('id,id_expansion,nombre,ciudad,franquiciatario').in('id', s)
        : { data: [], error: null },
    ]);
    return new Map<string, CardAgente>([
      ...exigir(fs).map((x): [string, CardAgente] => [
        x.id,
        {
          nombre: x.nombre,
          detalle: [x.cliente_id && 'Compra adicional', x.ciudad_interes].filter(Boolean).join(' · ') || null,
          enlace: `/crm/franquiciatarios/${x.id}`,
        },
      ]),
      ...exigir(ss).map((x): [string, CardAgente] => [
        x.id,
        {
          nombre: x.nombre,
          detalle: [x.id_expansion, x.franquiciatario, x.ciudad].filter(Boolean).join(' · ') || null,
          enlace: `/crm/sucursales/${x.id}`,
        },
      ]),
    ]);
  };
  type EtapaAgente = { id: string; clave: string | null; nombre: string; numero: number | null };
  let generales: Promise<EtapaAgente[]> | undefined;
  const etapasGenerales = () =>
    (generales ??= Promise.resolve(
      db.from('crm_etapas').select('id,clave,nombre,numero').eq('embudo', 'general').order('orden'),
    ).then((r) => exigir(r) as EtapaAgente[]));

  registrar(
    'consultar_bloqueadas',
    'Cards del Pipeline general que no pueden avanzar: el primer requisito que falta, qué área lo cumple y cuántos lleva. Filtra por etapa (clave, p. ej. "pld", "cof") o por área que debe cumplir ("ventas", "legal", "proyectos"). No incluye las que tienen el candado liberado.',
    z.object({
      etapa: texto,
      area: z.enum(['ventas', 'legal', 'proyectos', '']).default(''),
      pagina,
      limite,
    }),
    async (e) => {
      const etapas = await etapasGenerales();
      const etapa = e.etapa ? etapas.find((x) => x.clave === e.etapa) : undefined;
      if (e.etapa && !etapa)
        return { error: `No existe la etapa "${e.etapa}". Claves: ${etapas.map((x) => x.clave).join(', ')}` };
      let q = db
        .from('crm_v_candados')
        .select('*', { count: 'exact' })
        .not('faltante', 'is', null)
        .eq('liberado', false);
      if (etapa) q = q.eq('etapa_id', etapa.id);
      if (e.area) q = q.eq('faltante_area', e.area);
      const r = await q.order('card_id').range((e.pagina - 1) * e.limite, e.pagina * e.limite - 1);
      const filas = exigir(r);
      const cards = await cardsPorId(filas.map((c) => ({ id: c.card_id, tipo: c.tipo_card })));
      const datos = filas.map((c) => ({
        card: cards.get(c.card_id) ?? null,
        tipo: c.tipo_card,
        etapa: nombreEtapa(etapas.find((x) => x.id === c.etapa_id)),
        requisitos_listos: `${c.listos}/${c.total}`,
        falta: c.faltante,
        lo_cumple: c.faltante_area,
      }));
      return { total_coincidencias: r.count, ...resultadoPagina(datos, e.pagina, e.limite) };
    },
  );

  /** Busca una card del Pipeline general por nombre (franquiciatario o sucursal) o por ID. */
  type Busqueda =
    | { respuesta: Record<string, unknown>; card?: undefined }
    | { respuesta?: undefined; card: CardAgente & { id: string; tipo: 'franquiciatario' | 'sucursal' } };
  const buscarCard = async (nombre: string, cardId?: string): Promise<Busqueda> => {
    let ids: { id: string; tipo: 'franquiciatario' | 'sucursal' }[] = [];
    if (cardId)
      ids = [
        { id: cardId, tipo: 'franquiciatario' },
        { id: cardId, tipo: 'sucursal' },
      ];
    else if (nombre) {
      const [f, s] = await Promise.all([
        db.from('crm_franquiciatarios').select('id').ilike('nombre', literal(nombre)).limit(5),
        db
          .from('crm_tiendas')
          .select('id')
          .eq('embudo', 'general')
          .or(`nombre.ilike.${patron(nombre)},id_expansion.ilike.${patron(nombre)}`)
          .limit(5),
      ]);
      ids = [
        ...exigir(f).map((x) => ({ id: x.id, tipo: 'franquiciatario' as const })),
        ...exigir(s).map((x) => ({ id: x.id, tipo: 'sucursal' as const })),
      ];
    } else return { respuesta: { error: 'Indica el nombre de la card o su ID.' } };
    const cards = await cardsPorId(ids);
    const encontradas = ids.filter((x) => cards.has(x.id));
    if (!encontradas.length)
      return { respuesta: { coincidencias: 0, mensaje: 'No encontré una card con ese nombre.' } };
    if (encontradas.length > 1 && !cardId)
      return {
        respuesta: {
          varias_coincidencias: encontradas.map((x) => ({ id: x.id, tipo: x.tipo, ...cards.get(x.id) })),
        },
      };
    const c = encontradas[0];
    return { card: { ...c, ...cards.get(c.id)! } };
  };

  registrar(
    'historial_card',
    'Quién movió una card del Pipeline general y cuándo: cambios de etapa, requisitos registrados o validados, candados liberados (con motivo), documentos, descargas y avisos. Busca la card por nombre (franquiciatario o sucursal) o pasa su ID.',
    z.object({ nombre: texto, card_id: id.optional(), pagina, limite }),
    async (e) => {
      const b = await buscarCard(e.nombre, e.card_id);
      if (!b.card) return b.respuesta;
      const c = b.card;
      const r = await db
        .from('crm_historial')
        .select('fecha,accion,resumen,actor_nombre,actor_area,motivo,origen')
        .eq(c.tipo === 'franquiciatario' ? 'franquiciatario_id' : 'tienda_id', c.id)
        .neq('accion', 'importado')
        .order('fecha', { ascending: false })
        .range((e.pagina - 1) * e.limite, e.pagina * e.limite - 1);
      const datos = exigir(r).map((h) => ({
        fecha: h.fecha,
        que: h.resumen,
        quien: h.actor_nombre ?? (h.origen === 'zoho' ? 'Zoho (sin autor)' : 'Sistema'),
        area: h.actor_area,
        motivo: h.motivo,
        origen: h.origen,
      }));
      return {
        card: c,
        ...resultadoPagina(datos, e.pagina, e.limite),
      };
    },
  );

  registrar(
    'consultar_vencimientos',
    'Fechas por vencer de las sucursales: COF (2 meses antes de la apertura estimada), aviso de 5 días hábiles (con festivos) antes de la apertura confirmada, límite de apertura (constancia + 120 días) y COF tardía. Filtra por tipo y por rango de fechas (YYYY-MM-DD); "este mes" = del día 1 al último día del mes.',
    z.object({
      tipo: z
        .enum([
          'cof',
          'apertura_5_habiles',
          'limite_120',
          'limite_vencido',
          'cof_tardia',
          'transferencia',
          '',
        ])
        .default(''),
      desde: z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/)
        .optional(),
      hasta: z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/)
        .optional(),
      pagina,
      limite,
    }),
    async (e) => {
      let q = db.from('crm_v_vencimientos').select('*', { count: 'exact' }).order('fecha');
      if (e.tipo) q = q.eq('tipo', e.tipo);
      if (e.desde) q = q.gte('fecha', e.desde);
      if (e.hasta) q = q.lte('fecha', e.hasta);
      const r = await q.range((e.pagina - 1) * e.limite, e.pagina * e.limite - 1);
      const datos = exigir(r).map((v) => ({
        sucursal: { id: v.tienda_id, nombre: v.nombre, enlace: `/crm/sucursales/${v.tienda_id}` },
        tipo: v.tipo,
        fecha: v.fecha,
        avisa_a: v.area,
        detalle: v.mensaje,
      }));
      return { hoy: hoy(), total_coincidencias: r.count, ...resultadoPagina(datos, e.pagina, e.limite) };
    },
  );

  registrar(
    'consultar_card',
    'Cómo va una card del Pipeline general ("¿qué onda con Juriquilla?", "¿qué le falta a Mariana?"): paso actual (1–8, 26.1–26.8), requisitos de la etapa con su estado y qué área los cumple o valida, carril Legal (COF y contrato) de la sucursal y plazo de apertura (constancia + 120 días). Busca la card por nombre o pasa su ID.',
    z.object({ nombre: texto, card_id: id.optional() }),
    async (e) => {
      const b = await buscarCard(e.nombre, e.card_id);
      if (!b.card) return b.respuesta;
      const c = b.card;
      const tabla = c.tipo === 'franquiciatario' ? 'crm_franquiciatarios' : 'crm_tiendas';
      const [fila, reqs, etapas, candado] = await Promise.all([
        db
          .from(tabla)
          .select(
            c.tipo === 'sucursal'
              ? 'etapa_id,fecha_estimada_apertura,fecha_confirmada_apertura,fecha_limite_apertura'
              : 'etapa_id',
          )
          .eq('id', c.id)
          .single(),
        db.rpc('crm_requisitos_de', { p_tipo: c.tipo, p_card: c.id, p_todas: true }),
        db
          .from('crm_etapas')
          .select('id,clave,nombre,numero,paso,carril')
          .eq('embudo', 'general')
          .order('orden'),
        db.from('crm_v_candados').select('liberado').eq('card_id', c.id).maybeSingle(),
      ]);
      const card = exigir(fila) as unknown as {
        etapa_id: string;
        fecha_estimada_apertura?: string | null;
        fecha_confirmada_apertura?: string | null;
        fecha_limite_apertura?: string | null;
      };
      const todos = exigir(reqs);
      const ets = exigir(etapas) as (EtapaAgente & { paso: string | null; carril: string | null })[];
      const actual = ets.find((x) => x.id === card.etapa_id);
      const carriles = new Set(ets.filter((x) => x.carril).map((x) => x.id));
      const estado = (r: (typeof todos)[number]) =>
        r.estado === 'validado' || r.estado === 'no_aplica'
          ? 'listo'
          : r.estado === 'cumplido'
            ? `registrado, falta que lo valide ${r.area_valida}`
            : `pendiente, lo registra ${r.area_cumple}`;
      const resumen = (r: (typeof todos)[number]) => ({
        requisito: r.nombre,
        obligatorio: r.obligatorio,
        estado: estado(r),
      });
      const deEtapa = todos.filter((r) => r.etapa_id === card.etapa_id);
      const carril = todos.filter((r) => carriles.has(r.etapa_id));
      const listos = (rs: typeof todos) =>
        rs.filter((r) => r.obligatorio && (r.estado === 'validado' || r.estado === 'no_aplica')).length;
      const obligatorios = (rs: typeof todos) => rs.filter((r) => r.obligatorio).length;
      const limite = card.fecha_limite_apertura ?? null;
      const dias = limite
        ? Math.round((Date.parse(`${limite}T00:00:00Z`) - Date.parse(`${hoy()}T00:00:00Z`)) / 86_400_000)
        : null;
      return {
        hoy: hoy(),
        card: c,
        paso: actual
          ? { numero: actual.paso ?? (actual.numero ? String(actual.numero) : null), nombre: actual.nombre }
          : null,
        requisitos_etapa: {
          listos: `${listos(deEtapa)}/${obligatorios(deEtapa)}`,
          candado_liberado: candado.data?.liberado ?? false,
          detalle: deEtapa.map(resumen),
        },
        ...(c.tipo === 'sucursal'
          ? {
              carril_legal: {
                listos: `${listos(carril)}/${obligatorios(carril)}`,
                detalle: carril.map((r) => ({
                  etapa: ets.find((x) => x.id === r.etapa_id)?.nombre ?? null,
                  ...resumen(r),
                })),
              },
              apertura: {
                estimada: card.fecha_estimada_apertura ?? null,
                confirmada: card.fecha_confirmada_apertura ?? null,
                limite_120_dias: limite,
                dias_restantes: dias,
              },
            }
          : {}),
      };
    },
  );

  return consultas;
}
