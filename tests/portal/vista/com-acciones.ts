// Acciones de la comercializadora en la prueba visual: no hay base, solo se avisa.
export async function ajustar3pl(..._: unknown[]): Promise<{ error: string }> {
  return { error: 'Prueba visual: sin conexión a la base' };
}
