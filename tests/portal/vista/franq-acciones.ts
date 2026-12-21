// Arnés visual: sustituye las server actions de Franquiciatarios por un estado en memoria con las MISMAS reglas que la
// migraciones 75 y 79 (observación en «No», dato en el «Sí» si el punto lo pide, rondas = renglón propio, firma con los
// puntos únicos respondidos, recibe ≠ entrega, visto bueno solo gestores, firmada = solo gestores con motivo).
import type {
  FranqCompra,
  FranqCompraCancelacion,
  FranqCompraLinea,
  FranqCompraPrecio,
  FranqCompraRecepcion,
  FranqCompraRecibido,
  FranqProveedor,
  FranqBarista,
  FranqFirma,
  FranqArqueo,
  FranqCajaConfig,
  FranqConteo,
  FranqEntrada,
  FranqGasto,
  FranqIncidencia,
  FranqInsumo,
  FranqPunto,
  FranqRecepcion,
  MomentoArqueo,
  MomentoConteo,
  FranqRespuesta,
  FranqAsignacion,
  FranqMerma,
  FranqMermaTolerancia,
  FranqMermasCierre,
  FranqPosicion,
  FranqTurno,
  FranqTraspaso,
  FranqTraspasoCancelacion,
  FranqTraspasoCosto,
  FranqTraspasoLinea,
  FranqTraspasoRecepcion,
  FranqTraspasoRecibido,
  FranqTraspasoResolucion,
  MotivoMerma,
  SeccionClave,
  TipoFirma,
} from '../../../lib/franquiciatarios/tipos';

import { armarPedidos, type FilaPedidoLegado } from '../../../lib/franquiciatarios/pedidos';
import { entradasDePedido, type EquivalenciaSku } from '../../../lib/franquiciatarios/existencias';

export type Resultado = { ok: true } | { error: string };

export const tienda = {
  rol: 'barista' as 'barista' | 'gerente' | 'franquiciatario',
  perfil: 'Laura Méndez (gerente)',
  elegido: null as number | null,
  sinRed: false,
  baristas: [] as FranqBarista[],
  respuestas: [] as FranqRespuesta[],
  firmas: [] as FranqFirma[],
  incidencias: [] as FranqIncidencia[],
  /** checklist id por sección y puntos por sección; meta = el punto completo (tipo y dato). */
  puntos: {} as Record<SeccionClave, number[]>,
  meta: {} as Record<number, FranqPunto>,
  pedidos: [] as FilaPedidoLegado[],
  recepciones: [] as FranqRecepcion[],
  insumos: [] as FranqInsumo[],
  conteos: [] as FranqConteo[],
  arqueos: [] as FranqArqueo[],
  gastos: [] as FranqGasto[],
  cajaConfig: { fondo: 1500, tolerancia: 20 } as Pick<FranqCajaConfig, 'fondo' | 'tolerancia'> | null,
  posiciones: [] as FranqPosicion[],
  turnos: [] as FranqTurno[],
  asignaciones: [] as FranqAsignacion[],
  mermas: [] as FranqMerma[],
  tolerancias: [] as FranqMermaTolerancia[],
  cierres: [] as FranqMermasCierre[],
  entradas: [] as FranqEntrada[],
  proveedores: [] as FranqProveedor[],
  compras: [] as FranqCompra[],
  compraLineas: [] as FranqCompraLinea[],
  compraPrecios: [] as FranqCompraPrecio[],
  compraCancelaciones: [] as FranqCompraCancelacion[],
  compraRecepciones: [] as FranqCompraRecepcion[],
  compraRecibido: [] as FranqCompraRecibido[],
  traspasos: [] as FranqTraspaso[],
  traspasoLineas: [] as FranqTraspasoLinea[],
  traspasoCostos: [] as FranqTraspasoCosto[],
  traspasoCancelaciones: [] as FranqTraspasoCancelacion[],
  traspasoRecepciones: [] as FranqTraspasoRecepcion[],
  traspasoRecibido: [] as FranqTraspasoRecibido[],
  traspasoResoluciones: [] as FranqTraspasoResolucion[],
  /** Equivalencia SKU → insumo (OV sugerida) y presentaciones; las arma el arnés. */
  equivalencias: [] as EquivalenciaSku[],
  presentaciones: new Map<string, number>(),
  dia: '',
};
let id = 1000;
const ahora = () => new Date().toISOString();
const avisar = () => {
  guardarEstado();
  window.dispatchEvent(new Event('franq-cambio'));
};
const CHECK: Record<SeccionClave, number> = { apertura: 1, durante: 2, cambio: 3, medio: 3, cierre: 4 };
const vigentes = (ch: number, punto: number) =>
  tienda.respuestas.filter(
    (r) =>
      r.checklist_id === ch && r.punto_id === punto && !tienda.respuestas.some((x) => x.corrige_id === r.id),
  );
const quien = (): { barista_id: number | null; nombre: string } | string => {
  if (tienda.rol !== 'barista') return { barista_id: null, nombre: tienda.perfil };
  const b = tienda.baristas.find((x) => x.id === tienda.elegido && x.activo);
  return b ? { barista_id: b.id, nombre: b.nombre } : 'Elige tu nombre antes de registrar.';
};
const base = (q: { barista_id: number | null; nombre: string }) => ({
  ...q,
  company_id: 514,
  registrado_por: 'cuenta',
  registrado_en: ahora(),
  sesion: 'sesion-arnes',
  dispositivo: navigator.userAgent.slice(0, 300),
});
const espera = async () => {
  await new Promise((r) => setTimeout(r, 300));
  if (tienda.sinRed) throw new Error('sin red');
};

export async function elegirBarista(_c: number, b: number | null): Promise<Resultado> {
  await espera();
  tienda.elegido = b;
  avisar();
  return { ok: true };
}

