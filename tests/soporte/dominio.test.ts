import { describe, expect, it } from 'vitest';
import {
  NOMBRES_SECCION,
  OTRA_SECCION,
  clave,
  enTablero,
  filtrar,
  iniciales,
  leerNuevoTicket,
  numeroDeClave,
  pideComentario,
  prioridadInicial,
  rutaInterna,
  seccionDeRuta,
  siguientes,
  sucursalDeRuta,
  textoCambio,
  type Ticket,
} from '@/lib/soporte';
import { armarCorreo, asuntoDe, escapar } from '@/lib/soporte/correo';
import { llaveValida } from '@/lib/soporte/llave';
import type { AvisoTomado } from '@/lib/soporte/tipos';

describe('clave', () => {
  it('HD-N ida y vuelta', () => {
    expect(clave(14)).toBe('HD-14');
    expect(numeroDeClave('HD-14')).toBe(14);
    expect(numeroDeClave(' hd14 ')).toBe(14);
    expect(numeroDeClave('14')).toBe(14);
    expect(numeroDeClave('HD-')).toBeNull();
    expect(numeroDeClave('caja')).toBeNull();
  });
});

describe('estados', () => {
  it('transiciones de la arquitectura y comentario al cerrar', () => {
    expect(siguientes('nuevo')).toEqual(['en_revision', 'en_progreso', 'resuelto', 'descartado']);
    expect(siguientes('resuelto')).toEqual(['en_progreso']);
    expect(siguientes('descartado')).toEqual(['en_revision']);
    expect(pideComentario('resuelto') && pideComentario('descartado')).toBe(true);
    expect(pideComentario('en_progreso')).toBe(false);
  });
  it('prioridad inicial', () => {
    expect(prioridadInicial({ tipo: 'problema', bloquea: true })).toBe('alta');
    expect(prioridadInicial({ tipo: 'problema', bloquea: false })).toBe('media');
    expect(prioridadInicial({ tipo: 'mejora', bloquea: true })).toBe('baja');
  });
});

describe('secciones', () => {
  it('prefijo más largo, basePath, query y Franquiciatarios por subruta', () => {
    expect(seccionDeRuta('/')).toBe('Inicio');
    expect(seccionDeRuta('/thecoffee')).toBe('Inicio');
    expect(seccionDeRuta('/thecoffee/productos/abc?x=1')).toBe('Costeo · Productos');
    expect(seccionDeRuta('/resumen')).toBe('Costeo');
    expect(seccionDeRuta('/crm/pipeline/42')).toBe('CRM · Pipeline');
    expect(seccionDeRuta('/crm/bitacora')).toBe('CRM');
    expect(seccionDeRuta('/sucursales/mexico')).toBe('Sucursales · Tablero México');
    expect(seccionDeRuta('/sucursales/612')).toBe('Sucursales');
    expect(seccionDeRuta('/franquiciatarios/514/caja')).toBe('Franquiciatarios · Caja');
    expect(seccionDeRuta('/franquiciatarios/514')).toBe('Franquiciatarios');
    expect(seccionDeRuta('/comercializadora/importaciones/3')).toBe('Comercializadora · Importaciones');
    expect(seccionDeRuta('/productosx')).toBe(OTRA_SECCION);
    expect(seccionDeRuta(null)).toBe(OTRA_SECCION);
    expect(seccionDeRuta('https://x.com')).toBe(OTRA_SECCION);
  });
  it('toda sección que devuelve está en la lista del formulario', () => {
    for (const r of ['/', '/bi', '/franquiciatarios/1/pyl', '/soporte/3', '/nada'])
      expect(NOMBRES_SECCION).toContain(seccionDeRuta(r));
    expect(NOMBRES_SECCION.every((n) => n.length <= 60)).toBe(true);
  });
  it('sucursal de la ruta', () => {
    expect(sucursalDeRuta('/thecoffee/franquiciatarios/514/caja')).toBe(514);
    expect(sucursalDeRuta('/sucursales/612')).toBe(612);
    expect(sucursalDeRuta('/sucursales/mexico')).toBeNull();
    expect(sucursalDeRuta('/crm')).toBeNull();
  });
});

