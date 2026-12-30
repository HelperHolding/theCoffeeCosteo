import type { ConfigSucursal } from '../../../lib/sucursales/config';
import type { Origen } from '../../../lib/sucursales/normalizar';
import { MESES_DESDE, type RpcMeses } from '../../../lib/sucursales/tablero-meses';
import { diasEntre, sumarDias } from '../../../lib/sucursales/tiempo';

/** Venta por mes INVENTADA (?tablero-mexico → «Por mes»): cada sucursal desde su apertura, con algo de estación. */
const PARTE: [Origen, number, number][] = [
  ['mostrador', 0.82, 15000],
  ['app', 0.03, 14000],
  ['rappi', 0.15, 19000],
];
const POR_DIA = [1.1, 0.88, 0.9, 0.95, 0.98, 1.05, 1.14];
const GRUPOS: [string, number][] = [
  ['Bebida', 0.68],
  ['Comida', 0.21],
  ['Combo', 0.06],
  ['Merch', 0.02],
  ['Otros', 0.03],
];
export function mesesSinteticos(
  sucursales: ConfigSucursal[],
  anio: number,
  hoy: string,
  corte: string,
): RpcMeses {
  const r: RpcMeses = {
    guardado_en: new Date().toISOString(),
    meses: [],
    semana: [],
    grupos: [],
    al_dia: [],
    metas: [],
  };
  const diaDe = (s: ConfigSucursal, i: number, fecha: string) => {
    if (fecha < `${MESES_DESDE}-01` || (s.apertura && fecha < s.apertura)) return 0;
    const m = Number(fecha.slice(5, 7));
    const k = POR_DIA[new Date(`${fecha}T12:00:00Z`).getUTCDay()];
    return (600000 + ((i * 37) % 60) * 10000) * k * (1 + 0.12 * Math.sin((m / 12) * 6.28)) * (1 + m * 0.012);
  };
  const semana = new Map<string, [number, number]>();
  const porMes = new Map<string, number>();
  for (const [i, s] of sucursales.entries())
    for (let mes = `${anio - 1}-01`; mes <= `${anio}-12` && mes <= hoy.slice(0, 7);) {
      const fin = sumarDias(
        `${mes === `${anio}-12` ? `${anio + 1}-01` : sumarDias(`${mes}-28`, 5).slice(0, 7)}-01`,
        -1,
      );
      const n = diasEntre(`${mes}-01`, fin < hoy ? fin : hoy) + 1;
      let total = 0;
      let dias = 0;
      for (let d = 0; d < n; d++) {
        const fecha = sumarDias(`${mes}-01`, d);
        const v = diaDe(s, i, fecha);
        if (!v) continue;
        total += v;
        dias++;
        if (mes.startsWith(String(anio)) && fecha < hoy)
          for (const [o, parte, ticket] of PARTE) {
            const k = `${mes}|${o}|${new Date(`${fecha}T12:00:00Z`).getUTCDay()}`;
            const x = semana.get(k) ?? [0, 0];
            semana.set(k, [x[0] + (v * parte) / ticket, x[1] + v * parte]);
          }
      }
      if (total) {
        for (const [o, parte, ticket] of PARTE)
          r.meses.push([
            s.companyId,
            mes,
            o,
            Math.round((total * parte) / ticket),
            Math.round(total * parte),
            dias,
          ]);
        if (mes.startsWith(String(anio))) {
          porMes.set(mes, (porMes.get(mes) ?? 0) + total);
          if (anio >= 2026)
            r.metas.push([
              s.companyId,
              mes,
              Math.round(
                total *
                  (mes === hoy.slice(0, 7) ? 31 / Math.max(1, dias) : 1) *
                  (0.95 + ((i * 13) % 15) / 100),
              ),
              Math.round(total),
            ]);
        }
      }
      mes = sumarDias(fin, 1).slice(0, 7);
    }
  for (const [k, [p, v]] of semana) {
    const [mes, o, d] = k.split('|');
    r.semana.push([mes, o as Origen, Number(d), Math.round(p), Math.round(v)]);
  }
  for (const [mes, total] of porMes)
    for (const [o, parte] of PARTE)
      for (const [g, x] of GRUPOS)
        r.grupos.push([mes, o, g, Math.round((total * parte * x) / 8000), Math.round(total * parte * x)]);
  if (corte.slice(0, 7) === hoy.slice(0, 7) && corte.startsWith(String(anio))) {
    const n = diasEntre(`${corte.slice(0, 7)}-01`, corte) + 1;
    const previo = sumarDias(`${corte.slice(0, 7)}-01`, -1).slice(0, 7);
    for (const [clave, mes] of [
      ['cerrado', corte.slice(0, 7)],
      ['actual', corte.slice(0, 7)],
      ['previo', previo],
      ['anio', `${anio - 1}${corte.slice(4, 7)}`],
    ] as const)
      for (const [i, s] of sucursales.entries()) {
        let t = 0;
        for (let d = 0; d < n; d++) t += diaDe(s, i, sumarDias(`${mes}-01`, d));
        if (t)
          for (const [o, parte, ticket] of PARTE)
            r.al_dia.push([clave, s.companyId, o, Math.round((t * parte) / ticket), Math.round(t * parte)]);
      }
  }
  return r;
}