export async function responder(d: {
  seccion: SeccionClave;
  punto: number;
  cumple: boolean;
  observacion?: string | null;
  motivo?: string | null;
  dato?: string | null;
}): Promise<Resultado> {
  await espera();
  const q = quien();
  if (typeof q === 'string') return { error: q };
  const ch = CHECK[d.seccion];
  if (!d.cumple && (d.observacion ?? '').trim().length < 3)
    return { error: 'Todo «No» se explica en Observaciones.' };
  const punto = tienda.meta[d.punto];
  const dato = (d.dato ?? '').trim() || null;
  if (d.cumple && punto?.dato && !dato) return { error: `Anota ${punto.dato.toLowerCase()}.` };
  if (punto?.tipo === 'recurrente' && punto.veces_turno) {
    // Igual que franq_responder (migración 118): tope por turno y 30 minutos entre registros.
    const tarde = tienda.firmas.some((f) => f.checklist_id === CHECK.medio && f.tipo === 'entrega');
    const turno = tarde ? 'tarde' : 'manana';
    const hechas = tienda.respuestas.filter(
      (r) => r.checklist_id === ch && r.punto_id === d.punto && r.turno === turno && !r.corrige_id,
    );
    if (hechas.length >= punto.veces_turno)
      return {
        error: `Esta tarea ya se registró ${punto.veces_turno} veces en el turno de la ${tarde ? 'tarde' : 'mañana'}.`,
      };
    const ultima = hechas.at(-1);
    if (ultima && Date.now() < Date.parse(ultima.registrado_en) + 30 * 60_000)
      return { error: 'Ya se registró; la siguiente vez se registra 30 minutos después.' };
    tienda.respuestas.push({
      ...base(q),
      id: ++id,
      checklist_id: ch,
      punto_id: d.punto,
      cumple: d.cumple,
      observacion: d.cumple ? null : (d.observacion ?? '').trim(),
      corrige_id: null,
      motivo: null,
      dato,
      turno,
      ronda: hechas.length + 1,
    });
    avisar();
    return { ok: true };
  }
  if (punto?.tipo === 'recurrente') {
    tienda.respuestas.push({
      ...base(q),
      id: ++id,
      checklist_id: ch,
      punto_id: d.punto,
      cumple: d.cumple,
      observacion: d.cumple ? null : (d.observacion ?? '').trim(),
      corrige_id: null,
      motivo: null,
      dato,
    });
    avisar();
    return { ok: true };
  }
  const previa = vigentes(ch, d.punto).at(-1);
  if (previa && previa.cumple === d.cumple && tienda.rol === 'barista') return { ok: true };
  if (previa && tienda.rol === 'barista')
    return { error: 'Esta tarea ya está registrada; si algo cambió, pide al gerente que la corrija.' };
  const firmada = tienda.firmas.some((f) => f.checklist_id === ch);
  if (firmada && tienda.rol === 'barista')
    return { error: 'La sección ya está firmada; pide al gerente que registre la corrección.' };
  if (firmada && (d.motivo ?? '').trim().length < 3) return { error: 'Escribe el motivo de la corrección.' };
  tienda.respuestas.push({
    ...base(q),
    id: ++id,
    checklist_id: ch,
    punto_id: d.punto,
    cumple: d.cumple,
    observacion: d.cumple ? null : (d.observacion ?? '').trim(),
    corrige_id: previa?.id ?? null,
    motivo: firmada ? (d.motivo ?? '').trim() : null,
    dato,
  });
  avisar();
  return { ok: true };
}

export async function firmar(_c: number, seccion: SeccionClave, tipo: TipoFirma): Promise<Resultado> {
  await espera();
  const q = quien();
  if (typeof q === 'string') return { error: q };
  const ch = CHECK[seccion];
  if (tipo === 'visto_bueno') {
    if (tienda.rol === 'barista') return { error: 'El visto bueno lo da el gerente o el franquiciatario.' };
    if (!tienda.firmas.some((f) => f.checklist_id === ch && f.tipo === 'responsable'))
      return { error: 'Primero firma el responsable del cierre.' };
  }
  const faltan = tienda.puntos[seccion].filter(
    (p) =>
      tipo !== 'visto_bueno' &&
      tienda.meta[p]?.tipo !== 'recurrente' &&
      !tienda.respuestas.some((r) => r.checklist_id === ch && r.punto_id === p),
  );
  if (faltan.length) return { error: `Faltan ${faltan.length} puntos por responder antes de firmar.` };
  if (tipo === 'recibe') {
    const e = tienda.firmas.find((f) => f.checklist_id === ch && f.tipo === 'entrega');
    if (!e) return { error: 'Primero firma quien entrega el turno.' };
    if (e.nombre.toLowerCase() === q.nombre.toLowerCase())
      return { error: 'Recibe el turno una persona distinta de quien lo entrega.' };
  }
  tienda.firmas.push({ ...base(q), id: ++id, checklist_id: ch, tipo });
  avisar();
  return { ok: true };
}

export async function registrarIncidencia(_c: number, texto: string): Promise<Resultado> {
  await espera();
  const q = quien();
  if (typeof q === 'string') return { error: q };
  if (texto.trim().length < 3) return { error: 'Describe la incidencia.' };
  tienda.incidencias.push({ ...base(q), id: ++id, dia: tienda.dia, texto: texto.trim() });
  avisar();
  return { ok: true };
}

export async function corregir(d: {
  respuesta: number;
  cumple: boolean;
  observacion?: string | null;
  motivo: string;
  dato?: string | null;
}): Promise<Resultado> {
  await espera();
  const previa = tienda.respuestas.find((r) => r.id === d.respuesta);
  if (!previa) return { error: 'No existe ese registro.' };
  if (d.motivo.trim().length < 3) return { error: 'Escribe el motivo de la corrección.' };
  tienda.respuestas.push({
    ...previa,
    ...base({ barista_id: null, nombre: tienda.perfil }),
    id: ++id,
    cumple: d.cumple,
    observacion: d.cumple ? null : (d.observacion ?? '').trim(),
    corrige_id: previa.id,
    motivo: d.motivo.trim(),
    dato: (d.dato ?? '').trim() || previa.dato,
  });
  avisar();
  return { ok: true };
}

export async function guardarBarista(d: {
  id: number | null;
  nombre: string;
  activo: boolean;
}): Promise<Resultado> {
  await espera();
  const nombre = d.nombre.trim().replace(/\s+/g, ' ');
  if (nombre.length < 2) return { error: 'El nombre debe tener entre 2 y 60 caracteres.' };
  if (
    tienda.baristas.some((b) => b.activo && b.id !== d.id && b.nombre.toLowerCase() === nombre.toLowerCase())
  )
    return { error: 'Ya hay un barista activo con ese nombre.' };
  if (d.id === null)
    tienda.baristas.push({
      id: ++id,
      company_id: 514,
      nombre,
      activo: true,
      creado_por: 'gerente',
      creado_en: ahora(),
      actualizado_por: null,
      actualizado_en: null,
    });
  else
    Object.assign(
      tienda.baristas.find((b) => b.id === d.id)!,
      { nombre, activo: d.activo, actualizado_en: ahora() },
    );
  avisar();
  return { ok: true };
}

export async function verComo(rol: string): Promise<Resultado> {
  await espera();
  tienda.rol = rol === 'admin' ? 'gerente' : (rol as typeof tienda.rol);
  avisar();
  return { ok: true };
}

/** Recepción con las reglas de franq_recibir y de recibirPedido (diferencias contra lo pedido, observación). */
/** Facturas ligadas en la vista de prueba (migración 125): por recepción de pedido o por compra. */
type ArchivoArnes = { ruta: string; nombre: string | null; tipo: string };
export const facturasArnes: { tipo: 'pedido' | 'compra'; id: number; archivo: ArchivoArnes }[] = [];
function ligar(tipo: 'pedido' | 'compra', id: number, archivos?: ArchivoArnes[]) {
  for (const archivo of archivos ?? []) facturasArnes.push({ tipo, id, archivo });
}
export async function agregarFactura(d: {
  tipo: 'pedido' | 'compra';
  id: number;
  facturas: ArchivoArnes[];
}): Promise<Resultado> {
  await espera();
  if (!d.facturas?.length) return { error: 'Sube la factura que entregó el proveedor: una foto o el PDF.' };
  ligar(d.tipo, d.id, d.facturas);
  avisar();
  return { ok: true };
}

