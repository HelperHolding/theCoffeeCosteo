'use client';
import { useEffect, useMemo, useState } from 'react';
import { CalendarClock, FlaskConical, Hourglass, RefreshCcw, UserMinus, Users, Wallet } from 'lucide-react';
import { Kpi } from '@/components/portal/piezas';
import { TarjetaBi } from '@/components/bi/tarjeta-bi';
import { numero, porcentaje } from '@/components/sucursales/formato';
import { filtrar, mesDe, mesesHasta, resumen } from '@/lib/rh/calculos';
import { titulo } from '@/lib/rh/normalizar';
import type { LibroRh } from '@/lib/rh/tipos';
import { AltasBajas, Antiguedad, Cobertura, MapaCalor, Permanencia, nombreMes } from './graficas-rh';

const pesos = new Intl.NumberFormat('es-MX', {
  style: 'currency',
  currency: 'MXN',
  maximumFractionDigits: 0,
});
const meses = (d: number | null) =>
  d === null
    ? '—'
    : d < 60
      ? `${Math.round(d)} días`
      : `${(d / 30.44).toLocaleString('es-MX', { maximumFractionDigits: 1 })} meses`;

/** Filtros en la URL sin recargar la página (sirve igual en Next y en el arnés visual). */
function useParametro(nombre: string, inicial: string | null) {
  const [valor, setValor] = useState<string | null>(inicial);
  useEffect(() => {
    const u = new URL(window.location.href);
    if (valor) u.searchParams.set(nombre, valor);
    else u.searchParams.delete(nombre);
    window.history.replaceState(window.history.state, '', u);
  }, [nombre, valor]);
  return [valor, setValor] as const;
}

/**
 * Tablero RH de un libro. Recibe el libro ya normalizado (sin nombres ni sueldos individuales, D9) y calcula todo en
 * el navegador según la sucursal y el mes de referencia. Cada panel resuelve su propio estado vacío: si falta el P.E.,
 * solo el KPI de nómina lo dice.
 */
