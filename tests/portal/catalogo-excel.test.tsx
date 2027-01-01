import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { CatalogoRecetas } from '@/components/recetas/catalogo';

it.each(['producto', 'subreceta'] as const)('«Descargar Excel» está en el catálogo de %s', (tipo) => {
  render(<CatalogoRecetas filas={[]} tipo={tipo} editable={false} />);
  const enlace = screen.getByRole('link', { name: 'Descargar Excel' });
  expect(enlace.getAttribute('href')).toMatch(/\/api\/recetas\/exportar\/excel$/);
  expect(enlace).toHaveAttribute('download');
});