export async function recibirPedido(d: {
  facturas?: ArchivoArnes[];
  pedido: string;
  recibidos: number[];
  pesados?: (number | null)[];
  observacion?: string | null;
}): Promise<Resultado> {
  await espera();
  // Migración 109: cualquier rol recibe (la cuenta de baristas con su nombre declarado).
  const q = quien();
  if (typeof q === 'string') return { error: q };
  const p = armarPedidos(
    tienda.pedidos.filter((x) => x.id === d.pedido),
    tienda.recepciones,
    { conMontos: false },
  )[0];
  if (!p) return { error: 'Ese pedido no es de esta sucursal.' };
  if (!p.recibible) return { error: 'Este pedido ya tiene su recepción registrada.' };
  const diferencias = p.lineas
    .map((l, i) => ({ nombre: l.nombre, sku: l.sku, pedido: l.cantidad, recibido: d.recibidos[i] }))
    .filter((x) => x.pedido !== x.recibido);
  if (diferencias.length && (d.observacion ?? '').trim().length < 3)
    return { error: 'Explica qué pasó con lo que llegó distinto.' };
  tienda.recepciones.push({
    ...base(q),
    id: ++id,
    pedido_id: p.id,
    folio: p.folio,
    completo: diferencias.length === 0,
    diferencias,
    observacion: (d.observacion ?? '').trim() || null,
  });
  const recepcion = id;
  const { entradas } = entradasDePedido({
    lineas: p.lineas.map((l, i) => ({
      nombre: l.nombre,
      sku: l.sku,
      recibido: d.recibidos[i],
      pesado: d.pesados?.[i] ?? null,
    })),
    equivalencias: tienda.equivalencias,
    insumos: tienda.insumos,
    presentaciones: tienda.presentaciones,
  });
  for (const e of entradas)
    tienda.entradas.push({
      ...base(q),
      id: ++id,
      dia: tienda.dia,
      insumo_id: e.insumo,
      cantidad: e.cantidad,
      cantidad_nominal: e.nominal ?? null,
      origen: 'pedido',
      recepcion_id: recepcion,
      sku: e.sku,
      proveedor: null,
      nota: null,
      anulada: false,
      corrige_id: null,
      motivo_correccion: null,
    });
  ligar('pedido', recepcion, d.facturas);
  avisar();
  return { ok: true };
}

/** Conteo con las reglas de franq_contar: todos los insumos activos, cantidades ≥ 0, un recuento corrige al vigente. */
export async function contar(d: {
  momento: MomentoConteo;
  conteos: { insumo: number; cantidad: number; contado_en?: string | null }[];
  enviado_en?: string;
}): Promise<Resultado> {
  await espera();
  const q = quien();
  if (typeof q === 'string') return { error: q };
  const activos = tienda.insumos.filter((i) => i.activo);
  const faltan = activos.filter((i) => !d.conteos.some((c) => c.insumo === i.id)).length;
  if (faltan) return { error: `Faltan ${faltan} insumos por contar.` };
  if (d.conteos.some((c) => c.cantidad < 0)) return { error: 'Las cantidades van de 0 en adelante.' };
  for (const c of d.conteos) {
    const previo = tienda.conteos
      .filter(
        (x) =>
          x.dia === tienda.dia &&
          x.momento === d.momento &&
          x.insumo_id === c.insumo &&
          !tienda.conteos.some((y) => y.corrige_id === x.id),
      )
      .at(-1);
    tienda.conteos.push({
      ...base(q),
      id: ++id,
      dia: tienda.dia,
      momento: d.momento,
      insumo_id: c.insumo,
      cantidad: c.cantidad,
      corrige_id: previo?.id ?? null,
      // Como la base (migración 126): la hora de captura si no es del futuro; si no, la de guardado.
      contado_en:
        c.contado_en && Date.parse(c.contado_en) <= Date.now() + 60_000
          ? c.contado_en
          : new Date().toISOString(),
    });
  }
  avisar();
  return { ok: true };
}

export async function sugerirInsumos(): Promise<Resultado> {
  await espera();
  if (tienda.rol === 'barista') return { error: 'Solo el gerente o el franquiciatario arman la lista.' };
  if (tienda.insumos.some((i) => i.activo)) return { error: 'La sucursal ya tiene su lista de insumos.' };
  [
    'Café Tostado En Grano White 1.5 Kg',
    'Leche Deslactosadas',
    'Leche Entera',
    'Croissant Tradicional',
  ].forEach((nombre, i) =>
    tienda.insumos.push({
      id: ++id,
      company_id: 514,
      insumo_id: null,
      nombre,
      unidad: i === 3 ? 'pza' : 'paquete',
      orden: i + 1,
      activo: true,
      origen: 'sugerido',
      creado_por: 'g',
      creado_en: ahora(),
      actualizado_por: null,
      actualizado_en: null,
    }),
  );
  avisar();
  return { ok: true };
}

export async function guardarInsumo(d: {
  id: number | null;
  nombre: string;
  unidad: string;
  orden: number | null;
  activo: boolean;
}): Promise<Resultado> {
  await espera();
  const nombre = d.nombre.trim().replace(/\s+/g, ' ');
  if (nombre.length < 2 || !d.unidad.trim())
    return { error: 'Escribe el nombre y la unidad en que se cuenta.' };
  if (
    tienda.insumos.some((i) => i.activo && i.id !== d.id && i.nombre.toLowerCase() === nombre.toLowerCase())
  )
    return { error: 'Ya hay un insumo activo con ese nombre.' };
  if (d.id === null)
    tienda.insumos.push({
      id: ++id,
      company_id: 514,
      insumo_id: null,
      nombre,
      unidad: d.unidad.trim(),
      orden: tienda.insumos.length + 1,
      activo: true,
      origen: 'manual',
      creado_por: 'g',
      creado_en: ahora(),
      actualizado_por: null,
      actualizado_en: null,
    });
  else
    Object.assign(
      tienda.insumos.find((i) => i.id === d.id)!,
      { nombre, unidad: d.unidad.trim(), activo: d.activo },
    );
  avisar();
  return { ok: true };
}

/** Arqueo ciego con las reglas de franq_arquear (recuento corrige al vigente del mismo momento). */
export async function arquear(d: {
  momento: MomentoArqueo;
  contado: number;
  observacion?: string | null;
}): Promise<Resultado> {
  await espera();
  const q = quien();
  if (typeof q === 'string') return { error: q };
  if (!(d.contado >= 0)) return { error: 'Escribe el efectivo contado (de 0 en adelante).' };
  const previo = tienda.arqueos
    .filter(
      (a) =>
        a.dia === tienda.dia && a.momento === d.momento && !tienda.arqueos.some((x) => x.corrige_id === a.id),
    )
    .at(-1);
  tienda.arqueos.push({
    ...base(q),
    id: ++id,
    dia: tienda.dia,
    momento: d.momento,
    contado: Math.round(d.contado * 100) / 100,
    observacion: (d.observacion ?? '').trim() || null,
    corrige_id: previo?.id ?? null,
  });
  avisar();
  return { ok: true };
}