describe('validación del alta', () => {
  const datos = (o: Record<string, string>) => (k: string) =>
    ({
      tipo: 'problema',
      titulo: 'No guarda',
      descripcion: 'La caja no guarda nada',
      seccion: 'Inicio',
      ...o,
    })[k] ?? '';
  it('acepta y normaliza', () => {
    const r = leerNuevoTicket(datos({ bloquea: '1', ruta_origen: '/caja' }));
    expect(r).toEqual({
      datos: {
        tipo: 'problema',
        titulo: 'No guarda',
        descripcion: 'La caja no guarda nada',
        seccion: 'Inicio',
        ruta_origen: '/caja',
        bloquea: true,
      },
    });
    const m = leerNuevoTicket(datos({ tipo: 'mejora', bloquea: '1' }));
    expect('datos' in m && m.datos.bloquea).toBe(false);
  });
  it('rechaza con mensajes en español', () => {
    expect(leerNuevoTicket(datos({ tipo: '' }))).toEqual({ error: 'Elige si es un problema o una mejora.' });
    expect(leerNuevoTicket(datos({ titulo: 'abc' }))).toMatchObject({
      error: expect.stringMatching(/título/),
    });
    expect(leerNuevoTicket(datos({ descripcion: 'x'.repeat(4001) }))).toMatchObject({
      error: expect.any(String),
    });
    expect(leerNuevoTicket(datos({ seccion: 'Inventada' }))).toEqual({
      error: 'Elige la sección del portal.',
    });
  });
  it('rutaInterna descarta lo inseguro', () => {
    for (const r of ['//evil.com', '/\\evil', 'https://x', '/a\nb', '']) expect(rutaInterna(r)).toBeNull();
    expect(rutaInterna('/franquiciatarios/514/caja?x=1')).toBe('/franquiciatarios/514/caja?x=1');
  });
});

const t = (o: Partial<Ticket>): Ticket => ({
  id: 'x',
  numero: 1,
  tipo: 'problema',
  estado: 'nuevo',
  prioridad: 'media',
  titulo: 'No carga el tablero',
  descripcion: 'Se queda en blanco',
  seccion: 'BI',
  ruta_origen: null,
  bloquea: false,
  captura: null,
  creado_por: 'u',
  creador: 'Ana López',
  rol_creador: 'operaciones',
  marca: 'holding',
  company_id: null,
  responsable: null,
  responsable_nombre: null,
  revision: 1,
  creado_en: '2026-12-01T00:00:00Z',
  actualizado_en: '2026-12-01T00:00:00Z',
  cerrado_en: null,
  sin_leer: false,
  ...o,
});

describe('filtros y tablero', () => {
  const ts = [
    t({ numero: 14 }),
    t({ numero: 15, tipo: 'mejora', marca: 'thecoffee', company_id: 514, titulo: 'Botón de caja' }),
  ];
  it('filtra por clave, texto, marca y sucursal', () => {
    expect(filtrar(ts, { q: 'HD-14' }).map((x) => x.numero)).toEqual([14]);
    expect(filtrar(ts, { q: 'caja' }).map((x) => x.numero)).toEqual([15]);
    expect(filtrar(ts, { marca: 'thecoffee' }).map((x) => x.numero)).toEqual([15]);
    expect(filtrar(ts, { sucursal: 'oficina' }).map((x) => x.numero)).toEqual([14]);
    expect(filtrar(ts, { sucursal: '514', tipo: 'mejora' }).map((x) => x.numero)).toEqual([15]);
  });
  it('Resuelto solo 30 días; Descartado nunca', () => {
    const ahora = Date.parse('2026-12-31T00:00:00Z');
    expect(enTablero(t({ estado: 'resuelto', cerrado_en: '2026-12-10T00:00:00Z' }), ahora)).toBe(true);
    expect(enTablero(t({ estado: 'resuelto', cerrado_en: '2026-11-01T00:00:00Z' }), ahora)).toBe(false);
    expect(enTablero(t({ estado: 'descartado' }), ahora)).toBe(false);
    expect(enTablero(t({ estado: 'en_progreso' }), ahora)).toBe(true);
  });
  it('textos de historial e iniciales', () => {
    expect(textoCambio({ campo: 'estado', antes: 'nuevo', despues: 'en_progreso' })).toBe(
      'cambió el estado: Nuevo → En progreso',
    );
    expect(textoCambio({ campo: 'responsable', antes: null, despues: 'Carlos' })).toBe('asignó a Carlos');
    expect(iniciales('Carlos Valencia Tapia')).toBe('CV');
    expect(iniciales(null)).toBe('?');
  });
});

