'use server';
import { cookies, headers } from 'next/headers';
import { refresh } from 'next/cache';
import {
  COOKIE_VER_COMO,
  ROLES_VISTA,
  sesionFranquiciatarios,
  esGestorFranq,
  type RolFranq,
} from '@/lib/supabase/sesion';
import { cookieBarista } from '@/lib/franquiciatarios/servidor';
import { configDe } from '@/lib/sucursales/config';
import { armarPedidos } from '@/lib/franquiciatarios/pedidos';
import { leerPedidosSucursal } from '@/lib/franquiciatarios/pedidos-servidor';
import { equivalenciasLista } from '@/lib/franquiciatarios/existencias-servidor';
import { entradasDePedido } from '@/lib/franquiciatarios/existencias';
import { archivosFactura, SIN_FACTURA, type ArchivoFactura } from '@/lib/franquiciatarios/facturas';
import type {
  MomentoArqueo,
  MomentoConteo,
  MotivoMerma,
  RenglonCompra,
  SeccionClave,
  TipoFirma,
} from '@/lib/franquiciatarios/tipos';

/** `aviso`: se guardó lo principal pero algo secundario no (p. ej. la recepción sí y su factura no). */
export type Resultado = { ok: true; aviso?: string } | { error: string };

const SECCIONES: SeccionClave[] = ['apertura', 'durante', 'cambio', 'medio', 'cierre'];
const FIRMAS: TipoFirma[] = ['responsable', 'entrega', 'recibe', 'visto_bueno'];
const SIN_ACCESO = 'No tienes acceso a esta sucursal.';

/** Sesión del módulo y rol en la sucursal pedida; null si no la tiene (la base lo vuelve a exigir). */
async function contexto(companyId: number) {
  const s = await sesionFranquiciatarios(false).catch(() => null);
  if (!s) return null;
  const rol = Number.isSafeInteger(companyId) ? s.sucursales.get(companyId) : undefined;
  return rol ? { ...s, rol } : null;
}

const dispositivo = async () => (await headers()).get('user-agent')?.slice(0, 300) ?? null;

/** Barista declarado en este dispositivo (solo la cuenta de baristas lo necesita; la base valida que esté activo). */
async function barista(companyId: number, rol: RolFranq): Promise<number | null> {
  if (rol !== 'barista') return null;
  const v = Number((await cookies()).get(cookieBarista(companyId))?.value);
  return Number.isSafeInteger(v) && v > 0 ? v : null;
}

/** Mensaje para la persona: los de la base ya vienen en español; cualquier otro, genérico. */
const fallo = (e: unknown): { error: string } => {
  const x = (e && typeof e === 'object' ? e : {}) as { message?: unknown; code?: unknown };
  const m = typeof x.message === 'string' ? x.message : '';
  // P0001: mensajes que escribimos en las funciones de las migraciones 75 y 79 (ya en español, para la persona).
  if (x.code === 'P0001' && m.length < 300) return { error: m };
  if (x.code === '42501') return { error: m.startsWith('Solo') ? m : SIN_ACCESO };
  // Dos dispositivos registraron lo mismo a la vez: lo otro ya quedó.
  if (x.code === '23505') return { error: 'Alguien más lo acaba de registrar. Actualiza la pantalla.' };
  if (x.code) return { error: 'No se pudo guardar. Intenta de nuevo o avisa al gerente.' };
  return { error: 'No se guardó. Revisa la conexión e intenta de nuevo.' };
};

async function ejecutar(fn: () => PromiseLike<{ error: { message: string } | null }>): Promise<Resultado> {
  try {
    const r = await fn();
    if (r.error) return fallo(r.error);
    refresh();
    return { ok: true };
  } catch (e) {
    return fallo(e);
  }
}

type Contexto = NonNullable<Awaited<ReturnType<typeof contexto>>>;

/**
 * Registra una recepción y le liga su factura (migración 125). Primero la recepción (es lo que mueve el inventario);
 * si la factura no se pudo ligar, la recepción queda y el aviso dice que se suba desde «Recibido».
 */
async function recibirConFactura(
  c: Contexto,
  datos: {
    companyId: number;
    barista: number | null;
    dispositivo: string | null;
    archivos: ArchivoFactura[];
  },
  registrar: () => PromiseLike<{ data: unknown; error: { message: string } | null }>,
  destino: (dato: unknown) => { tipo: 'pedido' | 'compra'; id: number },
): Promise<Resultado> {
  let d: { tipo: 'pedido' | 'compra'; id: number };
  try {
    const r = await registrar();
    if (r.error) return fallo(r.error);
    d = destino(r.data);
  } catch (e) {
    return fallo(e);
  }
  refresh();
  // Un reintento: el registro de la recepción ya quedó y un corte momentáneo no debe dejarla sin factura.
  let ligada = await ligarFactura(c, { ...datos, ...d });
  if ('error' in ligada) ligada = await ligarFactura(c, { ...datos, ...d });
  return 'error' in ligada
    ? {
        ok: true,
        aviso: `La recepción quedó registrada, pero la factura no: ${ligada.error} Súbela desde «Recibido».`,
      }
    : { ok: true };
}

async function ligarFactura(
  c: Contexto,
  d: {
    companyId: number;
    tipo: 'pedido' | 'compra';
    id: number;
    barista: number | null;
    dispositivo: string | null;
    archivos: ArchivoFactura[];
  },
): Promise<Resultado> {
  if (!Number.isSafeInteger(d.id) || d.id <= 0) return { error: 'No se encontró la recepción.' };
  return ejecutar(() =>
    c.db.rpc('franq_factura_registrar', {
      p_company: d.companyId,
      p_tipo: d.tipo,
      p_id: d.id,
      p_archivos: d.archivos,
      p_barista: d.barista,
      p_dispositivo: d.dispositivo,
    }),
  );
}

