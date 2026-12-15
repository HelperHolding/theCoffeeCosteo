// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { VistaCorreoAlerta } from '@/components/comercializadora/alerta-stock-correo-vista';

afterEach(cleanup);

describe('vista previa del correo de la alerta', () => {
  it('muestra cada destinatario, el asunto y el correo aislado', () => {
    render(<VistaCorreoAlerta tipo="compras" para={['a@x.com', 'b@x.com']} correo={{ asunto: 'Alerta · 2', html: '<p>Hola</p>' }} />);
    expect(screen.getByRole('heading', { name: 'Correo de Compras' })).toBeTruthy();
    expect(screen.getByText('a@x.com')).toBeTruthy();
    expect(screen.getByText('b@x.com')).toBeTruthy();
    expect(screen.getByText('Alerta · 2')).toBeTruthy();
    const marco = screen.getByTitle('Correo de compras');
    expect(marco.getAttribute('srcdoc')).toBe('<p>Hola</p>');
    expect(marco.getAttribute('sandbox')).toBe('allow-popups allow-popups-to-escape-sandbox');
  });
  it('sin destinatarios ni nada urgente lo dice y no pinta el correo', () => {
    render(<VistaCorreoAlerta tipo="ventas" para={[]} correo={null} />);
    expect(screen.getByText('Nadie lo recibe')).toBeTruthy();
    expect(screen.getByText(/Hoy no se mandaría/)).toBeTruthy();
    expect(screen.queryByTitle('Correo de ventas')).toBeNull();
  });
});
