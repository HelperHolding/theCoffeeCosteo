import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { validarFlujo } from '../../scripts/n8n/validar';
vi.mock('server-only', () => ({}));
const m = vi.hoisted(() => ({ rpc: vi.fn(), cliente: vi.fn((): object | null => null) }));
vi.mock('@/lib/sucursales/corte-servidor', () => ({ clienteServicio: m.cliente }));
import { POST as tomar } from '@/app/api/soporte/avisos/route';
import { POST as resultado } from '@/app/api/soporte/avisos/resultado/route';

const LLAVE = 'k'.repeat(40);
const req = (ruta: string, llave: string | null = LLAVE, cuerpo?: unknown) =>
  new Request(`http://x/api/soporte/${ruta}`, {
    method: 'POST',
    headers: llave === null ? {} : { 'x-api-key': llave },
    body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
  });
const ID = '3f2b8c1a-1d2e-4f5a-9b6c-7d8e9f0a1b2c';
const aviso = {
  aviso_id: ID,
  para: 'soporte@ejemplo.mx',
  evento: 'nuevo',
  numero: 14,
  tipo: 'problema',
  titulo: '<script>alert(1)</script> no guarda',
  descripcion: 'Paso 1 & paso 2',
  seccion: 'Franquiciatarios · Caja',
  prioridad: 'alta',
  marca: 'thecoffee',
  company_id: 612,
  creador: 'Ana López',
  rol_creador: 'franquiciado',
  con_captura: true,
  comentario: null,
  autor_comentario: null,
};

describe('endpoints de avisos del Help Desk', () => {
  beforeEach(() => {
    vi.stubEnv('SOPORTE_API_KEY', LLAVE);
    m.rpc.mockReset();
    m.cliente.mockReturnValue({ rpc: m.rpc });
  });

  it('sin llave, con otra o con una variable corta: 401 y no toca la cola', async () => {
    expect((await tomar(req('avisos', null))).status).toBe(401);
    expect((await tomar(req('avisos', 'x'.repeat(40)))).status).toBe(401);
    expect((await resultado(req('avisos/resultado', 'otra', { id: ID, ok: true }))).status).toBe(401);
    vi.stubEnv('SOPORTE_API_KEY', 'corta');
    expect((await tomar(req('avisos', 'corta'))).status).toBe(401);
    expect(m.rpc).not.toHaveBeenCalled();
  });

  it('sin variable o sin llave de servicio: 503', async () => {
    vi.stubEnv('SOPORTE_API_KEY', '');
    expect((await tomar(req('avisos'))).status).toBe(503);
    vi.stubEnv('SOPORTE_API_KEY', LLAVE);
    m.cliente.mockReturnValue(null);
    expect((await tomar(req('avisos'))).status).toBe(503);
  });

  it('toma un lote de 10 y devuelve el correo armado y escapado, con liga y sucursal', async () => {
    m.rpc.mockResolvedValue({ data: [aviso], error: null });
    const r = await tomar(req('avisos'));
    expect(r.status).toBe(200);
    expect(m.rpc).toHaveBeenCalledWith('soporte_tomar_avisos', { p_lote: 10 });
    const [c] = (await r.json()) as {
      id: string;
      para: string;
      asunto: string;
      html: string;
      texto: string;
    }[];
    expect(c.id).toBe(ID);
    expect(c.para).toBe('soporte@ejemplo.mx');
    expect(c.asunto.startsWith('[HD-14] Problema · Franquiciatarios · Caja')).toBe(true);
    expect(c.html).not.toContain('<script>');
    expect(c.html).toContain('&lt;script&gt;');
    expect(c.html).toContain('https://portal.thecoffeemexico.com/thecoffee/soporte/14');
    expect(c.texto).toContain('Paso 1 & paso 2');
  });

  it('si la cola falla: 500 genérico', async () => {
    m.rpc.mockResolvedValue({ data: null, error: { message: 'detalle interno' } });
    const r = await tomar(req('avisos'));
    expect(r.status).toBe(500);
    expect(await r.text()).not.toContain('detalle interno');
  });

  it('resultado: valida el cuerpo y guarda ok o el error recortado', async () => {
    m.rpc.mockResolvedValue({ error: null });
    expect((await resultado(req('avisos/resultado', LLAVE, { id: 'no-uuid', ok: true }))).status).toBe(400);
    expect((await resultado(req('avisos/resultado', LLAVE, { id: ID }))).status).toBe(400);
    expect((await resultado(req('avisos/resultado', LLAVE, { id: ID, ok: true }))).status).toBe(200);
    expect(m.rpc).toHaveBeenLastCalledWith('soporte_resultado_aviso', {
      p_aviso: ID,
      p_ok: true,
      p_error: null,
    });
    await resultado(req('avisos/resultado', LLAVE, { id: ID, ok: false, error: 'e'.repeat(900) }));
    expect(m.rpc.mock.lastCall?.[1].p_error).toHaveLength(500);
  });
});

describe('flujo de n8n del Help Desk', () => {
  const f = JSON.parse(readFileSync('n8n/soporte-thecoffee.json', 'utf8'));
  it('nodos esperados, sin secretos e inactivo', () => {
    expect(
      validarFlujo(f, [
        'Cada minuto',
        'Pedir avisos',
        '¿Hay avisos?',
        'Mandar correo',
        'Resultado enviado',
        'Clasificar error',
        'Resultado fallido',
      ]),
    ).toEqual([]);
    expect(f.active).toBe(false);
  });
  it('un correo que falla siempre se reporta (no queda «enviando»)', () => {
    const correo = f.nodes.find((n: { name: string }) => n.name === 'Mandar correo');
    expect(correo.onError).toBe('continueErrorOutput');
    expect(correo.parameters.fromEmail).toContain('notificaciones@');
    expect(f.connections['Mandar correo'].main[1][0].node).toBe('Clasificar error');
    expect(f.connections['Clasificar error'].main[0][0].node).toBe('Resultado fallido');
  });
  it('llama a los endpoints de producción con la credencial por nombre', () => {
    for (const n of ['Pedir avisos', 'Resultado enviado', 'Resultado fallido']) {
      const nodo = f.nodes.find((x: { name: string }) => x.name === n);
      expect(nodo.parameters.url).toMatch(
        /^https:\/\/portal\.thecoffeemexico\.com\/thecoffee\/api\/soporte\/avisos/,
      );
      expect(nodo.credentials).toEqual({ httpHeaderAuth: { name: 'Portal Help Desk' } });
    }
  });
});