/** Factura de una recepción que ya se registró (las anteriores a la 125 o cuando falló al recibir). Cualquier rol. */
export async function agregarFactura(datos: {
  companyId: number;
  tipo: 'pedido' | 'compra';
  /** pedido: id de la recepción (franq_recepciones); compra: id de la compra. */
  id: number;
  facturas: ArchivoFactura[];
}): Promise<Resultado> {
  if (datos.tipo !== 'pedido' && datos.tipo !== 'compra') return { error: 'Datos inválidos.' };
  const archivos = archivosFactura(datos.facturas, datos.companyId);
  if (!archivos) return { error: SIN_FACTURA };
  const c = await contexto(datos.companyId);
  if (!c) return { error: SIN_ACCESO };
  const b = await barista(datos.companyId, c.rol);
  if (c.rol === 'barista' && !b) return { error: 'Elige tu nombre antes de registrar.' };
  return ligarFactura(c, {
    companyId: datos.companyId,
    tipo: datos.tipo,
    id: Number(datos.id),
    barista: b,
    dispositivo: await dispositivo(),
    archivos,
  });
}

/** Solo el admin del módulo: elige con qué rol ver las pantallas (vista previa). Sus permisos no cambian. */
export async function verComo(rol: RolFranq): Promise<Resultado> {
  const s = await sesionFranquiciatarios(false).catch(() => null);
  if (!s?.admin) return { error: 'Solo el administrador del módulo usa la vista previa.' };
  if (!ROLES_VISTA.includes(rol)) return { error: 'Rol inválido.' };
  const jar = await cookies();
  if (rol === 'admin') jar.delete(COOKIE_VER_COMO);
  else
    jar.set(COOKIE_VER_COMO, rol, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: 60 * 60 * 12,
    });
  refresh();
  return { ok: true };
}

/** La cuenta de baristas declara quién está usando el dispositivo. null = cambiar de persona. */
export async function elegirBarista(companyId: number, baristaId: number | null): Promise<Resultado> {
  const c = await contexto(companyId);
  if (!c) return { error: SIN_ACCESO };
  const jar = await cookies();
  if (baristaId === null) {
    jar.delete(cookieBarista(companyId));
    refresh();
    return { ok: true };
  }
  const r = await c.db
    .from('franq_baristas')
    .select('id')
    .eq('id', baristaId)
    .eq('company_id', companyId)
    .eq('activo', true)
    .maybeSingle();
  if (r.error || !r.data) return { error: 'Ese nombre ya no está activo. Elige otro.' };
  jar.set(cookieBarista(companyId), String(baristaId), {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 60 * 60 * 14, // un turno largo; al día siguiente se vuelve a elegir
  });
  refresh();
  return { ok: true };
}

export async function responder(datos: {
  companyId: number;
  seccion: SeccionClave;
  punto: number;
  cumple: boolean;
  observacion?: string | null;
  motivo?: string | null;
  dato?: string | null;
}): Promise<Resultado> {
  if (!SECCIONES.includes(datos.seccion) || typeof datos.cumple !== 'boolean')
    return { error: 'Datos inválidos.' };
  const c = await contexto(datos.companyId);
  if (!c) return { error: SIN_ACCESO };
  const b = await barista(datos.companyId, c.rol);
  if (c.rol === 'barista' && !b) return { error: 'Elige tu nombre antes de registrar.' };
  const disp = await dispositivo();
  return ejecutar(() =>
    c.db.rpc('franq_responder', {
      p_company: datos.companyId,
      p_seccion: datos.seccion,
      p_punto: datos.punto,
      p_cumple: datos.cumple,
      p_observacion: datos.observacion ?? null,
      p_barista: b,
      p_dispositivo: disp,
      p_motivo: datos.motivo ?? null,
      p_dato: datos.dato ?? null,
    }),
  );
}

export async function firmar(companyId: number, seccion: SeccionClave, tipo: TipoFirma): Promise<Resultado> {
  if (!SECCIONES.includes(seccion) || !FIRMAS.includes(tipo)) return { error: 'Datos inválidos.' };
  const c = await contexto(companyId);
  if (!c) return { error: SIN_ACCESO };
  const b = await barista(companyId, c.rol);
  if (c.rol === 'barista' && !b) return { error: 'Elige tu nombre antes de firmar.' };
  const disp = await dispositivo();
  return ejecutar(() =>
    c.db.rpc('franq_firmar', {
      p_company: companyId,
      p_seccion: seccion,
      p_tipo: tipo,
      p_barista: b,
      p_dispositivo: disp,
    }),
  );
}

export async function registrarIncidencia(companyId: number, texto: string): Promise<Resultado> {
  const c = await contexto(companyId);
  if (!c) return { error: SIN_ACCESO };
  const b = await barista(companyId, c.rol);
  if (c.rol === 'barista' && !b) return { error: 'Elige tu nombre antes de registrar.' };
  const disp = await dispositivo();
  return ejecutar(() =>
    c.db.rpc('franq_incidencia', {
      p_company: companyId,
      p_texto: String(texto ?? ''),
      p_barista: b,
      p_dispositivo: disp,
    }),
  );
}

export async function corregir(datos: {
  companyId: number;
  respuesta: number;
  cumple: boolean;
  observacion?: string | null;
  motivo: string;
  dato?: string | null;
}): Promise<Resultado> {
  const c = await contexto(datos.companyId);
  if (!c || !esGestorFranq(c.rol))
    return { error: 'Solo el gerente o el franquiciatario corrigen registros.' };
  const disp = await dispositivo();
  return ejecutar(() =>
    c.db.rpc('franq_corregir', {
      p_respuesta: datos.respuesta,
      p_cumple: datos.cumple,
      p_observacion: datos.observacion ?? null,
      p_motivo: String(datos.motivo ?? ''),
      p_dispositivo: disp,
      p_dato: datos.dato ?? null,
    }),
  );
}

