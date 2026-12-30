import { expect, it } from 'vitest';
import {
  camposCompra,
  camposSucursal,
  camposTienda,
  validar,
  validarArchivo,
} from '../../lib/crm/validacion';

it('valida solo los campos editables presentes y descarta los de sistema', () => {
  const d = validar(camposTienda, {
    nombre: '  Tienda Centro ',
    fecha_apertura: '2026-02-01',
    rappi: 'on',
    numero_tienda_jestor: '42',
    ciudad: '',
    etapa_id: 'no-se-edita-aqui',
    zoho_record_id: 'falso',
  });
  expect(d).toEqual({
    nombre: 'Tienda Centro',
    fecha_apertura: '2026-02-01',
    rappi: true,
    numero_tienda_jestor: 42,
    ciudad: null,
  });
});

it('rechaza valores fuera de contrato con mensajes claros', () => {
  expect(() => validar(camposTienda, { nombre: '' })).toThrow('obligatorio');
  expect(() => validar(camposTienda, { fecha_apertura: '01/02/2026' })).toThrow('fecha válida');
  expect(() => validar(camposTienda, { marca_cafetera: 'Otra' })).toThrow('opción no válida');
  expect(() => validar(camposTienda, { url_dictamen_local: 'javascript:alert(1)' })).toThrow('https://');
  expect(() => validar(camposTienda, { correo_tienda: 'sin-arroba' })).toThrow('correo válido');
  expect(() => validar(camposTienda, { numero_tienda_jestor: '4.5' })).toThrow('entero');
});

it('solo acepta archivos permitidos de hasta 25 MB', () => {
  expect(() => validarArchivo('plano.pdf', 'application/pdf', 1024)).not.toThrow();
  expect(() => validarArchivo('script.exe', 'application/x-msdownload', 1024)).toThrow('no permitido');
  expect(() => validarArchivo('grande.pdf', 'application/pdf', 26 * 1024 * 1024)).toThrow('25 MB');
  expect(() => validarArchivo('vacio.pdf', 'application/pdf', 0)).toThrow('25 MB');
});

it('sucursal y datos de la compra: ligas web, montos, meses y años; el ID de Expansión no se edita', () => {
  expect(
    validar(camposSucursal, {
      zona: ' Centro ',
      url_maps: 'https://maps.app.goo.gl/x',
      estatus_contrato_franquicia: 'Firmado Digital',
      id_expansion: 'TC-999',
      compra_adicional_id: 'x',
    }),
  ).toEqual({
    zona: 'Centro',
    url_maps: 'https://maps.app.goo.gl/x',
    estatus_contrato_franquicia: 'Firmado Digital',
  });
  expect(() => validar(camposSucursal, { url_maps: 'javascript:alert(1)' })).toThrow('https://');
  expect(validar(camposCompra, { fee_sin_iva: '380000.50', mes_venta: '12', anio_venta: '' })).toEqual({
    fee_sin_iva: 380000.5,
    mes_venta: 12,
    anio_venta: null,
  });
  for (const fee of ['-1', '380,000', '1.234', 'gratis'])
    expect(() => validar(camposCompra, { fee_sin_iva: fee })).toThrow('monto en pesos');
  expect(() => validar(camposCompra, { mes_venta: '13' })).toThrow('entre 1 y 12');
  expect(() => validar(camposCompra, { anio_venta: '26' })).toThrow('entre 2000 y 2100');
});
