// Correo de aviso del Help Desk (lo manda n8n por SMTP). Todo texto del usuario pasa por escapar().
import { MARCAS, NOMBRE_ROL, PRIORIDADES, TIPOS, clave } from './index';
import type { AvisoTomado } from './tipos';

const ENT: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const escapar = (s: string | null | undefined) => (s ?? '').replace(/[&<>"']/g, (c) => ENT[c]!);
const parrafo = (s: string | null | undefined) => escapar(s).replace(/\r?\n/g, '<br>');
const unaLinea = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();

/** Color de acento por marca (botón y línea superior). */
const ACENTO = { holding: '#1f3a5f', thecoffee: '#c2410c' } as const;

export interface Correo {
  asunto: string;
  html: string;
  texto: string;
}

/** Asunto del aviso: `[HD-14] Problema · Caja · No guarda la foto` o `[HD-14] Comentario de Ana López`. */
export function asuntoDe(
  a: Pick<AvisoTomado, 'evento' | 'numero' | 'tipo' | 'seccion' | 'titulo' | 'autor_comentario'>,
) {
  const base =
    a.evento === 'comentario'
      ? `[${clave(a.numero)}] Comentario de ${unaLinea(a.autor_comentario) || 'quien reporta'}`
      : `[${clave(a.numero)}] ${TIPOS[a.tipo]} · ${unaLinea(a.seccion)} · ${unaLinea(a.titulo)}`;
  return base.slice(0, 200);
}

/**
 * Arma el correo de un aviso tomado de la cola. `base` es el origen del portal con su basePath
 * (p. ej. https://portal.thecoffeemexico.com/thecoffee); `sucursal` el nombre ya resuelto o null.
 */
export function armarCorreo(a: AvisoTomado, base: string, sucursal: string | null): Correo {
  const asunto = asuntoDe(a);
  const liga = `${base.replace(/\/$/, '')}/soporte/${a.numero}`;
  const acento = ACENTO[a.marca] ?? ACENTO.holding;
  const levanto = [a.creador, NOMBRE_ROL[a.rol_creador] ?? a.rol_creador, sucursal ?? 'Oficina'].join(' · ');
  const filas: [string, string][] = [
    ['Ticket', `${clave(a.numero)} · ${TIPOS[a.tipo]}`],
    ['Sección', a.seccion],
    ['Prioridad', PRIORIDADES[a.prioridad]],
    ['Levantó', levanto],
    ['Marca', MARCAS[a.marca]],
  ];
  const cuerpo = a.evento === 'comentario' ? a.comentario : a.descripcion;
  const tituloCuerpo =
    a.evento === 'comentario' ? `Comentario de ${a.autor_comentario ?? 'quien reporta'}` : a.titulo;
  const html = `<!doctype html><html lang="es"><body style="margin:0;padding:24px;background:#f5f5f4;font-family:Arial,Helvetica,sans-serif;color:#1c1917">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:12px;border-top:4px solid ${acento}">
<tr><td style="padding:24px">
<p style="margin:0 0 4px;font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:#78716c">Help Desk · ${escapar(MARCAS[a.marca])}</p>
<h1 style="margin:0 0 16px;font-size:18px;line-height:1.3">${escapar(tituloCuerpo)}</h1>
<table role="presentation" cellpadding="0" cellspacing="0" style="font-size:14px;margin-bottom:16px">
${filas.map(([k, v]) => `<tr><td style="padding:2px 12px 2px 0;color:#78716c">${escapar(k)}</td><td style="padding:2px 0">${escapar(v)}</td></tr>`).join('\n')}
</table>
<div style="font-size:14px;line-height:1.5;padding:12px 16px;background:#fafaf9;border-radius:8px">${parrafo(cuerpo)}</div>
${a.con_captura ? '<p style="font-size:13px;color:#78716c;margin:12px 0 0">Trae una captura: ábrela en el portal.</p>' : ''}
<p style="margin:24px 0 0"><a href="${escapar(liga)}" style="display:inline-block;padding:10px 18px;background:${acento};color:#ffffff;text-decoration:none;border-radius:8px;font-weight:bold">Abrir ticket</a></p>
</td></tr></table>
<p style="max-width:560px;margin:12px auto 0;font-size:12px;color:#a8a29e">Recibes este aviso porque estás en la lista de soporte del portal. Cámbialo en Help Desk › Ajustes.</p>
</body></html>`;
  const texto = [
    asunto,
    '',
    ...filas.map(([k, v]) => `${k}: ${v}`),
    '',
    unaLinea(tituloCuerpo),
    cuerpo ?? '',
    a.con_captura ? '\nTrae una captura: ábrela en el portal.' : '',
    '',
    `Abrir ticket: ${liga}`,
  ].join('\n');
  return { asunto, html, texto };
}