export async function guardarBarista(datos: {
  companyId: number;
  id: number | null;
  nombre: string;
  activo: boolean;
}): Promise<Resultado> {
  const c = await contexto(datos.companyId);
  if (!c || !esGestorFranq(c.rol))
    return { error: 'Solo el gerente o el franquiciatario administran los nombres.' };
  return ejecutar(() =>
    c.db.rpc('franq_barista_guardar', {
      p_company: datos.companyId,
      p_id: datos.id,
      p_nombre: String(datos.nombre ?? ''),
      p_activo: datos.activo,
    }),
  );
}

/**
 * Recepción de un pedido a la Comercializadora. El servidor vuelve a leer el pedido de ESTA sucursal (candado de
 * apertura) y arma las diferencias contra sus cantidades: del navegador solo llega lo recibido por renglón.
 */
export async function recibirPedido(datos: {
  companyId: number;
  pedido: string;
  /** Cantidad recibida por renglón, en el orden en que se mostraron las líneas del pedido. */
  recibidos: number[];
  /** Lo que pesó cada renglón en báscula (null = no se pesó), en la unidad del insumo de la lista. */
  pesados?: (number | null)[];
  observacion?: string | null;
  /** Factura subida al bucket (obligatoria desde la migración 125). */
  facturas: ArchivoFactura[];
}): Promise<Resultado> {
  const archivos = archivosFactura(datos.facturas, datos.companyId);
  if (!archivos) return { error: SIN_FACTURA };
  const c = await contexto(datos.companyId);
  // Cualquier rol recibe (migración 109); la cuenta de baristas con su nombre declarado.
  if (!c) return { error: SIN_ACCESO };
  const b = await barista(datos.companyId, c.rol);
  if (c.rol === 'barista' && !b) return { error: 'Elige tu nombre antes de registrar.' };
  const cfg = configDe(datos.companyId);
  if (!cfg) return { error: SIN_ACCESO };
  const lectura = await leerPedidosSucursal(cfg);
  if (!lectura.ok) return { error: lectura.error };
  const recepciones = await c.db
    .from('franq_recepciones')
    .select('*')
    .eq('company_id', datos.companyId)
    .eq('pedido_id', String(datos.pedido));
  if (recepciones.error) return { error: 'No se pudo revisar el pedido. Intenta de nuevo.' };
  const pedido = armarPedidos(
    lectura.filas.filter((f) => f.id === datos.pedido),
    recepciones.data ?? [],
    { conMontos: false },
  )[0];
  if (!pedido) return { error: 'Ese pedido no es de esta sucursal.' };
  if (!pedido.recibible)
    return {
      error: pedido.recepcion
        ? 'Este pedido ya tiene su recepción registrada.'
        : 'Este pedido aún no se puede recibir.',
    };
  const rec = Array.isArray(datos.recibidos) ? datos.recibidos : [];
  if (
    rec.length !== pedido.lineas.length ||
    rec.some((x) => typeof x !== 'number' || !Number.isFinite(x) || x < 0)
  )
    return { error: 'Revisa las cantidades recibidas.' };
  const pesados = Array.isArray(datos.pesados) ? datos.pesados : [];
  if (
    pesados.length > pedido.lineas.length ||
    pesados.some((x) => x !== null && (typeof x !== 'number' || !Number.isFinite(x) || x <= 0))
  )
    return { error: 'Revisa lo que pesó cada producto.' };
  if (pesados.some((x, i) => x !== null && !(rec[i] > 0)))
    return { error: 'El peso en báscula solo va en lo que llegó.' };
  const diferencias = pedido.lineas
    .map((l, i) => ({ nombre: l.nombre, sku: l.sku, pedido: l.cantidad, recibido: rec[i] }))
    .filter((d) => d.pedido !== d.recibido);
  // Lo recibido entra a existencias: cada renglón se convierte a los insumos de la lista (equivalencia de la OV
  // sugerida). Si no se puede preparar, no se registra la recepción a medias.
  const insumos = await c.db.from('franq_insumos').select('*').eq('company_id', datos.companyId);
  const eq = insumos.error ? null : await equivalenciasLista(insumos.data ?? []);
  if (!eq) return { error: 'No se pudo preparar la entrada al inventario. Intenta de nuevo.' };
  const { entradas } = entradasDePedido({
    lineas: pedido.lineas.map((l, i) => ({
      nombre: l.nombre,
      sku: l.sku,
      recibido: rec[i],
      pesado: pesados[i] ?? null,
    })),
    equivalencias: eq.equivalencias,
    insumos: insumos.data ?? [],
    presentaciones: eq.presentaciones,
  });
  const disp = await dispositivo();
  return recibirConFactura(
    c,
    { companyId: datos.companyId, barista: b, dispositivo: disp, archivos },
    () =>
      c.db.rpc('franq_recibir', {
        p_company: datos.companyId,
        p_pedido: pedido.id,
        p_folio: pedido.folio,
        p_diferencias: diferencias,
        p_observacion: datos.observacion ?? null,
        p_barista: b,
        p_dispositivo: disp,
        p_entradas: entradas,
      }),
    (id) => ({ tipo: 'pedido', id: Number(id) }),
  );
}

