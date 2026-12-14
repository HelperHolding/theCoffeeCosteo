import type { LibroRh, Persona, SucursalPlantilla } from './tipos';

/**
 * Cálculos puros del tablero RH. Se recalcula todo desde Contador base, Plantilla, Inputs y P.E. (D4): nunca se leen
 * las celdas del Dashboard ni de Rotación del Sheet, así sus errores de fórmula (§3 #1–#6) no llegan aquí.
 * Fechas ISO (AAAA-MM-DD); meses «AAAA-MM».
 */

const DIA = 864e5;
const ms = (iso: string) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10));
export const dias = (desde: string, hasta: string) => Math.round((ms(hasta) - ms(desde)) / DIA);
export const mesDe = (iso: string) => iso.slice(0, 7);

/** Los `n` meses que terminan en `mes` (incluido), del más viejo al más nuevo. */
export function mesesHasta(mes: string, n: number): string[] {
  const [a, m] = mes.split('-').map(Number);
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(Date.UTC(a, m - 1 - (n - 1 - i), 1));
    return d.toISOString().slice(0, 7);
  });
}

export function mediana(valores: number[]): number | null {
  if (!valores.length) return null;
  const v = [...valores].sort((a, b) => a - b);
  const k = Math.floor(v.length / 2);
  return v.length % 2 ? v[k] : (v[k - 1] + v[k]) / 2;
}

const cociente = (a: number, b: number) => (b > 0 ? a / b : null);

/** Recorta el libro a una sucursal (null = todas). La plantilla y el presupuesto siguen a la misma sucursal. */
export function filtrar(libro: LibroRh, sucursal: string | null): LibroRh {
  if (!sucursal) return libro;
  return {
    ...libro,
    personas: libro.personas.filter((p) => p.sucursal === sucursal),
    plantilla: libro.plantilla.filter((p) => p.sucursal === sucursal),
    presupuesto: libro.presupuesto
      ? Object.fromEntries(Object.entries(libro.presupuesto).filter(([s]) => s === sucursal))
      : null,
    ventas: libro.ventas
      ? Object.fromEntries(Object.entries(libro.ventas).filter(([s]) => s === sucursal))
      : null,
    problemas: libro.problemas.filter((p) => p.sucursal === sucursal),
  };
}

const activos = (personas: Persona[]) => personas.filter((p) => p.estatus === 'activo');
const autorizadosDe = (plantilla: SucursalPlantilla[]) => plantilla.reduce((s, p) => s + p.autorizados, 0);

export type EstadoCobertura = 'completa' | 'falta' | 'sobra';
export interface FilaCobertura {
  sucursal: string;
  autorizados: number;
  activos: number;
  vacantes: number;
  sobra: number;
  cobertura: number | null;
  estado: EstadoCobertura;
}

/** Activos contra autorizados por sucursal, en el orden de la Plantilla. */
export function cobertura(libro: LibroRh): FilaCobertura[] {
  return libro.plantilla.map(({ sucursal, autorizados }) => {
    const n = libro.personas.filter((p) => p.sucursal === sucursal && p.estatus === 'activo').length;
    return {
      sucursal,
      autorizados,
      activos: n,
      vacantes: Math.max(0, autorizados - n),
      sobra: Math.max(0, n - autorizados),
      cobertura: cociente(n, autorizados),
      estado: n < autorizados ? 'falta' : n > autorizados ? 'sobra' : 'completa',
    };
  });
}

/** Altas (por fecha de ingreso) y bajas (por fecha de baja) de cada mes. Las bajas sin fecha no caen en ningún mes. */
export function altasBajas(personas: Persona[], meses: string[]) {
  return meses.map((mes) => {
    const altas = personas.filter((p) => p.ingreso && mesDe(p.ingreso) === mes).length;
    const bajas = personas.filter((p) => p.estatus === 'baja' && p.baja && mesDe(p.baja) === mes).length;
    return { mes, altas, bajas, neto: altas - bajas };
  });
}

const bajasEntre = (personas: Persona[], desde: string, hasta: string) =>
  personas.filter((p) => p.estatus === 'baja' && p.baja && mesDe(p.baja) >= desde && mesDe(p.baja) <= hasta)
    .length;

