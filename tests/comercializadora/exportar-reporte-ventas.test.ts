// tests/comercializadora/exportar-reporte-ventas.test.ts
import { describe, expect, it } from 'vitest';
import { archivoVentas, htmlReporteVentas } from '@/lib/comercializadora/exportar/reporteVentas';
import { base } from './reporte-fixture';

describe('HTML del Reporte semanal', () => {
  const h = htmlReporteVentas(base(), { excluidasSucursales: ['Polanco'], aviso: null });

  it('trae las seis secciones y el encabezado con la semana', () => {
    for (const t of ['Ventas de la semana', 'Calidad de surtido', 'Atención al cliente', 'Notas de crédito', 'Saldos de sucursales propias', 'Saldos pendientes · clientes externos', 'Aperturas'])
      expect(h).toContain(t);
    expect(h).toContain('16 nov – 22 nov');
    expect(h).toContain('$1,193,333.39');
  });
  it('listas completas: los 9 clientes del top y todas las filas de saldos', () => {
    expect(h).toContain('Cliente 9');
    expect(h).toContain('Marketing');
    expect(h).toContain('Patio Santa Fe · crédito');
    expect(h).toContain('era $266,433.05 la semana pasada');
  });
  it('escapa el texto de Zoho y conserva saltos de línea de las descripciones', () => {
    expect(h).toContain('Virtuo &lt;MKT&gt;');
    expect(h).not.toContain('Virtuo <MKT>');
    expect(h).toContain('Falta vaso\n12 oz');
  });
  it('una sección fallida sale como error y las demás siguen', () => {
    expect(h).toContain('No se pudo leer esta sección: Zoho no respondió: 429');
    expect(h).toContain('Plaza Sania');
  });
  it('incluye el aviso y los valores sin clasificar cuando existen', () => {
    const r = base(); r.sinClasificar = ['Tipo de envío: Raro'];
    const h2 = htmlReporteVentas(r, { excluidasSucursales: [], aviso: 'Datos de hace 20 min; Zoho no respondió' });
    expect(h2).toContain('Datos de hace 20 min');
    expect(h2).toContain('Tipo de envío: Raro');
  });
  it('sin scripts y con gráfica SVG', () => {
    expect(h).not.toContain('<script');
    expect(h).toContain('<svg');
  });
  it('solo usa símbolos que tiene Open Sans (la fuente de Chromium en Vercel): sin ▲ ▼ ≥ ≤ →', () => {
    const r = base();
    if (!r.surtido.ok) throw new Error('base sin surtido');
    r.surtido = { ok: true, datos: { ...r.surtido.datos,
      envio: { valor: 0.5, meta: 100, cumple: false, universo: 2, enMeta: 1, buckets: [0, 1, 0, 1],
        fuera: [{ ov: 'COM-OV-1', sucursal: 'Durango', fecha: '2026-11-12', envio: '2026-11-18', dias: 4 }] } } };
    const h2 = htmlReporteVentas(r, { excluidasSucursales: [], aviso: null });
    expect(h2).not.toMatch(/[▲▼≥≤→]/);
    expect(h2).toContain('-5.8%');
    expect(h2).toContain('Meta: 98% o más');
    expect(h2).toContain('Meta: 1% o menos');
    expect(h2).toContain('12 nov a 18 nov');
  });
  it('surtido sobre los pedidos facturados (los de Ventas); un reporte sin `pedidos` cae a los enviados', () => {
    const opc = { excluidasSucursales: [], aviso: null };
    const h = htmlReporteVentas(base(), opc);
    expect(h).toContain('97 pedidos facturados en la semana · 71 enviados.');
    expect(h).toContain('35 de 97 con faltante');
    expect(h).toContain('Incidencias por origen: 36 (37.1% de los pedidos)');
    const r = base();
    if (!r.surtido.ok) throw new Error('surtido');
    const { pedidos: _, ...viejo } = r.surtido.datos;
    const h2 = htmlReporteVentas({ ...r, surtido: { ok: true, datos: viejo as typeof r.surtido.datos } }, opc);
    expect(h2).toContain('71 pedidos enviados en la semana.');
    expect(h2).toContain('35 de 71 con faltante');
  });
  it('nombre de archivo', () => {
    expect(archivoVentas('2026-11-16', 'pdf')).toBe('reporte-ventas-2026-11-16.pdf');
  });
});