/** Conteo de insumos críticos de hoy (apertura o medio turno). Cualquier rol de la sucursal; la base exige completo. */
export async function contar(datos: {
  companyId: number;
  momento: MomentoConteo;
  /** contado_en: hora (ISO) en que se capturó la cantidad; la base la valida (mismo día, no futura). */
  conteos: { insumo: number; cantidad: number; contado_en?: string | null }[];
  /** Hora del dispositivo al guardar: la base corrige con ella el desfase de su reloj. */
  enviado_en?: string;
}): Promise<Resultado> {
  if (datos.momento !== 'apertura' && datos.momento !== 'medio') return { error: 'Datos inválidos.' };
  const lista = Array.isArray(datos.conteos) ? datos.conteos : [];
  if (
    lista.some(
      (c) =>
        !Number.isSafeInteger(c?.insumo) || typeof c?.cantidad !== 'number' || !Number.isFinite(c.cantidad),
    )
  )
    return { error: 'Revisa las cantidades.' };
  const c = await contexto(datos.companyId);
  if (!c) return { error: SIN_ACCESO };
  const b = await barista(datos.companyId, c.rol);
  if (c.rol === 'barista' && !b) return { error: 'Elige tu nombre antes de registrar.' };
  const disp = await dispositivo();
  return ejecutar(() =>
    c.db.rpc('franq_contar', {
      p_company: datos.companyId,
      p_momento: datos.momento,
      p_conteos: lista.map((x) => ({
        insumo: x.insumo,
        cantidad: x.cantidad,
        ...(typeof x.contado_en === 'string' && x.contado_en.length <= 40
          ? { contado_en: x.contado_en }
          : {}),
        ...(typeof datos.enviado_en === 'string' && datos.enviado_en.length <= 40
          ? { enviado_en: datos.enviado_en }
          : {}),
      })),
      p_barista: b,
      p_dispositivo: disp,
    }),
  );
}

/** Arma la lista de insumos críticos sugerida por el consumo teórico (solo si la sucursal no tiene lista). */
export async function sugerirInsumos(companyId: number): Promise<Resultado> {
  const c = await contexto(companyId);
  if (!c || !esGestorFranq(c.rol)) return { error: 'Solo el gerente o el franquiciatario arman la lista.' };
  return ejecutar(() => c.db.rpc('franq_sugerir_insumos', { p_company: companyId }));
}

export async function guardarInsumo(datos: {
  companyId: number;
  id: number | null;
  nombre: string;
  unidad: string;
  orden: number | null;
  activo: boolean;
  categoria?: string | null;
  conteoDiario?: boolean | null;
}): Promise<Resultado> {
  const c = await contexto(datos.companyId);
  if (!c || !esGestorFranq(c.rol)) return { error: 'Solo el gerente o el franquiciatario ajustan la lista.' };
  return ejecutar(() =>
    c.db.rpc('franq_insumo_guardar', {
      p_company: datos.companyId,
      p_id: datos.id,
      p_nombre: String(datos.nombre ?? ''),
      p_unidad: String(datos.unidad ?? ''),
      p_orden: datos.orden,
      p_activo: datos.activo,
      p_categoria: typeof datos.categoria === 'string' ? datos.categoria.slice(0, 60) : null,
      p_conteo_diario: typeof datos.conteoDiario === 'boolean' ? datos.conteoDiario : null,
    }),
  );
}

/** Costo por unidad de conteo de un insumo (para valuar el inventario). Solo gerencia. */
export async function guardarCostoInsumo(
  companyId: number,
  insumo: number,
  costo: number,
): Promise<Resultado> {
  const c = await contexto(companyId);
  if (!c || !esGestorFranq(c.rol)) return { error: 'Solo el gerente o el franquiciatario capturan costos.' };
  if (!Number.isFinite(costo) || costo < 0) return { error: 'Escribe un costo válido.' };
  return ejecutar(() =>
    c.db.rpc('franq_insumo_costo_guardar', {
      p_company: companyId,
      p_insumo: Number(insumo),
      p_costo: costo,
    }),
  );
}

/** Arqueo ciego de hoy (medio turno o cierre). Cualquier rol; no devuelve nada de lo esperado. */
export async function arquear(datos: {
  companyId: number;
  momento: MomentoArqueo;
  contado: number;
  observacion?: string | null;
}): Promise<Resultado> {
  if ((datos.momento !== 'medio' && datos.momento !== 'cierre') || !Number.isFinite(datos.contado))
    return { error: 'Datos inválidos.' };
  const c = await contexto(datos.companyId);
  if (!c) return { error: SIN_ACCESO };
  const b = await barista(datos.companyId, c.rol);
  if (c.rol === 'barista' && !b) return { error: 'Elige tu nombre antes de registrar.' };
  const disp = await dispositivo();
  return ejecutar(() =>
    c.db.rpc('franq_arquear', {
      p_company: datos.companyId,
      p_momento: datos.momento,
      p_contado: datos.contado,
      p_observacion: datos.observacion ?? null,
      p_barista: b,
      p_dispositivo: disp,
    }),
  );
}

const SOLO_GERENCIA = 'Solo el gerente o el franquiciatario manejan la caja chica.';

export async function registrarGasto(datos: {
  companyId: number;
  concepto: string;
  categoria: string;
  monto: number;
  enEfectivo: boolean;
  comprobante: boolean;
  nota?: string | null;
}): Promise<Resultado> {
  const c = await contexto(datos.companyId);
  if (!c || !esGestorFranq(c.rol)) return { error: SOLO_GERENCIA };
  if (!Number.isFinite(datos.monto)) return { error: 'Escribe el monto del gasto.' };
  const disp = await dispositivo();
  return ejecutar(() =>
    c.db.rpc('franq_gasto', {
      p_company: datos.companyId,
      p_concepto: String(datos.concepto ?? ''),
      p_categoria: String(datos.categoria ?? ''),
      p_monto: datos.monto,
      p_en_efectivo: Boolean(datos.enEfectivo),
      p_comprobante: Boolean(datos.comprobante),
      p_nota: datos.nota ?? null,
      p_dispositivo: disp,
    }),
  );
}