/** Rotación de un rango de meses: bajas del rango ÷ plantilla autorizada (la calculada, no el 43/47 fijo del Sheet). */
export function rotacion(libro: LibroRh, desde: string, hasta: string) {
  const bajas = bajasEntre(libro.personas, desde, hasta);
  return {
    bajas,
    autorizados: autorizadosDe(libro.plantilla),
    tasa: cociente(bajas, autorizadosDe(libro.plantilla)),
  };
}

/** Mapa de calor: rotación mensual por sucursal (bajas del mes ÷ autorizados de la sucursal). */
export function rotacionMensual(libro: LibroRh, meses: string[]) {
  return libro.plantilla.map(({ sucursal, autorizados }) => {
    const propias = libro.personas.filter((p) => p.sucursal === sucursal);
    return {
      sucursal,
      celdas: meses.map((mes) => {
        const bajas = bajasEntre(propias, mes, mes);
        return { mes, bajas, tasa: cociente(bajas, autorizados) };
      }),
    };
  });
}

/** Trimestre del mes («2026-05» → ene–mar = Q1…): primer y último mes. */
export function trimestre(mes: string) {
  const [a, m] = mes.split('-').map(Number);
  const q = Math.floor((m - 1) / 3);
  const p = (n: number) => `${a}-${String(n).padStart(2, '0')}`;
  return { q: q + 1, desde: p(q * 3 + 1), hasta: p(q * 3 + 3) };
}

export const TRAMOS = [
  { clave: '<1m', etiqueta: 'Menos de 1 mes', hasta: 30 },
  { clave: '1-3m', etiqueta: '1 a 3 meses', hasta: 91 },
  { clave: '3-6m', etiqueta: '3 a 6 meses', hasta: 182 },
  { clave: '6-12m', etiqueta: '6 a 12 meses', hasta: 365 },
  { clave: '>12m', etiqueta: 'Más de 1 año', hasta: Infinity },
] as const;

/** Antigüedad de los activos a `hoy`: mediana en días y conteo por tramo. Activos sin fecha de ingreso no cuentan. */
export function antiguedadActivos(personas: Persona[], hoy: string) {
  const d = activos(personas)
    .filter((p) => p.ingreso && p.ingreso <= hoy)
    .map((p) => dias(p.ingreso!, hoy));
  const tramos = TRAMOS.map((t, i) => ({
    ...t,
    personas: d.filter((x) => x < t.hasta && (i === 0 || x >= TRAMOS[i - 1].hasta)).length,
  }));
  return { mediana: mediana(d), conFecha: d.length, tramos };
}

/** Antigüedad al irse (bajas con ambas fechas y coherentes): mediana y cuántas en los primeros 30 y 90 días. */
export function antiguedadAlIrse(personas: Persona[]) {
  const d = personas
    .filter((p) => p.estatus === 'baja' && p.ingreso && p.baja && p.baja >= p.ingreso)
    .map((p) => dias(p.ingreso!, p.baja!));
  return {
    mediana: mediana(d),
    n: d.length,
    primerMes: d.filter((x) => x <= 30).length,
    primeros90: d.filter((x) => x <= 90).length,
  };
}

export const HITOS = [30, 60, 90, 180, 365] as const;

/**
 * Curva de permanencia (Kaplan–Meier): % que sigue activo a los N días de entrar. Las bajas son eventos; los activos
 * cuentan como censurados a `hoy`. Filas con fechas faltantes o incoherentes quedan fuera (van a Calidad de captura).
 * `puntos` es la curva escalonada hasta `limite` días; en un hito sin nadie en riesgo, el valor es null.
 */