export async function registrarGasto(d: {
  concepto: string;
  categoria: string;
  monto: number;
  enEfectivo: boolean;
  comprobante: boolean;
}): Promise<Resultado> {
  await espera();
  if (tienda.rol === 'barista')
    return { error: 'Solo el gerente o el franquiciatario manejan la caja chica.' };
  if (d.concepto.trim().length < 3) return { error: 'Describe el gasto.' };
  if (!(d.monto > 0)) return { error: 'Escribe el monto del gasto.' };
  tienda.gastos.push({
    ...base({ barista_id: null, nombre: tienda.perfil }),
    id: ++id,
    dia: tienda.dia,
    concepto: d.concepto.trim(),
    categoria: d.categoria,
    monto: Math.round(d.monto * 100) / 100,
    en_efectivo: d.enEfectivo,
    comprobante: d.comprobante,
    nota: null,
    anula_id: null,
  });
  avisar();
  return { ok: true };
}

export async function anularGasto(_c: number, gasto: number, motivo: string): Promise<Resultado> {
  await espera();
  if (motivo.trim().length < 3) return { error: 'Escribe por qué se anula.' };
  if (tienda.gastos.some((g) => g.anula_id === gasto)) return { error: 'Ese gasto ya está anulado.' };
  const g = tienda.gastos.find((x) => x.id === gasto)!;
  tienda.gastos.push({
    ...base({ barista_id: null, nombre: tienda.perfil }),
    id: ++id,
    dia: g.dia,
    concepto: null,
    categoria: null,
    monto: null,
    en_efectivo: g.en_efectivo,
    comprobante: false,
    nota: motivo.trim(),
    anula_id: gasto,
  });
  avisar();
  return { ok: true };
}

export async function configurarCaja(_c: number, fondo: number, tolerancia: number): Promise<Resultado> {
  await espera();
  if (!(fondo >= 0) || !(tolerancia >= 0)) return { error: 'Revisa el fondo y la tolerancia.' };
  tienda.cajaConfig = { fondo, tolerancia };
  avisar();
  return { ok: true };
}

/** Gasto fijo (franq_gasto_fijo): en el arnés solo valida; el P&L sintético no cambia. */
export async function guardarGastoFijo(d: { concepto: string; monto: number }): Promise<Resultado> {
  await espera();
  if (tienda.rol === 'barista')
    return { error: 'Solo el gerente o el franquiciatario capturan los gastos fijos.' };
  if (!(d.monto >= 0)) return { error: 'Escribe el monto (de 0 en adelante).' };
  avisar();
  return { ok: true };
}

// ── F6 · Roles por posición y mermas (reglas de la migración 92) ─────────────────────────────────────────────────
const soloGestor = (texto: string) => (tienda.rol === 'barista' ? { error: texto } : null);
const SOLO_ROLES = 'Solo el gerente o el franquiciatario arman la matriz de roles.';

export async function rolesBase(): Promise<Resultado> {
  await espera();
  const no = soloGestor(SOLO_ROLES);
  if (no) return no;
  if (!tienda.posiciones.length)
    ['Caja/Mostrador', 'Barra caliente', 'Barra fría', 'Alimentos', 'Rappi/Delivery'].forEach((nombre, i) =>
      tienda.posiciones.push({ id: ++id, company_id: 514, nombre, orden: i + 1, activo: true }),
    );
  if (!tienda.turnos.length)
    tienda.turnos.push(
      {
        id: ++id,
        company_id: 514,
        nombre: 'Matutino',
        entrada: '07:00:00',
        salida: '15:00:00',
        orden: 1,
        activo: true,
      },
      {
        id: ++id,
        company_id: 514,
        nombre: 'Vespertino',
        entrada: '15:00:00',
        salida: '22:00:00',
        orden: 2,
        activo: true,
      },
    );
  avisar();
  return { ok: true };
}

export async function guardarPosicion(d: {
  id: number | null;
  nombre: string;
  activo: boolean;
}): Promise<Resultado> {
  await espera();
  const no = soloGestor(SOLO_ROLES);
  if (no) return no;
  const nombre = d.nombre.trim().replace(/\s+/g, ' ');
  if (nombre.length < 2) return { error: 'Escribe el nombre de la posición.' };
  if (
    tienda.posiciones.some(
      (p) => p.activo && p.id !== d.id && p.nombre.toLowerCase() === nombre.toLowerCase(),
    )
  )
    return { error: 'Ya hay una posición activa con ese nombre.' };
  if (d.id === null)
    tienda.posiciones.push({
      id: ++id,
      company_id: 514,
      nombre,
      orden: tienda.posiciones.length + 1,
      activo: true,
    });
  else
    Object.assign(
      tienda.posiciones.find((p) => p.id === d.id)!,
      { nombre, activo: d.activo },
    );
  avisar();
  return { ok: true };
}

export async function guardarTurno(d: {
  id: number | null;
  nombre: string;
  entrada: string;
  salida: string;
  activo: boolean;
}): Promise<Resultado> {
  await espera();
  const no = soloGestor(SOLO_ROLES);
  if (no) return no;
  if (d.nombre.trim().length < 2 || !d.entrada || !d.salida || d.entrada === d.salida)
    return { error: 'Escribe el nombre del turno y sus horas de entrada y salida.' };
  const t = {
    nombre: d.nombre.trim(),
    entrada: `${d.entrada}:00`,
    salida: `${d.salida}:00`,
    activo: d.activo,
  };
  if (d.id === null) tienda.turnos.push({ id: ++id, company_id: 514, orden: tienda.turnos.length + 1, ...t });
  else
    Object.assign(
      tienda.turnos.find((x) => x.id === d.id)!,
      t,
    );
  avisar();
  return { ok: true };
}

const asignacionVigente = (dia: string, turno: number, posicion: number, barista: number) =>
  tienda.asignaciones.find(
    (a) =>
      a.dia === dia &&
      a.turno_id === turno &&
      a.posicion_id === posicion &&
      a.barista_id === barista &&
      !a.anulada &&
      !tienda.asignaciones.some((x) => x.corrige_id === a.id),
  );

export async function asignar(d: {
  dia: string;
  turno: number;
  posicion: number;
  barista: number;
  quitar: boolean;
}): Promise<Resultado> {
  await espera();
  const no = soloGestor(SOLO_ROLES);
  if (no) return no;
  const previa = asignacionVigente(d.dia, d.turno, d.posicion, d.barista);
  const fila = {
    company_id: 514,
    dia: d.dia,
    turno_id: d.turno,
    posicion_id: d.posicion,
    barista_id: d.barista,
    registrado_por: 'g',
    registrado_en: ahora(),
  };
  if (d.quitar) {
    if (previa) tienda.asignaciones.push({ id: ++id, ...fila, anulada: true, corrige_id: previa.id });
  } else if (!previa) tienda.asignaciones.push({ id: ++id, ...fila, anulada: false, corrige_id: null });
  avisar();
  return { ok: true };
}