export async function anularGasto(companyId: number, gasto: number, motivo: string): Promise<Resultado> {
  const c = await contexto(companyId);
  if (!c || !esGestorFranq(c.rol)) return { error: SOLO_GERENCIA };
  const disp = await dispositivo();
  return ejecutar(() =>
    c.db.rpc('franq_gasto_anular', { p_gasto: gasto, p_motivo: String(motivo ?? ''), p_dispositivo: disp }),
  );
}

export async function configurarCaja(
  companyId: number,
  fondo: number,
  tolerancia: number,
): Promise<Resultado> {
  const c = await contexto(companyId);
  if (!c || !esGestorFranq(c.rol))
    return { error: 'Solo el gerente o el franquiciatario configuran la caja.' };
  if (!Number.isFinite(fondo) || !Number.isFinite(tolerancia))
    return { error: 'Revisa el fondo y la tolerancia.' };
  return ejecutar(() =>
    c.db.rpc('franq_caja_configurar', { p_company: companyId, p_fondo: fondo, p_tolerancia: tolerancia }),
  );
}

/** Gasto fijo del mes (renta, nómina…): corrige o completa lo que vino de Zoho. Solo gerencia. */
export async function guardarGastoFijo(datos: {
  companyId: number;
  mes: string;
  concepto: string;
  monto: number;
  nota?: string | null;
}): Promise<Resultado> {
  const c = await contexto(datos.companyId);
  if (!c || !esGestorFranq(c.rol))
    return { error: 'Solo el gerente o el franquiciatario capturan los gastos fijos.' };
  if (!/^\d{4}-\d{2}$/.test(datos.mes) || !Number.isFinite(datos.monto)) return { error: 'Datos inválidos.' };
  return ejecutar(() =>
    c.db.rpc('franq_gasto_fijo', {
      p_company: datos.companyId,
      p_mes: `${datos.mes}-01`,
      p_concepto: String(datos.concepto ?? ''),
      p_monto: datos.monto,
      p_nota: datos.nota ?? null,
    }),
  );
}

// ── F6 · Matriz de roles por posición (migración 92) ─────────────────────────────────────────────────────────────
const SOLO_GESTOR_ROLES = 'Solo el gerente o el franquiciatario arman la matriz de roles.';
const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const HORA = /^\d{2}:\d{2}$/;

/** Siembra la lista base de posiciones y turnos (solo si la sucursal no tiene ninguno). */
export async function rolesBase(companyId: number): Promise<Resultado> {
  const c = await contexto(companyId);
  if (!c || !esGestorFranq(c.rol)) return { error: SOLO_GESTOR_ROLES };
  return ejecutar(() => c.db.rpc('franq_roles_base', { p_company: companyId }));
}

export async function guardarPosicion(datos: {
  companyId: number;
  id: number | null;
  nombre: string;
  activo: boolean;
}): Promise<Resultado> {
  const c = await contexto(datos.companyId);
  if (!c || !esGestorFranq(c.rol)) return { error: SOLO_GESTOR_ROLES };
  return ejecutar(() =>
    c.db.rpc('franq_posicion_guardar', {
      p_company: datos.companyId,
      p_id: datos.id,
      p_nombre: String(datos.nombre ?? ''),
      p_orden: null,
      p_activo: datos.activo,
    }),
  );
}

export async function guardarTurno(datos: {
  companyId: number;
  id: number | null;
  nombre: string;
  entrada: string;
  salida: string;
  activo: boolean;
}): Promise<Resultado> {
  const c = await contexto(datos.companyId);
  if (!c || !esGestorFranq(c.rol)) return { error: SOLO_GESTOR_ROLES };
  if (!HORA.test(datos.entrada) || !HORA.test(datos.salida))
    return { error: 'Escribe las horas como 07:00.' };
  return ejecutar(() =>
    c.db.rpc('franq_turno_guardar', {
      p_company: datos.companyId,
      p_id: datos.id,
      p_nombre: String(datos.nombre ?? ''),
      p_entrada: datos.entrada,
      p_salida: datos.salida,
      p_activo: datos.activo,
    }),
  );
}

/** Asigna (o quita) a un barista en un día, turno y posición. */
export async function asignar(datos: {
  companyId: number;
  dia: string;
  turno: number;
  posicion: number;
  barista: number;
  quitar: boolean;
}): Promise<Resultado> {
  const c = await contexto(datos.companyId);
  if (!c || !esGestorFranq(c.rol)) return { error: SOLO_GESTOR_ROLES };
  if (!FECHA.test(datos.dia)) return { error: 'Fecha inválida.' };
  return ejecutar(() =>
    c.db.rpc('franq_asignar', {
      p_company: datos.companyId,
      p_dia: datos.dia,
      p_turno: datos.turno,
      p_posicion: datos.posicion,
      p_barista: datos.barista,
      p_quitar: datos.quitar,
    }),
  );
}

/** Copia la semana anterior a los días vacíos de la semana que empieza en `lunes`. */
export async function copiarSemana(companyId: number, lunes: string): Promise<Resultado> {
  const c = await contexto(companyId);
  if (!c || !esGestorFranq(c.rol)) return { error: SOLO_GESTOR_ROLES };
  if (!FECHA.test(lunes)) return { error: 'Fecha inválida.' };
  return ejecutar(() => c.db.rpc('franq_copiar_semana', { p_company: companyId, p_lunes: lunes }));
}

// ── F6 · Mermas (migración 92) ───────────────────────────────────────────────────────────────────────────────────
const MOTIVOS_MERMA: MotivoMerma[] = ['caducidad', 'preparacion', 'caida', 'devolucion', 'otro'];