const aviso = (o: Partial<AvisoTomado> = {}): AvisoTomado => ({
  aviso_id: 'a',
  para: 'carlos@x.mx',
  evento: 'nuevo',
  numero: 14,
  tipo: 'problema',
  titulo: 'No guarda la foto',
  descripcion: 'Línea 1\nLínea 2',
  seccion: 'Franquiciatarios · Caja',
  prioridad: 'alta',
  marca: 'thecoffee',
  company_id: 514,
  creador: 'Ana López',
  rol_creador: 'franquiciado',
  con_captura: true,
  comentario: null,
  autor_comentario: null,
  ...o,
});

describe('correo', () => {
  it('asuntos de la arquitectura', () => {
    expect(asuntoDe(aviso())).toBe('[HD-14] Problema · Franquiciatarios · Caja · No guarda la foto');
    expect(asuntoDe(aviso({ evento: 'comentario', autor_comentario: 'Ana López' }))).toBe(
      '[HD-14] Comentario de Ana López',
    );
    expect(asuntoDe(aviso({ titulo: 'x'.repeat(300) })).length).toBe(200);
  });
  it('escapa todo lo del usuario y liga al ticket', () => {
    const c = armarCorreo(
      aviso({
        titulo: '<script>alert(1)</script>',
        descripcion: '"><img src=x onerror=1>',
        creador: "O'Neil & <b>",
      }),
      'https://portal.thecoffeemexico.com/thecoffee',
      'Essentia',
    );
    expect(c.html).not.toMatch(/<script>|<img|<b>/);
    expect(c.html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(c.html).toContain('O&#39;Neil &amp; &lt;b&gt;');
    expect(c.html).toContain('href="https://portal.thecoffeemexico.com/thecoffee/soporte/14"');
    expect(c.html).toContain('Franquiciatario · Essentia');
    expect(c.html).toContain('The Coffee');
    expect(c.texto).toContain('Abrir ticket: https://portal.thecoffeemexico.com/thecoffee/soporte/14');
    expect(escapar(`&<>"'`)).toBe('&amp;&lt;&gt;&quot;&#39;');
  });
  it('comentario: cuerpo con el comentario y sin sucursal dice Oficina', () => {
    const c = armarCorreo(
      aviso({ evento: 'comentario', comentario: 'Sigue igual', autor_comentario: 'Ana', marca: 'holding' }),
      'https://p.mx/thecoffee/',
      null,
    );
    expect(c.html).toContain('Sigue igual');
    expect(c.html).toContain('Oficina');
    expect(c.html).toContain('href="https://p.mx/thecoffee/soporte/14"');
  });
});

describe('llave', () => {
  const k = 'a'.repeat(40);
  it('tiempo constante, exige largo mínimo y llave configurada', () => {
    expect(llaveValida(k, k)).toBe(true);
    expect(llaveValida(` ${k} `, k)).toBe(true);
    expect(llaveValida('b'.repeat(40), k)).toBe(false);
    expect(llaveValida(k.slice(1), k)).toBe(false);
    expect(llaveValida(null, k)).toBe(false);
    expect(llaveValida('corta', 'corta')).toBe(false);
    expect(llaveValida('', undefined)).toBe(false);
  });
});