export function TableroRh({
  libro,
  hoy,
  fuente,
  sucursalInicial = null,
  mesInicial = null,
}: {
  libro: LibroRh;
  hoy: string;
  fuente: 'prueba' | 'sheets';
  sucursalInicial?: string | null;
  mesInicial?: string | null;
}) {
  const opcionesMes = useMemo(() => mesesHasta(mesDe(hoy), 24).reverse(), [hoy]);
  const sucursales = libro.plantilla.map((p) => p.sucursal);
  const [sucursal, setSucursal] = useParametro(
    'sucursal',
    sucursalInicial && sucursales.includes(sucursalInicial) ? sucursalInicial : null,
  );
  const [mesElegido, setMes] = useParametro(
    'mes',
    mesInicial && opcionesMes.includes(mesInicial) ? mesInicial : null,
  );
  const mes = mesElegido ?? mesDe(hoy);
  const r = useMemo(() => resumen(filtrar(libro, sucursal), { hoy, mes }), [libro, sucursal, hoy, mes]);

  const enCalor = r.calor.flatMap((f) => f.celdas.map((c) => ({ ...c, sucursal: f.sucursal })));
  const pico = enCalor.reduce<(typeof enCalor)[number] | null>(
    (a, c) => (!a || c.bajas > a.bajas ? c : a),
    null,
  );
  const altas12 = r.altasBajas.reduce((s, d) => s + d.altas, 0);
  const bajas12 = r.altasBajas.reduce((s, d) => s + d.bajas, 0);
  const mitad = r.permanencia.puntos.find((p) => p.valor <= 0.5);
  const a90 = r.permanencia.hitos.find((h) => h.dia === 90)?.valor ?? null;
  const conVacante = r.filas.filter((f) => f.vacantes > 0).length;
  const corto = r.antiguedad.conFecha
    ? (r.antiguedad.tramos[0].personas + r.antiguedad.tramos[1].personas) / r.antiguedad.conFecha
    : null;
  const vacio = r.autorizados === 0 && r.activos === 0;

  return (
    <div className="space-y-6">
      {fuente === 'prueba' && (
        <p className="flex items-start gap-2 rounded-xl border border-warn/30 bg-warn-soft px-4 py-3 text-sm text-ink-2">
          <FlaskConical size={16} aria-hidden="true" className="mt-0.5 shrink-0 text-warn" />
          <span>
            <b>Datos de prueba.</b> Nombres y cifras inventados con la forma de los Sheets de RH. Se cambian
            por los del Sheet en cuanto se configure la cuenta de Google (docs/rh/03-CONEXION-SHEETS.md).
          </span>
        </p>
      )}

      <div className="flex flex-wrap items-end gap-3">
        <label className="space-y-1 text-xs font-semibold text-muted-foreground">
          <span className="block">Sucursal</span>
          <select
            value={sucursal ?? ''}
            onChange={(e) => setSucursal(e.target.value || null)}
            className="rounded-md border border-line bg-surface px-3 py-1.5 text-sm font-normal text-ink"
          >
            <option value="">Todas ({sucursales.length})</option>
            {sucursales.map((s) => (
              <option key={s} value={s}>
                {titulo(s)}
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-1 text-xs font-semibold text-muted-foreground">
          <span className="block">Mes de referencia</span>
          <select
            value={mes}
            onChange={(e) => setMes(e.target.value === mesDe(hoy) ? null : e.target.value)}
            className="rounded-md border border-line bg-surface px-3 py-1.5 text-sm font-normal text-ink"
          >
            {opcionesMes.map((m) => (
              <option key={m} value={m}>
                {nombreMes(m)}
              </option>
            ))}
          </select>
        </label>
        {(libro.problemas.length > 0 || libro.ignoradas > 0) && (
          <p className="ml-auto text-xs text-muted-foreground">
            {libro.problemas.length > 0 && (
              <>
                {numero(libro.problemas.length)} avisos de captura en el Sheet
                {libro.ignoradas > 0 && ' · '}
              </>
            )}
            {libro.ignoradas > 0 && `${numero(libro.ignoradas)} filas de otras sucursales ignoradas`}
          </p>
        )}
      </div>

      {vacio ? (
        <div className="rounded-2xl border border-line bg-surface px-5 py-14 text-center">
          <p className="font-display font-bold">Sin plantilla ni personas</p>
          <p className="mt-2 text-sm text-muted-foreground">
            El libro no tiene sucursales en «Plantilla Autorizada» ni personas en «Contador base».
          </p>
        </div>
      ) : (
        <>
          <section
            aria-label="Indicadores"
            className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6"
          >
            <Kpi
              etiqueta="Activos hoy / autorizados"
              valor={`${r.activos}/${r.autorizados}`}
              icono={Users}
              tono={r.vacantes === 0 ? 'ok' : 'neutro'}
              nota={
                r.vacantes || r.sobra
                  ? `${r.vacantes} ${r.vacantes === 1 ? 'vacante' : 'vacantes'}${r.sobra ? ` · ${r.sobra} de más` : ''}`
                  : 'Plantilla completa'
              }
            />
            <Kpi
              etiqueta="Cobertura"
              valor={porcentaje(r.cobertura)}
              icono={CalendarClock}
              tono={
                r.cobertura === null
                  ? 'neutro'
                  : r.cobertura >= 0.95
                    ? 'ok'
                    : r.cobertura >= 0.85
                      ? 'bajo'
                      : 'pierde'
              }
              nota="Activos ÷ plantilla autorizada"
            />
            <Kpi
              etiqueta={`Rotación ${nombreMes(mes)}`}
              valor={porcentaje(r.rotacionMes.tasa)}
              icono={UserMinus}
              nota={`${r.rotacionMes.bajas} ${r.rotacionMes.bajas === 1 ? 'baja' : 'bajas'} en el mes`}
            />
            <Kpi
              etiqueta={`Rotación ${mes.slice(0, 4)} (acumulada)`}
              valor={porcentaje(r.rotacionAnio.tasa)}
              icono={RefreshCcw}
              tono={r.rotacionAnio.tasa !== null && r.rotacionAnio.tasa > 1 ? 'pierde' : 'neutro'}
              nota={`${r.rotacionAnio.bajas} bajas · Q${r.rotacionTrimestre.q}: ${porcentaje(r.rotacionTrimestre.tasa)}`}
            />
            <Kpi
              etiqueta="Antigüedad mediana (hoy)"
              valor={meses(r.antiguedad.mediana)}
              icono={Hourglass}
              nota={
                r.alIrse.mediana === null ? 'Sin bajas con fechas' : `Al irse: ${meses(r.alIrse.mediana)}`
              }
            />
            <Kpi
              etiqueta="Nómina estimada"
              valor={pesos.format(r.nomina.estimada)}
              icono={Wallet}
              tono={r.nomina.diferencia === null ? 'neutro' : r.nomina.diferencia >= 0 ? 'ok' : 'pierde'}
              nota={
                r.nomina.presupuesto === null
                  ? 'Sin presupuesto: este libro no tiene P.E.'
                  : `Presupuesto ${pesos.format(r.nomina.presupuesto)}${
                      r.nomina.sinPresupuesto.length
                        ? ` (sin P.E.: ${r.nomina.sinPresupuesto.map(titulo).join(', ')})`
                        : ''
                    }`
              }
            >
              {r.nomina.sinSueldo > 0 && (
                <p className="text-xs text-muted-foreground">
                  {r.nomina.sinSueldo} {r.nomina.sinSueldo === 1 ? 'activo' : 'activos'} con puesto sin sueldo
                  en Inputs
                </p>
              )}
            </Kpi>
          </section>

          <div className="grid items-start gap-5 sm:grid-cols-2 lg:grid-cols-12">
            <TarjetaBi
              titulo="Cobertura por sucursal"
              ancho={6}
              descripcion={
                conVacante
                  ? `${r.vacantes} ${r.vacantes === 1 ? 'vacante' : 'vacantes'} en ${conVacante} ${conVacante === 1 ? 'sucursal' : 'sucursales'}${r.sobra ? `; ${r.sobra} de más` : ''}.`
                  : 'Toda la plantilla autorizada está cubierta.'
              }
            >
              <Cobertura filas={r.filas} />
            </TarjetaBi>
            {/* Columna derecha: permanencia y antigüedad apiladas junto a la lista de cobertura (más alta). */}
            <div className="flex min-w-0 flex-col gap-5 sm:col-span-2 lg:col-span-6">
              <TarjetaBi
                titulo="Curva de permanencia"
                ancho={6}
                descripcion={
                  r.permanencia.n < 5
                    ? 'Todavía hay muy pocas personas para leer la curva.'
                    : mitad
                      ? `La mitad de quienes entran se va antes de ${mitad.dia} días.`
                      : `A los 90 días sigue activo el ${porcentaje(a90, 0)} de quienes entran.`
                }
              >
                <Permanencia datos={r.permanencia} />
              </TarjetaBi>
              <TarjetaBi
                titulo="Antigüedad de los activos"
                ancho={6}
                descripcion={
                  corto === null
                    ? 'Sin activos con fecha de ingreso.'
                    : `${porcentaje(corto, 0)} de los activos lleva menos de 3 meses.`
                }
              >
                <Antiguedad datos={r.antiguedad} />
              </TarjetaBi>
            </div>
            <TarjetaBi
              titulo="Rotación por sucursal y mes"
              ancho={12}
              descripcion={
                pico && pico.bajas > 0
                  ? `Pico: ${titulo(pico.sucursal)} en ${nombreMes(pico.mes)} con ${pico.bajas} ${pico.bajas === 1 ? 'baja' : 'bajas'} (${porcentaje(pico.tasa, 0)} de su plantilla).`
                  : 'Sin bajas con fecha en los últimos 12 meses.'
              }
            >
              <MapaCalor calor={r.calor} meses={r.meses} />
            </TarjetaBi>
            <TarjetaBi
              titulo="Altas contra bajas"
              ancho={12}
              descripcion={`En 12 meses entraron ${altas12} y salieron ${bajas12} (neto ${altas12 - bajas12 > 0 ? '+' : ''}${altas12 - bajas12}).`}
            >
              <AltasBajas datos={r.altasBajas} />
            </TarjetaBi>
          </div>
        </>
      )}
    </div>
  );
}