/** Registra una merma de hoy, o corrige / anula un registro vigente (`corrige`). Cualquier rol de la sucursal. */
export async function registrarMerma(datos: {
  companyId: number;
  insumo: number | null;
  cantidad: number | null;
  motivo: MotivoMerma | null;
  nota?: string | null;
  corrige?: number | null;
  anular?: boolean;
  motivoCorreccion?: string | null;
}): Promise<Resultado> {
  const c = await contexto(datos.companyId);
  if (!c) return { error: SIN_ACCESO };
  const b = await barista(datos.companyId, c.rol);
  if (c.rol === 'barista' && !b) return { error: 'Elige tu nombre antes de registrar.' };
  if (!datos.anular) {
    if (!datos.insumo) return { error: 'Elige el insumo.' };
    if (!Number.isFinite(datos.cantidad) || (datos.cantidad ?? 0) <= 0)
      return { error: 'Escribe la cantidad.' };
    if (!datos.motivo || !MOTIVOS_MERMA.includes(datos.motivo)) return { error: 'Elige el motivo.' };
  }
  const disp = await dispositivo();
  return ejecutar(() =>
    c.db.rpc('franq_registrar_merma', {
      p_company: datos.companyId,
      p_insumo: datos.insumo,
      p_cantidad: datos.cantidad,
      p_motivo: datos.motivo,
      p_nota: datos.nota ?? null,
      p_barista: b,
      p_dispositivo: disp,
      p_corrige: datos.corrige ?? null,
      p_anular: !!datos.anular,
      p_motivo_correccion: datos.motivoCorreccion ?? null,
    }),
  );
}

/**
 * Entrada de otro proveedor (leche, pan…) a existencias, o corrección / anulación de una vigente (`corrige`).
 * Cualquier rol de la sucursal; la base decide quién corrige qué.
 */
export async function registrarEntrada(datos: {
  companyId: number;
  insumo: number | null;
  cantidad: number | null;
  proveedor: string | null;
  nota?: string | null;
  corrige?: number | null;
  anular?: boolean;
  motivoCorreccion?: string | null;
}): Promise<Resultado> {
  const c = await contexto(datos.companyId);
  if (!c) return { error: SIN_ACCESO };
  const b = await barista(datos.companyId, c.rol);
  if (c.rol === 'barista' && !b) return { error: 'Elige tu nombre antes de registrar.' };
  if (!datos.anular) {
    if (!datos.insumo) return { error: 'Elige el insumo.' };
    if (!Number.isFinite(datos.cantidad) || (datos.cantidad ?? 0) <= 0)
      return { error: 'Escribe la cantidad.' };
  }
  const disp = await dispositivo();
  return ejecutar(() =>
    c.db.rpc('franq_registrar_entrada', {
      p_company: datos.companyId,
      p_insumo: datos.insumo,
      p_cantidad: datos.cantidad,
      p_proveedor: datos.proveedor,
      p_nota: datos.nota ?? null,
      p_barista: b,
      p_dispositivo: disp,
      p_corrige: datos.corrige ?? null,
      p_anular: !!datos.anular,
      p_motivo_correccion: datos.motivoCorreccion ?? null,
    }),
  );
}

export async function cerrarMermas(companyId: number, dia: string): Promise<Resultado> {
  const c = await contexto(companyId);
  if (!c || !esGestorFranq(c.rol))
    return { error: 'Solo el gerente o el franquiciatario cierran las mermas.' };
  if (!FECHA.test(dia)) return { error: 'Fecha inválida.' };
  return ejecutar(() => c.db.rpc('franq_cerrar_mermas', { p_company: companyId, p_dia: dia }));
}

export async function guardarTolerancia(companyId: number, insumo: number, pct: number): Promise<Resultado> {
  const c = await contexto(companyId);
  if (!c || !esGestorFranq(c.rol))
    return { error: 'Solo el gerente o el franquiciatario ajustan la tolerancia.' };
  if (!Number.isFinite(pct) || pct < 0 || pct > 100) return { error: 'La tolerancia va de 0 a 100 %.' };
  return ejecutar(() =>
    c.db.rpc('franq_tolerancia_guardar', { p_company: companyId, p_insumo: insumo, p_pct: pct }),
  );
}

// ── Proveedores, compras y recepciones de compras (migración 109) ────────────────────────────────────────────────
const SOLO_GESTOR_COMPRAS = 'Solo el gerente o el franquiciatario hacen compras y administran proveedores.';
const texto = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '') || null;
const renglones = (xs: unknown): RenglonCompra[] | null => {
  if (!Array.isArray(xs) || xs.length < 1 || xs.length > 100) return null;
  const out: RenglonCompra[] = [];
  for (const x of xs as Record<string, unknown>[]) {
    const cantidad = Number(x?.cantidad);
    if (!Number.isFinite(cantidad) || cantidad <= 0) return null;
    const precio =
      x?.precio === null || x?.precio === undefined || x?.precio === '' ? null : Number(x.precio);
    if (precio !== null && (!Number.isFinite(precio) || precio < 0)) return null;
    const insumo = Number(x?.insumo);
    const pesado =
      x?.pesado === null || x?.pesado === undefined || x?.pesado === '' ? null : Number(x.pesado);
    if (pesado !== null && (!Number.isFinite(pesado) || pesado <= 0)) return null;
    out.push({
      insumo: Number.isSafeInteger(insumo) && insumo > 0 ? insumo : null,
      descripcion: texto(x?.descripcion, 160),
      unidad: texto(x?.unidad, 60),
      cantidad,
      precio,
      ...(pesado !== null ? { pesado } : {}),
    });
  }
  return out;
};

