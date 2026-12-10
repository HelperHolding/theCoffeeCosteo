import { describe, expect, it } from 'vitest';
import { datosEtiquetas, htmlEtiquetas } from '@/lib/sucursales/etiqueta';
import type { PedidoVista } from '@/lib/sucursales/contratos';

const c = (nombre: string) => ({ codigo: 'X', nombre, importeCent: 0, descuentoPct: 0 });
const pedido: PedidoVista = {
  id: 2490326996,
  fecha: '2026-11-20',
  hora: '17:15:36',
  ventaCent: 24600,
  descuentoCent: 0,
  origen: 'rappi',
  pago: 'Rappi',
  metodo: 'RAPPI',
  numeroPedidoRappi: '2490326996',
  lineas: [
    {
      codigo: 'CHAI',
      nombre: 'Chai Iced Latte',
      importeCent: 9200,
      descuentoPct: 0,
      customs: [c('Double shot (36ml)'), c('Regular - 440ml'), c('Lactose free'), c('Without Honey')],
    },
    {
      codigo: 'CR',
      nombre: 'Croissant <relleno> & "jamón"',
      importeCent: 4380,
      descuentoPct: 40,
      customs: [],
    },
  ],
};

describe('etiqueta de pedido (diseño 2026-12-10, 80 × 50 mm)', () => {
  it('una etiqueta por producto: encabezado, tamaño aparte, opciones tal cual del POS y canal; sin precios', () => {
    const e = datosEtiquetas(pedido);
    expect(e).toHaveLength(2);
    expect(e[0]).toEqual({
      encabezado: 'Pedido #2490326996 • 20 de Nov • 05:15 pm',
      producto: 'Chai Iced Latte',
      tamano: 'REGULAR • 440 mL',
      opciones: ['Double shot (36ml)', 'Lactose free', 'Without Honey'],
      para: 'Rappi',
      numero: 1,
      total: 2,
    });
    expect(JSON.stringify(e)).not.toMatch(/92|9200|\$/);
  });

  it('solo los productos pedidos; mostrador lleva los últimos 4 del ticket y «Punto de Venta»', () => {
    const e = datosEtiquetas(
      { ...pedido, origen: 'mostrador', numeroPedidoRappi: null, hora: '08:45:10' },
      [1],
    );
    expect(e.map((x) => [x.producto, x.numero, x.total, x.encabezado, x.para])).toEqual([
      ['Croissant <relleno> & "jamón"', 2, 2, 'Pedido #6996 • 20 de Nov • 08:45 am', 'Punto de Venta'],
    ]);
  });

  it('hora de 12 h: medianoche y mediodía; app y origen sin dato; tamaño sin ml', () => {
    const base = { ...pedido, lineas: [{ ...pedido.lineas[0], customs: [c('Large')] }] };
    expect(datosEtiquetas({ ...base, hora: '00:05:00', origen: 'app' })[0]).toMatchObject({
      encabezado: 'Pedido #6996 • 20 de Nov • 12:05 am',
      para: 'App The Coffee',
      tamano: 'LARGE',
      opciones: [],
    });
    expect(datosEtiquetas({ ...base, hora: '12:30:00', origen: 'desconocido' })[0].encabezado).toMatch(
      /12:30 pm$/,
    );
    // Rappi sin orden validada: cae al id del pedido.
    expect(datosEtiquetas({ ...base, numeroPedidoRappi: null })[0].encabezado).toMatch(
      /^Pedido #2490326996 /,
    );
  });

  it('el HTML escapa el texto, define 80 × 50 mm, la franja de marca y el ajuste para que todo quepa', () => {
    const html = htmlEtiquetas(datosEtiquetas(pedido));
    expect(html).toContain('@page { size: 80mm 50mm');
    expect(html).toContain('Croissant &lt;relleno&gt; &amp; &quot;jamón&quot;');
    expect(html).not.toContain('<relleno>');
    expect(html.match(/class="et"/g)).toHaveLength(2);
    expect(html).toContain('the coffee.');
    expect(html).toContain('ザ・コーヒー');
    expect(html).toContain('family=Roboto');
    expect(html).toContain('<li>Sin modificaciones</li>');
    expect(html).toContain('<p class="tm">REGULAR • 440 mL</p>');
    expect(html).toContain('<span>PARA</span> Rappi');
    expect(html).toContain('window.ajustarEtiquetas');
  });
});