export function permanencia(personas: Persona[], hoy: string, limite = 365) {
  const obs = personas.flatMap((p) => {
    if (!p.ingreso || p.ingreso > hoy) return [];
    if (p.estatus === 'baja') {
      if (!p.baja || p.baja < p.ingreso) return [];
      return [{ t: dias(p.ingreso, p.baja), evento: true }];
    }
    return [{ t: dias(p.ingreso, hoy), evento: false }];
  });
  const tiempos = [...new Set(obs.filter((o) => o.evento).map((o) => o.t))].sort((a, b) => a - b);
  let s = 1;
  const pasos: { dia: number; valor: number; enRiesgo: number }[] = [];
  for (const t of tiempos) {
    const enRiesgo = obs.filter((o) => o.t >= t).length;
    const eventos = obs.filter((o) => o.evento && o.t === t).length;
    if (!enRiesgo) break;
    s *= 1 - eventos / enRiesgo;
    pasos.push({ dia: t, valor: s, enRiesgo });
  }
  const en = (dia: number) => {
    if (!obs.some((o) => o.t >= dia)) return null;
    let v = 1;
    for (const p of pasos) if (p.dia <= dia) v = p.valor;
    return v;
  };
  return {
    n: obs.length,
    hitos: HITOS.map((dia) => ({ dia, valor: en(dia) })),
    puntos: [
      { dia: 0, valor: 1 },
      ...pasos.filter((p) => p.dia <= limite).map(({ dia, valor }) => ({ dia, valor })),
    ],
    /** Último día con alguien en riesgo (la curva no se dibuja más allá). */
    seguimiento: Math.min(limite, Math.max(0, ...obs.map((o) => o.t))),
  };
}

/**
 * Nómina estimada: sueldo del puesto (Inputs) de cada activo, como la columna H del Contador base. Los activos con un
 * puesto sin sueldo en Inputs no suman (se cuentan aparte). Presupuesto: suma del P.E. de las sucursales visibles.
 */
export function nomina(libro: LibroRh) {
  const act = activos(libro.personas);
  const conSueldo = act.filter((p) => p.puesto in libro.sueldos);
  const estimada = conSueldo.reduce((s, p) => s + libro.sueldos[p.puesto], 0);
  const presupuesto = libro.presupuesto ? Object.values(libro.presupuesto).reduce((s, v) => s + v, 0) : null;
  const sinPresupuesto = libro.presupuesto
    ? libro.plantilla.filter((p) => !(p.sucursal in libro.presupuesto!)).map((p) => p.sucursal)
    : libro.plantilla.map((p) => p.sucursal);
  return {
    estimada,
    sinSueldo: act.length - conSueldo.length,
    presupuesto,
    diferencia: presupuesto === null ? null : presupuesto - estimada,
    sinPresupuesto,
  };
}

// ———————————————————————————————————————————— F3

/** Días promedio de un mes, para pasar el sueldo mensual de Inputs a sueldo diario. */
export const DIAS_MES = 30.4;

export interface FilaPuesto {
  puesto: string;
  turno: Persona['turno'];
  activos: number;
  /** Bajas con fecha dentro de la ventana de 12 meses. */
  bajas: number;
  /** Bajas ÷ activos de hoy (null sin activos): cuántas veces se renovó el puesto en el año. */
  tasa: number | null;
  /** De esas bajas, cuántas se fueron en sus primeros 90 días (las que tienen ambas fechas). */
  tempranas: number;
  /** Mediana de días trabajados de esas bajas. */
  medianaAlIrse: number | null;
}

/** Panel 6: rotación por puesto y turno en los 12 meses que terminan en `mes`. */
export function rotacionPorPuesto(personas: Persona[], meses: string[]): FilaPuesto[] {
  const [desde, hasta] = [meses[0], meses.at(-1)!];
  const grupos = new Map<string, Persona[]>();
  for (const p of personas) {
    const k = `${p.puesto}|${p.turno ?? ''}`;
    grupos.set(k, [...(grupos.get(k) ?? []), p]);
  }
  return [...grupos.values()]
    .map((g) => {
      const n = activos(g).length;
      const bajas = g.filter(
        (p) => p.estatus === 'baja' && p.baja && mesDe(p.baja) >= desde && mesDe(p.baja) <= hasta,
      );
      const duraron = bajas
        .filter((p) => p.ingreso && p.baja! >= p.ingreso)
        .map((p) => dias(p.ingreso!, p.baja!));
      return {
        puesto: g[0].puesto,
        turno: g[0].turno,
        activos: n,
        bajas: bajas.length,
        tasa: cociente(bajas.length, n),
        tempranas: duraron.filter((d) => d <= 90).length,
        medianaAlIrse: mediana(duraron),
      };
    })
    .filter((f) => f.activos > 0 || f.bajas > 0)
    .sort((a, b) => b.bajas - a.bajas || b.activos - a.activos || a.puesto.localeCompare(b.puesto));
}