export async function guardarProveedor(datos: {
  companyId: number;
  id: number | null;
  nombre: string;
  contacto?: string | null;
  telefono?: string | null;
  correo?: string | null;
  notas?: string | null;
  activo: boolean;
}): Promise<Resultado> {
  const c = await contexto(datos.companyId);
  if (!c || !esGestorFranq(c.rol)) return { error: SOLO_GESTOR_COMPRAS };
  return ejecutar(() =>
    c.db.rpc('franq_proveedor_guardar', {
      p_company: datos.companyId,
      p_id: datos.id,
      p_nombre: String(datos.nombre ?? ''),
      p_contacto: texto(datos.contacto, 120),
      p_telefono: texto(datos.telefono, 40),
      p_correo: texto(datos.correo, 160),
      p_notas: texto(datos.notas, 500),
      p_activo: datos.activo,
    }),
  );
}

/** Solicitud de compra a un proveedor de la sucursal (con precio por renglón). */
export async function crearCompra(datos: {
  companyId: number;
  proveedor: number;
  fechaEsperada?: string | null;
  nota?: string | null;
  lineas: RenglonCompra[];
}): Promise<Resultado> {
  const c = await contexto(datos.companyId);
  if (!c || !esGestorFranq(c.rol)) return { error: SOLO_GESTOR_COMPRAS };
  const lineas = renglones(datos.lineas);
  if (!lineas) return { error: 'Revisa los renglones: cantidad y precio en cada uno.' };
  if (datos.fechaEsperada && !FECHA.test(datos.fechaEsperada)) return { error: 'Fecha inválida.' };
  const disp = await dispositivo();
  return ejecutar(() =>
    c.db.rpc('franq_compra_crear', {
      p_company: datos.companyId,
      p_proveedor: Number(datos.proveedor),
      p_fecha_esperada: datos.fechaEsperada || null,
      p_nota: texto(datos.nota, 500),
      p_lineas: lineas,
      p_dispositivo: disp,
    }),
  );
}

export async function cancelarCompra(companyId: number, compra: number, motivo: string): Promise<Resultado> {
  const c = await contexto(companyId);
  if (!c || !esGestorFranq(c.rol)) return { error: SOLO_GESTOR_COMPRAS };
  return ejecutar(() =>
    c.db.rpc('franq_compra_cancelar', {
      p_company: companyId,
      p_compra: Number(compra),
      p_motivo: String(motivo ?? ''),
    }),
  );
}

/** Completar o corregir el precio de un renglón (entradas directas sin precio). */
export async function precioCompra(companyId: number, linea: number, precio: number): Promise<Resultado> {
  const c = await contexto(companyId);
  if (!c || !esGestorFranq(c.rol)) return { error: SOLO_GESTOR_COMPRAS };
  if (!Number.isFinite(precio) || precio < 0) return { error: 'Escribe un precio válido.' };
  return ejecutar(() =>
    c.db.rpc('franq_compra_precio', { p_company: companyId, p_linea: Number(linea), p_precio: precio }),
  );
}

/** Recepción de una compra a proveedor: lo que llegó de cada renglón. Cualquier rol. */
export async function recibirCompra(datos: {
  companyId: number;
  compra: number;
  /** pesado: lo que pesó en báscula (opcional); entra al inventario en lugar de lo recibido. */
  recibido: { linea: number; recibido: number; pesado?: number | null }[];
  observacion?: string | null;
  facturas: ArchivoFactura[];
}): Promise<Resultado> {
  const archivos = archivosFactura(datos.facturas, datos.companyId);
  if (!archivos) return { error: SIN_FACTURA };
  const c = await contexto(datos.companyId);
  if (!c) return { error: SIN_ACCESO };
  const b = await barista(datos.companyId, c.rol);
  if (c.rol === 'barista' && !b) return { error: 'Elige tu nombre antes de registrar.' };
  const rec = Array.isArray(datos.recibido) ? datos.recibido : [];
  const pesoDe = (x: { pesado?: unknown }) =>
    x?.pesado === null || x?.pesado === undefined ? null : Number(x.pesado);
  if (
    !rec.length ||
    rec.some((x) => {
      const p = pesoDe(x);
      return (
        !Number.isFinite(Number(x?.recibido)) ||
        Number(x.recibido) < 0 ||
        (p !== null && !(Number.isFinite(p) && p > 0))
      );
    })
  )
    return { error: 'Revisa las cantidades recibidas.' };
  const disp = await dispositivo();
  return recibirConFactura(
    c,
    { companyId: datos.companyId, barista: b, dispositivo: disp, archivos },
    () =>
      c.db.rpc('franq_recibir_compra', {
        p_company: datos.companyId,
        p_compra: Number(datos.compra),
        p_recibido: rec.map((x) => ({
          linea: Number(x.linea),
          recibido: Number(x.recibido),
          pesado: pesoDe(x),
        })),
        p_observacion: texto(datos.observacion, 1000),
        p_barista: b,
        p_dispositivo: disp,
      }),
    () => ({ tipo: 'compra', id: Number(datos.compra) }),
  );
}