export async function copiarSemana(_c: number, lunes: string): Promise<Resultado> {
  await espera();
  const no = soloGestor(SOLO_ROLES);
  if (no) return no;
  const mas = (d: string, n: number) =>
    new Date(Date.parse(`${d}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
  const vig = tienda.asignaciones.filter(
    (a) => !a.anulada && !tienda.asignaciones.some((x) => x.corrige_id === a.id),
  );
  const ocupados = new Set(vig.map((a) => a.dia));
  for (const a of vig.filter((x) => x.dia >= mas(lunes, -7) && x.dia < lunes))
    if (!ocupados.has(mas(a.dia, 7)))
      tienda.asignaciones.push({ ...a, id: ++id, dia: mas(a.dia, 7), registrado_en: ahora() });
  avisar();
  return { ok: true };
}

export async function registrarMerma(d: {
  insumo: number | null;
  cantidad: number | null;
  motivo: MotivoMerma | null;
  nota?: string | null;
  corrige?: number | null;
  anular?: boolean;
  motivoCorreccion?: string | null;
}): Promise<Resultado> {
  await espera();
  const q = quien();
  if (typeof q === 'string') return { error: q };
  const cerrado = tienda.cierres.some((c) => c.dia === tienda.dia);
  if (cerrado && tienda.rol === 'barista')
    return { error: 'Las mermas de hoy ya se cerraron; pide a la gerencia que lo registre.' };
  if (cerrado && (d.motivoCorreccion ?? '').trim().length < 3)
    return { error: 'El día ya se cerró: escribe el motivo del cambio.' };
  const comun = {
    id: ++id,
    company_id: 514,
    dia: tienda.dia,
    barista_id: q.barista_id,
    nombre: q.nombre,
    registrado_por: 'cuenta',
    registrado_en: ahora(),
    motivo_correccion: d.motivoCorreccion ?? null,
  };
  if (d.anular) {
    const o = tienda.mermas.find((m) => m.id === d.corrige);
    if (!o || tienda.mermas.some((x) => x.corrige_id === o.id))
      return { error: 'Ese registro ya no está vigente.' };
    tienda.mermas.push({ ...o, ...comun, anulada: true, corrige_id: o.id });
  } else {
    if (!d.insumo || !(Number(d.cantidad) > 0) || !d.motivo)
      return { error: 'Completa insumo, cantidad y motivo.' };
    if (d.motivo === 'otro' && (d.nota ?? '').trim().length < 3)
      return { error: 'Con «Otro», escribe qué pasó.' };
    tienda.mermas.push({
      ...comun,
      insumo_id: d.insumo,
      cantidad: Number(d.cantidad),
      motivo: d.motivo,
      nota: d.nota?.trim() || null,
      anulada: false,
      corrige_id: d.corrige ?? null,
    });
  }
  avisar();
  return { ok: true };
}

export async function cerrarMermas(_c: number, dia: string): Promise<Resultado> {
  await espera();
  const no = soloGestor('Solo el gerente o el franquiciatario cierran las mermas.');
  if (no) return no;
  if (!tienda.cierres.some((c) => c.dia === dia))
    tienda.cierres.push({
      company_id: 514,
      dia,
      nombre: tienda.perfil,
      cerrado_por: 'g',
      cerrado_en: ahora(),
    });
  avisar();
  return { ok: true };
}

export async function guardarTolerancia(_c: number, insumo: number, pct: number): Promise<Resultado> {
  await espera();
  const no = soloGestor('Solo el gerente o el franquiciatario ajustan la tolerancia.');
  if (no) return no;
  if (!(pct >= 0 && pct <= 100)) return { error: 'La tolerancia va de 0 a 100 %.' };
  tienda.tolerancias.push({
    id: ++id,
    company_id: 514,
    insumo_id: insumo,
    pct,
    registrado_por: 'g',
    registrado_en: ahora(),
  });
  avisar();
  return { ok: true };
}

/** Entrada con las reglas de franq_registrar_entrada (migración 96). */
export async function registrarEntrada(d: {
  insumo: number | null;
  cantidad: number | null;
  proveedor: string | null;
  nota?: string | null;
  corrige?: number | null;
  anular?: boolean;
  motivoCorreccion?: string | null;
}): Promise<Resultado> {
  await espera();
  const q = quien();
  if (typeof q === 'string') return { error: q };
  const comun = { ...base(q), id: ++id, dia: tienda.dia, motivo_correccion: d.motivoCorreccion ?? null };
  if (d.anular) {
    const o = tienda.entradas.find((e) => e.id === d.corrige && !e.anulada);
    if (!o || tienda.entradas.some((x) => x.corrige_id === o.id))
      return { error: 'Ese registro ya no está vigente.' };
    const especial = o.dia !== tienda.dia || o.origen === 'pedido';
    if (especial && tienda.rol === 'barista')
      return { error: 'Solo la gerencia corrige entradas de otro día o de un pedido.' };
    if (especial && (d.motivoCorreccion ?? '').trim().length < 3)
      return { error: 'Escribe el motivo de la corrección.' };
    tienda.entradas.push({ ...o, ...comun, dia: o.dia, anulada: true, corrige_id: o.id });
  } else {
    if (!tienda.insumos.some((i) => i.id === d.insumo && i.activo))
      return { error: 'Ese insumo no está en la lista de esta sucursal.' };
    if (!(Number(d.cantidad) > 0)) return { error: 'La cantidad va de más de 0 en adelante.' };
    if ((d.proveedor ?? '').trim().length < 2) return { error: 'Escribe de qué proveedor llegó.' };
    tienda.entradas.push({
      ...comun,
      insumo_id: d.insumo!,
      cantidad: Number(d.cantidad),
      origen: 'proveedor',
      recepcion_id: null,
      sku: null,
      proveedor: d.proveedor!.trim(),
      nota: d.nota?.trim() || null,
      anulada: false,
      corrige_id: d.corrige ?? null,
    });
  }
  avisar();
  return { ok: true };
}

// Grabación de videos (?franquiciatarios&grabar): el estado vive en sessionStorage de la pestaña grabada, así un
// recorrido de varias pantallas (y de varios roles) conserva lo registrado. &nuevo empieza de cero.
const PARAMS = new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search);
const GRABANDO = PARAMS.has('franquiciatarios') && PARAMS.has('grabar');
const CLAVE = 'franq-video';
/** &sucursal=532: el arnés se ve como otra sucursal de GDL (para filmar lo que recibe en Traspasos). */
export const SUCURSAL = Number(PARAMS.get('sucursal')) || 514;
if (GRABANDO && PARAMS.has('nuevo')) sessionStorage.removeItem(CLAVE);

function guardarEstado() {
  if (!GRABANDO) return;
  const { rol: _rol, sinRed: _red, presentaciones, ...resto } = tienda;
  sessionStorage.setItem(
    CLAVE,
    JSON.stringify({ ...resto, presentaciones: [...presentaciones], id, facturas: facturasArnes }),
  );
}

/** Restaura lo grabado hasta ahora; false si la pestaña empieza de cero (entonces el arnés siembra). */
export function restaurarEstado(): boolean {
  if (!GRABANDO) return false;
  const crudo = sessionStorage.getItem(CLAVE);
  if (!crudo) return false;
  const { presentaciones, id: ultimo, facturas, ...resto } = JSON.parse(crudo);
  Object.assign(tienda, resto, { presentaciones: new Map(presentaciones) });
  facturasArnes.splice(0, facturasArnes.length, ...(facturas ?? []));
  id = ultimo;
  return true;
}

/** Guarda la siembra inicial para que la siguiente pantalla la encuentre. */
export const sembrado = () => guardarEstado();

// ── Proveedores, compras y recepciones de compras (reglas de la migración 109) ───────────────────────────────────
const SOLO_COMPRAS = 'Solo el gerente o el franquiciatario hacen compras y administran proveedores.';
const esGestor = () => tienda.rol !== 'barista';
type Renglon109 = {
  insumo?: number | null;
  descripcion?: string | null;
  unidad?: string | null;
  cantidad: number;
  precio?: number | null;
  pesado?: number | null;
};
const renglones109 = (xs: Renglon109[], conPrecio: boolean) => {
  if (!xs.length) return 'La compra lleva de 1 a 100 renglones.';
  const out: Omit<FranqCompraLinea, 'id' | 'compra_id' | 'company_id'>[] = [];
  for (const [i, x] of xs.entries()) {
    if (!(Number(x.cantidad) > 0)) return 'Las cantidades van de más de 0 en adelante.';
    const ins = x.insumo ? tienda.insumos.find((y) => y.id === x.insumo && y.activo) : undefined;
    if (x.insumo && !ins) return 'Un renglón trae un insumo que no está en la lista de esta sucursal.';
    const descripcion = ins ? ins.nombre : (x.descripcion ?? '').trim();
    const unidad = ins ? ins.unidad : (x.unidad ?? '').trim();
    if (descripcion.length < 2 || !unidad) return 'Cada renglón lleva qué es y en qué unidad.';
    const precio = x.precio === null || x.precio === undefined ? null : Number(x.precio);
    if (conPrecio && (precio === null || !(precio >= 0))) return 'Cada renglón lleva su precio unitario.';
    out.push({
      orden: i + 1,
      insumo_id: ins?.id ?? null,
      descripcion,
      unidad,
      cantidad: Number(x.cantidad),
      precio,
    });
  }
  return out;
};
const entradasCompra = (
  compraId: number,
  recepcionId: number,
  q: { barista_id: number | null; nombre: string },
) => {
  for (const l of tienda.compraLineas.filter((x) => x.compra_id === compraId && x.insumo_id !== null)) {
    const r = tienda.compraRecibido.find((x) => x.recepcion_id === recepcionId && x.linea_id === l.id);
    if (!r || r.recibido <= 0) continue;
    // Peso real (migración 113): entra lo que pesó; lo recibido queda como nominal si pesó distinto.
    const pesado = r.pesado ?? null;
    tienda.entradas.push({
      ...base(q),
      id: ++id,
      dia: tienda.dia,
      insumo_id: l.insumo_id!,
      cantidad: pesado ?? r.recibido,
      cantidad_nominal: pesado !== null && pesado !== r.recibido ? r.recibido : null,
      origen: 'compra',
      recepcion_id: null,
      compra_recepcion_id: recepcionId,
      sku: null,
      proveedor: null,
      nota: null,
      anulada: false,
      corrige_id: null,
      motivo_correccion: null,
    });
  }
};

export async function guardarProveedor(d: {
  id: number | null;
  nombre: string;
  contacto?: string | null;
  telefono?: string | null;
  correo?: string | null;
  notas?: string | null;
  activo: boolean;
}): Promise<Resultado> {
  await espera();
  if (!esGestor()) return { error: SOLO_COMPRAS };
  const nombre = d.nombre.trim().replace(/\s+/g, ' ');
  if (nombre.length < 2) return { error: 'Escribe el nombre del proveedor.' };
  if (
    d.activo &&
    tienda.proveedores.some(
      (p) => p.activo && p.id !== d.id && p.nombre.toLowerCase() === nombre.toLowerCase(),
    )
  )
    return { error: 'Ya hay un proveedor activo con ese nombre.' };
  const datos = {
    nombre,
    contacto: d.contacto?.trim() || null,
    telefono: d.telefono?.trim() || null,
    correo: d.correo?.trim() || null,
    notas: d.notas?.trim() || null,
    activo: d.activo,
  };
  if (d.id === null)
    tienda.proveedores.push({
      id: ++id,
      company_id: 514,
      ...datos,
      creado_por: 'g',
      creado_en: ahora(),
      actualizado_por: null,
      actualizado_en: null,
    });
  else
    Object.assign(
      tienda.proveedores.find((p) => p.id === d.id)!,
      datos,
    );
  avisar();
  return { ok: true };
}

export async function crearCompra(d: {
  proveedor: number;
  fechaEsperada?: string | null;
  nota?: string | null;
  lineas: Renglon109[];
}): Promise<Resultado> {
  await espera();
  if (!esGestor()) return { error: SOLO_COMPRAS };
  if (!tienda.proveedores.some((p) => p.id === d.proveedor && p.activo))
    return { error: 'Elige un proveedor activo de esta sucursal.' };
  const r = renglones109(d.lineas, true);
  if (typeof r === 'string') return { error: r };
  const c = {
    id: ++id,
    company_id: 514,
    proveedor_id: d.proveedor,
    sin_solicitud: false,
    fecha_esperada: d.fechaEsperada || null,
    nota: d.nota?.trim() || null,
    barista_id: null,
    nombre: tienda.perfil,
    registrado_por: 'g',
    registrado_en: ahora(),
  };
  tienda.compras.push(c);
  for (const l of r) tienda.compraLineas.push({ ...l, id: ++id, compra_id: c.id, company_id: 514 });
  avisar();
  return { ok: true };
}

export async function cancelarCompra(_c: number, compra: number, motivo: string): Promise<Resultado> {
  await espera();
  if (!esGestor()) return { error: SOLO_COMPRAS };
  if (tienda.compraRecepciones.some((r) => r.compra_id === compra))
    return { error: 'Esa compra ya se recibió; no se cancela.' };
  if (motivo.trim().length < 3) return { error: 'Escribe el motivo de la cancelación.' };
  if (!tienda.compraCancelaciones.some((k) => k.compra_id === compra))
    tienda.compraCancelaciones.push({
      compra_id: compra,
      company_id: 514,
      motivo: motivo.trim(),
      nombre: tienda.perfil,
      registrado_por: 'g',
      registrado_en: ahora(),
    });
  avisar();
  return { ok: true };
}

export async function precioCompra(_c: number, linea: number, precio: number): Promise<Resultado> {
  await espera();
  if (!esGestor()) return { error: SOLO_COMPRAS };
  if (!(precio >= 0)) return { error: 'Escribe un precio válido.' };
  tienda.compraPrecios.push({
    id: ++id,
    linea_id: linea,
    company_id: 514,
    precio,
    nombre: tienda.perfil,
    registrado_por: 'g',
    registrado_en: ahora(),
  });
  avisar();
  return { ok: true };
}

export async function recibirCompra(d: {
  facturas?: ArchivoArnes[];
  compra: number;
  recibido: { linea: number; recibido: number; pesado?: number | null }[];
  observacion?: string | null;
}): Promise<Resultado> {
  await espera();
  const q = quien();
  if (typeof q === 'string') return { error: q };
  if (tienda.compraCancelaciones.some((k) => k.compra_id === d.compra))
    return { error: 'Esa compra se canceló.' };
  if (tienda.compraRecepciones.some((r) => r.compra_id === d.compra))
    return { error: 'Esta compra ya tiene su recepción registrada.' };
  const lineas = tienda.compraLineas.filter((l) => l.compra_id === d.compra);
  const rec = lineas.map((l) => d.recibido.find((x) => x.linea === l.id)?.recibido);
  if (rec.some((x) => x === undefined || !(x >= 0)))
    return { error: 'Escribe lo que llegó de cada renglón (0 si no llegó).' };
  const dif = lineas.some((l, i) => rec[i] !== l.cantidad);
  if (dif && (d.observacion ?? '').trim().length < 3)
    return { error: 'Explica qué pasó con lo que llegó distinto.' };
  const r = {
    id: ++id,
    compra_id: d.compra,
    company_id: 514,
    completo: !dif,
    observacion: dif ? d.observacion!.trim() : null,
    barista_id: q.barista_id,
    nombre: q.nombre,
    registrado_por: 'cuenta',
    registrado_en: ahora(),
  };
  tienda.compraRecepciones.push(r);
  ligar('compra', d.compra, d.facturas);
  lineas.forEach((l, i) =>
    tienda.compraRecibido.push({
      recepcion_id: r.id,
      linea_id: l.id,
      company_id: 514,
      recibido: rec[i]!,
      pesado: d.recibido.find((x) => x.linea === l.id)?.pesado ?? null,
    }),
  );
  entradasCompra(d.compra, r.id, q);
  avisar();
  return { ok: true };
}

export async function entradaDirecta(d: {
  facturas?: ArchivoArnes[];
  proveedor: number;
  lineas: Renglon109[];
  nota?: string | null;
}): Promise<Resultado> {
  await espera();
  const q = quien();
  if (typeof q === 'string') return { error: q };
  if (!tienda.proveedores.some((p) => p.id === d.proveedor && p.activo))
    return { error: 'Elige el proveedor que lo trajo.' };
  const r = renglones109(d.lineas, false);
  if (typeof r === 'string') return { error: r };
  const c = {
    id: ++id,
    company_id: 514,
    proveedor_id: d.proveedor,
    sin_solicitud: true,
    fecha_esperada: null,
    nota: d.nota?.trim() || null,
    barista_id: q.barista_id,
    nombre: q.nombre,
    registrado_por: 'cuenta',
    registrado_en: ahora(),
  };
  tienda.compras.push(c);
  ligar('compra', c.id, d.facturas);
  for (const l of r)
    tienda.compraLineas.push({
      ...l,
      precio: tienda.rol === 'barista' ? null : l.precio,
      id: ++id,
      compra_id: c.id,
      company_id: 514,
    });
  const rec = {
    id: ++id,
    compra_id: c.id,
    company_id: 514,
    completo: true,
    observacion: 'Llegó sin solicitud',
    barista_id: q.barista_id,
    nombre: q.nombre,
    registrado_por: 'cuenta',
    registrado_en: ahora(),
  };
  tienda.compraRecepciones.push(rec);
  for (const l of tienda.compraLineas.filter((x) => x.compra_id === c.id))
    tienda.compraRecibido.push({
      recepcion_id: rec.id,
      linea_id: l.id,
      company_id: 514,
      recibido: l.cantidad,
      pesado: d.lineas[l.orden - 1]?.pesado ?? null,
    });
  entradasCompra(c.id, rec.id, q);
  avisar();
  return { ok: true };
}

// ── Costo por unidad de conteo (migración 111) ───────────────────────────────────────────────────────────────────
export const costosInsumo = new Map<number, number>();
export async function guardarCostoInsumo(_c: number, insumo: number, costo: number): Promise<Resultado> {
  await espera();
  if (tienda.rol === 'barista') return { error: 'Solo el gerente o el franquiciatario capturan costos.' };
  if (!(costo >= 0)) return { error: 'Escribe un costo válido.' };
  costosInsumo.set(insumo, costo);
  avisar();
  return { ok: true };
}

// ── Traspasos entre sucursales (reglas de la migración 133). La sucursal del arnés es Essentia (514). ─────────────
const DESTINOS_GDL = [384, 457, 459, 477, 513, 514, 515, 518, 532, 567, 631].filter((x) => x !== SUCURSAL);
const SOLO_TRASPASOS = 'Solo el gerente o el franquiciatario envían traspasos.';
const entradaTraspaso = (
  q: { barista_id: number | null; nombre: string },
  traspaso: number,
  insumo: number,
  cantidad: number,
  nota: string | null,
) =>
  tienda.entradas.push({
    ...base(q),
    id: ++id,
    dia: tienda.dia,
    insumo_id: insumo,
    cantidad,
    origen: 'traspaso',
    traspaso_id: traspaso,
    recepcion_id: null,
    compra_recepcion_id: null,
    sku: null,
    proveedor: null,
    nota,
    anulada: false,
    corrige_id: null,
    motivo_correccion: null,
  });

export async function enviarTraspaso(d: {
  companyId: number;
  destino: number;
  lineas: { insumo: number; cantidad: number; destino?: number | null }[];
  nota?: string | null;
  idempotencia: string;
}): Promise<Resultado> {
  await espera();
  if (!esGestor()) return { error: SOLO_TRASPASOS };
  if (!DESTINOS_GDL.includes(Number(d.destino)))
    return { error: 'Solo se traspasa entre sucursales de Guadalajara.' };
  if (tienda.traspasos.some((t) => t.idempotencia === d.idempotencia)) return { ok: true };
  if (!d.lineas.length) return { error: 'Agrega de 1 a 100 artículos.' };
  const vistos = new Set<number>();
  for (const l of d.lineas) {
    const ins = tienda.insumos.find((x) => x.id === l.insumo && x.activo);
    if (!ins) return { error: 'Ese artículo no está en la lista de esta sucursal.' };
    if (vistos.has(ins.id)) return { error: `«${ins.nombre}» viene dos veces; júntalo en un renglón.` };
    vistos.add(ins.id);
    if (!(l.cantidad > 0)) return { error: `La cantidad de «${ins.nombre}» va de más de 0 en adelante.` };
  }
  const q = { barista_id: null, nombre: tienda.perfil };
  const t: FranqTraspaso = {
    ...base(q),
    id: ++id,
    destino_id: Number(d.destino),
    dia: tienda.dia,
    nota: (d.nota ?? '').trim() || null,
    idempotencia: d.idempotencia,
  };
  tienda.traspasos.push(t);
  d.lineas.forEach((l, i) => {
    const ins = tienda.insumos.find((x) => x.id === l.insumo)!;
    const linea: FranqTraspasoLinea = {
      id: ++id,
      traspaso_id: t.id,
      company_id: SUCURSAL,
      destino_id: t.destino_id,
      orden: i + 1,
      insumo_id: ins.id,
      insumo_destino_id: 90000 + ins.id,
      nombre: ins.nombre,
      unidad: ins.unidad,
      nombre_destino: ins.nombre,
      unidad_destino: ins.unidad,
      cantidad: l.cantidad,
      factor: 1,
      cantidad_destino: l.cantidad,
      alta_destino: i % 2 === 1,
      registrado_en: t.registrado_en,
    };
    tienda.traspasoLineas.push(linea);
    const costo = costosInsumo.get(ins.id) ?? null;
    tienda.traspasoCostos.push({
      linea_id: linea.id,
      company_id: SUCURSAL,
      destino_id: t.destino_id,
      costo_unitario: costo,
      fuente: costo === null ? 'sin-costo' : 'sucursal',
    });
  });
  avisar();
  return { ok: true };
}

export async function recibirTraspaso(d: {
  companyId: number;
  traspaso: number;
  recibido: { linea: number; recibido: number }[];
  observacion?: string | null;
}): Promise<Resultado> {
  await espera();
  const q = quien();
  if (typeof q === 'string') return { error: q };
  const t = tienda.traspasos.find((x) => x.id === d.traspaso);
  if (!t || t.destino_id !== SUCURSAL) return { error: 'Ese traspaso no es para esta sucursal.' };
  if (tienda.traspasoCancelaciones.some((x) => x.traspaso_id === t.id))
    return { error: 'Ese traspaso se canceló.' };
  if (tienda.traspasoRecepciones.some((x) => x.traspaso_id === t.id))
    return { error: 'Este traspaso ya se recibió.' };
  const lineas = tienda.traspasoLineas.filter((l) => l.traspaso_id === t.id);
  let dif = false;
  for (const l of lineas) {
    const r = d.recibido.find((x) => x.linea === l.id)?.recibido;
    if (r === undefined || !(r >= 0))
      return { error: 'Escribe lo que llegó de cada renglón (0 si no llegó).' };
    if (r > l.cantidad_destino)
      return {
        error: `De «${l.nombre_destino}» llegó más de lo que se envió (${l.cantidad_destino}). Revisa la cantidad.`,
      };
    if (r !== l.cantidad_destino) dif = true;
  }
  if (dif && (d.observacion ?? '').trim().length < 3)
    return { error: 'Explica qué pasó con lo que llegó distinto.' };
  const rec: FranqTraspasoRecepcion = {
    ...base(q),
    id: ++id,
    company_id: t.company_id,
    traspaso_id: t.id,
    destino_id: SUCURSAL,
    completo: !dif,
    observacion: dif ? (d.observacion ?? '').trim() : null,
  };
  tienda.traspasoRecepciones.push(rec);
  for (const l of lineas) {
    const r = d.recibido.find((x) => x.linea === l.id)!.recibido;
    tienda.traspasoRecibido.push({
      recepcion_id: rec.id,
      linea_id: l.id,
      company_id: t.company_id,
      destino_id: SUCURSAL,
      recibido: r,
    });
    if (r > 0) entradaTraspaso(q, t.id, l.insumo_destino_id, r, null);
  }
  avisar();
  return { ok: true };
}

export async function cancelarTraspaso(_c: number, traspaso: number, motivo: string): Promise<Resultado> {
  await espera();
  if (!esGestor()) return { error: SOLO_TRASPASOS };
  const t = tienda.traspasos.find((x) => x.id === traspaso && x.company_id === SUCURSAL);
  if (!t) return { error: 'Ese traspaso no lo envió esta sucursal.' };
  if (tienda.traspasoRecepciones.some((x) => x.traspaso_id === t.id))
    return { error: 'Ese traspaso ya se recibió; no se cancela.' };
  if (tienda.traspasoCancelaciones.some((x) => x.traspaso_id === t.id))
    return { error: 'Ese traspaso ya estaba cancelado.' };
  if (motivo.trim().length < 3) return { error: 'Escribe por qué se cancela.' };
  const q = { barista_id: null, nombre: tienda.perfil };
  tienda.traspasoCancelaciones.push({
    traspaso_id: t.id,
    company_id: SUCURSAL,
    destino_id: t.destino_id,
    motivo: motivo.trim(),
    nombre: q.nombre,
    registrado_por: 'cuenta',
    registrado_en: ahora(),
  });
  for (const l of tienda.traspasoLineas.filter((x) => x.traspaso_id === t.id))
    entradaTraspaso(q, t.id, l.insumo_id, l.cantidad, 'Traspaso cancelado');
  avisar();
  return { ok: true };
}

export async function resolverTraspaso(
  _c: number,
  linea: number,
  resultado: 'regreso' | 'perdida',
  nota?: string | null,
): Promise<Resultado> {
  await espera();
  if (!esGestor()) return { error: 'Solo el gerente o el franquiciatario resuelven diferencias.' };
  const l = tienda.traspasoLineas.find((x) => x.id === linea && x.company_id === SUCURSAL);
  if (!l) return { error: 'Ese renglón no lo envió esta sucursal.' };
  const r = tienda.traspasoRecibido.find((x) => x.linea_id === linea);
  if (!r) return { error: 'Ese traspaso aún no se recibe.' };
  if (tienda.traspasoResoluciones.some((x) => x.linea_id === linea))
    return { error: 'Esa diferencia ya se resolvió.' };
  const transito = (l.cantidad_destino - r.recibido) / l.factor;
  if (transito <= 0) return { error: 'Ese renglón llegó completo.' };
  const q = { barista_id: null, nombre: tienda.perfil };
  tienda.traspasoResoluciones.push({
    linea_id: linea,
    company_id: SUCURSAL,
    destino_id: l.destino_id,
    resultado,
    cantidad: transito,
    nota: (nota ?? '').trim() || null,
    nombre: q.nombre,
    registrado_por: 'cuenta',
    registrado_en: ahora(),
  });
  if (resultado === 'regreso')
    entradaTraspaso(q, l.traspaso_id, l.insumo_id, transito, 'Regresó de un traspaso');
  avisar();
  return { ok: true };
}