/** «incompleta»: no pasa el presupuesto, pero hay activos sin sueldo en Inputs, así que no se puede afirmar que esté dentro. */
export type EstadoNomina = 'dentro' | 'excede' | 'incompleta' | 'sin-presupuesto';
export interface FilaNomina {
  sucursal: string;
  activos: number;
  /** Suma del sueldo de Inputs de sus activos (los puestos sin sueldo no suman). */
  nomina: number;
  sinSueldo: number;
  presupuesto: number | null;
  /** Presupuesto − nómina: positivo = sobra presupuesto. */
  diferencia: number | null;
  ventas: number | null;
  /** Nómina ÷ venta estimada del P.E. (% de mano de obra). */
  labor: number | null;
  /** Presupuesto ÷ venta: el % de mano de obra con el que se armó el P.E. */
  laborPresupuesto: number | null;
  estado: EstadoNomina;
}

/** Panel 7: nómina estimada contra el presupuesto del P.E., por sucursal, en el orden de la Plantilla. */
export function nominaPorSucursal(libro: LibroRh): FilaNomina[] {
  return libro.plantilla.map(({ sucursal }) => {
    const act = activos(libro.personas.filter((p) => p.sucursal === sucursal));
    const conSueldo = act.filter((p) => p.puesto in libro.sueldos);
    const nomina = conSueldo.reduce((s, p) => s + libro.sueldos[p.puesto], 0);
    const presupuesto = libro.presupuesto?.[sucursal] ?? null;
    const ventas = libro.ventas?.[sucursal] ?? null;
    return {
      sucursal,
      activos: act.length,
      nomina,
      sinSueldo: act.length - conSueldo.length,
      presupuesto,
      diferencia: presupuesto === null ? null : presupuesto - nomina,
      ventas,
      labor: ventas === null ? null : cociente(nomina, ventas),
      laborPresupuesto: ventas === null || presupuesto === null ? null : cociente(presupuesto, ventas),
      estado:
        presupuesto === null
          ? 'sin-presupuesto'
          : nomina > presupuesto
            ? 'excede'
            : act.length > conSueldo.length
              ? 'incompleta'
              : 'dentro',
    };
  });
}

export interface Reemplazo {
  /** Fila del Sheet de la baja (sin nombre, D9). */
  fila: number;
  sucursal: string;
  puesto: string;
  baja: string;
  /** Fecha de ingreso de quien la cubrió; null si sigue abierta. */
  cubierta: string | null;
  /** Días sin cubrir (hasta `hoy` si sigue abierta). */
  dias: number;
  /** Días × sueldo diario del puesto; null si el puesto no tiene sueldo en Inputs. */
  costo: number | null;
  /** false si la sucursal tenía gente de más y la baja no dejó hueco (0 días). */
  vacante: boolean;
}

/**
 * Panel 8: costo estimado de la rotación = días sin cubrir × sueldo diario del puesto (Inputs ÷ 30.4), como lo propone
 * el análisis (§5 #8). Modelo de plantilla por sucursal, día por día (bajas antes que altas el mismo día):
 * - Una baja abre una vacante solo si la sucursal queda por DEBAJO de su plantilla autorizada; si tenía gente de más
 *   (alguien entró antes de que el otro se fuera), se cubre el mismo día.
 * - Cada alta cubre la vacante abierta más antigua de su sucursal; si no hay, suma a la plantilla.
 * - Quien no tiene fecha de ingreso cuenta desde el inicio. Las vacantes que siguen abiertas cuentan hasta hoy.
 * No distingue puesto: el reemplazo de un barista puede entrar como medio turno. Usa la plantilla autorizada de hoy.
 * Se dejan fuera las filas incoherentes (baja sin fecha, baja antes del ingreso), como en permanencia: ya salen en
 * Calidad de captura y contarlas movería la plantilla sin que nadie haya entrado o salido.
 */