/** Llegó algo sin solicitud (pan, hielo…): se registra y entra al inventario. El barista no captura precio. */
export async function entradaDirecta(datos: {
  companyId: number;
  proveedor: number;
  lineas: RenglonCompra[];
  nota?: string | null;
  facturas: ArchivoFactura[];
}): Promise<Resultado> {
  const archivos = archivosFactura(datos.facturas, datos.companyId);
  if (!archivos) return { error: SIN_FACTURA };
  const c = await contexto(datos.companyId);
  if (!c) return { error: SIN_ACCESO };
  const b = await barista(datos.companyId, c.rol);
  if (c.rol === 'barista' && !b) return { error: 'Elige tu nombre antes de registrar.' };
  const lineas = renglones(datos.lineas);
  if (!lineas) return { error: 'Revisa los renglones: qué llegó y cuánto.' };
  const disp = await dispositivo();
  return recibirConFactura(
    c,
    { companyId: datos.companyId, barista: b, dispositivo: disp, archivos },
    () =>
      c.db.rpc('franq_entrada_directa', {
        p_company: datos.companyId,
        p_proveedor: Number(datos.proveedor),
        p_lineas: c.rol === 'barista' ? lineas.map((l) => ({ ...l, precio: null })) : lineas,
        p_nota: texto(datos.nota, 500),
        p_barista: b,
        p_dispositivo: disp,
      }),
    (id) => ({ tipo: 'compra', id: Number(id) }),
  );
}

// ─── Traspasos entre sucursales (migración 133) ─────────────────────────────────────────────────────────────────
const SOLO_GESTOR_TRASPASOS = 'Solo el gerente o el franquiciatario envían traspasos y resuelven diferencias.';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Envía un traspaso a otra sucursal del grupo (gerencia). `idempotencia` la genera la pantalla una vez por envío:
 * un doble toque o un reintento sin red devuelve el mismo traspaso.
 */
export async function enviarTraspaso(datos: {
  companyId: number;
  destino: number;
  lineas: { insumo: number; cantidad: number; destino?: number | null }[];
  nota?: string | null;
  idempotencia: string;
}): Promise<Resultado> {
  const c = await contexto(datos.companyId);
  if (!c || !esGestorFranq(c.rol)) return { error: SOLO_GESTOR_TRASPASOS };
  const lineas = Array.isArray(datos.lineas) ? datos.lineas : [];
  if (!lineas.length || lineas.length > 100) return { error: 'Agrega de 1 a 100 artículos.' };
  if (
    lineas.some(
      (l) =>
        !Number.isSafeInteger(Number(l?.insumo)) ||
        !(Number(l?.cantidad) > 0 && Number(l.cantidad) <= 100000) ||
        (l.destino !== null && l.destino !== undefined && !Number.isSafeInteger(Number(l.destino))),
    )
  )
    return { error: 'Revisa los artículos: cada uno lleva una cantidad mayor que 0.' };
  if (!UUID.test(String(datos.idempotencia ?? ''))) return { error: 'Vuelve a abrir el traspaso e intenta de nuevo.' };
  const disp = await dispositivo();
  return ejecutar(() =>
    c.db.rpc('franq_traspaso_enviar', {
      p_company: datos.companyId,
      p_destino: Number(datos.destino),
      p_lineas: lineas.map((l) => ({
        insumo: Number(l.insumo),
        cantidad: Number(l.cantidad),
        ...(l.destino ? { destino: Number(l.destino) } : {}),
      })),
      p_nota: texto(datos.nota, 500),
      p_idempotencia: String(datos.idempotencia),
      p_dispositivo: disp,
    }),
  );
}

/** Confirma lo que llegó de un traspaso (cualquier rol de la sucursal que recibe; el barista declara quién es). */
export async function recibirTraspaso(datos: {
  companyId: number;
  traspaso: number;
  recibido: { linea: number; recibido: number }[];
  observacion?: string | null;
}): Promise<Resultado> {
  const c = await contexto(datos.companyId);
  if (!c) return { error: SIN_ACCESO };
  const b = await barista(datos.companyId, c.rol);
  if (c.rol === 'barista' && !b) return { error: 'Elige tu nombre antes de registrar.' };
  const rec = Array.isArray(datos.recibido) ? datos.recibido : [];
  if (!rec.length || rec.some((x) => !Number.isFinite(Number(x?.recibido)) || Number(x.recibido) < 0))
    return { error: 'Revisa las cantidades recibidas.' };
  const disp = await dispositivo();
  return ejecutar(() =>
    c.db.rpc('franq_traspaso_recibir', {
      p_company: datos.companyId,
      p_traspaso: Number(datos.traspaso),
      p_recibido: rec.map((x) => ({ linea: Number(x.linea), recibido: Number(x.recibido) })),
      p_observacion: texto(datos.observacion, 1000),
      p_barista: b,
      p_dispositivo: disp,
    }),
  );
}

/** Cancela un traspaso aún no recibido (gerencia de la que envía): lo enviado regresa a su inventario. */
export async function cancelarTraspaso(companyId: number, traspaso: number, motivo: string): Promise<Resultado> {
  const c = await contexto(companyId);
  if (!c || !esGestorFranq(c.rol)) return { error: SOLO_GESTOR_TRASPASOS };
  const disp = await dispositivo();
  return ejecutar(() =>
    c.db.rpc('franq_traspaso_cancelar', {
      p_company: companyId,
      p_traspaso: Number(traspaso),
      p_motivo: String(motivo ?? '').slice(0, 300),
      p_dispositivo: disp,
    }),
  );
}

/** Resuelve lo que quedó en tránsito de un renglón (gerencia de la que envía): regresó o se perdió. */
export async function resolverTraspaso(
  companyId: number,
  linea: number,
  resultado: 'regreso' | 'perdida',
  nota?: string | null,
): Promise<Resultado> {
  const c = await contexto(companyId);
  if (!c || !esGestorFranq(c.rol)) return { error: SOLO_GESTOR_TRASPASOS };
  if (resultado !== 'regreso' && resultado !== 'perdida') return { error: 'Elige si regresó o se perdió.' };
  const disp = await dispositivo();
  return ejecutar(() =>
    c.db.rpc('franq_traspaso_resolver', {
      p_company: companyId,
      p_linea: Number(linea),
      p_resultado: resultado,
      p_nota: texto(nota, 300),
      p_dispositivo: disp,
    }),
  );
}