export function costoRotacion(libro: LibroRh, meses: string[], hoy: string) {
  const [desde, hasta] = [meses[0], meses.at(-1)!];
  const todos: Reemplazo[] = [];
  for (const { sucursal, autorizados } of libro.plantilla) {
    const propias = libro.personas.filter(
      (p) =>
        p.sucursal === sucursal &&
        !(p.estatus === 'baja' && (!p.baja || (p.ingreso !== null && p.baja < p.ingreso))),
    );
    type Evento = { fecha: string; tipo: 0 | 1; p: Persona };
    const eventos: Evento[] = [
      ...propias
        .filter((p) => p.estatus === 'baja' && p.baja && p.baja <= hoy)
        .map((p) => ({ fecha: p.baja!, tipo: 0 as const, p })),
      ...propias
        .filter((p) => p.ingreso && p.ingreso <= hoy)
        .map((p) => ({ fecha: p.ingreso!, tipo: 1 as const, p })),
    ].sort((x, y) => x.fecha.localeCompare(y.fecha) || x.tipo - y.tipo || x.p.fila - y.p.fila);
    let plantilla = propias.filter((p) => !p.ingreso).length;
    const abiertas: Reemplazo[] = [];
    for (const e of eventos) {
      if (e.tipo === 1) {
        const v = abiertas.shift();
        if (v) {
          v.cubierta = e.fecha;
          v.dias = dias(v.baja, e.fecha);
        }
        plantilla++;
        continue;
      }
      plantilla--;
      const r: Reemplazo = {
        fila: e.p.fila,
        sucursal,
        puesto: e.p.puesto,
        baja: e.fecha,
        cubierta: null,
        dias: 0,
        costo: null,
        vacante: true,
      };
      if (plantilla >= autorizados) {
        r.cubierta = e.fecha;
        r.vacante = false;
      } else abiertas.push(r);
      todos.push(r);
    }
    for (const v of abiertas) v.dias = dias(v.baja, hoy);
  }
  for (const r of todos) {
    const sueldo = libro.sueldos[r.puesto];
    r.costo = sueldo ? Math.round((r.dias * sueldo) / DIAS_MES) : null;
  }
  todos.sort((x, y) => x.baja.localeCompare(y.baja) || x.fila - y.fila);
  const enVentana = todos.filter((r) => mesDe(r.baja) >= desde && mesDe(r.baja) <= hasta);
  // El tiempo para cubrir solo mide las bajas que sí dejaron hueco (las de plantilla de más son 0 por definición).
  const cubiertas = enVentana.filter((r) => r.vacante && r.cubierta);
  return {
    reemplazos: enVentana,
    porMes: meses.map((mes) => {
      const del = enVentana.filter((r) => mesDe(r.baja) === mes);
      return { mes, bajas: del.length, costo: del.reduce((s, r) => s + (r.costo ?? 0), 0) };
    }),
    total: enVentana.reduce((s, r) => s + (r.costo ?? 0), 0),
    medianaCubrir: mediana(cubiertas.map((r) => r.dias)),
    abiertas: enVentana.filter((r) => !r.cubierta).length,
    sinSueldo: enVentana.filter((r) => r.costo === null).length,
  };
}

/** Todo lo que pinta el tablero para una sucursal (o todas) y un mes de referencia. */
export function resumen(libro: LibroRh, { hoy, mes }: { hoy: string; mes: string }) {
  const filas = cobertura(libro);
  const autorizados = filas.reduce((s, f) => s + f.autorizados, 0);
  const nActivos = filas.reduce((s, f) => s + f.activos, 0);
  const meses = mesesHasta(mes, 12);
  const q = trimestre(mes);
  return {
    activos: nActivos,
    autorizados,
    cobertura: cociente(nActivos, autorizados),
    vacantes: filas.reduce((s, f) => s + f.vacantes, 0),
    sobra: filas.reduce((s, f) => s + f.sobra, 0),
    filas,
    rotacionMes: rotacion(libro, mes, mes),
    rotacionTrimestre: { ...rotacion(libro, q.desde, mes), q: q.q },
    rotacionAnio: rotacion(libro, `${mes.slice(0, 4)}-01`, mes),
    meses,
    altasBajas: altasBajas(libro.personas, meses),
    calor: rotacionMensual(libro, meses),
    antiguedad: antiguedadActivos(libro.personas, hoy),
    alIrse: antiguedadAlIrse(libro.personas),
    permanencia: permanencia(libro.personas, hoy),
    nomina: nomina(libro),
    porPuesto: rotacionPorPuesto(libro.personas, meses),
    nominaSucursal: nominaPorSucursal(libro),
    costo: costoRotacion(libro, meses, hoy),
    problemas: libro.problemas.length,
  };
}
export type ResumenRh = ReturnType<typeof resumen>;
